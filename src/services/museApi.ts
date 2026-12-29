import type { CreateVideoRequest, MuseApiConfig, VideoJob, VideoProtocol } from '../types/muse';

const DEMO_SAMPLE_VIDEOS = [
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
];

function buildProxyHeaders(config: MuseApiConfig, extra?: Record<string, string>): HeadersInit {
  return {
    'x-meta-api-key': config.apiKey.trim(),
    'x-meta-base-url': config.baseUrl.trim() || 'https://api.aimu.site/v1',
    ...extra,
  };
}

async function parseError(res: Response): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return `HTTP ${res.status} ${res.statusText}`;
    try {
      const json = JSON.parse(text);
      return (
        json?.error?.message ||
        json?.message ||
        json?.detail ||
        (typeof json?.error === 'string' ? json.error : text)
      );
    } catch {
      return text.slice(0, 300);
    }
  } catch {
    return `HTTP ${res.status} ${res.statusText}`;
  }
}

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc file ảnh.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Connects via GET /v1/models (standard for OpenAI-compatible gateways like api.aimu.site/v1)
 * and falls back to GET /v1/videos if /models returns 404.
 */
export async function testApiConnection(
  config: MuseApiConfig
): Promise<{ ok: boolean; message: string; models?: string[] }> {
  if (config.demoMode) {
    return {
      ok: true,
      message: 'Đang bật Chế độ Demo (không gọi API thật).',
      models: ['muse-video', 'muse-video-2.0'],
    };
  }
  if (!config.apiKey.trim()) {
    return {
      ok: false,
      message: 'Vui lòng nhập API Key trước khi kiểm tra.',
    };
  }

  try {
    const res = await fetch('/api/meta/models', {
      method: 'GET',
      headers: buildProxyHeaders(config),
    });

    if (res.ok) {
      const data = await res.json();
      const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
      const models: string[] = rawList
        .map((m: unknown) =>
          typeof m === 'string' ? m : String((m as { id?: string; name?: string })?.id || (m as { name?: string })?.name || '')
        )
        .filter(Boolean);

      return {
        ok: true,
        message:
          models.length > 0
            ? `Kết nối thành công! Đã tải ${models.length} model từ ${config.baseUrl}.`
            : `Kết nối thành công tới ${config.baseUrl}!`,
        models,
      };
    }

    // Fallback to /videos if /models isn't available on this server
    if (res.status === 404 || res.status === 405) {
      const vidRes = await fetch('/api/meta/videos?limit=1', {
        method: 'GET',
        headers: buildProxyHeaders(config),
      });
      if (vidRes.ok) {
        return {
          ok: true,
          message: `Kết nối thành công tới ${config.baseUrl}!`,
        };
      }
      return {
        ok: false,
        message: `Lỗi (${vidRes.status}): ${await parseError(vidRes)}`,
      };
    }

    return {
      ok: false,
      message: `Lỗi (${res.status}): ${await parseError(res)}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Lỗi mạng: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Tries uploading to POST /v1/files for Meta direct API.
 * If the gateway does not support /files (common on OpenAI relays like api.aimu.site),
 * seamlessly falls back to a base64 data URL so image-to-video still works.
 */
export async function prepareReferenceImage(
  file: File,
  config: MuseApiConfig
): Promise<{ file_id?: string; image_url?: string; mode: 'file_id' | 'data_url' }> {
  if (config.demoMode) {
    await new Promise((r) => setTimeout(r, 350));
    return {
      file_id: `file_demo_${Math.random().toString(36).slice(2, 10)}`,
      mode: 'file_id',
    };
  }

  const isMetaDirect = config.baseUrl.toLowerCase().includes('api.meta.ai');
  if (isMetaDirect) {
    const formData = new FormData();
    formData.append('purpose', 'user_data');
    formData.append('file', file, file.name);

    const res = await fetch('/api/meta/files', {
      method: 'POST',
      headers: buildProxyHeaders(config),
      body: formData,
    });

    if (res.ok) {
      const data = await res.json();
      const id = data?.id || data?.file_id;
      if (id) {
        return { file_id: id, mode: 'file_id' };
      }
    }
  }

  // Fallback / default for OpenAI-compatible gateways: base64 Data URL
  const dataUrl = await fileToDataUrl(file);
  return { image_url: dataUrl, mode: 'data_url' };
}

function extractVideoUrlFromAny(obj: unknown): string | undefined {
  if (!obj) return undefined;
  if (typeof obj === 'string') {
    const match = obj.match(/https?:\/\/[^\s"'<>()]+(?:\.mp4|\.webm|\.mov|\/content|video)[^\s"'<>()]*/i);
    if (match) return match[0];
    const anyUrl = obj.match(/https?:\/\/[^\s"'<>()]+/i);
    if (anyUrl && (obj.includes('video') || obj.includes('mp4') || obj.includes('cdn'))) {
      return anyUrl[0];
    }
    return undefined;
  }
  if (typeof obj !== 'object') return undefined;

  const rec = obj as Record<string, unknown>;
  const directKeys = ['video_url', 'url', 'download_url', 'file_url', 'mp4_url'];
  for (const key of directKeys) {
    if (typeof rec[key] === 'string' && String(rec[key]).startsWith('http')) {
      return String(rec[key]);
    }
  }

  if (rec.output) {
    const found = extractVideoUrlFromAny(rec.output);
    if (found) return found;
  }
  if (rec.result) {
    const found = extractVideoUrlFromAny(rec.result);
    if (found) return found;
  }
  if (Array.isArray(rec.data) && rec.data.length > 0) {
    const found = extractVideoUrlFromAny(rec.data[0]);
    if (found) return found;
  } else if (rec.data && typeof rec.data === 'object') {
    const found = extractVideoUrlFromAny(rec.data);
    if (found) return found;
  }
  if (Array.isArray(rec.choices) && rec.choices.length > 0) {
    const msg = (rec.choices[0] as { message?: { content?: unknown } })?.message?.content;
    const found = extractVideoUrlFromAny(msg);
    if (found) return found;
  }
  return undefined;
}

async function callEndpoint(
  protocol: Exclude<VideoProtocol, 'auto'>,
  req: CreateVideoRequest,
  config: MuseApiConfig
): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  job?: {
    id: string;
    status: VideoJob['status'];
    videoUrl?: string;
    statusPath?: string;
    raw: unknown;
  };
}> {
  const imageUrls = req.referenceImages
    .map((r) => r.image_url)
    .filter((u): u is string => Boolean(u));

  if (protocol === 'openai_videos') {
    const body: Record<string, unknown> = {
      model: req.model,
      prompt: req.prompt,
      duration: req.duration,
      ratio: req.ratio,
      aspect_ratio: req.ratio,
    };
    if (req.referenceImages.length > 0) {
      body.reference_images = req.referenceImages.map((r) =>
        r.file_id ? { file_id: r.file_id } : { image_url: r.image_url }
      );
      if (imageUrls.length === 1) {
        body.image_url = imageUrls[0];
      } else if (imageUrls.length > 1) {
        body.image_urls = imageUrls;
      }
    }
    if (req.previousVideoId) {
      body.previous_video = req.previousVideoId;
    }

    const res = await fetch('/api/meta/videos', {
      method: 'POST',
      headers: buildProxyHeaders(config, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      return { ok: false, status: res.status, error: await parseError(res) };
    }

    const data = await res.json();
    const videoUrl = extractVideoUrlFromAny(data);
    const id = String(data?.id || data?.video_id || data?.task_id || `vid_${Date.now().toString(36)}`);
    const status = videoUrl ? 'completed' : normalizeStatus(data?.status);

    return {
      ok: true,
      status: res.status,
      job: {
        id,
        status,
        videoUrl,
        statusPath: `/videos/${encodeURIComponent(id)}`,
        raw: data,
      },
    };
  }

  if (protocol === 'generations') {
    const body: Record<string, unknown> = {
      model: req.model,
      prompt: req.prompt,
      duration: req.duration,
      aspect_ratio: req.ratio,
      ratio: req.ratio,
    };
    if (imageUrls.length > 0) {
      body.image_url = imageUrls[0];
      body.image_urls = imageUrls;
      body.images = imageUrls;
    }

    const res = await fetch('/api/meta/videos/generations', {
      method: 'POST',
      headers: buildProxyHeaders(config, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      return { ok: false, status: res.status, error: await parseError(res) };
    }

    const data = await res.json();
    const videoUrl = extractVideoUrlFromAny(data);
    const id = String(
      data?.id || data?.task_id || data?.data?.id || data?.data?.task_id || `gen_${Date.now().toString(36)}`
    );
    const status = videoUrl ? 'completed' : normalizeStatus(data?.status || data?.data?.status);

    return {
      ok: true,
      status: res.status,
      job: {
        id,
        status,
        videoUrl,
        statusPath: `/videos/generations/${encodeURIComponent(id)}`,
        raw: data,
      },
    };
  }

  // chat_proxy: POST /chat/completions
  const contentParts: Array<Record<string, unknown>> = [
    {
      type: 'text',
      text: `${req.prompt}\n\n[ratio: ${req.ratio}, duration: ${req.duration}s]`,
    },
  ];
  for (const url of imageUrls) {
    contentParts.push({
      type: 'image_url',
      image_url: { url },
    });
  }

  const res = await fetch('/api/meta/chat/completions', {
    method: 'POST',
    headers: buildProxyHeaders(config, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      model: req.model,
      messages: [
        {
          role: 'user',
          content: imageUrls.length > 0 ? contentParts : req.prompt,
        },
      ],
      stream: false,
    }),
  });

  if (!res.ok) {
    return { ok: false, status: res.status, error: await parseError(res) };
  }

  const data = await res.json();
  const videoUrl = extractVideoUrlFromAny(data);
  const id = String(data?.id || `chat_${Date.now().toString(36)}`);

  if (!videoUrl) {
    const textReply = data?.choices?.[0]?.message?.content;
    return {
      ok: false,
      status: 200,
      error:
        typeof textReply === 'string' && textReply
          ? `Model trả về văn bản thay vì link video: ${textReply.slice(0, 220)}`
          : 'Không tìm thấy URL video trong phản hồi từ /chat/completions.',
    };
  }

  return {
    ok: true,
    status: res.status,
    job: {
      id,
      status: 'completed',
      videoUrl,
      raw: data,
    },
  };
}

export async function createVideoGeneration(
  req: CreateVideoRequest,
  config: MuseApiConfig
): Promise<{
  id: string;
  status: VideoJob['status'];
  videoUrl?: string;
  statusPath?: string;
  raw: unknown;
}> {
  if (config.demoMode) {
    await new Promise((r) => setTimeout(r, 550));
    const id = `vid_demo_${Date.now().toString(36)}`;
    return {
      id,
      status: 'queued',
      raw: { id, object: 'video', status: 'queued', ...req },
    };
  }

  const order: Array<Exclude<VideoProtocol, 'auto'>> =
    config.protocol === 'auto'
      ? ['openai_videos', 'generations', 'chat_proxy']
      : [config.protocol];

  const errors: string[] = [];

  for (const proto of order) {
    const result = await callEndpoint(proto, req, config);
    if (result.ok && result.job) {
      return result.job;
    }
    errors.push(`[${proto}] ${result.error || `HTTP ${result.status}`}`);
    // If unauthorized (401/403), stop immediately instead of retrying other endpoints
    if (result.status === 401 || result.status === 403) {
      throw new Error(result.error || `Lỗi xác thực (${result.status})`);
    }
  }

  throw new Error(errors.join(' | '));
}

export async function pollVideoStatus(
  job: VideoJob,
  config: MuseApiConfig
): Promise<{
  status: VideoJob['status'];
  progress?: number;
  videoUrl?: string;
  error?: string;
  demoVideoUrl?: string;
  raw: unknown;
}> {
  if (config.demoMode || job.id.startsWith('vid_demo_')) {
    const elapsed = (Date.now() - job.createdAt) / 1000;
    if (elapsed < 3) {
      return {
        status: 'queued',
        progress: 15,
        raw: { id: job.id, status: 'queued', progress: 15 },
      };
    }
    if (elapsed < 7) {
      const p = Math.min(92, Math.round(25 + ((elapsed - 3) / 4) * 65));
      return {
        status: 'in_progress',
        progress: p,
        raw: { id: job.id, status: 'in_progress', progress: p },
      };
    }
    const sampleUrl =
      DEMO_SAMPLE_VIDEOS[Math.abs(job.id.charCodeAt(job.id.length - 1)) % DEMO_SAMPLE_VIDEOS.length];
    return {
      status: 'completed',
      progress: 100,
      demoVideoUrl: sampleUrl,
      raw: { id: job.id, status: 'completed', progress: 100, demo: true },
    };
  }

  const statusPath = job.statusPath || `/videos/${encodeURIComponent(job.id)}`;
  const res = await fetch(`/api/meta${statusPath}`, {
    method: 'GET',
    headers: buildProxyHeaders(config),
  });

  if (!res.ok) {
    throw new Error(await parseError(res));
  }

  const data = await res.json();
  const videoUrl = extractVideoUrlFromAny(data);
  const status = videoUrl ? 'completed' : normalizeStatus(data?.status || data?.data?.status);
  const errorMessage =
    typeof data?.error === 'string'
      ? data.error
      : data?.error?.message || data?.failure_reason || undefined;

  return {
    status,
    progress: typeof data?.progress === 'number' ? data.progress : undefined,
    videoUrl,
    error: errorMessage,
    raw: data,
  };
}

export async function listRemoteVideos(config: MuseApiConfig): Promise<VideoJob[]> {
  if (config.demoMode || !config.apiKey.trim()) return [];

  const res = await fetch('/api/meta/videos?limit=20', {
    method: 'GET',
    headers: buildProxyHeaders(config),
  });

  if (!res.ok) {
    throw new Error(await parseError(res));
  }

  const data = await res.json();
  const items = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];

  return items.map((item: Record<string, unknown>) => ({
    id: String(item.id || item.video_id || ''),
    prompt: String(item.prompt || '(Video từ API)'),
    model: String(item.model || config.model),
    duration: Number(item.duration || 10),
    ratio: String(item.ratio || item.aspect_ratio || '16:9') as VideoJob['ratio'],
    status: normalizeStatus(item.status),
    progress: typeof item.progress === 'number' ? item.progress : undefined,
    videoUrl: extractVideoUrlFromAny(item),
    createdAt:
      typeof item.created_at === 'number'
        ? item.created_at > 1e12
          ? item.created_at
          : item.created_at * 1000
        : Date.now(),
    updatedAt: Date.now(),
    referenceThumbnails: [],
    error:
      typeof item.error === 'string'
        ? item.error
        : (item.error as { message?: string } | undefined)?.message,
    rawResponse: item,
  }));
}

export function buildVideoContentUrl(
  job: VideoJob,
  config: MuseApiConfig,
  options?: { download?: boolean }
): string {
  if (job.upscaledBlobUrl) {
    return job.upscaledBlobUrl;
  }
  if (job.cleanedBlobUrl) {
    return job.cleanedBlobUrl;
  }
  if (job.isDemo && job.demoVideoUrl) {
    return job.demoVideoUrl;
  }
  if (job.videoUrl) {
    return job.videoUrl;
  }
  const params = new URLSearchParams({
    api_key: config.apiKey.trim(),
    base_url: config.baseUrl.trim() || 'https://api.aimu.site/v1',
  });
  if (options?.download) {
    params.set('download', '1');
    params.set('filename', `muse-${job.id.slice(0, 12)}.mp4`);
  }
  return `/api/meta/videos/${encodeURIComponent(job.id)}/content?${params.toString()}`;
}

/**
 * Fetches the raw MP4 bytes of a completed job through same-origin proxy
 * so browser CORS never blocks metadata scrubbing or ZIP bundling.
 */
export async function fetchJobVideoBuffer(
  job: VideoJob,
  config: MuseApiConfig
): Promise<ArrayBuffer> {
  let fetchUrl: string;
  let headers: HeadersInit | undefined;

  if (job.isDemo && job.demoVideoUrl) {
    fetchUrl = `/api/proxy-media?url=${encodeURIComponent(job.demoVideoUrl)}`;
  } else if (job.videoUrl) {
    fetchUrl = `/api/proxy-media?url=${encodeURIComponent(job.videoUrl)}`;
  } else {
    const params = new URLSearchParams({
      base_url: config.baseUrl.trim() || 'https://api.aimu.site/v1',
    });
    fetchUrl = `/api/meta/videos/${encodeURIComponent(job.id)}/content?${params.toString()}`;
    headers = buildProxyHeaders(config);
  }

  const res = await fetch(fetchUrl, { headers });
  if (!res.ok) {
    throw new Error(`Không thể tải dữ liệu video (${res.status})`);
  }
  return res.arrayBuffer();
}

function normalizeStatus(raw: unknown): VideoJob['status'] {
  const s = String(raw || '').toLowerCase();
  if (s === 'completed' || s === 'succeeded' || s === 'success' || s === 'done') return 'completed';
  if (s === 'failed' || s === 'error' || s === 'cancelled' || s === 'canceled') return 'failed';
  if (s === 'in_progress' || s === 'processing' || s === 'running') return 'in_progress';
  return 'queued';
}
