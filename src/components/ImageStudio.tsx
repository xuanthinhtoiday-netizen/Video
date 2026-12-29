import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Download,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Maximize2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  ASPECT_RATIO_OPTIONS,
  type AspectRatio,
  type ImageJob,
  type ImagePairingMode,
  type MuseApiConfig,
  type ReferenceImage,
} from '../types/muse';
import { generateCompositeImage } from '../services/museImageApi';

interface ImageStudioProps {
  config: MuseApiConfig;
  jobs: ImageJob[];
  onChangeJobs: React.Dispatch<React.SetStateAction<ImageJob[]>>;
  onUpdateImageModel: (model: string) => void;
  onOpenSettings: () => void;
  onSendImageToVideo: (imageUrl: string, name: string) => void;
}

const IMAGE_PROMPT_TEMPLATES = [
  {
    label: 'Thử trang phục',
    prompt:
      'The person from @Image1 wearing the outfit from @Image2. Natural studio lighting, realistic fabric drape and shadows, high-fashion editorial photography, sharp details.',
  },
  {
    label: 'Ghép sản phẩm',
    prompt:
      'Place the subject/product from @Image2 naturally into the scene with @Image1. Match lighting, reflections, perspective, and color grading seamlessly. Commercial photography.',
  },
  {
    label: 'Đổi bối cảnh',
    prompt:
      'Keep the exact identity and pose of @Image1, placed naturally inside the environment and lighting atmosphere of @Image2. Ultra-realistic cinematic composition.',
  },
];

