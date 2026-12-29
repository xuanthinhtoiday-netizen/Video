export type AspectRatio = '16:9' | '9:16' | '4:3' | '3:4' | '1:1' | '21:9';

export type VideoProtocol = 'auto' | 'openai_videos' | 'generations' | 'chat_proxy';

export type GenerationMode = 'text' | 'batch' | 'single';

export type StudioTab = 'video' | 'image';

export type ImagePairingMode = 'cross' | 'zip';

export type UpscaleTarget = 'off' | '1080p' | '2k' | '4k';

export interface MuseApiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  imageModel: string;
  protocol: VideoProtocol;
  availableModels?: string[];
  autoStripMetadata?: boolean;
  autoUpscale?: UpscaleTarget;
  demoMode: boolean;
}

export interface ImageJob {
  id: string;
  prompt: string;
  model: string;
  ratio: AspectRatio;
  status: 'queued' | 'in_progress' | 'completed' | 'failed';
  createdAt: number;
  updatedAt: number;
  ref1Thumb: string;
  ref1Name: string;
  ref2Thumb: string;
  ref2Name: string;
  outputUrl?: string;
  error?: string;
  isDemo?: boolean;
  rawResponse?: unknown;
}

export interface ReferenceImage {
  id: string;
  source: 'file' | 'url';
  name: string;
  previewUrl: string;
  file?: File;
  externalUrl?: string;
  uploadedFileId?: string;
  customPrompt?: string;
  uploadStatus: 'idle' | 'uploading' | 'uploaded' | 'error';
  uploadError?: string;
}

export type JobStatus = 'uploading' | 'queued' | 'in_progress' | 'completed' | 'failed';

export interface VideoJob {
  id: string;
  prompt: string;
  model: string;
  duration: number;
  ratio: AspectRatio;
  status: JobStatus;
  progress?: number;
  createdAt: number;
  updatedAt: number;
  referenceThumbnails: string[];
  sourceImageName?: string;
  batchId?: string;
  previousVideoId?: string;
  videoUrl?: string;
  cleanedBlobUrl?: string;
  upscaledBlobUrl?: string;
  upscaledMimeType?: string;
  upscaledResolution?: string;
  upscaleStatus?: 'idle' | 'upscaling' | 'upscaled' | 'failed';
  upscaleProgress?: number;
  metadataStatus?: 'pending' | 'cleaning' | 'cleaned' | 'failed';
  removedMetadataBoxes?: string[];
  statusPath?: string;
  error?: string;
  isDemo?: boolean;
  demoVideoUrl?: string;
  rawResponse?: unknown;
}

export interface CreateVideoRequest {
  model: string;
  prompt: string;
  duration: number;
  ratio: AspectRatio;
  referenceImages: Array<{ file_id?: string; image_url?: string }>;
  previousVideoId?: string;
}

export const ASPECT_RATIO_OPTIONS: Array<{
  value: AspectRatio;
  label: string;
  resolution: string;
  hint: string;
}> = [
  { value: '16:9', label: '16:9', resolution: '1280×720', hint: 'Ngang / YouTube' },
  { value: '9:16', label: '9:16', resolution: '720×1280', hint: 'Dọc / Reels, TikTok' },
  { value: '1:1', label: '1:1', resolution: '720×720', hint: 'Vuông / Social' },
  { value: '4:3', label: '4:3', resolution: '960×720', hint: 'Cổ điển' },
  { value: '3:4', label: '3:4', resolution: '720×960', hint: 'Chân dung' },
  { value: '21:9', label: '21:9', resolution: '1680×720', hint: 'Điện ảnh' },
];

export const DEFAULT_CONFIG: MuseApiConfig = {
  apiKey: '',
  baseUrl: 'https://api.aimu.site/v1',
  model: 'muse-video',
  imageModel: 'muse-image',
  protocol: 'auto',
  availableModels: ['muse-video', 'muse-video-2.0', 'muse-image', 'muse-image-2.0'],
  autoStripMetadata: true,
  autoUpscale: '1080p',
  demoMode: false,
};
