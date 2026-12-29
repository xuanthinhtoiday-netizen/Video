import type { UpscaleTarget } from '../types/muse';
import { stripMp4MetadataBuffer } from './mp4MetadataCleaner';

export interface UpscaleResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  width: number;
  height: number;
  label: string;
}

const TARGET_SHORT_SIDE: Record<Exclude<UpscaleTarget, 'off'>, number> = {
  '1080p': 1080,
  '2k': 1440,
  '4k': 2160,
};

const TARGET_BITRATE: Record<Exclude<UpscaleTarget, 'off'>, number> = {
  '1080p': 12_000_000, // 12 Mbps
  '2k': 20_000_000, // 20 Mbps
  '4k': 32_000_000, // 32 Mbps
};

function makeEven(n: number): number {
  const r = Math.round(n);
  return r % 2 === 0 ? r : r + 1;
}

function computeTargetDimensions(
  srcW: number,
  srcH: number,
  target: Exclude<UpscaleTarget, 'off'>
): { width: number; height: number } {
  const desiredShort = TARGET_SHORT_SIDE[target];
  const srcShort = Math.min(srcW, srcH);
  // Don't downscale if source is already >= target
  const scale = srcShort > 0 ? Math.max(1, desiredShort / srcShort) : 1.5;
  return {
    width: makeEven(srcW * scale),
    height: makeEven(srcH * scale),
  };
}

function pickBestMimeType(): { mimeType: string; extension: 'mp4' | 'webm' } {
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];

  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/mp4', extension: 'mp4' };
  }

  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

/**
 * WebGL2 Contrast-Adaptive Sharpening (CAS) + subtle clarity renderer.
 * Produces noticeably sharper edges when upscaling 720p AI video to 1080p/2K/4K.
 */
