interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

const DEFAULT_BASE_URL = 'https://api.aimu.site/v1';

function sanitizeBaseUrl(rawUrl: string | null): string {
  if (!rawUrl) return DEFAULT_BASE_URL;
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

function sanitizeApiKey(rawKey: string | null): string {
  if (!rawKey) return '';
  let key = rawKey.trim();
  key = key.replace(/^(?:export\s+)?[A-Z0-9_]+\s*=\s*/i, '');
  key = key.replace(/^['"]+|['"]+$/g, '').trim();
  key = key.replace(/^Bearer\s+/i, '').trim();
  return key;
}

function jsonResponse(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

async function handleMetaProxy(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers':
          'Content-Type, Authorization, x-meta-api-key, x-meta-base-url',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      },
    });
  }

  const reqUrl = new URL(request.url);
  const subPath = reqUrl.pathname.slice('/api/meta'.length);

  const authHeader = request.headers.get('authorization');
  const rawApiKey =
    request.headers.get('x-meta-api-key') ||
    (authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null) ||
    reqUrl.searchParams.get('api_key');

  const apiKey = sanitizeApiKey(rawApiKey);
  if (!apiKey) {
    return jsonResponse(
      {
        error: {
          message: 'Thiếu API Key. Vui lòng nhập API Key trong phần Cài đặt API.',
        },
      },
      401
    );
  }

  const baseUrl = sanitizeBaseUrl(
    request.headers.get('x-meta-base-url') || reqUrl.searchParams.get('base_url')
  );

  const upstreamUrl = new URL(`${baseUrl}${subPath}`);
  for (const [k, v] of reqUrl.searchParams.entries()) {
    if (k !== 'api_key' && k !== 'base_url') {
      upstreamUrl.searchParams.append(k, v);
    }
  }

  const upstreamHeaders = new Headers();
  upstreamHeaders.set('Authorization', `Bearer ${apiKey}`);

  const contentType = request.headers.get('content-type');
  if (contentType) upstreamHeaders.set('Content-Type', contentType);

  const range = request.headers.get('range');
  if (range) upstreamHeaders.set('Range', range);

  const accept = request.headers.get('accept');
  if (accept) upstreamHeaders.set('Accept', accept);

  try {
    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    const upstreamRes = await fetch(upstreamUrl.toString(), {
      method: request.method,
      headers: upstreamHeaders,
      body: hasBody ? request.body : undefined,
    });

    const responseHeaders = new Headers();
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
      if (val) responseHeaders.set(h, val);
    }
    responseHeaders.set('Access-Control-Allow-Origin', '*');

    if (reqUrl.searchParams.get('download') === '1' && upstreamRes.ok) {
      const fileName = reqUrl.searchParams.get('filename') || 'muse-video.mp4';
      responseHeaders.set(
        'Content-Disposition',
        `attachment; filename="${fileName.replace(/"/g, '')}"`
      );
    }

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: responseHeaders,
    });
  } catch (err) {
    return jsonResponse(
      {
        error: {
          message: `Không thể kết nối tới ${baseUrl}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        },
      },
      502
    );
  }
}

async function handleMediaProxy(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
      },
    });
  }

  const reqUrl = new URL(request.url);
  const target = reqUrl.searchParams.get('url');
  if (!target) {
    return jsonResponse({ error: { message: 'Missing url parameter' } }, 400);
  }

  let parsedTarget: URL;
  try {
    parsedTarget = new URL(target);
    if (parsedTarget.protocol !== 'https:' && parsedTarget.protocol !== 'http:') {
      throw new Error('Invalid protocol');
    }
  } catch {
    return jsonResponse({ error: { message: 'Invalid target URL' } }, 400);
  }

  try {
    const upstream = await fetch(parsedTarget.toString());
    const headers = new Headers();
    const ct = upstream.headers.get('content-type');
    const cl = upstream.headers.get('content-length');
    if (ct) headers.set('Content-Type', ct);
    if (cl) headers.set('Content-Length', cl);
    headers.set('Access-Control-Allow-Origin', '*');

    return new Response(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (err) {
    return jsonResponse(
      {
        error: {
          message: `Media proxy error: ${err instanceof Error ? err.message : String(err)}`,
        },
      },
      502
    );
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/proxy-media') {
      return handleMediaProxy(request);
    }
    if (url.pathname.startsWith('/api/meta/')) {
      return handleMetaProxy(request);
    }
    return env.ASSETS.fetch(request);
  },
};