interface RefSlotProps {
  tag: '@Image1' | '@Image2';
  title: string;
  subtitle: string;
  images: ReferenceImage[];
  onAddFiles: (files: FileList | File[]) => void;
  onAddUrl: (url: string) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

const ReferenceSlot: React.FC<RefSlotProps> = ({
  tag,
  title,
  subtitle,
  images,
  onAddFiles,
  onAddUrl,
  onRemove,
  onClear,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [showUrl, setShowUrl] = useState(false);
  const [urlVal, setUrlVal] = useState('');

  const submitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlVal.trim();
    if (!trimmed) return;
    onAddUrl(trimmed);
    setUrlVal('');
    setShowUrl(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="rounded-md border border-sky-400/45 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
            {tag}
          </span>
          <span className="truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-200">
            {title}
          </span>
          {images.length > 0 && (
            <span className="font-mono text-[11px] text-sky-300">({images.length})</span>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowUrl((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-sky-300/90 hover:text-sky-200 cursor-pointer"
          >
            <Link2 className="h-3 w-3" />
            URL
          </button>
          {images.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
            >
              Xóa hết
            </button>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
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

      {showUrl && (
        <form onSubmit={submitUrl} className="flex gap-1.5">
          <input
            type="url"
            value={urlVal}
            onChange={(e) => setUrlVal(e.target.value)}
            placeholder="https://..."
            className="flex-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-white placeholder:text-slate-400 focus:border-sky-400/70 focus:outline-none"
            required
          />
          <button
            type="submit"
            className="rounded-xl border border-sky-400/40 bg-sky-500/25 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-500/40 cursor-pointer"
          >
            Thêm
          </button>
        </form>
      )}

      {images.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) onAddFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`flex items-center gap-3 rounded-2xl border border-dashed px-3.5 py-3 transition-all cursor-pointer ${
            dragging
              ? 'border-sky-400 bg-sky-400/15'
              : 'border-white/20 bg-white/[0.04] hover:border-sky-400/60 hover:bg-sky-400/[0.08]'
          }`}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-400/10 text-sky-300">
            <ImageIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-white">Chọn 1 hoặc nhiều ảnh {tag}</p>
            <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) onAddFiles(e.dataTransfer.files);
          }}
          className={`grid grid-cols-4 gap-1.5 rounded-2xl p-1 transition-all ${
            dragging ? 'ring-1 ring-sky-400 bg-sky-400/10' : ''
          }`}
        >
          {images.map((img, i) => (
            <div
              key={img.id}
              className="group relative aspect-square overflow-hidden rounded-xl border border-white/15 bg-slate-900"
            >
              <img src={img.previewUrl} alt={img.name} className="h-full w-full object-cover" />
              <span className="absolute bottom-1 left-1 rounded bg-slate-950/80 px-1 text-[9px] font-mono text-sky-200">
                #{i + 1}
              </span>
              <button
                type="button"
                onClick={() => onRemove(img.id)}
                className="absolute top-1 right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-black/75 text-white opacity-0 group-hover:opacity-100 hover:bg-rose-500 transition-all cursor-pointer"
                title="Xóa"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex aspect-square flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-white/20 bg-white/[0.04] text-slate-300 hover:border-sky-400/60 hover:bg-sky-400/10 hover:text-white transition-all cursor-pointer"
            title="Thêm ảnh"
          >
            <Plus className="h-4 w-4" />
            <span className="text-[9px]">Thêm</span>
          </button>
        </div>
      )}
    </div>
  );
};

export const ImageStudio: React.FC<ImageStudioProps> = ({
  config,
  jobs,
  onChangeJobs,
  onUpdateImageModel,
  onOpenSettings,
  onSendImageToVideo,
}) => {
  const [group1, setGroup1] = useState<ReferenceImage[]>([]);
  const [group2, setGroup2] = useState<ReferenceImage[]>([]);
  const [pairingMode, setPairingMode] = useState<ImagePairingMode>('cross');
  const [prompt, setPrompt] = useState('');
  const [ratio, setRatio] = useState<AspectRatio>('1:1');
  const [concurrency, setConcurrency] = useState<number>(3);
  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lightboxJob, setLightboxJob] = useState<ImageJob | null>(null);

  const promptRef = useRef<HTMLTextAreaElement>(null);

  const addFilesTo = (
    setter: React.Dispatch<React.SetStateAction<ReferenceImage[]>>,
    fileList: FileList | File[]
  ) => {
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) return;
    setter((prev) => [
      ...prev,
      ...incoming.slice(0, Math.max(0, 30 - prev.length)).map((file) => ({
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        source: 'file' as const,
        name: file.name,
        previewUrl: URL.createObjectURL(file),
        file,
        uploadStatus: 'idle' as const,
      })),
    ]);
  };

  const addUrlTo = (
    setter: React.Dispatch<React.SetStateAction<ReferenceImage[]>>,
    url: string
  ) => {
    let name = 'URL Image';
    try {
      const u = new URL(url);
      name = u.pathname.split('/').pop() || u.hostname;
    } catch {
      // default
    }
    setter((prev) => [
      ...prev,
      {
        id: `url_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        source: 'url',
        name,
        previewUrl: url,
        externalUrl: url,
        uploadStatus: 'uploaded',
      },
    ]);
  };

  const removeFrom = (
    setter: React.Dispatch<React.SetStateAction<ReferenceImage[]>>,
    id: string
  ) => {
    setter((prev) => {
      const found = prev.find((i) => i.id === id);
      if (found?.previewUrl.startsWith('blob:')) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const clearGroup = (setter: React.Dispatch<React.SetStateAction<ReferenceImage[]>>) => {
    setter((prev) => {
      prev.forEach((i) => {
        if (i.previewUrl.startsWith('blob:')) URL.revokeObjectURL(i.previewUrl);
      });
      return [];
    });
  };

  const handleSwapGroups = () => {
    setGroup1(group2);
    setGroup2(group1);
  };

  const insertTag = (tag: string) => {
    const el = promptRef.current;
    if (!el) {
      setPrompt((p) => (p ? `${p} ${tag} ` : `${tag} `));
      return;
    }
    const start = el.selectionStart ?? prompt.length;
    const end = el.selectionEnd ?? prompt.length;
    const before = prompt.slice(0, start);
    const after = prompt.slice(end);
    const sb = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
    const sa = after.length > 0 && !/^\s/.test(after) ? ' ' : ' ';
    setPrompt(`${before}${sb}${tag}${sa}${after}`);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + sb.length + tag.length + sa.length;
      el.setSelectionRange(pos, pos);
    });
  };

  // Compute flexible pairs
  const pairs = useMemo(() => {
    const list: Array<{ ref1: ReferenceImage; ref2: ReferenceImage }> = [];
    if (group1.length === 0 || group2.length === 0) return list;
    if (pairingMode === 'cross') {
      for (const r1 of group1) {
        for (const r2 of group2) {
          list.push({ ref1: r1, ref2: r2 });
        }
      }
    } else {
      const len = Math.min(group1.length, group2.length);
      for (let i = 0; i < len; i++) {
        list.push({ ref1: group1[i], ref2: group2[i] });
      }
    }
    return list;
  }, [group1, group2, pairingMode]);

  const imageModelChoices = useMemo(() => {
    const base = [
      ...(config.availableModels || []).filter((m) => !m.toLowerCase().includes('video')),
      config.imageModel,
      'muse-image',
      'muse-image-2.0',
    ].filter(Boolean);
    return Array.from(new Set(base));
  }, [config.availableModels, config.imageModel]);

  const runPairJob = async (
    jobId: string,
    ref1: ReferenceImage,
    ref2: ReferenceImage,
    jobPrompt: string,
    jobModel: string,
    jobRatio: AspectRatio
  ) => {
    onChangeJobs((prev) =>
      prev.map((j) => (j.id === jobId ? { ...j, status: 'in_progress', updatedAt: Date.now() } : j))
    );

    try {
      const res = await generateCompositeImage({
        ref1,
        ref2,
        prompt: jobPrompt,
        model: jobModel,
        ratio: jobRatio,
        config,
      });

      onChangeJobs((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? {
                ...j,
                status: 'completed',
                outputUrl: res.outputUrl,
                rawResponse: res.raw,
                error: undefined,
                updatedAt: Date.now(),
              }
            : j
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onChangeJobs((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? {
                ...j,
                status: 'failed',
                error: msg,
                updatedAt: Date.now(),
              }
            : j
        )
      );
    }
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorBanner(null);

    if (!config.demoMode && !config.apiKey.trim()) {
      onOpenSettings();
      setErrorBanner('Vui lòng nhập API Key (hoặc bật Chế độ Demo) để bắt đầu.');
      return;
    }

    if (group1.length === 0 || group2.length === 0) {
      setErrorBanner('Vui lòng tải ít nhất 1 ảnh vào @Image1 và ít nhất 1 ảnh vào @Image2.');
      return;
    }

    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      setErrorBanner('Vui lòng nhập prompt mô tả cách kết hợp @Image1 và @Image2.');
      promptRef.current?.focus();
      return;
    }

    setSubmitting(true);
    const activePairs = [...pairs];
    const now = Date.now();
    const activeModel = config.imageModel || 'muse-image';

    const placeholders: ImageJob[] = activePairs.map((pair, idx) => ({
      id: `imgjob_${now}_${idx}`,
      prompt: trimmedPrompt,
      model: activeModel,
      ratio,
      status: 'queued',
      createdAt: now + idx,
      updatedAt: now + idx,
      ref1Thumb: pair.ref1.previewUrl,
      ref1Name: pair.ref1.name,
      ref2Thumb: pair.ref2.previewUrl,
      ref2Name: pair.ref2.name,
      isDemo: config.demoMode,
    }));

    onChangeJobs((prev) => [...placeholders, ...prev]);

    const maxWorkers = Math.min(concurrency, activePairs.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < activePairs.length) {
        const idx = cursor++;
        const pair = activePairs[idx];
        const jobId = placeholders[idx].id;
        await runPairJob(jobId, pair.ref1, pair.ref2, trimmedPrompt, activeModel, ratio);
      }
    };

    try {
      await Promise.all(Array.from({ length: maxWorkers }, () => worker()));
    } finally {
      setSubmitting(false);
    }
  };

  const activeCount = jobs.filter((j) => j.status === 'queued' || j.status === 'in_progress').length;
  const completedCount = jobs.filter((j) => j.status === 'completed').length;

  return (
    <div className="space-y-6">
      {errorBanner && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-xs text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.2)]">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="rounded-full p-1 text-rose-200 hover:bg-rose-500/25 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-7 items-start">
        {/* Left Composer Rail */}
        <form
          onSubmit={handleGenerate}
          className="led-card w-full lg:w-[440px] shrink-0 rounded-3xl p-6 space-y-5"
        >
          {/* Slot 1 */}
          <ReferenceSlot
            tag="@Image1"
            title="Ảnh tham chiếu 1"
            subtitle="VD: Nhân vật, người mẫu hoặc ảnh gốc"
            images={group1}
            onAddFiles={(f) => addFilesTo(setGroup1, f)}
            onAddUrl={(u) => addUrlTo(setGroup1, u)}
            onRemove={(id) => removeFrom(setGroup1, id)}
            onClear={() => clearGroup(setGroup1)}
          />

          {/* Flexible Pairing Control */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPairingMode('cross')}
                className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                  pairingMode === 'cross'
                    ? 'bg-white text-slate-950 shadow-[0_0_12px_rgba(56,189,248,0.5)]'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Ghép mỗi Ảnh 1 với từng Ảnh 2 (1 × N hoặc N × M)"
              >
                Nhân chéo ({group1.length}×{group2.length})
              </button>
              <button
                type="button"
                onClick={() => setPairingMode('zip')}
                className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                  pairingMode === 'zip'
                    ? 'bg-white text-slate-950 shadow-[0_0_12px_rgba(56,189,248,0.5)]'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Ghép 1-1 theo thứ tự (#1 với #1, #2 với #2)"
              >
                Ghép 1-1
              </button>
            </div>

            <button
              type="button"
              onClick={handleSwapGroups}
              className="inline-flex items-center gap-1 rounded-xl border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] text-sky-200 hover:border-sky-400/50 hover:bg-sky-400/15 transition-all cursor-pointer"
              title="Đảo vị trí @Image1 và @Image2"
            >
              <ArrowLeftRight className="h-3 w-3" />
              Đảo
            </button>
          </div>

          {/* Slot 2 */}
          <ReferenceSlot
            tag="@Image2"
            title="Ảnh tham chiếu 2"
            subtitle="VD: Nhiều trang phục, sản phẩm hoặc bối cảnh"
            images={group2}
            onAddFiles={(f) => addFilesTo(setGroup2, f)}
            onAddUrl={(u) => addUrlTo(setGroup2, u)}
            onRemove={(id) => removeFrom(setGroup2, id)}
            onClear={() => clearGroup(setGroup2)}
          />

          <div className="h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />

          {/* Prompt */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="img-prompt-input"
                className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-300"
              >
                Prompt kết hợp
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => insertTag('@Image1')}
                  className="rounded-md border border-sky-400/35 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-mono text-sky-200 hover:bg-sky-400 hover:text-slate-950 transition-colors cursor-pointer"
                >
                  +@Image1
                </button>
                <button
                  type="button"
                  onClick={() => insertTag('@Image2')}
                  className="rounded-md border border-fuchsia-400/35 bg-fuchsia-500/15 px-1.5 py-0.5 text-[10px] font-mono text-fuchsia-200 hover:bg-fuchsia-400 hover:text-slate-950 transition-colors cursor-pointer"
                >
                  +@Image2
                </button>
              </div>
            </div>

            <textarea
              id="img-prompt-input"
              ref={promptRef}
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  handleGenerate();
                }
              }}
              placeholder="VD: Người mẫu trong @Image1 mặc bộ trang phục từ @Image2, ánh sáng studio chuyên nghiệp..."
              className="w-full resize-none rounded-2xl border border-white/15 bg-white/[0.05] px-4 py-3 text-[13px] leading-relaxed text-white placeholder:text-slate-400 focus:border-sky-400/70 focus:bg-white/[0.08] focus:shadow-[0_0_24px_rgba(56,189,248,0.2)] focus:outline-none transition-all"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              {IMAGE_PROMPT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => setPrompt(tpl.prompt)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300 hover:border-sky-400/50 hover:bg-sky-400/15 hover:text-white transition-all cursor-pointer"
                >
                  <Wand2 className="h-2.5 w-2.5 text-sky-300" />
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Image Model + Concurrency */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                Model tạo ảnh
              </span>
              <select
                value={config.imageModel}
                onChange={(e) => onUpdateImageModel(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#161b29] px-3 py-2 text-xs font-mono text-white focus:border-sky-400/70 focus:outline-none"
              >
                {imageModelChoices.map((m) => (
                  <option key={m} value={m} className="bg-[#111522] text-white">
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                Luồng song song
              </span>
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/12 bg-white/[0.04] p-1">
                {[
                  { label: '2', value: 2 },
                  { label: '3', value: 3 },
                  { label: '5', value: 5 },
                  { label: 'All', value: 30 },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setConcurrency(opt.value)}
                    className={`rounded-lg py-1 text-[10px] font-mono font-semibold transition-all cursor-pointer ${
                      concurrency === opt.value
                        ? 'bg-sky-400/25 border border-sky-400/60 text-sky-100'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Aspect Ratio */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-300">
              Tỉ lệ ảnh
            </span>
            <div className="grid grid-cols-6 gap-1.5">
              {ASPECT_RATIO_OPTIONS.map((opt) => {
                const active = ratio === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRatio(opt.value)}
                    className={`rounded-xl py-1.5 text-[11px] font-mono font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-white text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.6)] ring-1 ring-sky-300'
                        : 'border border-white/12 bg-white/[0.04] text-slate-300 hover:border-sky-400/40 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Generate CTA */}
          <button
            type="submit"
            disabled={submitting}
            className="led-cta group w-full inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-[13.5px] font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tạo {pairs.length} ảnh song song...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>
                  {pairs.length > 0
                    ? `Tạo ${pairs.length} Ảnh (${group1.length}×${group2.length})`
                    : 'Tạo Ảnh từ 2 ảnh tham chiếu'}
                </span>
                <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </>
            )}
          </button>
        </form>

        {/* Right Output Gallery */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {jobs.length === 0 ? (
            <div className="led-card relative flex min-h-[560px] flex-col items-center justify-center rounded-3xl px-8 py-16 text-center overflow-hidden">
              <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-48 w-[420px] rounded-full bg-gradient-to-r from-sky-400/20 via-indigo-400/25 to-fuchsia-400/20 blur-3xl" />

              <div className="relative z-10 flex flex-col items-center">
                <span className="inline-flex items-center gap-2 rounded-full border border-fuchsia-400/35 bg-fuchsia-400/10 px-3.5 py-1 text-[11px] font-medium uppercase tracking-[0.2em] text-fuchsia-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-300 shadow-[0_0_8px_rgba(232,121,249,1)]" />
                  Flexible Dual-Reference Studio
                </span>

                <h2 className="font-serif-display mt-5 text-4xl sm:text-5xl font-normal tracking-tight text-white">
                  Ghép 2 ảnh tham chiếu{' '}
                  <span className="italic bg-gradient-to-r from-sky-300 via-indigo-200 to-fuchsia-300 bg-clip-text text-transparent">
                    linh hoạt.
                  </span>
                </h2>

                <p className="mt-4 max-w-md text-[13px] leading-relaxed text-slate-300">
                  Tải 1 ảnh vào <span className="font-mono text-sky-300">@Image1</span> và nhiều ảnh vào{' '}
                  <span className="font-mono text-fuchsia-300">@Image2</span> (hoặc ngược lại) — hệ thống tự ghép từng cặp và render song song.
                </p>

                <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
                  {IMAGE_PROMPT_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => {
                        setPrompt(tpl.prompt);
                        promptRef.current?.focus();
                      }}
                      className="rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-slate-100 hover:border-sky-400/60 hover:bg-sky-400/15 transition-all cursor-pointer"
                    >
                      Mẫu: {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold uppercase tracking-[0.1em] text-slate-300">
                    Kết quả ({completedCount}/{jobs.length})
                  </span>
                  {activeCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-sky-300">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      {activeCount} đang tạo
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onChangeJobs([])}
                  className="text-xs text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                >
                  Xóa danh sách
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className="led-card group flex flex-col rounded-3xl overflow-hidden"
                  >
                    {/* Preview canvas */}
                    <div className="relative aspect-square w-full bg-[#090c14] flex items-center justify-center overflow-hidden">
                      {job.status === 'completed' && job.outputUrl ? (
                        <img
                          src={job.outputUrl}
                          alt={job.prompt}
                          onClick={() => setLightboxJob(job)}
                          className="h-full w-full object-contain bg-black cursor-zoom-in transition-transform duration-500 group-hover:scale-[1.02]"
                        />
                      ) : job.status === 'failed' ? (
                        <div className="flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                          <AlertCircle className="h-6 w-6 text-rose-400" />
                          <p className="text-xs font-medium text-rose-200">Tạo ảnh thất bại</p>
                          <p className="line-clamp-3 text-[11px] text-slate-400 max-w-[240px]">
                            {job.error || 'Lỗi không xác định'}
                          </p>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center space-y-3 p-6 text-center">
                          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-sky-400/50 bg-sky-400/15 shadow-[0_0_24px_rgba(56,189,248,0.45)]">
                            <Loader2 className="h-5 w-5 animate-spin text-sky-300" />
                          </div>
                          <p className="text-xs font-medium text-white">
                            {job.status === 'queued' ? 'Đang xếp hàng...' : 'Đang ghép ảnh...'}
                          </p>
                        </div>
                      )}

                      {/* Top-left source pair thumbnails */}
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1 rounded-full bg-slate-950/80 backdrop-blur-md border border-white/15 p-1 pr-2.5">
                        <img
                          src={job.ref1Thumb}
                          alt={job.ref1Name}
                          className="h-6 w-6 rounded-full object-cover ring-1 ring-sky-400/60"
                        />
                        <span className="text-[10px] text-slate-400">+</span>
                        <img
                          src={job.ref2Thumb}
                          alt={job.ref2Name}
                          className="h-6 w-6 rounded-full object-cover ring-1 ring-fuchsia-400/60"
                        />
                        <span className="ml-1 font-mono text-[10px] text-slate-300">{job.ratio}</span>
                      </div>

                      {/* Top-right actions */}
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                        {job.status === 'completed' && job.outputUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxJob(job)}
                            title="Phóng to"
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 text-slate-200 hover:border-sky-400 hover:text-white cursor-pointer"
                          >
                            <Maximize2 className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onChangeJobs((prev) => prev.filter((j) => j.id !== job.id))
                          }
                          title="Xóa"
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 text-slate-300 hover:bg-rose-500/80 hover:text-white cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Footer actions */}
                    <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[10px] font-mono text-sky-300/90">
                          {job.ref1Name} + {job.ref2Name}
                        </p>
                        <p className="truncate text-xs text-slate-200" title={job.prompt}>
                          {job.prompt}
                        </p>
                      </div>

                      {job.status === 'completed' && job.outputUrl && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onSendImageToVideo(job.outputUrl!, `composite-${job.id.slice(-6)}.png`)
                            }
                            title="Gửi ảnh này sang Video Studio để tạo video"
                            className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/[0.07] px-2.5 py-1.5 text-[11px] font-medium text-white hover:border-sky-400/60 hover:bg-sky-400/15 transition-all cursor-pointer"
                          >
                            <Film className="h-3 w-3 text-sky-300" />
                            Video
                          </button>
                          <a
                            href={job.outputUrl}
                            download={`muse-img-${job.id.slice(-8)}.png`}
                            target="_blank"
                            rel="noreferrer"
                            className="led-cta inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold text-white"
                          >
                            <Download className="h-3 w-3" />
                            Tải
                          </a>
                        </div>
                      )}

                      {job.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPrompt(job.prompt);
                            promptRef.current?.focus();
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-200 hover:text-white cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Nạp lại
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Lightbox Fullscreen Preview */}
      {lightboxJob && lightboxJob.outputUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-lg p-4"
          onClick={() => setLightboxJob(null)}
        >
          <div
            className="led-card relative max-w-4xl w-full rounded-3xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxJob(null)}
              className="absolute top-4 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-white hover:bg-white hover:text-black transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="bg-black flex items-center justify-center max-h-[75vh]">
              <img
                src={lightboxJob.outputUrl}
                alt={lightboxJob.prompt}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-6 py-4">
              <p className="text-xs text-slate-200 flex-1 min-w-0">{lightboxJob.prompt}</p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onSendImageToVideo(
                      lightboxJob.outputUrl!,
                      `composite-${lightboxJob.id.slice(-6)}.png`
                    );
                    setLightboxJob(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.07] px-4 py-2 text-xs font-medium text-white hover:border-sky-400/60 hover:bg-sky-400/15 cursor-pointer"
                >
                  <Film className="h-3.5 w-3.5 text-sky-300" />
                  Đưa sang Video Studio
                </button>
                <a
                  href={lightboxJob.outputUrl}
                  download={`muse-img-${lightboxJob.id.slice(-8)}.png`}
                  target="_blank"
                  rel="noreferrer"
                  className="led-cta inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải ảnh
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
