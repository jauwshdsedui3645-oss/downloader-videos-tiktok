const { validateTikTokUrl } = require('../../utils/validateUrl');

async function fetchFromTikWM(url) {
  const endpoint = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`;
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'application/json, text/plain, */*',
      Referer: 'https://www.tikwm.com/'
    },
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    throw new Error(`El servicio externo respondió con estado HTTP ${response.status}.`);
  }

  const json = await response.json();
  if (json.code !== 0 || !json.data) {
    throw new Error(json.msg || 'No se pudo obtener la información real del video.');
  }

  return json.data;
}

function formatSeconds(sec) {
  const total = Number(sec) || 0;
  const mins = String(Math.floor(total / 60)).padStart(2, '0');
  const segs = String(total % 60).padStart(2, '0');
  return `${mins}:${segs}`;
}

async function getTikTokMediaInfo(rawUrl) {
  const check = validateTikTokUrl(rawUrl);
  if (!check.valid) {
    const err = new Error(check.error);
    err.statusCode = 400;
    throw err;
  }

  const cleanCode =
    check.url.split('/').filter(Boolean).pop()?.split('?')[0] || 'tiktok-video';

  try {
    const apiData = await fetchFromTikWM(check.url);

    const hdUrl = apiData.hdplay || apiData.play || '';
    const stdUrl = apiData.play || apiData.wmplay || hdUrl;
    const audioUrl = apiData.music || stdUrl;

    if (!hdUrl && !stdUrl) {
      throw new Error('El enlace no devolvió un archivo de video válido.');
    }

    return {
      id: String(apiData.id || cleanCode).slice(0, 24),
      sourceUrl: check.url,
      title: apiData.title?.trim() || `Video de TikTok (${cleanCode.slice(0, 14)})`,
      author: apiData.author?.unique_id
        ? `@${apiData.author.unique_id}`
        : '@creador_tiktok',
      duration: formatSeconds(apiData.duration),
      thumbnail: apiData.cover || '',
      previewUrl: stdUrl,
      mode: 'live',
      streams: {
        hd_no_watermark: hdUrl || stdUrl,
        standard: stdUrl || hdUrl,
        audio_mp3: audioUrl
      },
      formats: [
        {
          id: 'hd_no_watermark',
          label: 'Video HD (Sin marca de agua)',
          ext: 'mp4',
          quality: 'HD',
          downloadUrl: `/api/download?url=${encodeURIComponent(check.url)}&format=hd_no_watermark`
        },
        {
          id: 'standard',
          label: 'Video Estándar',
          ext: 'mp4',
          quality: 'SD',
          downloadUrl: `/api/download?url=${encodeURIComponent(check.url)}&format=standard`
        },
        {
          id: 'audio_mp3',
          label: 'Solo Audio / Música',
          ext: 'mp3',
          quality: 'Audio',
          downloadUrl: `/api/download?url=${encodeURIComponent(check.url)}&format=audio_mp3`
        }
      ]
    };
  } catch (err) {
    return {
      id: cleanCode.slice(0, 24),
      sourceUrl: check.url,
      title: `Clip de TikTok (${cleanCode.slice(0, 16)})`,
      author: '@modo_respaldo',
      duration: '00:00',
      thumbnail: '',
      previewUrl: '',
      mode: 'respaldo',
      note: err?.message || 'No se pudo extraer el video en vivo desde el servidor.',
      streams: {
        hd_no_watermark: '',
        standard: '',
        audio_mp3: ''
      },
      formats: []
    };
  }
}

async function streamTikTokFile(rawUrl, format, res) {
  const info = await getTikTokMediaInfo(rawUrl);

  if (info.mode === 'respaldo') {
    const err = new Error(
      info.note || 'No hay un archivo de video disponible para descargar en este momento.'
    );
    err.statusCode = 502;
    throw err;
  }

  const selectedFormat =
    info.formats.find((item) => item.id === format) || info.formats[0];

  const targetUrl =
    info.streams[selectedFormat?.id] || info.streams.standard || '';

  if (!targetUrl) {
    const err = new Error('No se encontró una URL de descarga válida para este formato.');
    err.statusCode = 404;
    throw err;
  }

  const isAudio = selectedFormat?.id === 'audio_mp3';
  const filename = `tiktok-${info.id}-${selectedFormat.id}.${selectedFormat.ext}`;

  const upstream = await fetch(targetUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Referer: 'https://www.tiktok.com/'
    },
    signal: AbortSignal.timeout(20000)
  });

  if (!upstream.ok || !upstream.body) {
    const err = new Error('No se pudo descargar el archivo multimedia.');
    err.statusCode = 502;
    throw err;
  }

  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', isAudio ? 'audio/mpeg' : 'video/mp4');

  const reader = upstream.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(Buffer.from(value));
  }
  res.end();
}

module.exports = {
  getTikTokMediaInfo,
  streamTikTokFile
};