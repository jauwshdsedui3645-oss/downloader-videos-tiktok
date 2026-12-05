const { validateTikTokUrl } = require('../../utils/validateUrl');

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
};

function formatSeconds(sec) {
  const total = Number(sec) || 0;
  const mins = String(Math.floor(total / 60)).padStart(2, '0');
  const segs = String(total % 60).padStart(2, '0');
  return `${mins}:${segs}`;
}

function normalizeMediaResult(raw, cleanCode, sourceUrl) {
  const hdUrl = String(raw.hdUrl || raw.stdUrl || '').trim();
  const stdUrl = String(raw.stdUrl || raw.hdUrl || '').trim();
  const audioUrl = String(raw.audioUrl || stdUrl || hdUrl).trim();

  if (!hdUrl && !stdUrl) {
    throw new Error('La fuente no devolvió un enlace de video reproducible.');
  }

  return {
    id: String(raw.id || cleanCode).slice(0, 24),
    sourceUrl,
    title: String(raw.title || '').trim() || `Video de TikTok (${cleanCode.slice(0, 14)})`,
    author: raw.author ? String(raw.author).trim() : '@creador_tiktok',
    duration: raw.duration || '00:00',
    thumbnail: String(raw.thumbnail || '').trim(),
    previewUrl: stdUrl || hdUrl,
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
        downloadUrl: `/api/download?url=${encodeURIComponent(sourceUrl)}&format=hd_no_watermark`
      },
      {
        id: 'standard',
        label: 'Video Estándar',
        ext: 'mp4',
        quality: 'SD',
        downloadUrl: `/api/download?url=${encodeURIComponent(sourceUrl)}&format=standard`
      },
      {
        id: 'audio_mp3',
        label: 'Solo Audio / Música',
        ext: 'mp3',
        quality: 'Audio',
        downloadUrl: `/api/download?url=${encodeURIComponent(sourceUrl)}&format=audio_mp3`
      }
    ]
  };
}

async function fetchFromTikWM(url, cleanCode) {
  const endpoint = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`;
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      ...BROWSER_HEADERS,
      Referer: 'https://www.tikwm.com/'
    },
    signal: AbortSignal.timeout(9000)
  });

  if (!response.ok) {
    throw new Error(`TikWM HTTP ${response.status}`);
  }

  const json = await response.json();
  if (json.code !== 0 || !json.data) {
    throw new Error(json.msg || 'TikWM sin datos');
  }

  const d = json.data;
  return normalizeMediaResult(
    {
      id: d.id,
      title: d.title,
      author: d.author?.unique_id ? `@${d.author.unique_id}` : '@creador_tiktok',
      duration: formatSeconds(d.duration),
      thumbnail: d.cover || '',
      hdUrl: d.hdplay || d.play || '',
      stdUrl: d.play || d.wmplay || d.hdplay || '',
      audioUrl: d.music || ''
    },
    cleanCode,
    url
  );
}

async function fetchFromTiklyDown(url, cleanCode) {
  const endpoint = `https://api.tiklydown.eu.org/api/download?url=${encodeURIComponent(url)}`;
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      ...BROWSER_HEADERS,
      Referer: 'https://tiklydown.eu.org/'
    },
    signal: AbortSignal.timeout(9000)
  });

  if (!response.ok) {
    throw new Error(`TiklyDown HTTP ${response.status}`);
  }

  const json = await response.json();
  const data = json?.data || json;
  const video = data?.video || data;
  const hdUrl = video?.noWatermark || video?.hdplay || video?.url || '';
  const stdUrl = video?.watermark || video?.play || hdUrl;
  const audioUrl = data?.music?.play_url || data?.musicUrl || stdUrl;

  if (!hdUrl && !stdUrl) {
    throw new Error('TiklyDown sin enlace de video');
  }

  return normalizeMediaResult(
    {
      id: data?.id || cleanCode,
      title: data?.title || data?.desc || '',
      author: data?.author?.unique_id
        ? `@${data.author.unique_id}`
        : data?.author?.name || '@creador_tiktok',
      duration: formatSeconds(data?.duration || video?.duration || 0),
      thumbnail: data?.cover || video?.cover || '',
      hdUrl,
      stdUrl,
      audioUrl
    },
    cleanCode,
    url
  );
}

async function fetchFromTikCDN(url, cleanCode) {
  const endpoint = `https://tikcdn.io/ssapi?url=${encodeURIComponent(url)}`;
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      ...BROWSER_HEADERS,
      Referer: 'https://tikcdn.io/'
    },
    signal: AbortSignal.timeout(9000)
  });

  if (!response.ok) {
    throw new Error(`TikCDN HTTP ${response.status}`);
  }

  const json = await response.json();
  const data = json?.data || json;
  const hdUrl = data?.hdplay || data?.no_watermark || data?.play || '';
  const stdUrl = data?.play || data?.wmplay || hdUrl;
  const audioUrl = data?.music || stdUrl;

  if (!hdUrl && !stdUrl) {
    throw new Error('TikCDN sin enlace de video');
  }

  return normalizeMediaResult(
    {
      id: data?.id || cleanCode,
      title: data?.title || '',
      author: data?.author?.unique_id ? `@${data.author.unique_id}` : '@creador_tiktok',
      duration: formatSeconds(data?.duration || 0),
      thumbnail: data?.cover || '',
      hdUrl,
      stdUrl,
      audioUrl
    },
    cleanCode,
    url
  );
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

  const providers = [
    () => fetchFromTikWM(check.url, cleanCode),
    () => fetchFromTiklyDown(check.url, cleanCode),
    () => fetchFromTikCDN(check.url, cleanCode)
  ];

  const errors = [];

  for (const provider of providers) {
    try {
      const result = await provider();
      return result;
    } catch (err) {
      errors.push(err?.message || 'Error de proveedor');
    }
  }

  const err = new Error(
    `No se pudo extraer el video en vivo desde el servidor (${errors.join(' | ')}).`
  );
  err.statusCode = 502;
  throw err;
}

async function streamTikTokFile(rawUrl, format, res) {
  const info = await getTikTokMediaInfo(rawUrl);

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
      ...BROWSER_HEADERS,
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