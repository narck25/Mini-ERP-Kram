const RouteRequestService = require('../services/routes/route-request.service');
const hrAudit = require('../services/hrAudit.service');

const auditRoute = (data, userId, accion, req) => {
  hrAudit.logWithReq(hrAudit.ENTIDADES.ROUTE_REQUEST, data.id, userId, accion, null, { estatus: data.estatus }, req)
    .catch((err) => console.error('Error registrando auditoría de RH:', err.message));
};

class RouteRequestController {
  static async create(req, res) {
    try {
      const data = await RouteRequestService.create(req.body, req.user);
      auditRoute(data, req.user.id, hrAudit.ACCIONES.CREACION, req);
      res.status(201).json({ data, message: 'Solicitud de ruta creada' });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  static async list(req, res) {
    try {
      const { data, pagination } = await RouteRequestService.list(req.query, req.user);
      res.json({ data, pagination });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  static async myRequests(req, res) {
    try {
      const data = await RouteRequestService.myRequests(req.user);
      res.json({ data });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  static async getPendingForJefe(req, res) {
    try {
      const data = await RouteRequestService.getPendingForJefe(req.user);
      res.json({ data });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  static async getPendingForFinanzas(req, res) {
    try {
      const data = await RouteRequestService.getPendingForFinanzas(req.user);
      res.json({ data });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  static async getById(req, res) {
    try {
      const data = await RouteRequestService.getById(req.params.id, req.user);
      if (!data) return res.status(404).json({ error: 'Solicitud no encontrada' });
      res.json({ data });
    } catch (error) {
      res.status(error.status || 500).json({ error: error.message });
    }
  }

  static async authorizeOperacion(req, res) {
    try {
      const data = await RouteRequestService.authorizeOperacion(req.params.id, req.user, req.body);
      auditRoute(data, req.user.id, hrAudit.ACCIONES.AUTORIZACION_JEFE, req);
      res.json({ data, message: 'Solicitud actualizada' });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  static async authorizeFinanzas(req, res) {
    try {
      const data = await RouteRequestService.authorizeFinanzas(req.params.id, req.user, req.body);
      auditRoute(data, req.user.id, hrAudit.ACCIONES.AUTORIZACION_FINANZAS, req);
      res.json({ data, message: 'Solicitud actualizada' });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  static async cerrar(req, res) {
    try {
      const data = await RouteRequestService.cerrar(req.params.id, req.user, req.body);
      auditRoute(data, req.user.id, hrAudit.ACCIONES.CIERRE, req);
      res.json({ data, message: 'Ruta cerrada exitosamente' });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  static async cancel(req, res) {
    try {
      const data = await RouteRequestService.cancel(req.params.id, req.user);
      auditRoute(data, req.user.id, hrAudit.ACCIONES.CANCELACION, req);
      res.json({ data, message: 'Solicitud cancelada' });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  static async remove(req, res) {
    try {
      const data = await RouteRequestService.remove(req.params.id);
      res.json(data);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  static async addEvidencia(req, res) {
    try {
      const { tipo } = req.body;
      const file = req.file;
      if (!file) return res.status(400).json({ error: 'No se proporcionó ningún archivo' });
      if (!tipo) return res.status(400).json({ error: 'El tipo de evidencia es requerido' });

      const data = await RouteRequestService.addEvidencia(req.params.id, req.user, {
        tipo,
        archivoUrl: `/uploads/route-evidence/${file.filename}`,
        nombreArchivo: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size
      });
      res.status(201).json({ data, message: 'Evidencia subida exitosamente' });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }
}

module.exports = RouteRequestController;
