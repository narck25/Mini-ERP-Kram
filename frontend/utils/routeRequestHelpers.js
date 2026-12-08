// Helpers compartidos del módulo Rutas y Combustible — una sola fuente de
// verdad para que las 3 pantallas (mis-solicitudes, detalle, dashboard de
// autorización) nunca diverjan en cómo se ve cada estatus.

export const ESTATUS_BADGES = {
  PENDIENTE: 'bg-yellow-100 text-yellow-800',
  AUTORIZADO_OPERACION: 'bg-blue-100 text-blue-800',
  RECHAZADO_OPERACION: 'bg-red-100 text-red-800',
  AUTORIZADO_FINANZAS: 'bg-green-100 text-green-800',
  RECHAZADO_FINANZAS: 'bg-red-100 text-red-800',
  CERRADO: 'bg-gray-200 text-gray-800',
  CANCELADO: 'bg-gray-100 text-gray-500',
};

export const ESTATUS_TEXT = {
  PENDIENTE: 'Pendiente de jefe',
  AUTORIZADO_OPERACION: 'Autorizado — falta Finanzas',
  RECHAZADO_OPERACION: 'Rechazado por el jefe',
  AUTORIZADO_FINANZAS: 'Autorizado — listo para viajar',
  RECHAZADO_FINANZAS: 'Rechazado por Finanzas',
  CERRADO: 'Cerrado',
  CANCELADO: 'Cancelado',
};

export const TIPO_TRASLADO_TEXT = {
  LOCAL: 'Programación Semanal Local',
  FORANEO: 'Viaje Foráneo',
};

export const EVIDENCIA_TIPOS = [
  { value: 'BITACORA_VISITA', label: 'Reporte / Bitácora de visita' },
  { value: 'EVIDENCIA_FOTO_UBICACION', label: 'Evidencia fotográfica / Ubicación' },
  { value: 'FACTURA_SAT', label: 'Factura SAT (CFDI)' },
];

// Extrae la fecha sin zona horaria para evitar el "bug del día anterior".
export function formatDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.substring(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function nombreEmpleado(emp) {
  if (!emp) return '—';
  return [emp.nombres || emp.nombre, emp.apellidoPaterno, emp.apellidoMaterno].filter(Boolean).join(' ');
}

export function formatCurrency(amount) {
  if (amount == null) return '—';
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(amount);
}

// Monto que Finanzas autorizó para una solicitud, sin importar el tipo de
// traslado: LOCAL usa el monto en efectivo/combustible asignado; FORÁNEO no
// tiene un solo campo de "monto" sino 3 (casetas/viáticos/combustible), que
// Finanzas confirma o ajusta al autorizar recursos (ver authorizeFinanzas en
// el backend). Antes de que Finanzas autorice no hay nada que sumar.
export function montoAutorizadoDe(request) {
  if (!['AUTORIZADO_FINANZAS', 'CERRADO'].includes(request.estatus)) return null;
  if (request.tipoTraslado === 'LOCAL') return request.montoAutorizado ?? 0;
  return (request.casetasEstimadas || 0) + (request.viaticosSolicitados || 0) + (request.combustibleForaneo || 0);
}

// Tolerancia antes de considerar la diferencia odómetro-vs-reportado una
// posible señal de mal uso (desvíos de tráfico, redondeo del odómetro, etc.
// no deberían disparar la alerta).
export const UMBRAL_DESVIACION_ODOMETRO_KM = 10;

export function tieneDesviacionOdometro(request) {
  return request.desviacionOdometro != null && Math.abs(request.desviacionOdometro) > UMBRAL_DESVIACION_ODOMETRO_KM;
}

// Rendimiento fijo de referencia para toda la flota, usado solo para
// SUGERIR litros a Finanzas en rutas LOCAL a partir del km estimado — no es
// un dato por vehículo, Finanzas siempre puede ajustar el valor sugerido.
export const RENDIMIENTO_KM_POR_LITRO = 10;

export function litrosSugeridosDe(kmEstimadosTotal) {
  if (!kmEstimadosTotal) return 0;
  // Litros siempre en números cerrados (1.9 -> 2, 5.3 -> 6): no se pueden
  // surtir fracciones de litro en la práctica.
  return Math.ceil(kmEstimadosTotal / RENDIMIENTO_KM_POR_LITRO);
}
