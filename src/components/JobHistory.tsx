import React from 'react';
import { Trash2, Loader2, RefreshCw } from 'lucide-react';
import type { VideoJob } from '../types/muse';

interface JobHistoryProps {
  jobs: VideoJob[];
  selectedJobId: string | null;
  syncing: boolean;
  canSync: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onSyncRemote: () => void;
}

export const JobHistory: React.FC<JobHistoryProps> = ({
  jobs,
  selectedJobId,
  syncing,
  canSync,
  onSelect,
  onDelete,
  onSyncRemote,
}) => {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-300">
          Gần đây {jobs.length > 0 ? `(${jobs.length})` : ''}
        </span>

        {canSync && (
          <button
            type="button"
            onClick={onSyncRemote}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-300 hover:text-sky-200 disabled:opacity-40 transition-colors cursor-pointer"
          >
            {syncing ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <RefreshCw className="h-3 w-3" />
            )}
            Đồng bộ Meta
          </button>
        )}
      </div>

      {jobs.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-6 text-center text-xs text-slate-400">
          Các video bạn tạo sẽ xuất hiện tại đây.
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-1.5">
          {jobs.map((job) => {
            const selected = job.id === selectedJobId;
            const dotClass =
              job.status === 'completed'
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]'
                : job.status === 'failed'
                ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.95)]'
                : 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.95)] animate-pulse';

            return (
              <div
                key={job.id}
                onClick={() => onSelect(job.id)}
                className={`group relative w-56 shrink-0 rounded-2xl border p-3.5 cursor-pointer transition-all ${
                  selected
                    ? 'border-sky-400/60 bg-sky-400/12 shadow-[0_0_22px_rgba(56,189,248,0.22)]'
                    : 'border-white/12 bg-white/[0.045] hover:border-white/25 hover:bg-white/[0.08]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                    <span className="font-mono text-[10px] text-slate-300">
                      {job.ratio} · {job.duration}s
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(job.id);
                    }}
                    title="Xóa"
                    className="rounded-md p-1 text-slate-400 opacity-0 group-hover:opacity-100 hover:text-rose-300 transition-all cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>

                <p className="line-clamp-2 text-xs leading-relaxed text-slate-100">
                  {job.prompt}
                </p>

                <p className="mt-2 font-mono text-[10px] text-slate-400">
                  {new Date(job.createdAt).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  {job.isDemo ? ' · DEMO' : ''}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
