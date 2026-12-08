 require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');
const AuthMiddleware = require('./middlewares/auth.middleware');
const { serveProtectedUpload } = require('./middlewares/uploadsAccess.middleware');

// ============================================================
// Inicialización de directorios de uploads
// ============================================================
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
const UPLOAD_SUBDIRS = ['photos', 'cvs', 'employee-documents', 'psych-tests', 'purchase-quotes', 'temp', 'disciplinary-incidents', 'ticket-attachments'];

try {
  UPLOAD_SUBDIRS.forEach(subdir => {
    const dirPath = path.join(UPLOAD_DIR, subdir);
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  });
  console.log('✅ Upload directories initialized');
  console.log(`   Base: ${UPLOAD_DIR}`);
} catch (err) {
  console.warn('⚠️ No se pudieron crear directorios de uploads:', err.message);
}

// ============================================================
// Carga segura de rutas con validación de callbacks
// ============================================================
const loadRoute = (name, routePath) => {
  try {
    const route = require(routePath);
    console.log(`✅ Route loaded: ${name}`);
    return route;
  } catch (err) {
    console.error(`❌ Error loading route ${name} (${routePath}):`, err.message);
    console.error(err.stack?.substring(0, 300));
    // Retornar un router vacío para evitar crash
    const { Router } = require('express');
    const emptyRouter = Router();
    emptyRouter.all('*', (req, res) => {
      res.status(503).json({ error: `Route module ${name} failed to load` });
    });
    return emptyRouter;
  }
};

const authRoutes = loadRoute('auth', './routes/auth.routes');
// NOTA: vacancy.routes.js fue eliminado. Usar recruitment.routes.js para funcionalidad de vacantes.
const employeeRoutes = loadRoute('employee', './routes/employee.routes');
const employeeDocumentRoutes = loadRoute('employeeDocument', './routes/employeeDocument.routes');
const recruitmentRoutes = loadRoute('recruitment', './routes/recruitment.routes');
const statsRoutes = loadRoute('stats', './routes/stats.routes');
const permissionRoutes = loadRoute('permission', './routes/permission.routes');
const userRoutes = loadRoute('user', './routes/user.routes');
const organizationRoutes = loadRoute('organization', './routes/organization.routes');
const purchaseRoutes = loadRoute('purchase', './routes/purchase.routes');
const purchasePublicRoutes = loadRoute('purchase-public', './routes/purchase-public.routes');
const supplierRoutes = loadRoute('supplier', './routes/supplier.routes');
const stationeryRoutes = loadRoute('stationery', './routes/stationery.routes');
const uniformRoutes = loadRoute('uniform', './routes/uniform.routes');
const inventoryAdjustmentRoutes = loadRoute('inventory-adjustment', './routes/inventory-adjustment.routes');
const inventoryMovementRoutes = loadRoute('inventory-movement', './routes/inventory-movement.routes');
const systemSettingRoutes = loadRoute('system-setting', './routes/system-setting.routes');

const attendanceRoutes = loadRoute('attendance', './routes/attendance.routes');
const rolesRoutes = loadRoute('roles', './routes/roles.routes');
const notificationsRoutes = loadRoute('notifications', './routes/notifications.routes');
const seedRoutes = loadRoute('seed', './routes/seed.routes');
const vacationRoutes = loadRoute('vacation', './routes/vacation.routes');
const reportRoutes = loadRoute('report', './routes/report.routes');
const incapacidadRoutes = loadRoute('incapacidad', './routes/incapacidad.routes');
const hrAuditRoutes = loadRoute('hr-audit', './routes/hrAudit.routes');
const probationEvaluationRoutes = loadRoute('probation-evaluation', './routes/probationEvaluation.routes');
const operationalEvaluationRoutes = loadRoute('operational-evaluation', './routes/operationalEvaluation.routes');
const disciplinaryIncidentRoutes = loadRoute('disciplinary-incident', './routes/disciplinaryIncident.routes');
const ticketRoutes = loadRoute('ticket', './routes/ticket.routes');
const notificationCenterRoutes = loadRoute('notification-center', './routes/notificationCenter.routes');
const routeRequestRoutes = loadRoute('route-request', './routes/route-request.routes');

