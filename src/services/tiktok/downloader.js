const { validateTikTokUrl } = require('../../utils/validateUrl');

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
};

function formatSeconds(sec) {
  const total = Number(sec) || 0;
  const mins = String(Math.floor(total / 60)).padStart(2, '0');
  const segs = String(total % 60).padStart(2, '0');
  return `${mins}:${segs}`;
}

async function safeParseJson(response, sourceName) {
  const rawText = await response.text();
  if (!rawText || !rawText.trim()) {
    throw new Error(`${sourceName} devolvió una respuesta vacía`);
  }
  try {
    return JSON.parse(rawText);
  } catch {
    throw new Error(`${sourceName} devolvió formato no-JSON`);
  }
}

function normalizeMediaResult(raw, cleanCode, sourceUrl) {
  const hdUrl = String(raw.hdUrl || raw.stdUrl || '').trim();
  const stdUrl = String(raw.stdUrl || raw.hdUrl || '').trim();
  const audioUrl = String(raw.audioUrl || stdUrl || hdUrl).trim();

  if (!hdUrl && !stdUrl) {
    throw new Error('No se encontró enlace de video válido');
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

function findVideoInRehydrationData(obj) {
  if (!obj || typeof obj !== 'object') return null;

  const itemStruct =
    obj?.['__DEFAULT_SCOPE__']?.['webapp.video-detail']?.['itemInfo']?.['itemStruct'];

  if (itemStruct && itemStruct.video) {
    const video = itemStruct.video;
    const playAddr =
      video.playAddr ||
      video.downloadAddr ||
      (Array.isArray(video.bitrateInfo) && video.bitrateInfo[0]?.PlayAddr?.UrlList?.[0]) ||
      '';

    if (playAddr) {
      return {
        id: itemStruct.id || '',
        title: itemStruct.desc || '',
        author: itemStruct.author?.uniqueId
          ? `@${itemStruct.author.uniqueId}`
          : '@creador_tiktok',
        duration: formatSeconds(video.duration || 0),
        thumbnail: video.cover || video.originCover || '',
        hdUrl: video.downloadAddr || playAddr,
        stdUrl: playAddr,
        audioUrl: itemStruct.music?.playUrl || playAddr
      };
    }
  }

  return null;
}

async function fetchFromTikTokPage(url, cleanCode) {
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      ...BROWSER_HEADERS,
      Referer: 'https://www.tiktok.com/'
    },
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    throw new Error(`TikTok Web HTTP ${response.status}`);
  }

  const html = await response.text();
  const scriptMatch = html.match(
    /<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application\/json">([\s\S]*?)<\/script>/
  );

  if (!scriptMatch || !scriptMatch[1]) {
    throw new Error('TikTok Web no incluyó datos de video en el HTML');
  }

  const parsed = JSON.parse(scriptMatch[1]);
  const extracted = findVideoInRehydrationData(parsed);

  if (!extracted) {
    throw new Error('No se pudo leer el objeto de video desde TikTok Web');
  }

  return normalizeMediaResult(extracted, cleanCode, url);
}

async function fetchFromCustomApi(url, cleanCode) {
  const baseUrl = String(process.env.TIKTOK_API_URL || '').trim();
  if (!baseUrl) {
    throw new Error('Sin TIKTOK_API_URL configurada');
  }

  const separator = baseUrl.includes('?') ? '&' : '?';
  const endpoint = `${baseUrl}${separator}url=${encodeURIComponent(url)}`;
  const headers = {
    'User-Agent': BROWSER_HEADERS['User-Agent'],
    Accept: 'application/json, text/plain, */*'
  };

  if (process.env.TIKTOK_API_KEY) {
    headers['X-API-Key'] = String(process.env.TIKTOK_API_KEY).trim();
  }

  const response = await fetch(endpoint, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    throw new Error(`CustomAPI HTTP ${response.status}`);
  }

  const json = await safeParseJson(response, 'CustomAPI');
  const d = json?.data || json;

  return normalizeMediaResult(
    {
      id: d?.id || cleanCode,
      title: d?.title || d?.desc || '',
      author: d?.author?.unique_id ? `@${d.author.unique_id}` : d?.author || '@creador_tiktok',
      duration: formatSeconds(d?.duration || 0),
      thumbnail: d?.cover || d?.thumbnail || '',
      hdUrl: d?.hdplay || d?.hd_url || d?.play || d?.videoUrl || '',
      stdUrl: d?.play || d?.wmplay || d?.hdplay || '',
      audioUrl: d?.music || d?.audioUrl || ''
    },
    cleanCode,
    url
  );
}

