import crypto from 'node:crypto';

const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function isLoopbackAddress(address) {
  if (typeof address !== 'string') return false;
  return LOOPBACK_ADDRESSES.has(address) || address.startsWith('127.') || address.startsWith('::ffff:127.');
}

// Headers added by reverse proxies and tunnels (Cloudflare Tunnel, ngrok, nginx).
// A tunnel client runs on the streamer's PC, so its requests arrive from
// 127.0.0.1 even though they come from the internet.
const PROXY_HEADERS = ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'forwarded'];

/** True when a request was forwarded by a proxy or tunnel (never trust it as local). */
export function isProxiedRequest(headers = {}) {
  return PROXY_HEADERS.some((name) => headers[name] !== undefined);
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function readToken(headers) {
  const direct = headers['x-admin-token'];
  if (typeof direct === 'string' && direct) return direct;
  const auth = headers.authorization;
  if (typeof auth === 'string' && /^bearer\s+/i.test(auth)) return auth.replace(/^bearer\s+/i, '').trim();
  return null;
}

/**
 * Decides whether a state-changing control request (POST /api/...) is allowed.
 *
 * 1. Cross-site requests are always refused, so a random web page opened on the
 *    streamer's PC can never reset the round or send fake gifts.
 * 2. The streamer's own computer (loopback) is allowed, unless the request
 *    came through a tunnel / reverse proxy (Cloudflare Tunnel for TikTok LIVE
 *    Studio): those reach the server from 127.0.0.1 but are internet traffic.
 * 3. Other devices on the network need `ADMIN_TOKEN`; read-only pages
 *    (OBS overlay, `/api/state`, WebSocket) stay open to them.
 *
 * Returns `{ ok: true }` or `{ ok: false, status, error }`.
 */
export function checkControlAccess({ remoteAddress, headers = {}, adminToken = null, allowLoopback = true }) {
  const fetchSite = headers['sec-fetch-site'];
  if (fetchSite === 'cross-site') {
    return { ok: false, status: 403, error: 'Başka bir siteden gelen kontrol isteği reddedildi.' };
  }

  const origin = headers.origin;
  if (origin && origin !== 'null') {
    let originHost = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = null;
    }
    if (!originHost || originHost !== headers.host) {
      return { ok: false, status: 403, error: 'Başka bir siteden gelen kontrol isteği reddedildi.' };
    }
  } else if (origin === 'null') {
    return { ok: false, status: 403, error: 'Başka bir siteden gelen kontrol isteği reddedildi.' };
  }

  const token = readToken(headers);
  if (adminToken && token && safeEqual(token, adminToken)) {
    return { ok: true };
  }
  if (adminToken && token) {
    return { ok: false, status: 401, error: 'Yönetici anahtarı (ADMIN_TOKEN) hatalı.' };
  }

  const proxied = isProxiedRequest(headers);
  if (allowLoopback && isLoopbackAddress(remoteAddress) && !proxied) {
    return { ok: true };
  }

  if (proxied && !adminToken) {
    return {
      ok: false,
      status: 403,
      error: 'Tünel (genel internet adresi) üzerinden kontrol kapalı. Paneli yayın bilgisayarında http://localhost adresinden kullanın.'
    };
  }

  return {
    ok: false,
    status: 403,
    error: adminToken
      ? 'Bu cihazdan kontrol için yönetici anahtarı gerekli (adres çubuğuna ?admin=ANAHTAR ekleyin).'
      : 'Kontrol paneli yalnızca yayın bilgisayarından kullanılabilir. Başka cihazdan yönetmek için sunucuyu ADMIN_TOKEN ile başlatın.'
  };
}

/** Express middleware guarding every non-GET `/api` request. */
export function createControlGuard({ adminToken = null, allowLoopback = true } = {}) {
  return (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next();
    }
    const result = checkControlAccess({
      remoteAddress: req.socket?.remoteAddress,
      headers: req.headers,
      adminToken,
      allowLoopback
    });
    if (result.ok) return next();
    return res.status(result.status).json({ ok: false, error: result.error });
  };
}
