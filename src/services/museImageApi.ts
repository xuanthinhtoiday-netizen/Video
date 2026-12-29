import type { AspectRatio, MuseApiConfig, ReferenceImage } from '../types/muse';
import { fileToDataUrl } from './museApi';

const RATIO_TO_SIZE: Record<AspectRatio, string> = {
  '1:1': '1024x1024',
  '16:9': '1344x768',
  '9:16': '768x1344',
  '4:3': '1152x896',
  '3:4': '896x1152',
  '21:9': '1536x640',
};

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

async function resolveImageUrl(img: ReferenceImage): Promise<string> {
  if (img.source === 'url' && img.externalUrl) {
    return img.externalUrl;
  }
  if (img.file) {
    return fileToDataUrl(img.file);
  }
  return img.previewUrl;
}

function extractImageUrlFromAny(obj: unknown): string | undefined {
  if (!obj) return undefined;
  if (typeof obj === 'string') {
    if (obj.startsWith('data:image/')) return obj;
    // Markdown image: ![...](https://...)
    const mdMatch = obj.match(/!\[[^\]]*\]\((https?:\/\/[^\s)]+|data:image\/[^\s)]+)\)/i);
    if (mdMatch) return mdMatch[1];
    // Direct image URL
    const imgMatch = obj.match(/https?:\/\/[^\s"'<>()]+(?:\.png|\.jpg|\.jpeg|\.webp|image|cdn)[^\s"'<>()]*/i);
    if (imgMatch) return imgMatch[0];
    const anyUrl = obj.match(/https?:\/\/[^\s"'<>()]+/i);
    if (anyUrl) return anyUrl[0];
    return undefined;
  }
  if (typeof obj !== 'object') return undefined;

  const rec = obj as Record<string, unknown>;

  if (typeof rec.b64_json === 'string' && rec.b64_json.length > 30) {
    return rec.b64_json.startsWith('data:image/')
      ? rec.b64_json
      : `data:image/png;base64,${rec.b64_json}`;
  }

  for (const key of ['url', 'image_url', 'output_url', 'file_url']) {
    if (typeof rec[key] === 'string' && (String(rec[key]).startsWith('http') || String(rec[key]).startsWith('data:image/'))) {
      return String(rec[key]);
    }
  }

  if (Array.isArray(rec.data) && rec.data.length > 0) {
    const found = extractImageUrlFromAny(rec.data[0]);
    if (found) return found;
  } else if (rec.data && typeof rec.data === 'object') {
    const found = extractImageUrlFromAny(rec.data);
    if (found) return found;
  }

  if (Array.isArray(rec.images) && rec.images.length > 0) {
    const found = extractImageUrlFromAny(rec.images[0]);
    if (found) return found;
  }

  if (rec.output) {
    const found = extractImageUrlFromAny(rec.output);
    if (found) return found;
  }

  if (Array.isArray(rec.choices) && rec.choices.length > 0) {
    const content = (rec.choices[0] as { message?: { content?: unknown } })?.message?.content;
    if (Array.isArray(content)) {
      for (const part of content) {
        const found = extractImageUrlFromAny(part);
        if (found) return found;
      }
    } else {
      const found = extractImageUrlFromAny(content);
      if (found) return found;
    }
  }

  return undefined;
}

/**
 * Generates a single composite image from 2 reference images + 1 prompt.
 * Automatically tries OpenAI/Meta compatible endpoints:
 *   1. POST /images/edits (JSON with reference_images + image_urls)
 *   2. POST /images/edits (multipart/form-data if local files exist and JSON was rejected)
 *   3. POST /images/generations (JSON with image_urls / reference_images)
 *   4. POST /chat/completions (multimodal chat proxy)
 */
export async function generateCompositeImage(params: {
  ref1: ReferenceImage;
  ref2: ReferenceImage;
  prompt: string;
  model: string;
  ratio: AspectRatio;
  config: MuseApiConfig;
}): Promise<{ outputUrl: string; raw: unknown }> {
  const { ref1, ref2, prompt, model, ratio, config } = params;

  if (config.demoMode) {
    await new Promise((r) => setTimeout(r, 900 + Math.random() * 900));
    // Blend preview in demo mode using ref2 preview so user sees instant visual feedback
    return {
      outputUrl: ref2.previewUrl || ref1.previewUrl,
      raw: { demo: true, model, ratio, prompt, ref1: ref1.name, ref2: ref2.name },
    };
  }

  const [url1, url2] = await Promise.all([resolveImageUrl(ref1), resolveImageUrl(ref2)]);
  const size = RATIO_TO_SIZE[ratio] || '1024x1024';
  const errors: string[] = [];

  // 1. POST /images/edits (JSON)
  try {
    const res = await fetch('/api/meta/images/edits', {
      method: 'POST',
      headers: buildProxyHeaders(config, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        model,
        prompt,
        n: 1,
        size,
        ratio,
        aspect_ratio: ratio,
        image_urls: [url1, url2],
        images: [url1, url2],
        reference_images: [{ image_url: url1 }, { image_url: url2 }],
      }),
    });

    if (res.status === 401 || res.status === 403) {
      throw new Error(await parseError(res));
    }

    if (res.ok) {
      const data = await res.json();
      const outputUrl = extractImageUrlFromAny(data);
      if (outputUrl) return { outputUrl, raw: data };
      errors.push('[images/edits json] Không tìm thấy URL ảnh trong phản hồi');
    } else {
      errors.push(`[images/edits json] ${await parseError(res)}`);
    }
  } catch (err) {
    if (err instanceof Error && /401|403|Unauthorized|Forbidden/i.test(err.message)) {
      throw err;
    }
    errors.push(`[images/edits json] ${err instanceof Error ? err.message : String(err)}`);
  }

  // 2. POST /images/edits (multipart/form-data — standard OpenAI Images Edit API)
  if (ref1.file && ref2.file) {
    try {
      const formData = new FormData();
      formData.append('model', model);
      formData.append('prompt', prompt);
      formData.append('n', '1');
      formData.append('size', size);
      formData.append('image[]', ref1.file, ref1.name);
      formData.append('image[]', ref2.file, ref2.name);

      const res = await fetch('/api/meta/images/edits', {
        method: 'POST',
        headers: buildProxyHeaders(config),
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        const outputUrl = extractImageUrlFromAny(data);
        if (outputUrl) return { outputUrl, raw: data };
        errors.push('[images/edits form] Không tìm thấy URL ảnh trong phản hồi');
      } else {
        errors.push(`[images/edits form] ${await parseError(res)}`);
      }
    } catch (err) {
      errors.push(`[images/edits form] ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 3. POST /images/generations (JSON with reference images)
  try {
    const res = await fetch('/api/meta/images/generations', {
      method: 'POST',
      headers: buildProxyHeaders(config, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        model,
        prompt,
        n: 1,
        size,
        ratio,
        aspect_ratio: ratio,
        image_urls: [url1, url2],
        images: [url1, url2],
        reference_images: [{ image_url: url1 }, { image_url: url2 }],
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const outputUrl = extractImageUrlFromAny(data);
      if (outputUrl) return { outputUrl, raw: data };
      errors.push('[images/generations] Không tìm thấy URL ảnh trong phản hồi');
    } else {
      errors.push(`[images/generations] ${await parseError(res)}`);
    }
  } catch (err) {
    errors.push(`[images/generations] ${err instanceof Error ? err.message : String(err)}`);
  }

  // 4. POST /chat/completions (multimodal relay fallback)
  try {
    const res = await fetch('/api/meta/chat/completions', {
      method: 'POST',
      headers: buildProxyHeaders(config, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: `${prompt}\n\n[aspect_ratio: ${ratio}]`,
              },
              { type: 'image_url', image_url: { url: url1 } },
              { type: 'image_url', image_url: { url: url2 } },
            ],
          },
        ],
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const outputUrl = extractImageUrlFromAny(data);
      if (outputUrl) return { outputUrl, raw: data };
      errors.push('[chat/completions] Không tìm thấy URL ảnh trong phản hồi');
    } else {
      errors.push(`[chat/completions] ${await parseError(res)}`);
    }
  } catch (err) {
    errors.push(`[chat/completions] ${err instanceof Error ? err.message : String(err)}`);
  }

  throw new Error(errors.join(' | '));
}
