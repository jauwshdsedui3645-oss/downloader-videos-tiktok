const ALLOWED_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com'
]);

function validateTikTokUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, error: 'Debes pegar un enlace de TikTok.' };
  }

  const trimmed = rawUrl.trim();

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'El texto ingresado no es una URL válida.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Solo se permiten enlaces HTTP o HTTPS.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) {
    return {
      valid: false,
      error: 'El enlace debe pertenecer a TikTok (por ejemplo, tiktok.com o vm.tiktok.com).'
    };
  }

  return {
    valid: true,
    url: parsed.toString(),
    host
  };
}

module.exports = { validateTikTokUrl };