import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, Settings, Terminal, X } from 'lucide-react';
import type {
  AgyRunnerStatus,
  HealthInfo,
  McpStatusInfo,
  PanoramaProviderChoice,
} from '@geoguessr-mcp/shared';
import { copyTextToClipboard } from '../lib/playerSession';
import { buildMcpSnippetHttp, buildMcpSnippetStdio } from '../lib/uiHelpers';

export interface SettingsModalProps {
  initialTab?: 'general' | 'developer';
  roomCode?: string | null;
  humanName: string;
  provider: PanoramaProviderChoice;
  maxStepsPerRound: number;
  timeoutSec: number;
  health: HealthInfo | null;
  mcpStatus?: McpStatusInfo;
  agyRunner?: AgyRunnerStatus;
  isHost?: boolean;
  onRefreshModels?: () => Promise<void> | void;
  onSaveGeneral: (patch: {
    humanName: string;
    provider: PanoramaProviderChoice;
    maxStepsPerRound: number;
    timeoutSec: number;
  }) => void;
  onClose: () => void;
}

export function SettingsModal({
  initialTab = 'general',
  roomCode,
  humanName,
  provider,
  maxStepsPerRound,
  timeoutSec,
  health,
  mcpStatus,
  agyRunner,
  isHost = true,
  onRefreshModels,
  onSaveGeneral,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'general' | 'developer'>(initialTab);
  const [draftName, setDraftName] = useState(humanName);
  const [draftProvider, setDraftProvider] =
    useState<PanoramaProviderChoice>(provider);
  const [draftSteps, setDraftSteps] = useState(maxStepsPerRound);
  const [draftTimeout, setDraftTimeout] = useState(timeoutSec);
  const [copiedStdio, setCopiedStdio] = useState(false);
  const [copiedHttp, setCopiedHttp] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const stdioSnippet = buildMcpSnippetStdio(roomCode);
  const httpSnippet = buildMcpSnippetHttp(roomCode);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleRefresh = async () => {
    if (!onRefreshModels || refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshModels();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopyStdio = async () => {
    const ok = await copyTextToClipboard(stdioSnippet);
    if (!ok) return;
    setCopiedStdio(true);
    setTimeout(() => setCopiedStdio(false), 1800);
  };

  const handleCopyHttp = async () => {
    const ok = await copyTextToClipboard(httpSnippet);
    if (!ok) return;
    setCopiedHttp(true);
    setTimeout(() => setCopiedHttp(false), 1800);
  };

  const mcpLabel =
    mcpStatus?.status === 'connected'
      ? `Connected (${mcpStatus.activeMcpAgents} external agent${mcpStatus.activeMcpAgents === 1 ? '' : 's'})`
      : mcpStatus?.status === 'bridge_ready'
        ? 'HTTP bridge ready'
        : 'Offline';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0d14]/80 p-4 backdrop-blur-md"
    >
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#11141c] text-[#eef0f5] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 text-[#ff7a2f]" />
            <h2 id="settings-modal-title" className="text-base font-medium">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-[#8a91a3] hover:bg-[#1a1e28] hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="border-b border-white/10 px-5 pt-3 pb-3">
          <div className="inline-flex rounded-xl border border-white/10 bg-[#0b0d14] p-1 gap-1">
            <button
              type="button"
              onClick={() => setTab('general')}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                tab === 'general'
                  ? 'bg-[#1a1e28] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]'
                  : 'text-[#8a91a3] hover:text-white'
              }`}
            >
              General
            </button>
            <button
              type="button"
              onClick={() => setTab('developer')}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                tab === 'developer'
                  ? 'bg-[#1a1e28] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]'
                  : 'text-[#8a91a3] hover:text-white'
              }`}
            >
              Developer &amp; MCP
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4">
          {tab === 'general' ? (
            <>
              <div>
                <label
                  htmlFor="settings-display-name"
                  className="mb-1.5 block text-sm font-semibold text-[#eef0f5]"
                >
                  Your display name
                </label>
                <input
                  id="settings-display-name"
                  type="text"
                  maxLength={40}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0b0d14] px-3.5 py-2.5 text-sm text-[#eef0f5] focus:border-[#ff7a2f] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-image-source"
                  className="mb-1.5 block text-sm font-semibold text-[#eef0f5]"
                >
                  Default street image source (new matches)
                </label>
                <select
                  id="settings-image-source"
                  value={draftProvider}
                  onChange={(e) =>
                    setDraftProvider(e.target.value as PanoramaProviderChoice)
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#0b0d14] px-3.5 py-2.5 text-sm text-[#eef0f5] focus:border-[#ff7a2f] focus:outline-none"
                >
                  <option value="auto">Auto (best available)</option>
                  <option value="open">Open 360° Procedural</option>
                  <option value="wikimedia">
                    Wikimedia Commons 360°{' '}
                    {health?.configuredProviders.wikimedia
                      ? '(Configured)'
                      : '(Procedural fallback)'}
                  </option>
                  <option value="mapillary">
                    Mapillary 360°{' '}
                    {health?.configuredProviders.mapillary
                      ? '(Configured)'
                      : '(Needs token — procedural fallback)'}
                  </option>
                  <option value="google">
                    Google Street View{' '}
                    {health?.configuredProviders.google
                      ? '(Configured)'
                      : '(Needs API key — procedural fallback)'}
                  </option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="settings-ai-moves"
                    className="mb-1.5 block text-sm font-semibold text-[#eef0f5]"
                  >
                    AI move limit per round
                  </label>
                  <select
                    id="settings-ai-moves"
                    disabled={!isHost}
                    value={String(draftSteps)}
                    onChange={(e) => setDraftSteps(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/15 bg-[#0b0d14] px-3.5 py-2.5 text-sm text-[#eef0f5] focus:border-[#ff7a2f] focus:outline-none disabled:opacity-50"
                  >
                    <option value="3">3 moves</option>
                    <option value="5">5 moves</option>
                    <option value="8">8 moves</option>
                    <option value="12">12 moves</option>
                    <option value="15">15 moves</option>
                    <option value="20">20 moves</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="settings-ai-timeout"
                    className="mb-1.5 block text-sm font-semibold text-[#eef0f5]"
                  >
                    AI turn timeout
                  </label>
                  <select
                    id="settings-ai-timeout"
                    disabled={!isHost}
                    value={String(draftTimeout)}
                    onChange={(e) => setDraftTimeout(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/15 bg-[#0b0d14] px-3.5 py-2.5 text-sm text-[#eef0f5] focus:border-[#ff7a2f] focus:outline-none disabled:opacity-50"
                  >
                    <option value="60">60 seconds</option>
                    <option value="120">120 seconds</option>
                    <option value="180">180 seconds</option>
                    <option value="240">240 seconds</option>
                  </select>
                </div>
              </div>
              {!isHost && (
                <p className="text-xs text-[#8a91a3]">
                  AI move limit and timeout for the active room are controlled by the host.
                </p>
              )}
            </>
          ) : (
            <div className="space-y-4 text-sm">
              <div className="rounded-xl border border-white/10 bg-[#0b0d14] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-[#8a91a3]">
                      Detected AI CLIs · {agyRunner?.availableModels?.length ?? 0}{' '}
                      models
                    </div>
                    <div className="text-[11px] text-[#8a91a3] mt-0.5">
                      Local model catalogs and reasoning efforts discovered from installed CLIs
                    </div>
                  </div>
                  {onRefreshModels && (
                    <button
                      type="button"
                      disabled={refreshing}
                      onClick={() => void handleRefresh()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1a1e28] px-2.5 py-1.5 text-xs font-medium text-[#eef0f5] hover:border-[#ff7a2f]/60 hover:bg-[#222734] disabled:opacity-50 transition"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`}
                        strokeWidth={1.5}
                      />
                      <span>{refreshing ? 'Refreshing…' : 'Refresh models'}</span>
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {(agyRunner?.providers ?? []).map((p) => (
                    <div
                      key={p.provider}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                            p.available ? 'bg-[#4cc38a]' : 'bg-[#8a91a3]/50'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#eef0f5] truncate">
                            {p.label}{' '}
                            {p.version && (
                              <span className="geo-coord text-[11px] text-[#8a91a3]">
                                {p.version}
                              </span>
                            )}
                          </div>
                          {p.error && (
                            <div className="text-[11px] text-[#e3b65c] truncate">
                              {p.error}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md border border-white/[0.08] px-2 py-0.5 text-[11px] tabular text-[#a3a9b8]">
                        {p.available ? `${p.modelCount} models` : 'Not found'}
                      </span>
                    </div>
                  ))}
                  {(!agyRunner?.providers || agyRunner.providers.length === 0) && (
                    <div className="text-xs text-[#8a91a3]">
                      {agyRunner?.available
                        ? 'CLI runner ready'
                        : 'No AI CLIs detected yet (agy, codex, claude)'}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0b0d14] p-3.5">
                <div className="text-xs font-medium text-[#8a91a3]">
                  External MCP bridge
                </div>
                <div className="mt-1 font-semibold text-white">{mcpLabel}</div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-[#8a91a3]">
                  <Terminal className="h-3.5 w-3.5 text-[#ff7a2f]" />
                  <span>Connect your own MCP agent</span>
                </div>
                <p className="text-xs text-[#8a91a3] leading-relaxed">
                  Add this configuration to Antigravity (
                  <code className="text-[#eef0f5]">~/.gemini/config/mcp_config.json</code>),
                  Claude Desktop, or Cursor — or start{' '}
                  <code className="text-[#eef0f5]">npm run mcp:http</code> for
                  Streamable HTTP &amp; SSE.
                </p>
                <div className="relative">
                  <pre className="overflow-x-auto rounded-xl border border-white/10 bg-[#0b0d14] p-3 pr-20 font-mono text-xs text-[#a3a9b8] select-text">
                    {stdioSnippet}
                  </pre>
                  <button
                    type="button"
                    onClick={handleCopyStdio}
                    className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded-lg border border-white/15 bg-[#1a1e28] px-2.5 py-1 text-xs font-semibold text-[#eef0f5] hover:bg-[#222734] transition"
                  >
                    {copiedStdio ? (
                      <>
                        <Check className="h-3 w-3 text-[#ff7a2f]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="relative">
                  <pre className="overflow-x-auto rounded-xl border border-white/10 bg-[#0b0d14] p-3 pr-20 font-mono text-xs text-[#a3a9b8] select-text">
                    {httpSnippet}
                  </pre>
                  <button
                    type="button"
                    onClick={handleCopyHttp}
                    className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded-lg border border-white/15 bg-[#1a1e28] px-2.5 py-1 text-xs font-semibold text-[#eef0f5] hover:bg-[#222734] transition"
                  >
                    {copiedHttp ? (
                      <>
                        <Check className="h-3 w-3 text-[#ff7a2f]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-white/10 bg-[#0b0d14]/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-transparent px-4 py-2 text-sm font-semibold text-[#8a91a3] hover:text-white transition"
          >
            {tab === 'developer' ? 'Close' : 'Cancel'}
          </button>
          {tab === 'general' && (
            <button
              type="button"
              onClick={() => {
                onSaveGeneral({
                  humanName: draftName.trim() || 'You',
                  provider: draftProvider,
                  maxStepsPerRound: draftSteps,
                  timeoutSec: draftTimeout,
                });
                onClose();
              }}
              className="rounded-xl bg-[#ff7a2f] px-5 py-2 text-sm font-medium text-[#1f0e03] hover:bg-[#ff8d4d] transition"
            >
              Save settings
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
