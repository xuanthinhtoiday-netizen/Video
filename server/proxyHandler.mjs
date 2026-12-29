import { Readable } from 'node:stream';

const DEFAULT_BASE_URL = 'https://api.meta.ai/v1';

function sanitizeBaseUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return DEFAULT_BASE_URL;
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_BASE_URL;
    }
    return trimmed;
  } catch {
    return DEFAULT_BASE_URL;
  }
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

function sanitizeApiKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') return '';
  let key = rawKey.trim();
  // Strip accidental env var prefix like MODEL_API_KEY=...
  key = key.replace(/^(?:export\s+)?[A-Z0-9_]+\s*=\s*/i, '');
  // Strip surrounding single or double quotes
  key = key.replace(/^['"]+|['"]+$/g, '').trim();
  // Strip accidental "Bearer " prefix so we never send "Bearer Bearer ..."
  key = key.replace(/^Bearer\s+/i, '').trim();
  return key;
}

/**
 * Node http/Connect compatible middleware that proxies `/api/meta/*`
 * to the Meta Model API (or custom gateway) so the browser never hits CORS
 * and can stream authenticated MP4 content directly in <video> tags.
 */
export async function handleMetaProxy(req, res, next) {
  const reqUrl = new URL(req.url || '/', 'http://localhost');

  // Safe CORS-friendly media proxy for fetching completed MP4s for metadata cleaning & ZIP bundling
  if (reqUrl.pathname === '/api/proxy-media') {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.end();
      return true;
    }
    const target = reqUrl.searchParams.get('url');
    if (!target) {
      sendJson(res, 400, { error: { message: 'Missing url parameter' } });
      return true;
    }
    let parsedTarget;
    try {
      parsedTarget = new URL(target);
      if (parsedTarget.protocol !== 'https:' && parsedTarget.protocol !== 'http:') {
        throw new Error('Invalid protocol');
      }
    } catch {
      sendJson(res, 400, { error: { message: 'Invalid target URL' } });
      return true;
    }

    try {
      const upstream = await fetch(parsedTarget.toString());
      res.statusCode = upstream.status;
      const ct = upstream.headers.get('content-type');
      const cl = upstream.headers.get('content-length');
      if (ct) res.setHeader('Content-Type', ct);
      if (cl) res.setHeader('Content-Length', cl);
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (!upstream.body) {
        res.end();
        return true;
      }
      Readable.fromWeb(upstream.body).pipe(res);
      return true;
    } catch (err) {
      sendJson(res, 502, {
        error: { message: `Media proxy error: ${err instanceof Error ? err.message : String(err)}` },
      });
      return true;
    }
  }

  if (!reqUrl.pathname.startsWith('/api/meta/')) {
    if (typeof next === 'function') return next();
    return false;
  }

  // Handle CORS preflight just in case
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-meta-api-key, x-meta-base-url');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.end();
    return true;
  }

  const subPath = reqUrl.pathname.slice('/api/meta'.length); // e.g. /videos, /files, /videos/123/content
  const rawApiKey =
    req.headers['x-meta-api-key'] ||
    (req.headers['authorization']?.startsWith('Bearer ')
      ? req.headers['authorization'].slice(7)
      : '') ||
    reqUrl.searchParams.get('api_key') ||
    '';

  const apiKey = sanitizeApiKey(Array.isArray(rawApiKey) ? rawApiKey[0] : rawApiKey);

  const baseUrl = sanitizeBaseUrl(
    req.headers['x-meta-base-url'] || reqUrl.searchParams.get('base_url') || DEFAULT_BASE_URL
  );

  if (!apiKey) {
    sendJson(res, 401, {
      error: {
        message: 'Thiếu API Key. Vui lòng nhập Meta Model API Key trong phần Cài đặt API.',
      },
    });
    return true;
  }

  // Forward safe query parameters (excluding proxy-only params)
  const upstreamUrl = new URL(`${baseUrl}${subPath}`);
  for (const [k, v] of reqUrl.searchParams.entries()) {
    if (k !== 'api_key' && k !== 'base_url') {
      upstreamUrl.searchParams.append(k, v);
    }
  }

  const headers = {
    Authorization: `Bearer ${apiKey}`,
  };

  if (req.headers['content-type']) {
    headers['Content-Type'] = req.headers['content-type'];
  }
  if (req.headers['range']) {
    headers['Range'] = req.headers['range'];
  }
  if (req.headers['accept']) {
    headers['Accept'] = req.headers['accept'];
  }

  try {
    const fetchOptions = {
      method: req.method,
      headers,
    };

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const bodyBuffer = await readRawBody(req);
      if (bodyBuffer.length > 0) {
        fetchOptions.body = bodyBuffer;
      }
    }

    const upstreamRes = await fetch(upstreamUrl.toString(), fetchOptions);

    res.statusCode = upstreamRes.status;

    const passHeaders = [
      'content-type',
      'content-length',
      'content-range',
      'accept-ranges',
      'content-disposition',
      'cache-control',
    ];
    for (const h of passHeaders) {
      const val = upstreamRes.headers.get(h);
      if (val) res.setHeader(h, val);
    }

    // If downloading MP4 content and caller asked for download=1, force attachment filename
    if (reqUrl.searchParams.get('download') === '1' && upstreamRes.ok) {
      const fileName = reqUrl.searchParams.get('filename') || 'muse-video.mp4';
      res.setHeader('Content-Disposition', `attachment; filename="${fileName.replace(/"/g, '')}"`);
    }

    if (!upstreamRes.body) {
      res.end();
      return true;
    }

    const nodeStream = Readable.fromWeb(upstreamRes.body);
    nodeStream.on('error', (err) => {
      if (!res.headersSent) {
        sendJson(res, 502, { error: { message: `Stream error: ${err.message}` } });
      } else {
        res.end();
      }
    });
    nodeStream.pipe(res);
    return true;
  } catch (err) {
    sendJson(res, 502, {
      error: {
        message: `Không thể kết nối tới ${baseUrl}: ${err instanceof Error ? err.message : String(err)}`,
      },
    });
    return true;
  }
}
