import React from 'react';
import {
  Download,
  Loader2,
  AlertCircle,
  Maximize2,
  RefreshCw,
  Trash2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { MuseApiConfig, VideoJob } from '../types/muse';
import { buildVideoContentUrl } from '../services/museApi';

interface BatchGridViewProps {
  jobs: VideoJob[];
  config: MuseApiConfig;
  onOpenStage: (jobId: string) => void;
  onRefreshJob: (jobId: string) => void;
  onDeleteJob: (jobId: string) => void;
}

export const BatchGridView: React.FC<BatchGridViewProps> = ({
  jobs,
  config,
  onOpenStage,
  onRefreshJob,
  onDeleteJob,
}) => {
  if (jobs.length === 0) {
    return (
      <div className="led-card flex min-h-[420px] flex-col items-center justify-center rounded-3xl p-10 text-center">
        <p className="text-sm font-medium text-white">Chưa có luồng video nào</p>
        <p className="mt-1.5 text-xs text-slate-400">
          Chọn chế độ Đa luồng, tải nhiều ảnh lên và nhấn Tạo Video để chạy song song.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {jobs.map((job) => {
        const streamUrl = job.status === 'completed' ? buildVideoContentUrl(job, config) : '';
        const downloadUrl =
          job.status === 'completed' ? buildVideoContentUrl(job, config, { download: true }) : '';
        const thumb = job.referenceThumbnails[0];

        return (
          <div
            key={job.id}
            className="led-card group flex flex-col rounded-3xl overflow-hidden transition-all"
          >
            {/* Media area */}
            <div className="relative aspect-video w-full bg-[#090c14] flex items-center justify-center overflow-hidden">
              {job.status === 'completed' ? (
                <video
                  src={streamUrl}
                  controls
                  loop
                  muted
                  playsInline
                  className="h-full w-full object-contain bg-black"
                />
              ) : job.status === 'failed' ? (
                <div className="flex flex-col items-center justify-center p-5 text-center space-y-2">
                  <AlertCircle className="h-6 w-6 text-rose-400" />
                  <p className="text-xs font-medium text-rose-200">Tạo video lỗi</p>
                  <p className="line-clamp-2 text-[11px] text-slate-400 max-w-[240px]">
                    {job.error || 'Lỗi không xác định'}
                  </p>
                </div>
              ) : (
                <div className="relative h-full w-full flex flex-col items-center justify-center p-4">
                  {thumb && (
                    <img
                      src={thumb}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover opacity-25 blur-[2px]"
                    />
                  )}
                  <div className="relative z-10 flex flex-col items-center space-y-2.5 w-full max-w-[200px]">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-sky-400/50 bg-slate-950/75 shadow-[0_0_24px_rgba(56,189,248,0.45)]">
                      <Loader2 className="h-4.5 w-4.5 animate-spin text-sky-300" />
                    </div>
                    <span className="text-[11px] font-medium text-white drop-shadow">
                      {job.status === 'uploading'
                        ? 'Đang xử lý ảnh...'
                        : job.status === 'queued'
                        ? 'Đang xếp hàng...'
                        : `Đang render ${job.progress ? `${job.progress}%` : '...'}`}
                    </span>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-fuchsia-400 transition-all duration-700"
                        style={{
                          width: `${job.progress ?? (job.status === 'in_progress' ? 55 : 22)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Top-left badge */}
              <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[10px] font-mono text-slate-200">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    job.status === 'completed'
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]'
                      : job.status === 'failed'
                      ? 'bg-rose-400'
                      : 'bg-sky-400 animate-pulse'
                  }`}
                />
                <span>
                  {job.ratio} · {job.duration}s
                </span>
                {job.status === 'completed' && job.metadataStatus === 'cleaning' && (
                  <Loader2 className="h-2.5 w-2.5 animate-spin text-sky-300 ml-0.5" />
                )}
                {job.status === 'completed' && job.metadataStatus === 'cleaned' && (
                  <span
                    title={
                      job.removedMetadataBoxes?.length
                        ? `Đã xóa metadata: ${job.removedMetadataBoxes.join(', ')}`
                        : 'Đã xóa metadata container'
                    }
                    className="inline-flex items-center text-emerald-300 ml-0.5"
                  >
                    <ShieldCheck className="h-3 w-3" />
                  </span>
                )}
                {job.status === 'completed' && job.upscaleStatus === 'upscaling' && (
                  <span className="inline-flex items-center gap-0.5 text-fuchsia-300 ml-0.5">
                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                    {job.upscaleProgress ?? 0}%
                  </span>
                )}
                {job.status === 'completed' && job.upscaleStatus === 'upscaled' && (
                  <span
                    title={job.upscaledResolution || 'Đã nâng cấp chất lượng'}
                    className="inline-flex items-center gap-0.5 text-violet-200 font-semibold ml-0.5"
                  >
                    <Sparkles className="h-2.5 w-2.5 text-fuchsia-300" />
                    {job.upscaledResolution?.split(' ')[0] || 'HD'}
                  </span>
                )}
              </div>

              {/* Top-right quick actions */}
              <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                {(job.status === 'queued' || job.status === 'in_progress') && (
                  <button
                    type="button"
                    onClick={() => onRefreshJob(job.id)}
                    title="Kiểm tra trạng thái"
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 text-slate-200 hover:border-sky-400 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenStage(job.id)}
                  title="Phóng to"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 text-slate-200 hover:border-sky-400 hover:text-white cursor-pointer"
                >
                  <Maximize2 className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteJob(job.id)}
                  title="Xóa"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 text-slate-300 hover:bg-rose-500/80 hover:text-white cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] px-4 py-3">
              <div className="min-w-0 flex-1">
                {job.sourceImageName && (
                  <p className="truncate text-[10px] font-mono text-sky-300/90">
                    {job.sourceImageName}
                  </p>
                )}
                <p className="truncate text-xs text-slate-200" title={job.prompt}>
                  {job.prompt}
                </p>
              </div>

              {job.status === 'completed' && (
                <a
                  href={downloadUrl}
                  download={`muse-${job.id.slice(0, 10)}.mp4`}
                  className="led-cta inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold text-white shrink-0"
                >
                  <Download className="h-3 w-3" />
                  MP4
                </a>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