function createWebGLUpscaler(canvas: HTMLCanvasElement, srcW: number, srcH: number) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;

  const vsSource = `#version 300 es
    in vec2 a_pos;
    out vec2 v_uv;
    void main() {
      v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  // Contrast-Adaptive Sharpening (CAS) + gentle cinematic micro-contrast & vibrance
  const fsSource = `#version 300 es
    precision highp float;
    uniform sampler2D u_tex;
    uniform vec2 u_texelSize;
    uniform float u_sharpness;
    in vec2 v_uv;
    out vec4 outColor;

    void main() {
      vec3 e = texture(u_tex, v_uv).rgb;
      vec3 b = texture(u_tex, v_uv + vec2(0.0, -u_texelSize.y)).rgb;
      vec3 d = texture(u_tex, v_uv + vec2(-u_texelSize.x, 0.0)).rgb;
      vec3 f = texture(u_tex, v_uv + vec2(u_texelSize.x, 0.0)).rgb;
      vec3 h = texture(u_tex, v_uv + vec2(0.0, u_texelSize.y)).rgb;

      vec3 mn = min(min(min(d, e), min(f, b)), h);
      vec3 mx = max(max(max(d, e), max(f, b)), h);

      // Adaptive sharpening weight (CAS-inspired)
      vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.0001)), 0.0, 1.0);
      amp = sqrt(amp);
      vec3 w = amp * (-u_sharpness);
      vec3 sharpened = (e + (b + d + f + h) * w) / (1.0 + 4.0 * w);
      sharpened = clamp(sharpened, 0.0, 1.0);

      // Subtle micro-contrast (+3%) and natural saturation (+4%)
      vec3 contrasted = clamp((sharpened - 0.5) * 1.03 + 0.5, 0.0, 1.0);
      float luma = dot(contrasted, vec3(0.2126, 0.7152, 0.0722));
      vec3 finalCol = clamp(mix(vec3(luma), contrasted, 1.04), 0.0, 1.0);

      outColor = vec4(finalCol, 1.0);
    }
  `;

  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const vs = compile(gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );

  const posLoc = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  gl.useProgram(program);
  const uTexelSize = gl.getUniformLocation(program, 'u_texelSize');
  const uSharpness = gl.getUniformLocation(program, 'u_sharpness');
  gl.uniform2f(uTexelSize, 1.0 / Math.max(1, srcW), 1.0 / Math.max(1, srcH));
  gl.uniform1f(uSharpness, 0.16);

  return {
    draw(video: HTMLVideoElement) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
    dispose() {
      gl.deleteTexture(tex);
      gl.deleteBuffer(posBuf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    },
  };
}

/**
 * Upscales a video Blob in the browser using WebGL2 CAS sharpening + high-bitrate encoding,
 * preserving the original audio track silently in the background.
 */
export async function upscaleVideoBlob(params: {
  sourceBlob: Blob;
  target: Exclude<UpscaleTarget, 'off'>;
  stripMetadata?: boolean;
  onProgress?: (percent: number) => void;
}): Promise<UpscaleResult> {
  const { sourceBlob, target, stripMetadata = true, onProgress } = params;

  const srcUrl = URL.createObjectURL(sourceBlob);
  const video = document.createElement('video');
  video.src = srcUrl;
  video.playsInline = true;
  video.preload = 'auto';
  video.muted = false;
  video.crossOrigin = 'anonymous';

  let audioCtx: AudioContext | null = null;
  let glRenderer: ReturnType<typeof createWebGLUpscaler> = null;
  let rafId = 0;

  try {
    // Wait for video metadata
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Không thể đọc dữ liệu video nguồn để nâng cấp.'));
    });

    const srcW = video.videoWidth || 1280;
    const srcH = video.videoHeight || 720;
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 8;

    const { width, height } = computeTargetDimensions(srcW, srcH, target);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    glRenderer = createWebGLUpscaler(canvas, srcW, srcH);
    const ctx2d = glRenderer ? null : canvas.getContext('2d');
    if (ctx2d) {
      ctx2d.imageSmoothingEnabled = true;
      ctx2d.imageSmoothingQuality = 'high';
    }

    const videoStream = canvas.captureStream(30);
    const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

    // Route original audio silently into MediaRecorder (without playing through speakers)
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        const sourceNode = audioCtx.createMediaElementSource(video);
        const destNode = audioCtx.createMediaStreamDestination();
        sourceNode.connect(destNode);
        destNode.stream.getAudioTracks().forEach((t) => combinedTracks.push(t));
      }
    } catch {
      // Video may have no audio track or AudioContext blocked — continue with video only
    }

    const outputStream = new MediaStream(combinedTracks);
    const { mimeType, extension } = pickBestMimeType();

    const recorder = new MediaRecorder(outputStream, {
      mimeType,
      videoBitsPerSecond: TARGET_BITRATE[target],
      audioBitsPerSecond: 192_000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const stoppedPromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      recorder.onerror = () => reject(new Error('Lỗi khi mã hóa video nâng cấp.'));
    });

    // Seek to start and play
    video.currentTime = 0;
    recorder.start(250);
    await video.play();

    const renderFrame = () => {
      if (video.paused || video.ended) return;
      if (glRenderer) {
        glRenderer.draw(video);
      } else if (ctx2d) {
        ctx2d.filter = 'contrast(1.04) saturate(1.05)';
        ctx2d.drawImage(video, 0, 0, width, height);
      }
      if (onProgress && duration > 0) {
        const pct = Math.min(98, Math.round((video.currentTime / duration) * 100));
        onProgress(pct);
      }
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
    });

    cancelAnimationFrame(rafId);
    // Draw final frame
    if (glRenderer) {
      glRenderer.draw(video);
    } else if (ctx2d) {
      ctx2d.drawImage(video, 0, 0, width, height);
    }

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    outputStream.getTracks().forEach((t) => t.stop());

    let finalBlob = await stoppedPromise;

    if (stripMetadata && extension === 'mp4') {
      const buf = await finalBlob.arrayBuffer();
      finalBlob = stripMp4MetadataBuffer(buf).blob;
    }

    onProgress?.(100);

    const label = target === '4k' ? '4K UHD' : target === '2k' ? '2K QHD' : '1080p FHD';
    return {
      blob: finalBlob,
      mimeType,
      extension,
      width,
      height,
      label: `${label} (${width}×${height})`,
    };
  } finally {
    cancelAnimationFrame(rafId);
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(srcUrl);
    glRenderer?.dispose();
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
  }
}
