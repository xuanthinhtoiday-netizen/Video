import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  AlertCircle,
  Loader2,
  ArrowUpRight,
  Link2,
  Sparkles,
  Layers,
  Film,
  LayoutGrid,
  MonitorPlay,
  Type,
  Wand2,
  Image as ImageIcon,
  ShieldCheck,
  Download,
} from 'lucide-react';
import {
  ASPECT_RATIO_OPTIONS,
  DEFAULT_CONFIG,
  type AspectRatio,
  type GenerationMode,
  type ImageJob,
  type MuseApiConfig,
  type ReferenceImage,
  type StudioTab,
  type UpscaleTarget,
  type VideoJob,
} from './types/muse';
import {
  createVideoGeneration,
  fetchJobVideoBuffer,
  listRemoteVideos,
  pollVideoStatus,
  prepareReferenceImage,
} from './services/museApi';
import { stripMp4MetadataBuffer } from './utils/mp4MetadataCleaner';
import { buildZipBlob, type ZipEntryInput } from './utils/zipBuilder';
import { upscaleVideoBlob } from './utils/videoUpscaler';
import { ApiSettingsModal } from './components/ApiSettingsModal';
import { ImageUploader } from './components/ImageUploader';
import { VideoPreview } from './components/VideoPreview';
import { JobHistory } from './components/JobHistory';
import { BatchGridView } from './components/BatchGridView';
import { ImageStudio } from './components/ImageStudio';

const STORAGE_CONFIG_KEY = 'muse_studio_api_config_v1';
const STORAGE_JOBS_KEY = 'muse_studio_jobs_v1';

const TEXT_STYLE_CHIPS = [
  { label: 'Điện ảnh 35mm', snippet: 'cinematic 35mm film look, shallow depth of field, golden hour lighting' },
  { label: 'Flycam', snippet: 'smooth aerial drone tracking shot sweeping across the landscape' },
  { label: 'Slow Motion', snippet: 'ultra-smooth slow motion, crisp atmospheric details' },
  { label: 'Neon đêm', snippet: 'cyberpunk neon reflections on wet streets at night, moody volumetric fog' },
  { label: 'Hội thoại', snippet: 'the character turns toward the camera and says: "Welcome to the future."' },
];

