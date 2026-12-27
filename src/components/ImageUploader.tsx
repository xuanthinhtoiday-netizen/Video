import React, { useRef, useState } from 'react';
import { Plus, Link2, X, Loader2, Check, AlertCircle, Image as ImageIcon } from 'lucide-react';
import type { GenerationMode, ReferenceImage } from '../types/muse';

interface ImageUploaderProps {
  mode: GenerationMode;
  images: ReferenceImage[];
  onAddFiles: (files: FileList | File[]) => void;
  onAddUrl: (url: string) => void;
  onRemove: (id: string) => void;
  onInsertTag: (tag: string) => void;
  onUpdateCustomPrompt: (id: string, prompt: string) => void;
}

const MAX_IMAGES = 20;

export const ImageUploader: React.FC<ImageUploaderProps> = ({
  mode,
  images,
  onAddFiles,
  onAddUrl,
  onRemove,
  onInsertTag,
  onUpdateCustomPrompt,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlValue, setUrlValue] = useState('');

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlValue.trim();
    if (!trimmed) return;
    onAddUrl(trimmed);
    setUrlValue('');
    setShowUrlInput(false);
  };

  const remaining = Math.max(0, MAX_IMAGES - images.length);

  return (
    <div className="space-y-3">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-300">
            {mode === 'batch' ? 'Danh sách ảnh (Mỗi ảnh = 1 Video)' : 'Khung hình & Ảnh tham chiếu'}
          </span>
          {images.length > 0 && (
            <span className="text-[11px] font-mono text-sky-300">
              {images.length}/{MAX_IMAGES}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowUrlInput((v) => !v)}
          disabled={remaining === 0}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-300/90 hover:text-sky-200 disabled:opacity-30 transition-colors cursor-pointer"
        >
          <Link2 className="h-3 w-3" />
          {showUrlInput ? 'Đóng URL' : 'Từ URL'}
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            onAddFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {showUrlInput && (
        <form onSubmit={handleUrlSubmit} className="flex gap-2">
          <input
            type="url"
            value={urlValue}
            onChange={(e) => setUrlValue(e.target.value)}
            placeholder="https://..."
            className="flex-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-sky-400/70 focus:outline-none"
            required
          />
          <button
            type="submit"
            className="rounded-xl bg-sky-500/25 border border-sky-400/40 px-3.5 py-2 text-xs font-medium text-sky-100 hover:bg-sky-500/40 transition-colors cursor-pointer"
          >
            Thêm
          </button>
        </form>
      )}

      {images.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`group flex items-center gap-3.5 rounded-2xl border border-dashed px-4 py-4 transition-all cursor-pointer ${
            isDragging
              ? 'border-sky-400 bg-sky-400/15 shadow-[0_0_24px_rgba(56,189,248,0.28)]'
              : 'border-white/20 bg-white/[0.04] hover:border-sky-400/60 hover:bg-sky-400/[0.08] hover:shadow-[0_0_22px_rgba(56,189,248,0.18)]'
          }`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-400/10 text-sky-300 group-hover:bg-sky-400/20 group-hover:text-sky-200 transition-colors">
            <ImageIcon className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-white">
              {mode === 'batch'
                ? 'Chọn nhiều ảnh để render song song'
                : 'Thêm ảnh khởi đầu hoặc tham chiếu'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-300/80">
              {mode === 'batch'
                ? 'Kéo thả tối đa 20 ảnh • Mỗi ảnh sẽ tự chạy thành 1 luồng video riêng'
                : 'Kéo thả hoặc chọn ảnh • Gọi trong prompt bằng @Image1'}
            </p>
          </div>
        </div>
      ) : mode === 'batch' ? (
        /* Batch List Mode: each image has its own optional prompt */
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`space-y-2 max-h-[260px] overflow-y-auto pr-1 rounded-2xl transition-all ${
            isDragging ? 'ring-1 ring-sky-400 bg-sky-400/10 p-1' : ''
          }`}
        >
          {images.map((img, idx) => (
            <div
              key={img.id}
              className="flex items-center gap-2.5 rounded-2xl border border-white/12 bg-white/[0.04] p-2 transition-colors hover:border-white/25"
            >
              <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-slate-900">
                <img src={img.previewUrl} alt={img.name} className="h-full w-full object-cover" />
                <span className="absolute top-1 left-1 rounded bg-slate-950/80 px-1 py-0.2 text-[9px] font-mono font-semibold text-sky-300">
                  #{idx + 1}
                </span>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-medium text-slate-200" title={img.name}>
                    {img.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {img.uploadStatus === 'uploading' && (
                      <Loader2 className="h-3 w-3 animate-spin text-sky-300" />
                    )}
                    {img.uploadStatus === 'uploaded' && (
                      <Check className="h-3 w-3 text-emerald-400" />
                    )}
                    {img.uploadStatus === 'error' && (
                      <AlertCircle className="h-3 w-3 text-rose-400" />
                    )}
                    <button
                      type="button"
                      onClick={() => onRemove(img.id)}
                      title="Xóa ảnh"
                      className="rounded-full p-0.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={img.customPrompt || ''}
                  onChange={(e) => onUpdateCustomPrompt(img.id, e.target.value)}
                  placeholder="Prompt riêng cho ảnh này (để trống = dùng prompt chung)"
                  className="w-full rounded-lg border border-white/10 bg-slate-950/50 px-2.5 py-1 text-[11px] text-white placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
                />
              </div>
            </div>
          ))}

          {remaining > 0 && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/20 bg-white/[0.03] py-2 text-xs font-medium text-slate-300 hover:border-sky-400/60 hover:bg-sky-400/10 hover:text-white transition-all cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm ảnh khác ({remaining} slot trống)
            </button>
          )}
        </div>
      ) : (
        /* Single Video Multi-Reference Grid Mode */
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`grid grid-cols-3 gap-2 rounded-2xl p-1 transition-all ${
            isDragging ? 'ring-1 ring-sky-400 bg-sky-400/10' : ''
          }`}
        >
          {images.map((img, idx) => {
            const tag = `@Image${idx + 1}`;
            return (
              <div
                key={img.id}
                className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-white/15 bg-slate-900 shadow-md"
              >
                <img
                  src={img.previewUrl}
                  alt={img.name}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25 opacity-80" />

                <button
                  type="button"
                  onClick={() => onInsertTag(tag)}
                  title={`Chèn ${tag} vào prompt`}
                  className="absolute bottom-1.5 left-1.5 rounded-md bg-slate-950/80 backdrop-blur-md border border-sky-400/50 px-1.5 py-0.5 text-[10px] font-mono font-medium text-sky-200 hover:bg-sky-400 hover:text-slate-950 transition-colors cursor-pointer"
                >
                  {tag}
                </button>

                {img.uploadStatus !== 'idle' && (
                  <div className="absolute bottom-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/75 backdrop-blur-md">
                    {img.uploadStatus === 'uploading' && (
                      <Loader2 className="h-2.5 w-2.5 animate-spin text-sky-300" />
                    )}
                    {img.uploadStatus === 'uploaded' && (
                      <Check className="h-2.5 w-2.5 text-emerald-400" />
                    )}
                    {img.uploadStatus === 'error' && (
                      <AlertCircle className="h-2.5 w-2.5 text-rose-400" />
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onRemove(img.id)}
                  title="Xóa ảnh"
                  className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white opacity-0 group-hover:opacity-100 hover:bg-rose-500 transition-all cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}

          {remaining > 0 && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/20 bg-white/[0.04] text-slate-300 hover:border-sky-400/60 hover:bg-sky-400/10 hover:text-white transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span className="text-[10px] font-medium">Thêm</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
