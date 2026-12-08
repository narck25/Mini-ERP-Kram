/**
 * route-request.service.js
 * ─────────────────────────────────────────────────────────────
 * Módulo "Rutas y Combustible": solicitud y control de rutas,
 * kilometraje y traslados en campo (ver PDF de referencia del formato
 * original en papel).
 *
 * Flujo: PENDIENTE -> (jefe directo autoriza operación/rutas) ->
 * AUTORIZADO_OPERACION -> (Finanzas autoriza/asigna recursos) ->
 * AUTORIZADO_FINANZAS -> (colaborador hace el cierre: km reales,
 * odómetro final, evidencia) -> CERRADO. CANCELADO disponible antes
 * del cierre. Mismo patrón de aprobación secuencial que Vacaciones
 * (jefe directo vía Employee.reportaAId) y Compras (Finanzas = área
 * FINANZAS + ADMIN como respaldo).
 * ─────────────────────────────────────────────────────────────
 */

const { PrismaClient } = require('@prisma/client');
const notificationCenter = require('../notification-center.service');

const prisma = new PrismaClient();

const EMPLEADO_SELECT = {
  id: true,
  nombre: true,
  nombres: true,
  apellidoPaterno: true,
  apellidoMaterno: true,
  clave: true,
  reportaAId: true,
  departamento: { select: { nombre: true } },
  puesto: { select: { nombre: true } },
  user: { select: { id: true, email: true, name: true } }
};

function nombreCompletoEmpleado(emp) {
  if (!emp) return '';
  return [emp.nombres || emp.nombre, emp.apellidoPaterno, emp.apellidoMaterno].filter(Boolean).join(' ');
}

// Suma de km (estimados o reales) de las filas de ruta de una solicitud.
function sumKm(stops, campo) {
  return stops.reduce((acc, s) => acc + (s[campo] || 0), 0);
}

// Diferencia entre lo que realmente recorrió el vehículo (odómetro, dato
// independiente) y lo que el solicitante reportó por ruta. Si no cuadra, es
// señal de que copió los km estimados o no capturó bien el cierre.
function calcularDesviacionOdometro(request, kmRealesTotal) {
  const odometroDelta = (request.odometroInicial != null && request.odometroFinal != null)
    ? request.odometroFinal - request.odometroInicial
    : null;
  return {
    odometroDelta,
    desviacionOdometro: odometroDelta != null ? odometroDelta - kmRealesTotal : null
  };
}

// Empleados del área de Finanzas (mismo criterio ya usado en Compras para
// "Gerente de Finanzas", sin restringir por nivel jerárquico aquí: esto es
// una autorización operativa semanal, no una compra grande).
async function getFinanzasEmployees() {
  return prisma.employee.findMany({
    where: {
      estatus: 'Activo',
      area: { contains: 'FINANZAS', mode: 'insensitive' }
    },
    select: EMPLEADO_SELECT
  });
}

async function getFinanzasDestinatarios() {
  const empleados = await getFinanzasEmployees();
  const userIds = empleados.map((e) => e.user?.id).filter(Boolean);
  // ADMIN siempre puede autorizar recursos, aunque no esté en Finanzas.
  const admins = await prisma.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } });
  return Array.from(new Set([...userIds, ...admins.map((a) => a.id)]));
}

class RouteRequestService {
  static async getEmployeeByUser(userId) {
    return prisma.employee.findUnique({ where: { userId } });
  }

  static async isFinanzasOrAdmin(user) {
    if (user.role === 'ADMIN') return true;
    const employee = await this.getEmployeeByUser(user.id);
    if (!employee?.area) return false;
    return employee.area.toUpperCase().includes('FINANZAS');
  }