const app = express();
const PORT = process.env.PORT || 3001;

// ============================================================
// Configuración de Proxy Trust (Coolify/Traefik/Nginx)
// ============================================================
// Niveles de trust proxy:
//   1 - confía en el primer proxy (localhost/balanceador)
//   2 - confía en dos niveles (Traefik + Coolify proxy)
//   'loopback' - confía solo en direcciones loopback
const trustProxyLevel = process.env.TRUST_PROXY === '1' ? 1 : 
                         process.env.TRUST_PROXY === '2' ? 2 : 
                         process.env.TRUST_PROXY || 'loopback';

app.set('trust proxy', trustProxyLevel);

if (process.env.TRUST_PROXY) {
  console.log(`🔧 Proxy trust configurado (nivel: ${trustProxyLevel})`);
}

// ============================================================
// Configuración CORS
// ============================================================
const getCorsOrigins = () => {
  if (!process.env.CORS_ORIGIN) {
    return [
      'http://localhost:3000',
      'http://localhost:3002',
      'https://erp.kramhub.site',
      'https://apierp.kramhub.site',
      'http://apierp.kramhub.site'
    ];
  }
  
  if (process.env.CORS_ORIGIN.includes(',')) {
    return process.env.CORS_ORIGIN.split(',').map(origin => origin.trim());
  }
  
  return [process.env.CORS_ORIGIN];
};

// Middlewares
// contentSecurityPolicy desactivado: API JSON pura, no sirve HTML renderizado.
// crossOriginResourcePolicy en "cross-origin": /uploads se consume desde erp.kramhub.site
// (origen distinto al de apierp.kramhub.site), y el default "same-origin" de helmet lo bloquearía.
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

app.use(cors({
  origin: getCorsOrigins(),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
  exposedHeaders: ['Content-Disposition']
}));

// Parseo de body - IMPORTANTE: No usar express.json() para rutas multipart
// El orden importa: primero urlencoded, luego json
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '10mb' }));

// ============================================================
// Archivos estáticos
// ============================================================
// Hallazgo #1 (docs/PROJECT_CONTEXT.md §13): antes se servía con
// express.static, sin autenticación ni control de propiedad — cualquiera
// con la URL exacta descargaba cualquier archivo. verifyToken exige
// sesión; serveProtectedUpload aplica además la regla de autorización
// específica de cada carpeta (ver uploadsAccess.service.js).
app.use('/uploads', AuthMiddleware.verifyToken, serveProtectedUpload);

// ============================================================
// Health check
// ============================================================
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'ERP KRAM Backend is running',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    uploadDir: UPLOAD_DIR
  });
});

// ============================================================
// Routes
// ============================================================
app.use('/api/auth', authRoutes);
app.use('/api', employeeRoutes);
app.use('/api', employeeDocumentRoutes);
app.use('/api', recruitmentRoutes);
app.use('/api', statsRoutes);
app.use('/api', permissionRoutes);
app.use('/api/users', userRoutes);
app.use('/api', organizationRoutes);
app.use('/api', purchaseRoutes);
app.use('/api', purchasePublicRoutes);
app.use('/api', supplierRoutes);
app.use('/api', stationeryRoutes);
app.use('/api', uniformRoutes);
app.use('/api', inventoryAdjustmentRoutes);
app.use('/api', inventoryMovementRoutes);
app.use('/api', systemSettingRoutes);
app.use('/api/incidencias', attendanceRoutes);