async function fetchFromTikWM(url, cleanCode) {
  const endpoint = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`;
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      'User-Agent': BROWSER_HEADERS['User-Agent'],
      Accept: 'application/json, text/plain, */*',
      Referer: 'https://www.tikwm.com/'
    },
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    throw new Error(`TikWM HTTP ${response.status}`);
  }

  const json = await safeParseJson(response, 'TikWM');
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
      'User-Agent': BROWSER_HEADERS['User-Agent'],
      Accept: 'application/json, text/plain, */*',
      Referer: 'https://tiklydown.eu.org/'
    },
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    throw new Error(`TiklyDown HTTP ${response.status}`);
  }

  const json = await safeParseJson(response, 'TiklyDown');
  const d = json?.data || json;
  const video = d?.video || d;
  const hdUrl = video?.noWatermark || video?.hdplay || video?.url || '';
  const stdUrl = video?.watermark || video?.play || hdUrl;
  const audioUrl = d?.music?.play_url || d?.musicUrl || stdUrl;

  return normalizeMediaResult(
    {
      id: d?.id || cleanCode,
      title: d?.title || d?.desc || '',
      author: d?.author?.unique_id
        ? `@${d.author.unique_id}`
        : d?.author?.name || '@creador_tiktok',
      duration: formatSeconds(d?.duration || video?.duration || 0),
      thumbnail: d?.cover || video?.cover || '',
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
      'User-Agent': BROWSER_HEADERS['User-Agent'],
      Accept: 'application/json, text/plain, */*',
      Referer: 'https://tikcdn.io/'
    },
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    throw new Error(`TikCDN HTTP ${response.status}`);
  }

  const json = await safeParseJson(response, 'TikCDN');
  const d = json?.data || json;

  return normalizeMediaResult(
    {
      id: d?.id || cleanCode,
      title: d?.title || '',
      author: d?.author?.unique_id ? `@${d.author.unique_id}` : '@creador_tiktok',
      duration: formatSeconds(d?.duration || 0),
      thumbnail: d?.cover || '',
      hdUrl: d?.hdplay || d?.no_watermark || d?.play || '',
      stdUrl: d?.play || d?.wmplay || d?.hdplay || '',
      audioUrl: d?.music || ''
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
    () => fetchFromCustomApi(check.url, cleanCode),
    () => fetchFromTikTokPage(check.url, cleanCode),
    () => fetchFromTikWM(check.url, cleanCode),
    () => fetchFromTiklyDown(check.url, cleanCode),
    () => fetchFromTikCDN(check.url, cleanCode)
  ];

  const errors = [];

  for (const provider of providers) {
    try {
      return await provider();
    } catch (err) {
      errors.push(err?.message || 'Error de proveedor');
    }
  }

  const err = new Error(
    `Ninguna fuente pudo extraer el video desde este servidor (${errors.join(' | ')}).`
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
    method: 'GET',
    headers: {
      'User-Agent': BROWSER_HEADERS['User-Agent'],
      Referer: 'https://www.tiktok.com/'
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(30000)
  });

  if (!upstream.ok || !upstream.body) {
    const err = new Error(
      `El servidor de origen rechazó la descarga (HTTP ${upstream.status}).`
    );
    err.statusCode = 502;
    throw err;
  }

  const contentTypeHeader = upstream.headers.get('content-type') || '';
  if (contentTypeHeader.includes('text/html')) {
    const err = new Error(
      'El enlace de descarga devolvió una página web en vez del archivo multimedia.'
    );
    err.statusCode = 502;
    throw err;
  }

  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Type',
    isAudio ? 'audio/mpeg' : contentTypeHeader || 'video/mp4'
  );

  const reader = upstream.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.length > 0) {
        res.write(Buffer.from(value));
      }
    }
  } finally {
    reader.releaseLock();
  }
  res.end();
}

module.exports = {
  getTikTokMediaInfo,
  streamTikTokFile
};