  // ───────────────────────────────────────────────────────────
  // 1. Crear solicitud (colaborador)
  // ───────────────────────────────────────────────────────────
  static async create(data, user) {
    const {
      periodoInicio, periodoFin, tipoTraslado,
      marcaModeloVehiculo, placas, odometroInicial,
      estadoDestino, casetasEstimadas, viaticosSolicitados, combustibleForaneo,
      stops
    } = data || {};

    if (!periodoInicio || !periodoFin || !tipoTraslado) {
      throw new Error('periodoInicio, periodoFin y tipoTraslado son obligatorios');
    }
    if (!['LOCAL', 'FORANEO'].includes(tipoTraslado)) {
      throw new Error('tipoTraslado inválido');
    }

    const inicio = new Date(periodoInicio);
    const fin = new Date(periodoFin);
    if (isNaN(inicio.getTime()) || isNaN(fin.getTime())) throw new Error('Fechas de periodo inválidas');
    if (fin < inicio) throw new Error('periodoFin no puede ser anterior a periodoInicio');

    if (!Array.isArray(stops) || stops.length === 0) {
      throw new Error('Debes agregar al menos una ruta (día, origen, destino, motivo y km estimados)');
    }
    for (const s of stops) {
      if (!s.fecha || !s.origen?.trim() || !s.destino?.trim() || !s.motivo?.trim() || s.kmEstimados == null) {
        throw new Error('Cada ruta requiere fecha, origen, destino, motivo y km estimados');
      }
      if (isNaN(new Date(s.fecha).getTime())) throw new Error('Una de las rutas tiene una fecha inválida');
      if (Number(s.kmEstimados) < 0) throw new Error('Los km estimados no pueden ser negativos');
    }

    const employee = await prisma.employee.findUnique({
      where: { userId: user.id },
      include: { reportaA: { include: { user: { select: { id: true, email: true, name: true } } } } }
    });
    if (!employee) throw new Error('No tienes un expediente de empleado asociado');

    // Jefe directo: si existe (y tiene cuenta) -> PENDIENTE + notifica al jefe;
    // si no -> salta directo a AUTORIZADO_OPERACION (pasa a Finanzas), mismo
    // criterio de "fallback sin jefe" ya usado en Vacaciones.
    const jefeUser = employee.reportaA?.user || null;
    const estatusInicial = jefeUser ? 'PENDIENTE' : 'AUTORIZADO_OPERACION';

    const request = await prisma.$transaction(async (tx) => {
      const created = await tx.routeRequest.create({
        data: {
          solicitanteId: employee.id,
          periodoInicio: inicio,
          periodoFin: fin,
          tipoTraslado,
          estatus: estatusInicial,
          marcaModeloVehiculo: marcaModeloVehiculo || null,
          placas: placas || null,
          odometroInicial: odometroInicial != null ? Number(odometroInicial) : null,
          estadoDestino: tipoTraslado === 'FORANEO' ? (estadoDestino || null) : null,
          casetasEstimadas: tipoTraslado === 'FORANEO' && casetasEstimadas != null ? Number(casetasEstimadas) : null,
          viaticosSolicitados: tipoTraslado === 'FORANEO' && viaticosSolicitados != null ? Number(viaticosSolicitados) : null,
          combustibleForaneo: tipoTraslado === 'FORANEO' && combustibleForaneo != null ? Number(combustibleForaneo) : null
        }
      });

      await tx.routeStop.createMany({
        data: stops.map((s) => ({
          requestId: created.id,
          fecha: new Date(s.fecha),
          origen: s.origen.trim(),
          destino: s.destino.trim(),
          motivo: s.motivo.trim(),
          kmEstimados: Number(s.kmEstimados)
        }))
      });

      return created;
    });

    const solicitanteNombre = nombreCompletoEmpleado(employee);
    if (jefeUser?.id) {
      notificationCenter.notify({
        userId: jefeUser.id,
        tipo: 'RUTA_SOLICITUD',
        titulo: 'Nueva solicitud de ruta y combustible',
        mensaje: `${solicitanteNombre} solicitó autorización de rutas (${tipoTraslado === 'LOCAL' ? 'local' : 'foráneo'})`,
        link: '/traslados/mis-solicitudes'
      }).catch(() => {});
    } else {
      const finanzasUserIds = await getFinanzasDestinatarios();
      notificationCenter.notifyMany({
        userIds: finanzasUserIds,
        tipo: 'RUTA_SOLICITUD',
        titulo: 'Nueva solicitud de ruta y combustible',
        mensaje: `${solicitanteNombre} solicitó autorización de recursos (${tipoTraslado === 'LOCAL' ? 'local' : 'foráneo'})`,
        link: '/dashboard/traslados'
      }).catch(() => {});
    }

    return this.getById(request.id, user);
  }

