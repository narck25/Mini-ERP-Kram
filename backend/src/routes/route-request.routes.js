const { Router } = require('express');
const router = Router();
const AuthMiddleware = require('../middlewares/auth.middleware');
const { uploadRouteEvidence, ensureUploadDirs, handleMulterError, validateFileContent } = require('../middlewares/upload.middleware');
const RouteRequestController = require('../controllers/route-request.controller');

const auth = [AuthMiddleware.verifyToken, AuthMiddleware.requireModule('RUTAS_COMBUSTIBLE')];

router.post('/route-requests', ...auth, RouteRequestController.create);

// IMPORTANTE: /my y /pending-for-* deben ir antes de /:id para evitar
// conflicto de rutas.
router.get('/route-requests/my', ...auth, RouteRequestController.myRequests);
router.get('/route-requests/pending-for-jefe', ...auth, RouteRequestController.getPendingForJefe);
router.get('/route-requests/pending-for-finanzas', ...auth, RouteRequestController.getPendingForFinanzas);

router.get('/route-requests', ...auth, RouteRequestController.list);
router.get('/route-requests/:id', ...auth, RouteRequestController.getById);

// Autorización del jefe directo (PENDIENTE -> AUTORIZADO_OPERACION/RECHAZADO_OPERACION).
router.post('/route-requests/:id/authorize-operacion', ...auth, RouteRequestController.authorizeOperacion);

// Autorización de Finanzas (AUTORIZADO_OPERACION -> AUTORIZADO_FINANZAS/RECHAZADO_FINANZAS).
router.post('/route-requests/:id/authorize-finanzas', ...auth, RouteRequestController.authorizeFinanzas);

// Cierre de ruta (colaborador): km reales, odómetro final, justificación.
router.post('/route-requests/:id/cerrar', ...auth, RouteRequestController.cerrar);

// Evidencia de cierre (bitácora, foto/ubicación, factura SAT).
router.post('/route-requests/:id/evidencia',
  ...auth,
  ensureUploadDirs,
  uploadRouteEvidence.single('document'),
  handleMulterError,
  validateFileContent,
  RouteRequestController.addEvidencia
);

router.post('/route-requests/:id/cancel', ...auth, RouteRequestController.cancel);

// Eliminar — solo ADMIN.
router.delete('/route-requests/:id', AuthMiddleware.verifyToken, AuthMiddleware.requireAdmin(), RouteRequestController.remove);

module.exports = router;
