import React, { useEffect, useState } from 'react';
import {
  Download,
  RefreshCw,
  Loader2,
  AlertCircle,
  Copy,
  Check,
  ArrowRight,
  Code2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { MuseApiConfig, VideoJob } from '../types/muse';
import { buildVideoContentUrl } from '../services/museApi';

interface VideoPreviewProps {
  job: VideoJob | null;
  config: MuseApiConfig;
  onRefreshJob: (jobId: string) => void;
  onContinueFromVideo: (job: VideoJob) => void;
  onRetryPrompt: (job: VideoJob) => void;
  onUseTemplate: (prompt: string) => void;
}

const STARTER_PROMPTS = [
  {
    title: 'Điện ảnh',
    text: 'Starting from @Image1, slow cinematic dolly-in camera movement. Soft volumetric sunlight shifts across the scene, gentle wind moves hair and fabric naturally. Subtle atmospheric room tone.',
  },
  {
    title: 'Sản phẩm',
    text: 'Minimalist luxury commercial featuring @Image1 on matte dark stone. Smooth 360-degree orbital camera pan with sculptural rim lighting and crisp micro-reflections in slow motion.',
  },
  {
    title: 'Hội thoại',
    text: 'Intimate close-up of the character in @Image1 inside a rain-streaked glass cafe at dusk. They look up, smile softly, and say: "Everything begins with a single frame." Gentle rain ambiance.',
  },
];

function formatElapsed(createdAt: number, now: number): string {
  const sec = Math.max(0, Math.floor((now - createdAt) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}:${s.toString().padStart(2, '0')}` : `${s}s`;
}

export const VideoPreview: React.FC<VideoPreviewProps> = ({
  job,
  config,
  onRefreshJob,
  onContinueFromVideo,
  onRetryPrompt,
  onUseTemplate,
}) => {
  const [now, setNow] = useState(Date.now());
  const [copiedId, setCopiedId] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const [preferOriginal, setPreferOriginal] = useState(false);

  const isActive =
    job?.status === 'uploading' || job?.status === 'queued' || job?.status === 'in_progress';

  useEffect(() => {
    setPreferOriginal(false);
  }, [job?.id]);

  useEffect(() => {
    if (!isActive) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isActive]);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore
    }
  };

  if (!job) {
    return (
      <div className="led-card relative flex min-h-[540px] flex-col items-center justify-center rounded-3xl px-8 py-16 text-center overflow-hidden">
        {/* Soft inner LED spotlight */}
        <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-48 w-[420px] rounded-full bg-gradient-to-r from-sky-400/20 via-indigo-400/25 to-fuchsia-400/20 blur-3xl" />

        <div className="relative z-10 flex flex-col items-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-400/10 px-3.5 py-1 text-[11px] font-medium uppercase tracking-[0.2em] text-sky-200 shadow-[0_0_20px_rgba(56,189,248,0.2)]">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,1)]" />
            Meta Muse Video 2.0
          </span>

          <h2 className="font-serif-display mt-5 text-4xl sm:text-5xl font-normal tracking-tight text-white drop-shadow-[0_0_30px_rgba(129,140,248,0.3)]">
            Biến hình ảnh thành{' '}
            <span className="italic bg-gradient-to-r from-sky-300 via-indigo-200 to-fuchsia-300 bg-clip-text text-transparent">
              điện ảnh.
            </span>
          </h2>

          <p className="mt-4 max-w-md text-[13px] leading-relaxed text-slate-300">
            720p · Âm thanh đồng bộ nguyên bản · 4 đến 30 giây · Tối đa 20 ảnh tham chiếu
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-2.5">
            {STARTER_PROMPTS.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => onUseTemplate(item.text)}
                className="rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-slate-100 hover:border-sky-400/60 hover:bg-sky-400/15 hover:text-white hover:shadow-[0_0_20px_rgba(56,189,248,0.3)] transition-all cursor-pointer"
              >
                Thử mẫu: {item.title}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const effectiveJob =
    preferOriginal && job.upscaledBlobUrl ? { ...job, upscaledBlobUrl: undefined } : job;
  const streamUrl = job.status === 'completed' ? buildVideoContentUrl(effectiveJob, config) : '';
  const downloadUrl =
    job.status === 'completed'
      ? buildVideoContentUrl(effectiveJob, config, { download: true })
      : '';

  return (
    <div className="led-card flex flex-col rounded-3xl overflow-hidden">
      {/* Top Meta Bar */}
      <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-white/[0.1]">
        <div className="flex items-center gap-3 min-w-0">
          <StatusDot status={job.status} />
          <span className="truncate font-mono text-[11px] text-slate-400" title={job.id}>
            {job.id}
          </span>
          <button
            type="button"
            onClick={() => copyText(job.id)}
            className="text-slate-400 hover:text-white transition-colors cursor-pointer"
            title="Sao chép ID"
          >
            {copiedId ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          </button>
          {job.isDemo && (
            <span className="rounded-full border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-[10px] tracking-wider text-amber-200">
              DEMO
            </span>
          )}
          {job.status === 'completed' && job.metadataStatus === 'cleaning' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-400/15 px-2 py-0.5 text-[10px] font-medium text-sky-200">
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
              Đang xóa metadata...
            </span>
          )}
          {job.status === 'completed' && job.metadataStatus === 'cleaned' && (
            <span
              title={
                job.removedMetadataBoxes?.length
                  ? `Đã xóa box metadata: ${job.removedMetadataBoxes.join(', ')}`
                  : 'File MP4 đã sạch metadata container'
              }
              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-medium text-emerald-200"
            >
              <ShieldCheck className="h-3 w-3" />
              Đã xóa metadata
            </span>
          )}
          {job.status === 'completed' && job.upscaleStatus === 'upscaling' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/15 px-2 py-0.5 text-[10px] font-medium text-fuchsia-200">
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
              Nâng cấp {job.upscaleProgress ?? 0}%
            </span>
          )}
          {job.status === 'completed' && job.upscaleStatus === 'upscaled' && job.upscaledResolution && (
            <button
              type="button"
              onClick={() => setPreferOriginal((v) => !v)}
              title="Click để so sánh giữa bản gốc 720p và bản đã nâng cấp"
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-mono font-semibold transition-all cursor-pointer ${
                preferOriginal
                  ? 'border-white/20 bg-white/10 text-slate-200'
                  : 'border-violet-400/45 bg-violet-500/20 text-violet-100 shadow-[0_0_12px_rgba(139,92,246,0.35)]'
              }`}
            >
              <Sparkles className="h-2.5 w-2.5 text-fuchsia-300" />
              {preferOriginal ? 'Đang xem bản gốc 720p' : job.upscaledResolution}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-300">
          <span>{job.ratio}</span>
          <span className="text-slate-600">·</span>
          <span>{job.duration}s</span>
          <button
            type="button"
            onClick={() => setShowRaw((v) => !v)}
            className={`ml-1 rounded-full p-1.5 transition-colors cursor-pointer ${
              showRaw
                ? 'bg-sky-400/20 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.35)]'
                : 'text-slate-400 hover:text-white'
            }`}
            title="Xem JSON"
          >
            <Code2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Cinema Frame */}
      <div className="relative flex min-h-[420px] items-center justify-center bg-[#090c14]/90 p-4 sm:p-6">
        {job.status === 'completed' ? (
          <video
            key={streamUrl}
            src={streamUrl}
            controls
            autoPlay
            loop
            playsInline
            className="max-h-[540px] w-full rounded-2xl bg-black object-contain ring-1 ring-sky-400/25 shadow-[0_0_40px_rgba(56,189,248,0.18)]"
          />
        ) : job.status === 'failed' ? (
          <div className="max-w-sm text-center space-y-4 py-10">
            <AlertCircle className="mx-auto h-7 w-7 text-rose-400 drop-shadow-[0_0_12px_rgba(251,113,133,0.6)]" />
            <div className="space-y-1.5">
              <h4 className="text-sm font-medium text-white">Không thể hoàn thành video</h4>
              <p className="text-xs text-slate-300 break-words leading-relaxed">
                {job.error || 'Meta API trả về lỗi khi xử lý tác vụ này.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRetryPrompt(job)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.08] px-4 py-2 text-xs font-medium text-white hover:border-sky-400/50 hover:bg-sky-400/15 transition-all cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              Thử lại prompt này
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center max-w-xs space-y-5 py-12">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-sky-400/40 bg-sky-400/15 shadow-[0_0_30px_rgba(56,189,248,0.45)]">
              <Loader2 className="h-6 w-6 animate-spin text-sky-300" />
            </div>

            <div className="space-y-1">
              <h4 className="text-sm font-medium text-white">
                {job.status === 'uploading'
                  ? 'Đang tải ảnh tham chiếu...'
                  : job.status === 'queued'
                  ? 'Đang trong hàng đợi...'
                  : 'Đang render video & âm thanh...'}
              </h4>
              <p className="text-xs text-slate-400">
                Thường mất 1 – 4 phút · Tự động cập nhật
              </p>
            </div>

            {/* Glowing LED progress bar */}
            <div className="w-full space-y-2">
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-fuchsia-400 shadow-[0_0_16px_rgba(56,189,248,0.9)] transition-all duration-700"
                  style={{ width: `${job.progress ?? (job.status === 'in_progress' ? 55 : 18)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-300">
                <span>{formatElapsed(job.createdAt, now)}</span>
                <span>{job.progress ? `${job.progress}%` : job.status}</span>
              </div>
            </div>

            {job.status !== 'uploading' && (
              <button
                type="button"
                onClick={() => onRefreshJob(job.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-4 py-1.5 text-[11px] text-slate-200 hover:border-sky-400/50 hover:text-white transition-all cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Làm mới
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom Caption & Actions */}
      <div className="border-t border-white/[0.1] px-6 py-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-[13px] text-slate-200 leading-relaxed line-clamp-3 flex-1">
            {job.prompt}
          </p>

          {job.status === 'completed' && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onContinueFromVideo(job)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.07] px-4 py-2 text-xs font-medium text-white hover:border-sky-400/60 hover:bg-sky-400/15 transition-all cursor-pointer"
                title="Tạo cảnh nối tiếp từ khung hình cuối (previous_video)"
              >
                Nối tiếp
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <a
                href={downloadUrl}
                download={`muse-${job.id.slice(0, 12)}.mp4`}
                className="led-cta inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white transition-all"
              >
                <Download className="h-3.5 w-3.5" />
                Tải MP4
              </a>
            </div>
          )}
        </div>

        {/* Used thumbnails strip */}
        {job.referenceThumbnails.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto">
            {job.referenceThumbnails.map((src, i) => (
              <div
                key={i}
                className="relative h-9 w-12 shrink-0 overflow-hidden rounded-lg border border-white/15"
              >
                <img src={src} alt={`@Image${i + 1}`} className="h-full w-full object-cover" />
              </div>
            ))}
          </div>
        )}

        {/* Raw JSON */}
        {showRaw && (
          <pre className="max-h-52 overflow-auto rounded-2xl border border-white/12 bg-slate-950/80 p-4 text-[11px] font-mono text-sky-100/90">
            {JSON.stringify(job.rawResponse ?? job, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
};

const StatusDot: React.FC<{ status: VideoJob['status'] }> = ({ status }) => {
  const map: Record<VideoJob['status'], { label: string; dot: string }> = {
    uploading: {
      label: 'Đang tải ảnh',
      dot: 'bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.95)] animate-pulse',
    },
    queued: {
      label: 'Hàng đợi',
      dot: 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.95)] animate-pulse',
    },
    in_progress: {
      label: 'Đang render',
      dot: 'bg-indigo-400 shadow-[0_0_12px_rgba(129,140,248,0.95)] animate-pulse',
    },
    completed: {
      label: 'Hoàn tất',
      dot: 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)]',
    },
    failed: {
      label: 'Lỗi',
      dot: 'bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.95)]',
    },
  };
  const item = map[status];
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium text-white shrink-0">
      <span className={`h-2 w-2 rounded-full ${item.dot}`} />
      {item.label}
    </span>
  );
};