  // ───────────────────────────────────────────────────────────
  // 2. Listar (ADMIN/Finanzas ven todas; el resto solo las propias)
  // ───────────────────────────────────────────────────────────
  static async list(filters = {}, user) {
    const { estatus, search, anio, mes, desde, hasta, page = '1', limit = '20' } = filters;
    const where = {};

    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(1000, Math.max(1, parseInt(limit) || 20));
    const skip = (pageNum - 1) * limitNum;
    const emptyResult = { data: [], pagination: { page: pageNum, limit: limitNum, total: 0, totalPages: 0 } };

    const isFinanzasOrAdmin = await this.isFinanzasOrAdmin(user);
    if (!isFinanzasOrAdmin) {
      const employee = await this.getEmployeeByUser(user.id);
      if (!employee) return emptyResult;
      where.solicitanteId = employee.id;
    }

    if (estatus) where.estatus = estatus;

    // Rango de fechas libre (yyyy-mm-dd) — tiene prioridad sobre anio/mes,
    // que solo cubren meses/años completos. "hasta" es inclusivo.
    if (desde || hasta) {
      where.fechaSolicitud = {};
      if (desde) where.fechaSolicitud.gte = new Date(`${desde}T00:00:00.000Z`);
      if (hasta) where.fechaSolicitud.lt = new Date(new Date(`${hasta}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000);
    } else {
      const anioNum = parseInt(anio, 10);
      if (!isNaN(anioNum)) {
        const mesNum = parseInt(mes, 10);
        if (!isNaN(mesNum) && mesNum >= 1 && mesNum <= 12) {
          where.fechaSolicitud = {
            gte: new Date(Date.UTC(anioNum, mesNum - 1, 1)),
            lt: new Date(Date.UTC(anioNum, mesNum, 1))
          };
        } else {
          where.fechaSolicitud = {
            gte: new Date(Date.UTC(anioNum, 0, 1)),
            lt: new Date(Date.UTC(anioNum + 1, 0, 1))
          };
        }
      }
    }

    if (search) {
      where.solicitante = {
        OR: [
          { nombre: { contains: search, mode: 'insensitive' } },
          { nombres: { contains: search, mode: 'insensitive' } },
          { apellidoPaterno: { contains: search, mode: 'insensitive' } },
          { apellidoMaterno: { contains: search, mode: 'insensitive' } }
        ]
      };
    }

    const [requests, total] = await Promise.all([
      prisma.routeRequest.findMany({
        where,
        skip,
        take: limitNum,
        include: {
          solicitante: { select: EMPLEADO_SELECT },
          stops: true
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.routeRequest.count({ where })
    ]);

    const data = requests.map((r) => {
      const kmRealesTotal = sumKm(r.stops, 'kmReales');
      return {
        ...r,
        kmEstimadosTotal: sumKm(r.stops, 'kmEstimados'),
        kmRealesTotal,
        ...calcularDesviacionOdometro(r, kmRealesTotal)
      };
    });

    return { data, pagination: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) } };
  }

  static async myRequests(user) {
    const employee = await this.getEmployeeByUser(user.id);
    if (!employee) return [];

    const requests = await prisma.routeRequest.findMany({
      where: { solicitanteId: employee.id },
      include: { solicitante: { select: EMPLEADO_SELECT }, stops: true },
      orderBy: { createdAt: 'desc' }
    });

    return requests.map((r) => ({
      ...r,
      kmEstimadosTotal: sumKm(r.stops, 'kmEstimados'),
      kmRealesTotal: sumKm(r.stops, 'kmReales')
    }));
  }

  // Pendientes de autorizar como jefe directo.
  static async getPendingForJefe(user) {
    const employee = await this.getEmployeeByUser(user.id);
    if (!employee) return [];

    const requests = await prisma.routeRequest.findMany({
      where: { estatus: 'PENDIENTE', solicitante: { reportaAId: employee.id } },
      include: { solicitante: { select: EMPLEADO_SELECT }, stops: true },
      orderBy: { createdAt: 'desc' }
    });
    return requests.map((r) => ({ ...r, kmEstimadosTotal: sumKm(r.stops, 'kmEstimados') }));
  }

  // Pendientes de autorizar recursos (Finanzas/ADMIN).
  static async getPendingForFinanzas(user) {
    const isFinanzasOrAdmin = await this.isFinanzasOrAdmin(user);
    if (!isFinanzasOrAdmin) return [];

    const requests = await prisma.routeRequest.findMany({
      where: { estatus: 'AUTORIZADO_OPERACION' },
      include: { solicitante: { select: EMPLEADO_SELECT }, stops: true },
      orderBy: { createdAt: 'desc' }
    });
    return requests.map((r) => ({ ...r, kmEstimadosTotal: sumKm(r.stops, 'kmEstimados') }));
  }

  static async getById(id, user) {
    const request = await prisma.routeRequest.findUnique({
      where: { id },
      include: {
        solicitante: { select: EMPLEADO_SELECT },
        stops: { orderBy: { fecha: 'asc' } },
        evidencias: true,
        autorizadoOperacionPor: { select: { id: true, name: true } },
        autorizadoFinanzasPor: { select: { id: true, name: true } }
      }
    });
    if (!request) return null;

    if (!(await this.canView(user, request))) {
      const err = new Error('No tienes permiso para ver esta solicitud');
      err.status = 403;
      throw err;
    }

    const kmRealesTotal = sumKm(request.stops, 'kmReales');

    return {
      ...request,
      kmEstimadosTotal: sumKm(request.stops, 'kmEstimados'),
      kmRealesTotal,
      ...calcularDesviacionOdometro(request, kmRealesTotal)
    };
  }

  // Solicitante, su jefe directo, Finanzas o ADMIN.
  static async canView(user, request) {
    if (user.role === 'ADMIN') return true;
    if (await this.isFinanzasOrAdmin(user)) return true;
    const employee = await this.getEmployeeByUser(user.id);
    if (!employee) return false;
    if (request.solicitanteId === employee.id) return true;
    return request.solicitante?.reportaAId === employee.id;
  }

  // ───────────────────────────────────────────────────────────
  // 3. Autorización del jefe directo (PENDIENTE -> AUTORIZADO_OPERACION / RECHAZADO_OPERACION)
  // ───────────────────────────────────────────────────────────
  static async authorizeOperacion(id, user, { aprobado, comentario } = {}) {
    const request = await prisma.routeRequest.findUnique({
      where: { id },
      include: { solicitante: { select: EMPLEADO_SELECT } }
    });
    if (!request) throw new Error('Solicitud no encontrada');
    if (request.estatus !== 'PENDIENTE') {
      throw new Error('Solo se pueden autorizar solicitudes pendientes');
    }

    const employee = await this.getEmployeeByUser(user.id);
    if (!employee || request.solicitante.reportaAId !== employee.id) {
      throw new Error('No eres el jefe directo de este empleado');
    }

    const nuevoEstatus = aprobado === false ? 'RECHAZADO_OPERACION' : 'AUTORIZADO_OPERACION';

    const updated = await prisma.routeRequest.update({
      where: { id },
      data: {
        estatus: nuevoEstatus,
        autorizadoOperacionPorId: user.id,
        fechaAutorizacionOperacion: new Date(),
        comentarioOperacion: comentario || null
      }
    });

    const solicitanteNombre = nombreCompletoEmpleado(request.solicitante);
    if (nuevoEstatus === 'AUTORIZADO_OPERACION') {
      const finanzasUserIds = await getFinanzasDestinatarios();
      notificationCenter.notifyMany({
        userIds: finanzasUserIds,
        tipo: 'RUTA_SOLICITUD',
        titulo: 'Solicitud de ruta autorizada por el jefe — pendiente de recursos',
        mensaje: `${solicitanteNombre} — rutas ya autorizadas, falta asignar combustible/viáticos`,
        link: '/dashboard/traslados'
      }).catch(() => {});
    } else if (request.solicitante.user?.id) {
      notificationCenter.notify({
        userId: request.solicitante.user.id,
        tipo: 'RUTA_RESULTADO',
        titulo: 'Tu solicitud de ruta fue rechazada por tu jefe',
        mensaje: comentario || 'Sin comentarios adicionales',
        link: '/traslados/mis-solicitudes'
      }).catch(() => {});
    }

    return updated;
  }

  // ───────────────────────────────────────────────────────────
  // 4. Autorización de Finanzas (AUTORIZADO_OPERACION -> AUTORIZADO_FINANZAS / RECHAZADO_FINANZAS)
  //    Finanzas asigna/confirma los recursos: litros+monto (LOCAL) o
  //    casetas/viáticos/combustible (FORÁNEO) — si no manda un campo,
  //    se conserva lo que el solicitante pidió originalmente.
  // ───────────────────────────────────────────────────────────
  static async authorizeFinanzas(id, user, payload = {}) {
    const { aprobado, comentario, litrosAsignados, montoAutorizado, casetasEstimadas, viaticosSolicitados, combustibleForaneo } = payload;

    const request = await prisma.routeRequest.findUnique({
      where: { id },
      include: { solicitante: { select: EMPLEADO_SELECT } }
    });
    if (!request) throw new Error('Solicitud no encontrada');
    if (request.estatus !== 'AUTORIZADO_OPERACION') {
      throw new Error('Solo se pueden autorizar recursos de solicitudes ya autorizadas por el jefe');
    }

    if (!(await this.isFinanzasOrAdmin(user))) {
      throw new Error('No tienes permisos para autorizar recursos (requiere área de Finanzas o ADMIN)');
    }

    const nuevoEstatus = aprobado === false ? 'RECHAZADO_FINANZAS' : 'AUTORIZADO_FINANZAS';

    const updated = await prisma.routeRequest.update({
      where: { id },
      data: {
        estatus: nuevoEstatus,
        autorizadoFinanzasPorId: user.id,
        fechaAutorizacionFinanzas: new Date(),
        comentarioFinanzas: comentario || null,
        ...(nuevoEstatus === 'AUTORIZADO_FINANZAS' ? {
          // Litros siempre en números cerrados (1.9 -> 2, 5.3 -> 6): no se
          // pueden surtir fracciones de litro en la práctica.
          litrosAsignados: litrosAsignados != null ? Math.ceil(Number(litrosAsignados)) : request.litrosAsignados,
          montoAutorizado: montoAutorizado != null ? Number(montoAutorizado) : request.montoAutorizado,
          casetasEstimadas: casetasEstimadas != null ? Number(casetasEstimadas) : request.casetasEstimadas,
          viaticosSolicitados: viaticosSolicitados != null ? Number(viaticosSolicitados) : request.viaticosSolicitados,
          combustibleForaneo: combustibleForaneo != null ? Number(combustibleForaneo) : request.combustibleForaneo
        } : {})
      }
    });

    if (request.solicitante.user?.id) {
      notificationCenter.notify({
        userId: request.solicitante.user.id,
        tipo: 'RUTA_RESULTADO',
        titulo: nuevoEstatus === 'AUTORIZADO_FINANZAS'
          ? 'Tus recursos de ruta fueron autorizados'
          : 'Finanzas rechazó los recursos de tu solicitud de ruta',
        mensaje: comentario || (nuevoEstatus === 'AUTORIZADO_FINANZAS' ? 'Ya puedes iniciar tu ruta' : 'Sin comentarios adicionales'),
        link: '/traslados/mis-solicitudes'
      }).catch(() => {});
    }

    return updated;
  }

  // ───────────────────────────────────────────────────────────
  // 5. Cierre de ruta (colaborador): km reales por parada, odómetro
  //    final, justificación de desviación.
  // ───────────────────────────────────────────────────────────
  static async cerrar(id, user, { odometroFinal, desviacionJustificacion, stops } = {}) {
    const request = await prisma.routeRequest.findUnique({ where: { id } });
    if (!request) throw new Error('Solicitud no encontrada');
    if (request.estatus !== 'AUTORIZADO_FINANZAS') {
      throw new Error('Solo se puede cerrar una ruta ya autorizada por Finanzas');
    }

    const employee = await this.getEmployeeByUser(user.id);
    if (!employee || request.solicitanteId !== employee.id) {
      throw new Error('Solo el solicitante puede cerrar su propia ruta');
    }

    if (!Array.isArray(stops) || stops.length === 0) {
      throw new Error('Debes capturar los km reales de cada ruta');
    }

    await prisma.$transaction(async (tx) => {
      for (const s of stops) {
        if (!s.id || s.kmReales == null) continue;
        await tx.routeStop.update({
          where: { id: s.id },
          data: { kmReales: Number(s.kmReales) }
        });
      }

      await tx.routeRequest.update({
        where: { id },
        data: {
          estatus: 'CERRADO',
          odometroFinal: odometroFinal != null ? Number(odometroFinal) : null,
          desviacionJustificacion: desviacionJustificacion || null
        }
      });
    });

    return this.getById(id, user);
  }

  // ───────────────────────────────────────────────────────────
  // 6. Cancelar (solicitante o ADMIN; antes del cierre)
  // ───────────────────────────────────────────────────────────
  static async cancel(id, user) {
    const request = await prisma.routeRequest.findUnique({ where: { id } });
    if (!request) throw new Error('Solicitud no encontrada');

    if (user.role !== 'ADMIN') {
      const employee = await this.getEmployeeByUser(user.id);
      if (!employee || request.solicitanteId !== employee.id) {
        throw new Error('No puedes cancelar esta solicitud');
      }
    }

    if (['CERRADO', 'CANCELADO'].includes(request.estatus)) {
      throw new Error('Esta solicitud ya no puede cancelarse');
    }

    return prisma.routeRequest.update({ where: { id }, data: { estatus: 'CANCELADO' } });
  }

  // ───────────────────────────────────────────────────────────
  // 7. Eliminar (solo ADMIN)
  // ───────────────────────────────────────────────────────────
  static async remove(id) {
    const request = await prisma.routeRequest.findUnique({ where: { id } });
    if (!request) throw new Error('Solicitud no encontrada');
    await prisma.routeRequest.delete({ where: { id } });
    return { message: 'Solicitud eliminada' };
  }

  // ───────────────────────────────────────────────────────────
  // 8. Evidencia (adjuntos al cierre)
  // ───────────────────────────────────────────────────────────
  static async addEvidencia(id, user, { tipo, archivoUrl, nombreArchivo, mimeType, sizeBytes }) {
    const request = await prisma.routeRequest.findUnique({ where: { id } });
    if (!request) throw new Error('Solicitud no encontrada');

    const employee = await this.getEmployeeByUser(user.id);
    const isOwner = !!employee && request.solicitanteId === employee.id;
    if (!isOwner && user.role !== 'ADMIN') {
      throw new Error('Solo el solicitante puede adjuntar evidencia a esta solicitud');
    }

    return prisma.routeEvidence.create({
      data: { requestId: id, tipo, archivoUrl, nombreArchivo, mimeType, sizeBytes, uploadedById: user.id }
    });
  }

  static async canViewEvidencia(user, evidenciaOrRequestId) {
    const requestId = typeof evidenciaOrRequestId === 'string' ? evidenciaOrRequestId : evidenciaOrRequestId.requestId;
    const request = await prisma.routeRequest.findUnique({
      where: { id: requestId },
      include: { solicitante: { select: { reportaAId: true } } }
    });
    if (!request) return false;
    return this.canView(user, request);
  }
}

module.exports = RouteRequestService;
module.exports._helpers = { getFinanzasEmployees, getFinanzasDestinatarios, sumKm };