function loadSavedConfig(): MuseApiConfig {
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadSavedJobs(): VideoJob[] {
  try {
    const raw = localStorage.getItem(STORAGE_JOBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function App() {
  const [config, setConfig] = useState<MuseApiConfig>(loadSavedConfig);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [activeStudio, setActiveStudio] = useState<StudioTab>('video');
  const [imageJobs, setImageJobs] = useState<ImageJob[]>([]);

  const [generationMode, setGenerationMode] = useState<GenerationMode>('text');
  const [textBatchByLine, setTextBatchByLine] = useState<boolean>(false);
  const [concurrency, setConcurrency] = useState<number>(3);
  const [viewMode, setViewMode] = useState<'stage' | 'grid'>('stage');

  const [images, setImages] = useState<ReferenceImage[]>([]);
  const [prompt, setPrompt] = useState('');
  const [ratio, setRatio] = useState<AspectRatio>('16:9');
  const [duration, setDuration] = useState<number>(8);
  const [previousVideoId, setPreviousVideoId] = useState<string>('');

  const [jobs, setJobs] = useState<VideoJob[]>(loadSavedJobs);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(() => {
    const saved = loadSavedJobs();
    return saved[0]?.id ?? null;
  });

  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [downloadingAll, setDownloadingAll] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const promptRef = useRef<HTMLTextAreaElement>(null);
  const jobsRef = useRef<VideoJob[]>(jobs);
  jobsRef.current = jobs;

  const cleanedBlobsRef = useRef<Map<string, Blob>>(new Map());
  const cleaningInFlightRef = useRef<Set<string>>(new Set());
  const upscaledBlobsRef = useRef<Map<string, { blob: Blob; ext: 'mp4' | 'webm' }>>(new Map());
  const upscaleRunningRef = useRef<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  useEffect(() => {
    try {
      const toSave = jobs.slice(0, 60).map((j) => ({
        ...j,
        cleanedBlobUrl: undefined,
        upscaledBlobUrl: undefined,
        upscaleStatus: j.upscaleStatus === 'upscaling' ? undefined : j.upscaleStatus,
        metadataStatus: j.metadataStatus === 'cleaning' ? undefined : j.metadataStatus,
        referenceThumbnails: j.referenceThumbnails.filter((u) => !u.startsWith('blob:')),
      }));
      localStorage.setItem(STORAGE_JOBS_KEY, JSON.stringify(toSave));
    } catch {
      // ignore
    }
  }, [jobs]);

  // Automatically strip MP4 container metadata as soon as any video completes
  const autoStripEnabled = config.autoStripMetadata !== false;
  const pendingCleanIdsKey = autoStripEnabled
    ? jobs
        .filter(
          (j) =>
            j.status === 'completed' &&
            !j.cleanedBlobUrl &&
            j.metadataStatus !== 'failed' &&
            !cleaningInFlightRef.current.has(j.id)
        )
        .map((j) => j.id)
        .join(',')
    : '';

  useEffect(() => {
    if (!pendingCleanIdsKey) return;
    const ids = pendingCleanIdsKey.split(',').filter(Boolean);

    ids.forEach(async (jobId) => {
      if (cleaningInFlightRef.current.has(jobId)) return;
      const target = jobsRef.current.find((j) => j.id === jobId);
      if (!target || target.status !== 'completed') return;

      cleaningInFlightRef.current.add(jobId);
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, metadataStatus: 'cleaning' } : j))
      );

      try {
        const buffer = await fetchJobVideoBuffer(target, config);
        const result = stripMp4MetadataBuffer(buffer);
        const blobUrl = URL.createObjectURL(result.blob);
        cleanedBlobsRef.current.set(jobId, result.blob);

        setJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  cleanedBlobUrl: blobUrl,
                  metadataStatus: 'cleaned',
                  removedMetadataBoxes: result.removedBoxes,
                  updatedAt: Date.now(),
                }
              : j
          )
        );
      } catch (err) {
        console.warn('Auto metadata clean failed for', jobId, err);
        setJobs((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, metadataStatus: 'failed' } : j))
        );
      } finally {
        cleaningInFlightRef.current.delete(jobId);
      }
    });
  }, [pendingCleanIdsKey, config]);

  // Sequential Auto-Upscale queue (720p -> 1080p / 2K / 4K with WebGL2 CAS sharpening + audio)
  const autoUpscaleTarget: UpscaleTarget = config.autoUpscale ?? '1080p';
  const nextUpscaleCandidateId =
    autoUpscaleTarget !== 'off'
      ? jobs.find(
          (j) =>
            j.status === 'completed' &&
            !j.upscaledBlobUrl &&
            j.upscaleStatus !== 'upscaling' &&
            j.upscaleStatus !== 'failed' &&
            (!autoStripEnabled || j.metadataStatus === 'cleaned' || j.metadataStatus === 'failed')
        )?.id ?? null
      : null;

  useEffect(() => {
    if (!nextUpscaleCandidateId || autoUpscaleTarget === 'off' || upscaleRunningRef.current) {
      return;
    }

    const jobId = nextUpscaleCandidateId;
    const targetJob = jobsRef.current.find((j) => j.id === jobId);
    if (!targetJob || targetJob.status !== 'completed') return;

    upscaleRunningRef.current = true;
    setJobs((prev) =>
      prev.map((j) =>
        j.id === jobId ? { ...j, upscaleStatus: 'upscaling', upscaleProgress: 1 } : j
      )
    );

    (async () => {
      try {
        let sourceBlob = cleanedBlobsRef.current.get(jobId);
        if (!sourceBlob) {
          const buf = await fetchJobVideoBuffer(targetJob, config);
          sourceBlob = new Blob([buf], { type: 'video/mp4' });
        }

        const result = await upscaleVideoBlob({
          sourceBlob,
          target: autoUpscaleTarget,
          stripMetadata: autoStripEnabled,
          onProgress: (pct) => {
            setJobs((prev) =>
              prev.map((j) => (j.id === jobId ? { ...j, upscaleProgress: pct } : j))
            );
          },
        });

        const blobUrl = URL.createObjectURL(result.blob);
        upscaledBlobsRef.current.set(jobId, { blob: result.blob, ext: result.extension });

        setJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  upscaledBlobUrl: blobUrl,
                  upscaledMimeType: result.mimeType,
                  upscaledResolution: result.label,
                  upscaleStatus: 'upscaled',
                  upscaleProgress: 100,
                  updatedAt: Date.now(),
                }
              : j
          )
        );
      } catch (err) {
        console.warn('Auto upscale failed for', jobId, err);
        setJobs((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, upscaleStatus: 'failed' } : j))
        );
      } finally {
        upscaleRunningRef.current = false;
      }
    })();
  }, [nextUpscaleCandidateId, autoUpscaleTarget, autoStripEnabled, config]);

  const selectedJob = jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null;

  const refreshSingleJob = useCallback(
    async (jobId: string) => {
      const target = jobsRef.current.find((j) => j.id === jobId);
      if (!target || target.status === 'uploading') return;

      try {
        const res = await pollVideoStatus(target, config);
        setJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: res.status,
                  progress: res.progress ?? j.progress,
                  videoUrl: res.videoUrl ?? j.videoUrl,
                  error: res.error,
                  demoVideoUrl: res.demoVideoUrl ?? j.demoVideoUrl,
                  rawResponse: res.raw,
                  updatedAt: Date.now(),
                }
              : j
          )
        );
      } catch (err) {
        console.warn('Poll error for', jobId, err);
      }
    },
    [config]
  );

  // Parallel polling loop for all queued / in_progress jobs
  const activeCount = jobs.filter(
    (j) => j.status === 'queued' || j.status === 'in_progress'
  ).length;

  useEffect(() => {
    if (activeCount === 0) return;
    const intervalMs = config.demoMode ? 2200 : 8000;

    const timer = setInterval(() => {
      const activeIds = jobsRef.current
        .filter((j) => j.status === 'queued' || j.status === 'in_progress')
        .map((j) => j.id);
      if (activeIds.length > 0) {
        Promise.allSettled(activeIds.map((id) => refreshSingleJob(id)));
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [activeCount > 0, config.demoMode, refreshSingleJob]);

  const handleAddFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) return;

    setImages((prev) => {
      const slots = Math.max(0, 20 - prev.length);
      const sliced = incoming.slice(0, slots);
      const nextItems: ReferenceImage[] = sliced.map((file) => ({
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        source: 'file',
        name: file.name,
        previewUrl: URL.createObjectURL(file),
        file,
        uploadStatus: 'idle',
      }));
      return [...prev, ...nextItems];
    });
  };

  const handleAddUrl = (url: string) => {
    setImages((prev) => {
      if (prev.length >= 20) return prev;
      let name = 'URL Image';
      try {
        const u = new URL(url);
        name = u.pathname.split('/').pop() || u.hostname;
      } catch {
        // default
      }
      return [
        ...prev,
        {
          id: `url_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          source: 'url',
          name,
          previewUrl: url,
          externalUrl: url,
          uploadStatus: 'uploaded',
        },
      ];
    });
  };

  const handleRemoveImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleUpdateCustomPrompt = (id: string, customPrompt: string) => {
    setImages((prev) => prev.map((img) => (img.id === id ? { ...img, customPrompt } : img)));
  };

  const handleInsertTag = (tag: string) => {
    const el = promptRef.current;
    if (!el) {
      setPrompt((p) => (p ? `${p} ${tag} ` : `${tag} `));
      return;
    }
    const start = el.selectionStart ?? prompt.length;
    const end = el.selectionEnd ?? prompt.length;
    const before = prompt.slice(0, start);
    const after = prompt.slice(end);
    const spacerBefore = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
    const spacerAfter = after.length > 0 && !/^\s/.test(after) ? ' ' : ' ';
    const next = `${before}${spacerBefore}${tag}${spacerAfter}${after}`;
    setPrompt(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + spacerBefore.length + tag.length + spacerAfter.length;
      el.setSelectionRange(pos, pos);
    });
  };

  /**
   * Batch multi-threaded generation: 1 image = 1 independent video job,
   * executed concurrently up to `concurrency` workers.
   */
  const runBatchGeneration = async () => {
    if (images.length === 0) {
      setErrorBanner('Chế độ Đa luồng cần ít nhất 1 ảnh. Vui lòng tải ảnh lên trước.');
      return;
    }

    const basePrompt = prompt.trim();
    const missingPrompt = images.some((img) => !(img.customPrompt?.trim() || basePrompt));
    if (missingPrompt) {
      setErrorBanner('Vui lòng nhập Prompt chung (hoặc nhập prompt riêng cho từng ảnh).');
      promptRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setViewMode('grid');

    const batchId = `batch_${Date.now().toString(36)}`;
    const snapshotImages = [...images];
    const now = Date.now();

    const placeholders: VideoJob[] = snapshotImages.map((img, i) => ({
      id: `local_${now}_${i}`,
      prompt: (img.customPrompt?.trim() || basePrompt).replace(/@Image\d+/g, '@Image1'),
      model: config.model || DEFAULT_CONFIG.model,
      duration,
      ratio,
      status: 'uploading',
      createdAt: now + i,
      updatedAt: now + i,
      referenceThumbnails: [img.previewUrl],
      sourceImageName: img.name,
      batchId,
      isDemo: config.demoMode,
    }));

    setJobs((prev) => [...placeholders, ...prev]);
    setSelectedJobId(placeholders[0].id);

    const maxWorkers = Math.min(concurrency, snapshotImages.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < snapshotImages.length) {
        const idx = cursor++;
        const img = snapshotImages[idx];
        const tempId = placeholders[idx].id;
        const jobPrompt = placeholders[idx].prompt;

        try {
          setImages((prev) =>
            prev.map((it) =>
              it.id === img.id ? { ...it, uploadStatus: 'uploading', uploadError: undefined } : it
            )
          );

          let refItem: { file_id?: string; image_url?: string };
          if (img.source === 'url' && img.externalUrl) {
            refItem = { image_url: img.externalUrl };
          } else if (img.file) {
            const prepared = await prepareReferenceImage(img.file, config);
            refItem = prepared.file_id
              ? { file_id: prepared.file_id }
              : { image_url: prepared.image_url };
          } else {
            throw new Error('Không tìm thấy dữ liệu ảnh.');
          }

          setImages((prev) =>
            prev.map((it) =>
              it.id === img.id
                ? { ...it, uploadedFileId: refItem.file_id, uploadStatus: 'uploaded' }
                : it
            )
          );

          const created = await createVideoGeneration(
            {
              model: config.model || DEFAULT_CONFIG.model,
              prompt: jobPrompt,
              duration,
              ratio,
              referenceImages: [refItem],
            },
            config
          );

          setJobs((prev) =>
            prev.map((j) =>
              j.id === tempId
                ? {
                    ...j,
                    id: created.id,
                    status: created.status,
                    videoUrl: created.videoUrl,
                    statusPath: created.statusPath,
                    rawResponse: created.raw,
                    updatedAt: Date.now(),
                  }
                : j
            )
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          setImages((prev) =>
            prev.map((it) =>
              it.id === img.id ? { ...it, uploadStatus: 'error', uploadError: message } : it
            )
          );
          setJobs((prev) =>
            prev.map((j) =>
              j.id === tempId
                ? {
                    ...j,
                    status: 'failed',
                    error: message,
                    updatedAt: Date.now(),
                  }
                : j
            )
          );
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: maxWorkers }, () => worker()));
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Single video generation (merges all uploaded images as references).
   */
  const runSingleGeneration = async () => {
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      setErrorBanner('Vui lòng nhập prompt mô tả cảnh quay.');
      promptRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setViewMode('stage');
    const tempJobId = `local_${Date.now()}`;
    const thumbs = images.map((i) => i.previewUrl);

    const placeholderJob: VideoJob = {
      id: tempJobId,
      prompt: trimmedPrompt,
      model: config.model || DEFAULT_CONFIG.model,
      duration,
      ratio,
      status: images.some((i) => i.source === 'file' && !i.uploadedFileId) ? 'uploading' : 'queued',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      referenceThumbnails: thumbs,
      previousVideoId: previousVideoId || undefined,
      isDemo: config.demoMode,
    };

    setJobs((prev) => [placeholderJob, ...prev]);
    setSelectedJobId(tempJobId);

    try {
      const referencePayload: Array<{ file_id?: string; image_url?: string }> = [];
      const updatedImages = [...images];

      for (let idx = 0; idx < updatedImages.length; idx++) {
        const item = updatedImages[idx];
        if (item.source === 'url' && item.externalUrl) {
          referencePayload.push({ image_url: item.externalUrl });
        } else if (item.source === 'file') {
          if (
            item.uploadedFileId &&
            !config.demoMode === !item.uploadedFileId.startsWith('file_demo_') &&
            config.baseUrl.toLowerCase().includes('api.meta.ai')
          ) {
            referencePayload.push({ file_id: item.uploadedFileId });
          } else if (item.file) {
            updatedImages[idx] = { ...item, uploadStatus: 'uploading', uploadError: undefined };
            setImages([...updatedImages]);
            try {
              const prepared = await prepareReferenceImage(item.file, config);
              updatedImages[idx] = {
                ...item,
                uploadedFileId: prepared.file_id,
                uploadStatus: 'uploaded',
              };
              setImages([...updatedImages]);
              referencePayload.push(
                prepared.file_id ? { file_id: prepared.file_id } : { image_url: prepared.image_url }
              );
            } catch (uploadErr) {
              const msg = uploadErr instanceof Error ? uploadErr.message : String(uploadErr);
              updatedImages[idx] = {
                ...item,
                uploadStatus: 'error',
                uploadError: msg,
              };
              setImages([...updatedImages]);
              throw new Error(`Xử lý ảnh "${item.name}" thất bại: ${msg}`);
            }
          }
        }
      }

      const created = await createVideoGeneration(
        {
          model: config.model || DEFAULT_CONFIG.model,
          prompt: trimmedPrompt,
          duration,
          ratio,
          referenceImages: referencePayload,
          previousVideoId: previousVideoId.trim() || undefined,
        },
        config
      );

      setJobs((prev) =>
        prev.map((j) =>
          j.id === tempJobId
            ? {
                ...j,
                id: created.id,
                status: created.status,
                videoUrl: created.videoUrl,
                statusPath: created.statusPath,
                rawResponse: created.raw,
                updatedAt: Date.now(),
              }
            : j
        )
      );
      setSelectedJobId(created.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setErrorBanner(message);
      setJobs((prev) =>
        prev.map((j) =>
          j.id === tempJobId
            ? {
                ...j,
                status: 'failed',
                error: message,
                updatedAt: Date.now(),
              }
            : j
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Pure Text-to-Video generation (supports 1 prompt or multi-threaded 1 line = 1 video).
   */
  const runTextGeneration = async () => {
    const rawPrompt = prompt.trim();
    if (!rawPrompt) {
      setErrorBanner('Vui lòng nhập prompt mô tả video.');
      promptRef.current?.focus();
      return;
    }

    const promptList = textBatchByLine
      ? rawPrompt
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      : [rawPrompt];

    if (promptList.length === 0) {
      setErrorBanner('Vui lòng nhập ít nhất 1 dòng prompt.');
      return;
    }

    setSubmitting(true);
    setViewMode(promptList.length > 1 ? 'grid' : 'stage');

    const batchId = promptList.length > 1 ? `textbatch_${Date.now().toString(36)}` : undefined;
    const now = Date.now();

    const placeholders: VideoJob[] = promptList.map((p, i) => ({
      id: `local_txt_${now}_${i}`,
      prompt: p,
      model: config.model || DEFAULT_CONFIG.model,
      duration,
      ratio,
      status: 'queued',
      createdAt: now + i,
      updatedAt: now + i,
      referenceThumbnails: [],
      sourceImageName: promptList.length > 1 ? `Prompt #${i + 1}` : undefined,
      batchId,
      isDemo: config.demoMode,
    }));

    setJobs((prev) => [...placeholders, ...prev]);
    setSelectedJobId(placeholders[0].id);

    const maxWorkers = Math.min(concurrency, promptList.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < promptList.length) {
        const idx = cursor++;
        const itemPrompt = promptList[idx];
        const tempId = placeholders[idx].id;

        try {
          const created = await createVideoGeneration(
            {
              model: config.model || DEFAULT_CONFIG.model,
              prompt: itemPrompt,
              duration,
              ratio,
              referenceImages: [],
            },
            config
          );

          setJobs((prev) =>
            prev.map((j) =>
              j.id === tempId
                ? {
                    ...j,
                    id: created.id,
                    status: created.status,
                    videoUrl: created.videoUrl,
                    statusPath: created.statusPath,
                    rawResponse: created.raw,
                    updatedAt: Date.now(),
                  }
                : j
            )
          );
          if (idx === 0) {
            setSelectedJobId(created.id);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (promptList.length === 1) {
            setErrorBanner(message);
          }
          setJobs((prev) =>
            prev.map((j) =>
              j.id === tempId
                ? {
                    ...j,
                    status: 'failed',
                    error: message,
                    updatedAt: Date.now(),
                  }
                : j
            )
          );
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: maxWorkers }, () => worker()));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorBanner(null);

    if (!config.demoMode && !config.apiKey.trim()) {
      setSettingsOpen(true);
      setErrorBanner('Vui lòng nhập API Key (hoặc bật Chế độ Demo) để bắt đầu.');
      return;
    }

    if (generationMode === 'text') {
      await runTextGeneration();
    } else if (generationMode === 'batch') {
      await runBatchGeneration();
    } else {
      await runSingleGeneration();
    }
  };

  const handleSyncRemote = async () => {
    setErrorBanner(null);
    setSyncing(true);
    try {
      const remoteJobs = await listRemoteVideos(config);
      setJobs((prev) => {
        const byId = new Map(prev.map((j) => [j.id, j]));
        for (const rj of remoteJobs) {
          const existing = byId.get(rj.id);
          if (existing) {
            byId.set(rj.id, {
              ...existing,
              status: rj.status,
              progress: rj.progress ?? existing.progress,
              videoUrl: rj.videoUrl ?? existing.videoUrl,
              error: rj.error ?? existing.error,
              rawResponse: rj.rawResponse,
              updatedAt: Date.now(),
            });
          } else {
            byId.set(rj.id, rj);
          }
        }
        return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleDeleteJob = (id: string) => {
    const target = jobs.find((j) => j.id === id);
    if (target?.cleanedBlobUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(target.cleanedBlobUrl);
    }
    if (target?.upscaledBlobUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(target.upscaledBlobUrl);
    }
    cleanedBlobsRef.current.delete(id);
    upscaledBlobsRef.current.delete(id);
    setJobs((prev) => {
      const next = prev.filter((j) => j.id !== id);
      if (selectedJobId === id) {
        setSelectedJobId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleDownloadAllVideos = async () => {
    const completed = jobs.filter((j) => j.status === 'completed');
    if (completed.length === 0) return;

    setErrorBanner(null);
    setDownloadingAll(`Đang chuẩn bị 0/${completed.length}...`);

    try {
      const entries: ZipEntryInput[] = [];
      const usedNames = new Set<string>();

      for (let i = 0; i < completed.length; i++) {
        const job = completed[i];
        setDownloadingAll(`Đang đóng gói ${i + 1}/${completed.length}...`);

        const upscaledEntry = upscaledBlobsRef.current.get(job.id);
        let blob: Blob | undefined = upscaledEntry?.blob || cleanedBlobsRef.current.get(job.id);
        const ext = upscaledEntry?.ext || 'mp4';

        if (!blob) {
          const buffer = await fetchJobVideoBuffer(job, config);
          if (config.autoStripMetadata !== false) {
            const cleaned = stripMp4MetadataBuffer(buffer);
            blob = cleaned.blob;
            cleanedBlobsRef.current.set(job.id, blob);
          } else {
            blob = new Blob([buffer], { type: 'video/mp4' });
          }
        }

        const rawBase = (job.sourceImageName || job.id.slice(0, 12))
          .replace(/\.[^.]+$/, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .slice(0, 36);
        let fileName = `${String(i + 1).padStart(2, '0')}_${rawBase || 'video'}.${ext}`;
        let dup = 1;
        while (usedNames.has(fileName)) {
          fileName = `${String(i + 1).padStart(2, '0')}_${rawBase || 'video'}_${dup++}.${ext}`;
        }
        usedNames.add(fileName);

        const bytes = new Uint8Array(await blob.arrayBuffer());
        entries.push({ name: fileName, data: bytes });
      }

      setDownloadingAll('Đang nén tệp ZIP...');
      const zipBlob = buildZipBlob(entries);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
      a.href = url;
      a.download = `muse-videos-${stamp}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setErrorBanner(
        `Lỗi khi tải toàn bộ video: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setDownloadingAll(null);
    }
  };

  const handleSendImageToVideo = (imageUrl: string, name: string) => {
    setImages((prev) => [
      ...prev,
      {
        id: `from_img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        source: 'url',
        name,
        previewUrl: imageUrl,
        externalUrl: imageUrl,
        uploadStatus: 'uploaded',
      },
    ]);
    setGenerationMode('batch');
    setActiveStudio('video');
  };

  const hasApiKey = Boolean(config.apiKey.trim());

  return (
    <div className="min-h-screen led-ambient-bg flex flex-col relative overflow-hidden">
      {/* Ambient floating LED light orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="led-orb-1 absolute -top-28 left-[8%] h-[420px] w-[420px] rounded-full bg-sky-500/20 blur-[120px]" />
        <div className="led-orb-2 absolute top-[18%] right-[6%] h-[460px] w-[460px] rounded-full bg-violet-500/20 blur-[130px]" />
        <div className="led-orb-1 absolute -bottom-32 left-[42%] h-[360px] w-[480px] rounded-full bg-fuchsia-500/15 blur-[130px]" />
      </div>

      {/* Top LED hairline */}
      <div className="led-hairline relative z-40 h-[2px] w-full" />

      {/* Luminous Frosted Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.1] bg-[#0f131f]/75 backdrop-blur-2xl">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.95)]" />
            <span className="text-[14px] font-semibold tracking-[0.26em] text-white">MUSE</span>
            <span className="hidden md:inline-block h-3.5 w-px bg-white/20" />
            <span className="hidden md:inline-block font-mono text-[11px] text-sky-200/80">
              {activeStudio === 'image' ? config.imageModel : config.model}
            </span>
          </div>

          {/* Center Studio Switcher: Video Studio | Image Studio */}
          <div className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] p-1">
            <button
              type="button"
              onClick={() => setActiveStudio('video')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                activeStudio === 'video'
                  ? 'bg-white text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              <span>Tạo Video</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveStudio('image')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                activeStudio === 'image'
                  ? 'bg-white text-slate-950 shadow-[0_0_16px_rgba(232,121,249,0.55)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span>Tạo Ảnh (2 Tham chiếu)</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            {activeCount > 0 && (
              <span className="hidden sm:inline-flex items-center gap-2 rounded-full border border-sky-400/35 bg-sky-400/15 px-3 py-1 text-[11px] font-medium text-sky-200">
                <Loader2 className="h-3 w-3 animate-spin" />
                Đang chạy {activeCount} luồng
              </span>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-2.5 rounded-full border border-white/20 bg-white/[0.07] px-4 py-1.5 text-xs font-medium text-white shadow-[0_0_20px_rgba(56,189,248,0.18)] hover:border-sky-400/60 hover:bg-white/[0.12] hover:shadow-[0_0_26px_rgba(56,189,248,0.35)] transition-all cursor-pointer"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  config.demoMode
                    ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.95)]'
                    : hasApiKey
                    ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)]'
                    : 'bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.95)] animate-pulse'
                }`}
              />
              <span>
                {config.demoMode ? 'Chế độ Demo' : hasApiKey ? 'API Đã kết nối' : 'Nạp API Key'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="relative z-10 mx-auto w-full max-w-[1400px] flex-1 px-5 sm:px-8 py-7">
        {activeStudio === 'image' ? (
          <ImageStudio
            config={config}
            jobs={imageJobs}
            onChangeJobs={setImageJobs}
            onUpdateImageModel={(imageModel) => setConfig((prev) => ({ ...prev, imageModel }))}
            onOpenSettings={() => setSettingsOpen(true)}
            onSendImageToVideo={handleSendImageToVideo}
          />
        ) : (
          <>
        {errorBanner && (
          <div className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-xs text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.2)]">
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
          {/* Left Composer Rail with LED Rim */}
          <form
            onSubmit={handleGenerate}
            className="led-card w-full lg:w-[430px] shrink-0 rounded-3xl p-6 space-y-5"
          >
            {/* Mode Switcher: Text-to-Video | Batch Images | Single Multi-Ref */}
            <div className="grid grid-cols-3 gap-1 rounded-2xl border border-white/12 bg-white/[0.04] p-1">
              <button
                type="button"
                onClick={() => setGenerationMode('text')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-1 text-[11px] font-semibold transition-all cursor-pointer ${
                  generationMode === 'text'
                    ? 'bg-white text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Type className="h-3.5 w-3.5 shrink-0" />
                <span>Từ Prompt</span>
              </button>
              <button
                type="button"
                onClick={() => setGenerationMode('batch')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-1 text-[11px] font-semibold transition-all cursor-pointer ${
                  generationMode === 'batch'
                    ? 'bg-white text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5 shrink-0" />
                <span>Đa luồng ảnh</span>
              </button>
              <button
                type="button"
                onClick={() => setGenerationMode('single')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-1 text-[11px] font-semibold transition-all cursor-pointer ${
                  generationMode === 'single'
                    ? 'bg-white text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Film className="h-3.5 w-3.5 shrink-0" />
                <span>Gộp ảnh</span>
              </button>
            </div>

            {/* Reference Images (Hidden in pure Text-to-Video mode) */}
            {generationMode !== 'text' && (
              <>
                <ImageUploader
                  mode={generationMode}
                  images={images}
                  onAddFiles={handleAddFiles}
                  onAddUrl={handleAddUrl}
                  onRemove={handleRemoveImage}
                  onInsertTag={handleInsertTag}
                  onUpdateCustomPrompt={handleUpdateCustomPrompt}
                />

                {/* Previous Video Link (Single mode) */}
                {generationMode === 'single' && previousVideoId && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-sky-400/35 bg-sky-500/10 px-3.5 py-2.5 shadow-[0_0_18px_rgba(56,189,248,0.18)]">
                    <div className="flex items-center gap-2 min-w-0">
                      <Link2 className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                      <span className="truncate font-mono text-[11px] text-sky-100">
                        Nối tiếp: {previousVideoId}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviousVideoId('')}
                      className="text-sky-200 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div className="h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
              </>
            )}

            {/* Prompt */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="prompt-input"
                  className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-300"
                >
                  {generationMode === 'text'
                    ? textBatchByLine
                      ? 'Danh sách Prompt (mỗi dòng = 1 video)'
                      : 'Prompt tạo video (Text-to-Video)'
                    : generationMode === 'batch'
                    ? 'Prompt chung cho các ảnh'
                    : 'Prompt'}
                </label>
                {generationMode === 'single' && images.length > 0 && (
                  <div className="flex items-center gap-1 overflow-x-auto max-w-[240px]">
                    {images.map((img, i) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => handleInsertTag(`@Image${i + 1}`)}
                        className="rounded-md border border-sky-400/35 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-mono text-sky-200 hover:bg-sky-400 hover:text-slate-950 transition-colors cursor-pointer shrink-0"
                      >
                        +@Image{i + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <textarea
                id="prompt-input"
                ref={promptRef}
                rows={generationMode === 'text' ? 6 : 4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    handleGenerate();
                  }
                }}
                placeholder={
                  generationMode === 'text'
                    ? textBatchByLine
                      ? 'Dòng 1: Cảnh bình minh trên đỉnh núi tuyết...\nDòng 2: Chú mèo phi hành gia trôi trong vũ trụ...\n(Mỗi dòng sẽ tự chạy thành 1 luồng video riêng)'
                      : 'Mô tả chi tiết bối cảnh, nhân vật, góc máy, ánh sáng và lời thoại trong dấu ngoặc kép "..."'
                    : generationMode === 'batch'
                    ? 'Mô tả chuyển động chung áp dụng cho tất cả ảnh (những ảnh có prompt riêng sẽ ưu tiên prompt riêng)...'
                    : 'Mô tả chuyển động, ánh sáng và lời thoại trong dấu ngoặc kép "..."'
                }
                className="w-full resize-none rounded-2xl border border-white/15 bg-white/[0.05] px-4 py-3.5 text-[13.5px] leading-relaxed text-white placeholder:text-slate-400 focus:border-sky-400/70 focus:bg-white/[0.08] focus:shadow-[0_0_24px_rgba(56,189,248,0.2)] focus:outline-none transition-all"
              />

              {/* Quick Style Chips for Text-to-Video */}
              {generationMode === 'text' && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {TEXT_STYLE_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => handleInsertTag(chip.snippet)}
                      className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300 hover:border-sky-400/50 hover:bg-sky-400/15 hover:text-white transition-all cursor-pointer"
                    >
                      <Wand2 className="h-2.5 w-2.5 text-sky-300" />
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Text-to-Video multi-line batch toggle */}
            {generationMode === 'text' && (
              <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                <div>
                  <p className="text-xs font-medium text-slate-200">Đa luồng theo từng dòng</p>
                  <p className="text-[10px] text-slate-400">Mỗi dòng prompt tạo thành 1 video riêng</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={textBatchByLine}
                  onClick={() => setTextBatchByLine((v) => !v)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-all ${
                    textBatchByLine
                      ? 'bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.8)]'
                      : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`pointer-events-none mt-0.5 inline-block h-4 w-4 transform rounded-full bg-white transition ${
                      textBatchByLine ? 'translate-x-[18px]' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Concurrency control in Batch Image or Multi-line Text Mode */}
            {(generationMode === 'batch' || (generationMode === 'text' && textBatchByLine)) && (
              <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                <span className="text-[11px] font-medium text-slate-300">Số luồng song song</span>
                <div className="flex items-center gap-1">
                  {[
                    { label: '2', value: 2 },
                    { label: '3', value: 3 },
                    { label: '5', value: 5 },
                    { label: 'Tất cả', value: 20 },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setConcurrency(opt.value)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-mono font-semibold transition-all cursor-pointer ${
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
            )}

            {/* Aspect Ratio */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-300">
                  Khung hình
                </span>
                <span className="font-mono text-[11px] text-sky-300/90">
                  {ASPECT_RATIO_OPTIONS.find((o) => o.value === ratio)?.resolution}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {ASPECT_RATIO_OPTIONS.map((opt) => {
                  const active = ratio === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setRatio(opt.value)}
                      title={`${opt.label} (${opt.hint})`}
                      className={`rounded-xl py-2 text-[11px] font-mono font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-white text-slate-950 shadow-[0_0_18px_rgba(56,189,248,0.65)] ring-1 ring-sky-300'
                          : 'border border-white/12 bg-white/[0.04] text-slate-300 hover:border-sky-400/40 hover:bg-white/[0.09] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Duration */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-300">
                  Thời lượng
                </span>
                <span className="rounded-full border border-sky-400/35 bg-sky-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.25)]">
                  {duration}s
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={30}
                step={1}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="luxury-slider"
              />
            </div>

            {/* Luminous LED Primary CTA */}
            <button
              type="submit"
              disabled={submitting}
              className="led-cta group w-full inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-[13.5px] font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang khởi chạy đa luồng...
                </>
              ) : generationMode === 'text' ? (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {textBatchByLine
                      ? `Tạo ${Math.max(
                          1,
                          prompt
                            .split(/\r?\n/)
                            .map((l) => l.trim())
                            .filter(Boolean).length
                        )} Video từ Prompt`
                      : 'Tạo Video từ Prompt'}
                  </span>
                  <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </>
              ) : generationMode === 'batch' ? (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>
                    Tạo {images.length > 0 ? `${images.length} Video` : 'Đa luồng'} song song
                  </span>
                  <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Tạo Video</span>
                  <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </>
              )}
            </button>
          </form>

          {/* Right Stage / Multi-thread Grid */}
          <div className="flex-1 min-w-0 w-full space-y-5">
            {/* View Mode + Auto-Clean Metadata + Download All Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {jobs.length > 0 && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] p-1">
                    <button
                      type="button"
                      onClick={() => setViewMode('stage')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                        viewMode === 'stage'
                          ? 'bg-white text-slate-950 shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <MonitorPlay className="h-3.5 w-3.5" />
                      Sân khấu
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                        viewMode === 'grid'
                          ? 'bg-white text-slate-950 shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      Lưới đa luồng ({jobs.length})
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      autoStripMetadata: prev.autoStripMetadata === false,
                    }))
                  }
                  title="Tự động xóa các box metadata (udta, meta, uuid/XMP/C2PA) trong file MP4 ngay khi video hoàn tất"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-all cursor-pointer ${
                    autoStripEnabled
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 shadow-[0_0_16px_rgba(52,211,153,0.18)]'
                      : 'border-white/12 bg-white/[0.04] text-slate-400 hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Xóa metadata: {autoStripEnabled ? 'BẬT' : 'TẮT'}</span>
                </button>

                {/* Auto Upscale Quality Selector */}
                <div
                  title="Tự động nâng cấp chất lượng video từ 720p lên 1080p / 2K / 4K bằng WebGL2 CAS Sharpening ngay khi hoàn tất"
                  className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/10 px-2 py-1"
                >
                  <Sparkles className="h-3 w-3 text-fuchsia-300 ml-1" />
                  <span className="text-[11px] font-medium text-violet-200 mr-0.5">Nâng cấp:</span>
                  {(
                    [
                      { value: 'off', label: 'Tắt' },
                      { value: '1080p', label: '1080p' },
                      { value: '2k', label: '2K' },
                      { value: '4k', label: '4K' },
                    ] as Array<{ value: UpscaleTarget; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          autoUpscale: opt.value,
                        }))
                      }
                      className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold transition-all cursor-pointer ${
                        autoUpscaleTarget === opt.value
                          ? 'bg-white text-slate-950 shadow-[0_0_10px_rgba(232,121,249,0.65)]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {activeCount > 0 && (
                  <span className="text-xs font-mono text-sky-300">
                    {activeCount} đang chạy · {jobs.filter((j) => j.status === 'completed').length}{' '}
                    xong
                  </span>
                )}

                {jobs.some((j) => j.status === 'completed') && (
                  <button
                    type="button"
                    onClick={handleDownloadAllVideos}
                    disabled={Boolean(downloadingAll)}
                    className="led-cta inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60 transition-all cursor-pointer"
                  >
                    {downloadingAll ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>{downloadingAll}</span>
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" />
                        <span>
                          Tải toàn bộ ({jobs.filter((j) => j.status === 'completed').length} video .ZIP)
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {viewMode === 'grid' && jobs.length > 0 ? (
              <BatchGridView
                jobs={jobs}
                config={config}
                onOpenStage={(id) => {
                  setSelectedJobId(id);
                  setViewMode('stage');
                }}
                onRefreshJob={refreshSingleJob}
                onDeleteJob={handleDeleteJob}
              />
            ) : (
              <>
                <VideoPreview
                  job={selectedJob}
                  config={config}
                  onRefreshJob={refreshSingleJob}
                  onContinueFromVideo={(job) => {
                    setGenerationMode('single');
                    setPreviousVideoId(job.id);
                    promptRef.current?.focus();
                  }}
                  onRetryPrompt={(job) => {
                    setPrompt(job.prompt);
                    setDuration(job.duration);
                    setRatio(job.ratio);
                    promptRef.current?.focus();
                  }}
                  onUseTemplate={(text) => {
                    setPrompt(text);
                    promptRef.current?.focus();
                  }}
                />

                <JobHistory
                  jobs={jobs}
                  selectedJobId={selectedJob?.id ?? null}
                  syncing={syncing}
                  canSync={!config.demoMode && hasApiKey}
                  onSelect={setSelectedJobId}
                  onDelete={handleDeleteJob}
                  onSyncRemote={handleSyncRemote}
                />
              </>
            )}
          </div>
        </div>
          </>
        )}
      </main>

      <ApiSettingsModal
        open={settingsOpen}
        config={config}
        onClose={() => setSettingsOpen(false)}
        onSave={setConfig}
      />
    </div>
  );
}

export default App;
