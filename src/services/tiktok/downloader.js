const { validateTikTokUrl } = require('../../utils/validateUrl');

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
};

const MEDIA_HEADERS = {
  'User-Agent':
    'com.ss.android.ugc.trill/2613 (Linux; U; Android 11; en_US; Pixel 5; Build/RQ3A.211005.002; Cronet/TTNetVersion:8f399e11 2022-04-14)',
  Accept: '*/*',
  'Accept-Encoding': 'identity',
  Connection: 'keep-alive'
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

function pickBestBitrateUrl(video) {
  const list = Array.isArray(video?.bitrateInfo) ? video.bitrateInfo : [];
  let bestUrl = '';
  let highestBitrate = -1;

  for (const item of list) {
    const bitrate = Number(item?.Bitrate || item?.bitrate || 0);
    const urls =
      item?.PlayAddr?.UrlList ||
      item?.playAddr?.urlList ||
      item?.PlayAddr?.url_list ||
      [];
    const candidate = Array.isArray(urls) ? urls.find((u) => typeof u === 'string' && u.startsWith('http')) : '';
    if (candidate && bitrate >= highestBitrate) {
      highestBitrate = bitrate;
      bestUrl = candidate;
    }
  }

  return bestUrl;
}

function normalizeMediaResult(raw, cleanCode, sourceUrl) {
  const hdUrl = String(raw.hdUrl || '').trim();
  const stdUrl = String(raw.stdUrl || '').trim();
  const audioUrl = String(raw.audioUrl || '').trim();

  const primaryVideo = hdUrl || stdUrl;
  const secondaryVideo = stdUrl || hdUrl;
  const finalAudio = audioUrl || secondaryVideo || primaryVideo;

  if (!primaryVideo && !finalAudio) {
    throw new Error('No se encontró enlace multimedia válido');
  }

  const formats = [];

  if (primaryVideo) {
    formats.push({
      id: 'hd_no_watermark',
      label: 'Video sin marca de agua',
      ext: 'mp4',
      quality: 'HD',
      downloadUrl: `/api/download?url=${encodeURIComponent(sourceUrl)}&format=hd_no_watermark`
    });
  }

  if (secondaryVideo && secondaryVideo !== primaryVideo) {
    formats.push({
      id: 'standard',
      label: 'Video normal',
      ext: 'mp4',
      quality: 'SD',
      downloadUrl: `/api/download?url=${encodeURIComponent(sourceUrl)}&format=standard`
    });
  } else if (primaryVideo) {
    formats.push({
      id: 'standard',
      label: 'Video normal',
      ext: 'mp4',
      quality: 'SD',
      downloadUrl: `/api/download?url=${encodeURIComponent(sourceUrl)}&format=standard`
    });
  }

  if (finalAudio) {
    formats.push({
      id: 'audio_mp3',
      label: 'Solo Audio',
      ext: 'mp3',
      quality: 'Audio',
      downloadUrl: `/api/download?url=${encodeURIComponent(sourceUrl)}&format=audio_mp3`
    });
  }

  return {
    id: String(raw.id || cleanCode).slice(0, 24),
    sourceUrl,
    title: String(raw.title || '').trim() || `Video de TikTok (${cleanCode.slice(0, 14)})`,
    author: raw.author ? String(raw.author).trim() : '@creador_tiktok',
    duration: raw.duration || '00:00',
    thumbnail: String(raw.thumbnail || '').trim(),
    previewUrl: primaryVideo || secondaryVideo,
    hasDistinctHd: Boolean(hdUrl && stdUrl && hdUrl !== stdUrl),
    mode: 'live',
    streams: {
      hd_no_watermark: primaryVideo,
      standard: secondaryVideo,
      audio_mp3: finalAudio
    },
    formats
  };
}

function findVideoInRehydrationData(obj) {
  if (!obj || typeof obj !== 'object') return null;

  const itemStruct =
    obj?.['__DEFAULT_SCOPE__']?.['webapp.video-detail']?.['itemInfo']?.['itemStruct'];

  if (itemStruct && itemStruct.video) {
    const video = itemStruct.video;
    const bitrateUrl = pickBestBitrateUrl(video);
    const playUrl = video.playAddr || bitrateUrl || video.downloadAddr || '';
    const noWatermarkCandidate =
      bitrateUrl ||
      (typeof playUrl === 'string' && !playUrl.includes('watermark=1') ? playUrl : '') ||
      video.downloadAddr ||
      '';

    if (playUrl || noWatermarkCandidate) {
      return {
        id: itemStruct.id || '',
        title: itemStruct.desc || '',
        author: itemStruct.author?.uniqueId
          ? `@${itemStruct.author.uniqueId}`
          : '@creador_tiktok',
        duration: formatSeconds(video.duration || 0),
        thumbnail: video.cover || video.originCover || '',
        hdUrl: noWatermarkCandidate,
        stdUrl: playUrl || noWatermarkCandidate,
        audioUrl: itemStruct.music?.playUrl || ''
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

async function fetchMediaStream(targetUrl, isAudio) {
  const headerSets = isAudio
    ? [
        {
          'User-Agent': BROWSER_HEADERS['User-Agent'],
          Referer: 'https://www.tiktok.com/'
        },
        MEDIA_HEADERS
      ]
    : [
        MEDIA_HEADERS,
        {
          'User-Agent': BROWSER_HEADERS['User-Agent'],
          Referer: 'https://www.tiktok.com/',
          Range: 'bytes=0-'
        }
      ];

  let lastStatus = 502;
  let lastReason = 'No se pudo descargar el archivo multimedia.';

  for (const headers of headerSets) {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(30000)
    });

    lastStatus = upstream.status;
    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();

    if (upstream.ok && upstream.body && !contentType.includes('text/html')) {
      return { upstream, contentType };
    }

    lastReason = contentType.includes('text/html')
      ? 'El servidor del video devolvió una página web en vez del archivo.'
      : `El servidor del video rechazó la descarga (HTTP ${upstream.status}).`;
  }

  const err = new Error(lastReason);
  err.statusCode = lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502;
  throw err;
}

async function streamTikTokFile(rawUrl, format, res) {
  const info = await getTikTokMediaInfo(rawUrl);

  const selectedFormat =
    info.formats.find((item) => item.id === format) || info.formats[0];

  const candidateUrls =
    selectedFormat?.id === 'audio_mp3'
      ? [info.streams.audio_mp3, info.streams.standard, info.streams.hd_no_watermark]
      : selectedFormat?.id === 'hd_no_watermark'
        ? [info.streams.hd_no_watermark, info.streams.standard]
        : [info.streams.standard, info.streams.hd_no_watermark];

  const uniqueUrls = [...new Set(candidateUrls.filter(Boolean))];

  if (uniqueUrls.length === 0) {
    const err = new Error('No se encontró una URL de descarga válida para este formato.');
    err.statusCode = 404;
    throw err;
  }

  const isAudio = selectedFormat?.id === 'audio_mp3';
  const filename = `tiktok-${info.id}-${selectedFormat.id}.${selectedFormat.ext}`;

  let chosen = null;
  let lastErr = null;

  for (const urlCandidate of uniqueUrls) {
    try {
      chosen = await fetchMediaStream(urlCandidate, isAudio);
      break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!chosen) {
    throw lastErr || new Error('No se pudo descargar el archivo multimedia.');
  }

  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Type',
    isAudio
      ? 'audio/mpeg'
      : chosen.contentType.startsWith('video/')
        ? chosen.contentType
        : 'video/mp4'
  );

  const reader = chosen.upstream.body.getReader();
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