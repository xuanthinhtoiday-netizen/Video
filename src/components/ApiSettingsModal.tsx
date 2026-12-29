import React, { useState, useEffect } from 'react';
import { X, Eye, EyeOff, Check, AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { DEFAULT_CONFIG, type MuseApiConfig, type VideoProtocol } from '../types/muse';
import { testApiConnection } from '../services/museApi';

interface ApiSettingsModalProps {
  open: boolean;
  config: MuseApiConfig;
  onClose: () => void;
  onSave: (config: MuseApiConfig) => void;
}

const PROTOCOL_OPTIONS: Array<{ value: VideoProtocol; label: string; sub: string }> = [
  { value: 'auto', label: 'Tự động', sub: 'Thử lần lượt' },
  { value: 'openai_videos', label: 'OpenAI Videos', sub: 'POST /videos' },
  { value: 'generations', label: 'Generations', sub: '/videos/generations' },
  { value: 'chat_proxy', label: 'Chat Proxy', sub: '/chat/completions' },
];

export const ApiSettingsModal: React.FC<ApiSettingsModalProps> = ({
  open,
  config,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<MuseApiConfig>(config);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (open) {
      setDraft({
        ...DEFAULT_CONFIG,
        ...config,
      });
      setTestResult(null);
    }
  }, [open, config]);

  if (!open) return null;

  const handleConnectAndLoadModels = async () => {
    setTesting(true);
    setTestResult(null);
    const result = await testApiConnection(draft);
    setTestResult({ ok: result.ok, message: result.message });
    if (result.ok && result.models && result.models.length > 0) {
      const preferredVideo =
        result.models.find((m) => m.toLowerCase().includes('muse-video')) ||
        result.models.find((m) => m.toLowerCase().includes('video')) ||
        draft.model ||
        result.models[0];
      const preferredImage =
        result.models.find((m) => m.toLowerCase().includes('muse-image')) ||
        result.models.find((m) => m.toLowerCase().includes('image')) ||
        draft.imageModel ||
        'muse-image';
      setDraft((prev) => ({
        ...prev,
        availableModels: result.models,
        model: result.models!.includes(prev.model) ? prev.model : preferredVideo,
        imageModel: result.models!.includes(prev.imageModel) ? prev.imageModel : preferredImage,
      }));
    }
    setTesting(false);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      apiKey: draft.apiKey.trim(),
      baseUrl: draft.baseUrl.trim() || DEFAULT_CONFIG.baseUrl,
      model: draft.model.trim() || DEFAULT_CONFIG.model,
      imageModel: draft.imageModel?.trim() || DEFAULT_CONFIG.imageModel,
      protocol: draft.protocol || 'auto',
      availableModels: draft.availableModels,
      demoMode: draft.demoMode,
    });
    onClose();
  };

  const modelChoices = Array.from(
    new Set([
      ...(draft.availableModels || []),
      draft.model,
      'muse-video',
      'muse-video-2.0',
    ].filter(Boolean))
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="led-card w-full max-w-[540px] max-h-[92vh] overflow-y-auto rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-7 pt-6 pb-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-white">
              Kết nối Muse AI API
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Hỗ trợ AiMU.Site (OpenAI-compatible) và Meta Model API trực tiếp
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSave} className="px-7 pb-7 pt-5 space-y-5">
          {/* Quick Provider Presets */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400 mr-1">Chọn nhanh:</span>
            <button
              type="button"
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  baseUrl: 'https://api.aimu.site/v1',
                  model: 'muse-video',
                  protocol: 'auto',
                }))
              }
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition-all cursor-pointer ${
                draft.baseUrl.includes('aimu.site')
                  ? 'bg-sky-400/20 border border-sky-400/50 text-sky-200'
                  : 'border border-white/12 bg-white/[0.04] text-slate-300 hover:text-white'
              }`}
            >
              AiMU.Site
            </button>
            <button
              type="button"
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  baseUrl: 'https://api.meta.ai/v1',
                  model: 'muse-video-2.0',
                  protocol: 'openai_videos',
                }))
              }
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition-all cursor-pointer ${
                draft.baseUrl.includes('api.meta.ai')
                  ? 'bg-sky-400/20 border border-sky-400/50 text-sky-200'
                  : 'border border-white/12 bg-white/[0.04] text-slate-300 hover:text-white'
              }`}
            >
              Meta Direct
            </button>
          </div>

          {/* Base URL */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-300">
              Base URL (API Endpoint)
            </label>
            <input
              type="url"
              value={draft.baseUrl}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
              placeholder="https://api.aimu.site/v1"
              className="w-full rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-mono text-white placeholder:text-slate-400 focus:border-sky-400/70 focus:outline-none transition-all"
            />
          </div>

          {/* API Key + Connect & Load Models */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-300">
              Muse AI API Key
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={draft.apiKey}
                  onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                  placeholder="sk-rs-... hoặc LLM_..."
                  className="w-full rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-2.5 pr-10 text-[13px] font-mono text-white placeholder:text-slate-400 focus:border-sky-400/70 focus:bg-white/[0.09] focus:outline-none transition-all"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-white transition-colors cursor-pointer"
                  title={showKey ? 'Ẩn' : 'Hiện'}
                >
                  {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>

              <button
                type="button"
                onClick={handleConnectAndLoadModels}
                disabled={testing}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-sky-400/45 bg-sky-500/20 px-4 py-2.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 hover:shadow-[0_0_18px_rgba(56,189,248,0.3)] disabled:opacity-40 transition-all shrink-0 cursor-pointer"
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Kết nối &amp; Tải Models
              </button>
            </div>
          </div>

          {/* Model Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-2">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-300">
                Chọn Model Video
              </label>
              <select
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                className="w-full rounded-2xl border border-white/15 bg-[#161b29] px-3.5 py-2.5 text-xs font-mono text-white focus:border-sky-400/70 focus:outline-none"
              >
                {modelChoices.map((m) => (
                  <option key={m} value={m} className="bg-[#111522] text-white">
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-300">
                Hoặc nhập tên Model
              </label>
              <input
                type="text"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                placeholder="muse-video"
                className="w-full rounded-2xl border border-white/15 bg-white/[0.06] px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-slate-400 focus:border-sky-400/70 focus:outline-none"
              />
            </div>
          </div>

          {/* Endpoint Protocol */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-300">
              Chuẩn giao tiếp Endpoint Video
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PROTOCOL_OPTIONS.map((opt) => {
                const active = draft.protocol === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraft({ ...draft, protocol: opt.value })}
                    className={`rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-sky-400/70 bg-sky-400/15 text-white shadow-[0_0_16px_rgba(56,189,248,0.22)]'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <p className="text-[11px] font-semibold">{opt.label}</p>
                    <p className="mt-0.5 text-[10px] font-mono text-slate-400 truncate">{opt.sub}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Demo Mode */}
          <div className="flex items-center justify-between rounded-2xl border border-white/12 bg-white/[0.04] px-4 py-3">
            <div>
              <p className="text-[13px] font-medium text-white">Chế độ trải nghiệm (Demo)</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Mô phỏng render mà không tốn quota API</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.demoMode}
              onClick={() => setDraft({ ...draft, demoMode: !draft.demoMode })}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-all ${
                draft.demoMode
                  ? 'bg-sky-400 shadow-[0_0_14px_rgba(56,189,248,0.8)]'
                  : 'bg-white/20'
              }`}
            >
              <span
                className={`pointer-events-none mt-0.5 inline-block h-4 w-4 transform rounded-full bg-white transition ${
                  draft.demoMode ? 'translate-x-[18px]' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {/* Test feedback */}
          {testResult && (
            <div
              className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs ${
                testResult.ok
                  ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                  : 'border-rose-400/35 bg-rose-500/15 text-rose-200'
              }`}
            >
              {testResult.ok ? (
                <Check className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              )}
              <span className="break-words leading-relaxed">{testResult.message}</span>
            </div>
          )}

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              className="led-cta rounded-full px-6 py-2 text-xs font-semibold text-white transition-all cursor-pointer"
            >
              Lưu cấu hình
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
