require('dotenv').config();
const path = require('path');
const express = require('express');
const applySecurity = require('./middlewares/security');
const videoRoutes = require('./routes/videoRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

// Confía en el proxy inverso de Render para leer correctamente la IP del cliente
app.set('trust proxy', 1);

// Seguridad y lectura de JSON
applySecurity(app);
app.use(express.json({ limit: '100kb' }));

// Archivos estáticos de la web (HTML, CSS, JS)
app.use(express.static(path.join(__dirname, '..', 'public')));

// Rutas de la API
app.use('/api', videoRoutes);

// Respuesta limpia si piden una ruta /api inexistente
app.use('/api', (req, res) => {
  res.status(404).json({ ok: false, error: 'Ruta de API no encontrada.' });
});

// Manejo centralizado de errores inesperados
app.use((err, req, res, next) => {
  console.error('Error en el servidor:', err.message);
  res.status(500).json({
    ok: false,
    error: 'Ocurrió un error interno en el servidor.'
  });
});

app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});