app.use('/api', vacationRoutes);
app.use('/api', reportRoutes);
app.use('/api', incapacidadRoutes);
app.use('/api', hrAuditRoutes);
app.use('/api', probationEvaluationRoutes);
app.use('/api', operationalEvaluationRoutes);
app.use('/api', disciplinaryIncidentRoutes);
app.use('/api', ticketRoutes);
app.use('/api', rolesRoutes);
app.use('/api', notificationsRoutes);
app.use('/api', notificationCenterRoutes);
app.use('/api', routeRequestRoutes);
app.use('/api', seedRoutes);

// ============================================================
// 404 handler
// ============================================================
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// ============================================================
// Error handler global (incluye errores de multer/upload)
// ============================================================
app.use((err, req, res, next) => {
  console.error('❌ Error:', err.message);
  console.error('Stack:', err.stack?.substring(0, 500));
  
  // Errores de Multer (file upload)
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ 
      error: 'El archivo excede el tamaño máximo permitido (10MB)' 
    });
  }
  
  if (err.code === 'LIMIT_FILE_COUNT') {
    return res.status(413).json({ 
      error: 'Se excedió el número máximo de archivos permitidos' 
    });
  }
  
  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ 
      error: 'Tipo de archivo inesperado en el campo de upload' 
    });
  }
  
  // Errores de multer genéricos
  if (err.name === 'MulterError') {
    return res.status(400).json({ 
      error: `Error en la subida de archivos: ${err.message}` 
    });
  }
  
  // Errores de parseo JSON
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ 
      error: 'Error al parsear JSON en la solicitud' 
    });
  }
  
  // Errores de payload muy grande
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ 
      error: 'El payload de la solicitud excede el límite permitido' 
    });
  }
  
  res.status(500).json({ 
    error: process.env.NODE_ENV === 'production' 
      ? 'Error interno del servidor' 
      : err.message 
  });
});

// ============================================================
// Scheduler diario para notificaciones de cumpleaños y aniversarios
// ============================================================
const cron = require('node-cron');
const { checkAndNotify } = require('./services/birthdayAnniversary.service');

// Ejecutar todos los días a las 8:00 AM
cron.schedule('0 8 * * *', async () => {
  console.log('⏰ Ejecutando verificación diaria de cumpleaños y aniversarios...');
  try {
    await checkAndNotify();
  } catch (err) {
    console.error('❌ Error en scheduler diario:', err.message);
  }
});

console.log('⏰ Scheduler diario configurado (8:00 AM)');

// ============================================================
// Scheduler diario para alertas de periodo de prueba (30/60/90 días)
// ============================================================
const { checkAndNotify: checkProbationAndNotify } = require('./services/probationPeriod.service');

cron.schedule('0 8 * * *', async () => {
  console.log('⏰ Ejecutando verificación diaria de periodos de prueba...');
  try {
    await checkProbationAndNotify();
  } catch (err) {
    console.error('❌ Error en scheduler de periodo de prueba:', err.message);
  }
});

console.log('⏰ Scheduler de periodo de prueba configurado (8:00 AM)');

// ============================================================
// Scheduler diario para evaluación operativa trimestral (6 puestos)
// ============================================================
const { checkAndNotify: checkOperationalAndNotify } = require('./services/operationalEvaluationPeriod.service');

cron.schedule('0 8 * * *', async () => {
  console.log('⏰ Ejecutando verificación diaria de evaluaciones operativas trimestrales...');
  try {
    await checkOperationalAndNotify();
  } catch (err) {
    console.error('❌ Error en scheduler de evaluación operativa:', err.message);
  }
});

console.log('⏰ Scheduler de evaluación operativa configurado (8:00 AM)');

// ============================================================
// Inicio del servidor
// ============================================================
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
  console.log(`🌐 CORS origins: ${getCorsOrigins().join(', ')}`);
  console.log(`🔒 Trust proxy level: ${trustProxyLevel}`);
  console.log(`📁 Upload directory: ${UPLOAD_DIR}`);
});
