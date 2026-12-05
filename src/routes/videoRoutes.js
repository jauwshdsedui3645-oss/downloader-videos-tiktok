const express = require('express');
const {
  getTikTokMediaInfo,
  streamTikTokFile
} = require('../services/tiktok/downloader');

const router = express.Router();

// POST /api/info -> Valida el enlace y devuelve las opciones disponibles
router.post('/info', async (req, res, next) => {
  try {
    const { url } = req.body || {};
    const data = await getTikTokMediaInfo(url);
    return res.json({ ok: true, data });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ ok: false, error: err.message });
    }
    return next(err);
  }
});

// GET /api/download -> Descarga el archivo con cabeceras de seguridad
router.get('/download', async (req, res, next) => {
  try {
    const { url, format } = req.query;
    await streamTikTokFile(url, format, res);
  } catch (err) {
    if (!res.headersSent) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ ok: false, error: err.message });
      }
      return next(err);
    }
    res.end();
  }
});

module.exports = router;