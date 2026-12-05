const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

function applySecurity(app) {
  // Desactiva la cabecera que revela que el servidor usa Express
  app.disable('x-powered-by');

  // Cabeceras de seguridad recomendadas para navegadores modernos como Chrome
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "https:", "blob:"],
          mediaSrc: ["'self'", "https:", "blob:"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: []
        }
      },
      crossOriginEmbedderPolicy: false
    })
  );

  // Control de origen (permite mismo origen en pruebas locales)
  app.use(
    cors({
      origin: true,
      methods: ['GET', 'POST'],
      allowedHeaders: ['Content-Type']
    })
  );

  // Limita peticiones a /api/ para proteger el servidor de saturación
  const apiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minuto
    max: 30, // máximo 30 peticiones por IP por minuto
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      ok: false,
      error: 'Demasiadas solicitudes en poco tiempo. Espera un momento e inténtalo de nuevo.'
    }
  });

  app.use('/api/', apiLimiter);
}

module.exports = applySecurity;