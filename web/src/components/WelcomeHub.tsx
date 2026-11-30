import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  ChevronUp,
  Coins,
  Compass,
  Eye,
  KeyRound,
  Play,
  Plus,
  RotateCw,
  Settings,
  Swords,
  Users,
  X,
} from 'lucide-react';
import type {
  AgyModelOption,
  AgyRunnerStatus,
  CliProviderId,
  GameMode,
  HealthInfo,
  LocationMode,
  McpStatusInfo,
  ModelEffortLevel,
  PanoramaProviderChoice,
} from '@geoguessr-mcp/shared';
import { calculateScore, haversineDistanceKm } from '@geoguessr-mcp/shared';
import type { StartMatchPayload } from '../lib/api';
import { extractRoomCodeInput } from '../lib/playerSession';
import {
  EFFORT_LABELS,
  FALLBACK_AGY_MODELS,
  formatDurationLabel,
  formatOrdinalRank,
  getEffectiveEffort,
  getLastGameSummary,
  getModelUiMeta,
  getPlayerInitials,
  getUserPreferences,
  LOCATION_META,
  PROVIDER_META,
  saveUserPreferences,
  type LastGameSummary,
} from '../lib/uiHelpers';
import { SettingsModal } from './SettingsModal';
import { Logo } from './Logo';
import { project, WorldMap } from './WorldMap';

type HubModeSelection =
  | 'player_vs_ai'
  | 'pvp_ai'
  | 'pvp'
  | 'solo'
  | 'spectator';

export interface WelcomeHubProps {
  initialHumanName: string;
  initialProvider: PanoramaProviderChoice;
  health: HealthInfo | null;
  mcpStatus?: McpStatusInfo;
  agyRunner?: AgyRunnerStatus;
  onRefreshModels?: () => Promise<void> | void;
  starting: boolean;
  error: string | null;
  onClearError: () => void;
  onStartMatch: (opts: StartMatchPayload) => void;
  onCreateRoom: (opts: StartMatchPayload) => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
}

export function WelcomeHub({
  initialHumanName,
  initialProvider,
  health,
  mcpStatus,
  agyRunner,
  onRefreshModels,
  starting,
  error,
  onClearError,
  onStartMatch,
  onCreateRoom,
  onJoinRoom,
}: WelcomeHubProps) {
  const setupSectionRef = useRef<HTMLDivElement | null>(null);
  const joinInputRef = useRef<HTMLInputElement | null>(null);

  const [savedPrefs] = useState(getUserPreferences);
  const [modeSelection, setModeSelection] =
    useState<HubModeSelection>('player_vs_ai');
  const [aiSubMode, setAiSubMode] = useState<'1v1' | 'ffa'>('ffa');
  const [roomTab, setRoomTab] = useState<'create' | 'join'>('create');
  const [joinCode, setJoinCode] = useState('');

  const [locationMode, setLocationMode] = useState<LocationMode>('standard');
  const [bettingEnabled, setBettingEnabled] = useState(false);
  const [humanName, setHumanName] = useState(
    savedPrefs.humanName ||
      (initialHumanName && initialHumanName !== 'You (Player)'
        ? initialHumanName
        : 'You')
  );
  const [totalRounds, setTotalRounds] = useState<number>(5);
  const [roundDurationSec, setRoundDurationSec] = useState<number | null>(null);
  const [maxStepsPerRound, setMaxStepsPerRound] = useState<number>(
    savedPrefs.maxStepsPerRound ?? agyRunner?.maxStepsPerRound ?? 5
  );
  const [timeoutSec, setTimeoutSec] = useState<number>(
    savedPrefs.timeoutSec ?? agyRunner?.timeoutSec ?? 120
  );
  const [provider, setProvider] = useState<PanoramaProviderChoice>(
    savedPrefs.provider || initialProvider || 'auto'
  );
  const [selectedModels, setSelectedModels] = useState<string[]>(
    agyRunner?.selectedModels && agyRunner.selectedModels.length > 0
      ? agyRunner.selectedModels
      : ['agy:gemini-4-hydrogen', 'agy:claude-sonnet-5-5']
  );
  const [defaultEffort, setDefaultEffort] = useState<ModelEffortLevel>(
    agyRunner?.defaultEffort ?? 'medium'
  );
  const [modelEfforts, setModelEfforts] = useState<
    Record<string, ModelEffortLevel>
  >(agyRunner?.modelEfforts ?? {});
  const [providerFilter, setProviderFilter] = useState<'all' | CliProviderId>(
    'all'
  );

  const [showAllModels, setShowAllModels] = useState(false);
  const [settingsModalTab, setSettingsModalTab] = useState<
    'general' | 'developer' | null
  >(null);
  const [lastGame, setLastGame] = useState<LastGameSummary | null>(null);

  useEffect(() => {
    setLastGame(getLastGameSummary());
  }, []);

  useEffect(() => {
    if (!agyRunner) return;
    if (agyRunner.selectedModels.length > 0) {
      setSelectedModels((prev) => {
        const availableIds = new Set(agyRunner.availableModels.map((m) => m.id));
        const validPrev = prev.filter((id) => availableIds.has(id));
        return validPrev.length > 0 ? validPrev : agyRunner.selectedModels;
      });
    }
  }, [agyRunner]);

  const availableModels =
    agyRunner?.availableModels && agyRunner.availableModels.length > 0
      ? agyRunner.availableModels
      : FALLBACK_AGY_MODELS;

  const filteredModels =
    providerFilter === 'all'
      ? availableModels
      : availableModels.filter((m) => m.provider === providerFilter);

  const providerTabs: Array<{
    id: 'all' | CliProviderId;
    label: string;
    count: number;
  }> = [
    { id: 'all', label: 'All', count: availableModels.length },
    ...(['agy', 'codex', 'claude'] as const)
      .map((pid) => ({
        id: pid as 'all' | CliProviderId,
        label: PROVIDER_META[pid].shortLabel,
        count: availableModels.filter((m) => m.provider === pid).length,
      }))
      .filter((t) => t.count > 0),
  ];

  const availableEffortLevels: ModelEffortLevel[] = (
    ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] as const
  ).filter((lvl) =>
    filteredModels.some((m) => m.supportedEfforts?.includes(lvl))
  );

  const cycleModelEffort = (model: AgyModelOption) => {
    const supported =
      model.supportedEfforts && model.supportedEfforts.length > 0
        ? model.supportedEfforts
        : [model.defaultEffort || 'medium'];
    const current = getEffectiveEffort(model, defaultEffort, modelEfforts);
    const idx = supported.indexOf(current);
    const next = supported[(idx + 1) % supported.length];
    setModelEfforts((prev) => ({ ...prev, [model.id]: next }));
  };

  const effectiveMode: GameMode =
    modeSelection === 'player_vs_ai' ? aiSubMode : modeSelection;

  const isMultiHuman = effectiveMode === 'pvp' || effectiveMode === 'pvp_ai';
  const allowsAi =
    effectiveMode === '1v1' ||
    effectiveMode === 'ffa' ||
    effectiveMode === 'pvp_ai' ||
    effectiveMode === 'spectator';

  const activeSelectedModels =
    effectiveMode === '1v1' ? selectedModels.slice(0, 1) : selectedModels;

  const toggleModel = (modelId: string) => {
    setSelectedModels((prev) => {
      if (effectiveMode === '1v1') {
        return [modelId];
      }
      if (prev.includes(modelId)) {
        return prev.length > 1 ? prev.filter((id) => id !== modelId) : prev;
      }
      return [...prev, modelId];
    });
  };

  const persistCurrentPrefs = (cleanName: string) => {
    saveUserPreferences({
      humanName: cleanName,
      provider,
      maxStepsPerRound,
      timeoutSec,
    });
  };

  const buildPayload = (
    overrideMode?: GameMode,
    overrideModels?: string[]
  ): StartMatchPayload => {
    const modeToUse = overrideMode ?? effectiveMode;
    const modeAllowsAi =
      modeToUse === '1v1' ||
      modeToUse === 'ffa' ||
      modeToUse === 'pvp_ai' ||
      modeToUse === 'spectator';
    const modelsList = overrideModels ?? activeSelectedModels;
    const finalModels = modeAllowsAi
      ? modeToUse === '1v1'
        ? modelsList.slice(0, 1)
        : modelsList
      : [];
    const cleanName = humanName.trim() || 'You';
    persistCurrentPrefs(cleanName);

    return {
      mode: modeToUse,
      locationMode,
      bettingEnabled,
      startingChips: 1000,
      totalRounds,
      roundDurationSec,
      provider,
      humanName: cleanName,
      maxStepsPerRound,
      timeoutSec,
      selectedModels: finalModels,
      defaultEffort,
      modelEfforts,
      autoPlayEnabled: modeAllowsAi && finalModels.length > 0,
    };
  };

  const handleQuickPlayVsAi = () => {
    if (starting) return;
    const payload = buildPayload('ffa', selectedModels);
    onStartMatch({ ...payload, autoStart: true });
  };

  const handleStartFromSetup = () => {
    if (starting) return;
    const payload = buildPayload();
    if (isMultiHuman) {
      onCreateRoom({ ...payload, autoStart: false });
    } else {
      onStartMatch({ ...payload, autoStart: true });
    }
  };

  const handleJoinSubmit = () => {
    const code = extractRoomCodeInput(joinCode);
    if (!code || starting) return;
    const cleanName = humanName.trim() || 'Player';
    persistCurrentPrefs(cleanName);
    onJoinRoom(code, cleanName);
  };

  const scrollToSetup = () => {
    setupSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const openJoinShortcut = () => {
    setModeSelection('pvp');
    setRoomTab('join');
    setTimeout(() => {
      joinInputRef.current?.focus();
    }, 40);
  };

  const aiOnline =
    Boolean(agyRunner?.available) || mcpStatus?.status === 'connected';
  const statusDotCls = aiOnline
    ? 'bg-[#ff7a2f]'
    : mcpStatus?.status === 'bridge_ready'
      ? 'bg-[#e3b65c]'
      : 'bg-[#8a91a3]';
  const statusChipLabel =
    mcpStatus?.status === 'connected'
      ? `AI agents online (${mcpStatus.activeMcpAgents})`
      : agyRunner?.available
        ? 'AI agents online'
        : mcpStatus?.status === 'bridge_ready'
          ? 'Connect AI'
          : 'AI offline';

  const opponentsSummaryText = !allowsAi
    ? effectiveMode === 'solo'
      ? 'Solo'
      : 'Friends only'
    : activeSelectedModels.length === 0
      ? 'External AI'
      : activeSelectedModels
          .map((id) => {
            const found = availableModels.find((m) => m.id === id);
            return getModelUiMeta(id, found?.family, found?.label, found)
              .shortName;
          })
          .join(', ');

  const visibleModels = showAllModels
    ? filteredModels
    : filteredModels.slice(0, 8);
  const hiddenModelCount = Math.max(0, filteredModels.length - 8);

  const startButtonLabel = starting
    ? isMultiHuman
      ? 'Creating room…'
      : 'Starting…'
    : isMultiHuman
      ? 'Open Lobby'
      : 'Start Match';

  const providerFallbackHint =
    provider === 'wikimedia' && !health?.configuredProviders.wikimedia
      ? 'Wikimedia fetch is disabled on this server — rounds will use built-in procedural 360° scenes.'
      : provider === 'mapillary' && !health?.configuredProviders.mapillary
        ? 'MAPILLARY_ACCESS_TOKEN is not configured — rounds will use built-in procedural 360° scenes.'
        : provider === 'google' && !health?.configuredProviders.google
          ? 'GOOGLE_MAPS_API_KEY is not configured — rounds will use built-in procedural 360° scenes.'
          : null;

  const segWrap =
    'inline-flex flex-wrap gap-1 rounded-[10px] border border-white/[0.08] bg-[#0b0d14] p-1';
  const segItem = (active: boolean) =>
    `h-8 rounded-md px-3 text-[14px] font-medium ${
      active
        ? 'bg-[#1a1e28] text-[#eef0f5] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
        : 'text-[#8a91a3] hover:text-[#eef0f5]'
    }`;
  const btnPrimary =
    'inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-[#ff7a2f] px-5 text-[15px] font-medium text-[#1f0e03] shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] hover:bg-[#ff8d4d] disabled:opacity-50';
  const btnSecondary =
    'inline-flex h-11 items-center justify-center gap-2 rounded-[10px] border border-white/[0.08] bg-[#1a1e28] px-5 text-[15px] font-medium text-[#eef0f5] hover:bg-[#222734]';
  const inputCls =
    'h-10 w-full rounded-[10px] border border-white/[0.08] bg-[#0b0d14] px-3 text-[15px] text-[#eef0f5] placeholder:text-[#8a91a3]/60 focus:border-[#ff7a2f]/70 focus:outline-none';

  const modeCards: Array<{
    id: HubModeSelection;
    testId: string;
    title: string;
    subtitle: string;
    Icon: typeof Swords;
  }> = [
    {
      id: 'player_vs_ai',
      testId: 'mode-card-player_vs_ai',
      title: 'Player vs AI',
      subtitle: '1v1 duel or multi-model arena',
      Icon: Swords,
    },
    {
      id: 'pvp_ai',
      testId: 'mode-card-pvp_ai',
      title: 'Player vs Player vs AI',
      subtitle: 'Private friend room + AI bots',
      Icon: Users,
    },
    {
      id: 'pvp',
      testId: 'mode-card-pvp',
      title: 'Player vs Player',
      subtitle: 'Human-only private room',
      Icon: Users,
    },
    {
      id: 'solo',
      testId: 'mode-card-solo',
      title: 'Solo Practice',
      subtitle: 'Explore at your own pace',
      Icon: Compass,
    },
    {
      id: 'spectator',
      testId: 'mode-card-spectator',
      title: 'Spectator',
      subtitle: 'Watch AI models compete live',
      Icon: Eye,
    },
  ];

  return (
    <div className="geo-bg h-full w-full overflow-y-auto overflow-x-hidden page-scrollbar text-[#eef0f5]">
      {/* Top nav */}
      <nav className="mx-auto flex h-16 max-w-[1240px] items-center justify-between px-4 sm:px-8">
        <Logo />

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="welcome-mcp-badge"
            onClick={() => setSettingsModalTab('developer')}
            className="inline-flex h-8 items-center gap-2 rounded-lg px-3 text-[13px] text-[#a3a9b8] hover:bg-white/[0.05] hover:text-[#eef0f5]"
          >
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${statusDotCls}`}
            />
            <span>{statusChipLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsModalTab('general')}
            className="inline-flex h-8 items-center gap-2 rounded-lg px-3 text-[13px] text-[#a3a9b8] hover:bg-white/[0.05] hover:text-[#eef0f5]"
          >
            <Settings className="h-4 w-4" strokeWidth={1.5} />
            <span className="hidden sm:inline">Settings</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsModalTab('general')}
            title="Edit display name"
            aria-label="Edit display name"
            className="ml-1 grid h-8 w-8 place-items-center rounded-full bg-[#60a5fa] text-[12px] font-medium text-[#0b0d14] hover:opacity-90"
          >
            {getPlayerInitials(humanName)}
          </button>
        </div>
      </nav>

      {error && (
        <div className="mx-auto mb-4 max-w-[1240px] px-4 sm:px-8">
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-[#e5484d]/30 bg-[#e5484d]/[0.08] px-4 py-3 text-[14px] text-[#eef0f5]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={onClearError}
              aria-label="Dismiss"
              className="grid h-7 w-7 place-items-center rounded-md text-[#a3a9b8] hover:bg-white/10 hover:text-[#eef0f5]"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-[1240px] px-4 pb-16 sm:px-8">
        {/* Hero: text left, a finished round on the right */}
        <section className="geo-rise grid items-center gap-8 pt-6 pb-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-14 lg:pt-8 lg:pb-12">
          <div>
            <div className="geo-coord mb-4 text-[12px] text-[#8a91a3]">
              360° street view · humans vs AI models
            </div>
            <h1 className="max-w-[560px] text-[36px] font-medium leading-[1.06] tracking-[-0.02em] text-[#eef0f5] sm:text-[52px] sm:tracking-[-0.03em]">
              Where in the world are you?
            </h1>
            <p className="mt-4 max-w-[480px] text-[17px] leading-[26px] text-[#a3a9b8]">
              Drop into a random 360° street view, inspect signs and sun angles,
              and pin your guess on the map against friends or live AI models.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="quick-play-button"
                disabled={starting}
                onClick={handleQuickPlayVsAi}
                className={btnPrimary}
              >
                <Play className="h-4 w-4 fill-current" strokeWidth={1.5} />
                <span>{starting ? 'Starting…' : 'Quick play vs AI'}</span>
              </button>
              <button
                type="button"
                data-testid="welcome-next-step"
                onClick={scrollToSetup}
                className={btnSecondary}
              >
                <span>Configure match</span>
              </button>
              <button
                type="button"
                onClick={openJoinShortcut}
                className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-white/[0.08] bg-transparent px-4 text-[14px] font-medium text-[#a3a9b8] hover:border-white/20 hover:text-white"
              >
                <KeyRound className="h-4 w-4" strokeWidth={1.5} />
                <span>Have a room code?</span>
              </button>
            </div>
          </div>

          <RoundPreview />
        </section>

        {/* Step 1: Mode Selector Cards (pure <button> elements — no nested buttons) */}
        <section
          ref={setupSectionRef}
          aria-label="Game mode selection"
          className="mb-6"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[17px] font-medium text-[#eef0f5]">
              1. Choose mode
            </h2>
            <span className="text-[13px] text-[#8a91a3]">
              Pick how you want to play
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {modeCards.map((card) => {
              const active = modeSelection === card.id;
              const Icon = card.Icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  data-testid={card.testId}
                  aria-label={card.title}
                  aria-pressed={active}
                  onClick={() => {
                    setModeSelection(card.id);
                    if (card.id !== 'pvp' && card.id !== 'pvp_ai') {
                      setRoomTab('create');
                    }
                  }}
                  className={`geo-card flex flex-col items-start gap-1.5 p-4 text-left transition ${
                    active
                      ? 'border-[#ff7a2f]/80 bg-[#ff7a2f]/[0.08] shadow-[0_0_0_1px_rgba(255,122,47,0.5)]'
                      : 'hover:border-white/[0.18] hover:bg-[#141821]'
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] ${
                      active ? 'text-[#ff7a2f]' : 'text-[#a3a9b8]'
                    }`}
                    strokeWidth={1.5}
                  />
                  <span className="mt-1 text-[15px] font-medium text-[#eef0f5]">
                    {card.title}
                  </span>
                  <span className="text-[12px] leading-[17px] text-[#8a91a3]">
                    {card.subtitle}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Multiplayer Create vs Join Switcher (only shown for PvP / PvPvAI) */}
        {isMultiHuman && (
          <section className="geo-card mb-6 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-medium text-[#eef0f5]">
                  Multiplayer Room
                </h3>
                <p className="text-[13px] text-[#8a91a3]">
                  Host a new private lobby or enter a friend&apos;s 6-character
                  room code
                </p>
              </div>
              <div className={segWrap}>
                <button
                  type="button"
                  data-testid="switch-to-create-room"
                  aria-pressed={roomTab === 'create'}
                  onClick={() => setRoomTab('create')}
                  className={segItem(roomTab === 'create')}
                >
                  Create Room
                </button>
                <button
                  type="button"
                  data-testid="switch-to-join-room"
                  disabled={roomTab === 'join'}
                  onClick={() => {
                    setRoomTab('join');
                    setTimeout(() => joinInputRef.current?.focus(), 30);
                  }}
                  className={segItem(roomTab === 'join')}
                >
                  Join Room
                </button>
              </div>
            </div>

            {roomTab === 'join' && (
              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-white/[0.08] pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <div>
                  <label
                    htmlFor="join-room-code-input"
                    className="mb-1.5 block text-[13px] text-[#a3a9b8]"
                  >
                    Room Code
                  </label>
                  <input
                    ref={joinInputRef}
                    id="join-room-code-input"
                    type="text"
                    aria-label="Room Code"
                    placeholder="AB12CD or invite link"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text');
                      if (
                        pasted &&
                        (pasted.includes('://') ||
                          pasted.includes('?room=') ||
                          pasted.includes('/room/'))
                      ) {
                        e.preventDefault();
                        setJoinCode(extractRoomCodeInput(pasted));
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleJoinSubmit();
                    }}
                    className={`${inputCls} geo-coord uppercase`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="join-player-name-input"
                    className="mb-1.5 block text-[13px] text-[#a3a9b8]"
                  >
                    Player Name
                  </label>
                  <input
                    id="join-player-name-input"
                    type="text"
                    maxLength={40}
                    aria-label="Player Name"
                    value={humanName}
                    onChange={(e) => setHumanName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleJoinSubmit();
                    }}
                    className={inputCls}
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    data-testid="join-room-submit"
                    disabled={
                      starting || extractRoomCodeInput(joinCode).length === 0
                    }
                    onClick={handleJoinSubmit}
                    className={`${btnPrimary} h-10 w-full sm:w-auto`}
                  >
                    <span>Join Room</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Step 2: Match Configuration + Summary Sidebar (hidden while filling Join Room form) */}
        {!(isMultiHuman && roomTab === 'join') && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">
            {/* Opponents Card (shown whenever AI is relevant or Player vs AI submodes apply) */}
            {(modeSelection === 'player_vs_ai' || allowsAi) && (
              <div className="geo-card p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-[17px] font-medium text-[#eef0f5]">
                    {modeSelection === 'spectator'
                      ? 'AI Competitors'
                      : modeSelection === 'pvp_ai'
                        ? 'Room AI Opponents'
                        : 'AI Opponents'}
                  </h2>

                  {modeSelection === 'player_vs_ai' && (
                    <div className={segWrap}>
                      <button
                        type="button"
                        data-testid="submode-1v1"
                        onClick={() => setAiSubMode('1v1')}
                        className={segItem(aiSubMode === '1v1')}
                      >
                        1v1
                      </button>
                      <button
                        type="button"
                        data-testid="submode-ffa"
                        onClick={() => setAiSubMode('ffa')}
                        className={segItem(aiSubMode === 'ffa')}
                      >
                        Free-For-All
                      </button>
                    </div>
                  )}
                </div>

                {(providerTabs.length > 1 ||
                  availableEffortLevels.length > 0) && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
                    {providerTabs.length > 1 && (
                      <div className="inline-flex flex-wrap gap-1 rounded-[10px] border border-white/[0.08] bg-[#0b0d14] p-1">
                        {providerTabs.map((pt) => (
                          <button
                            key={pt.id}
                            type="button"
                            onClick={() => setProviderFilter(pt.id)}
                            className={`h-7 rounded-md px-2.5 text-[13px] font-medium ${
                              providerFilter === pt.id
                                ? 'bg-[#1a1e28] text-[#eef0f5] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                                : 'text-[#8a91a3] hover:text-[#eef0f5]'
                            }`}
                          >
                            {pt.label}{' '}
                            <span className="tabular text-[#8a91a3]">
                              {pt.count}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {availableEffortLevels.length > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] text-[#8a91a3]">
                          Effort
                        </span>
                        <div className="inline-flex rounded-[10px] border border-white/[0.08] bg-[#0b0d14] p-1 gap-0.5">
                          {availableEffortLevels.map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              data-testid={`effort-${lvl}`}
                              onClick={() => {
                                setDefaultEffort(lvl);
                                setModelEfforts({});
                              }}
                              className={`h-7 rounded-md px-2.5 text-[13px] font-medium ${
                                defaultEffort === lvl
                                  ? 'bg-[#1a1e28] text-[#eef0f5] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                                  : 'text-[#8a91a3] hover:text-[#eef0f5]'
                              }`}
                            >
                              {EFFORT_LABELS[lvl]}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Non-nested accessible model cards: sibling buttons inside a plain div */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {visibleModels.map((m) => {
                    const meta = getModelUiMeta(m.id, m.family, m.label, m);
                    const isOn = activeSelectedModels.includes(m.id);
                    const eff = getEffectiveEffort(
                      m,
                      defaultEffort,
                      modelEfforts
                    );
                    const hasCustomEffort = Boolean(modelEfforts[m.id]);
                    const canCycle = (m.supportedEfforts?.length ?? 0) > 1;
                    return (
                      <div
                        key={m.id}
                        className={`relative flex flex-col items-center rounded-xl border p-3 pt-6 text-center transition ${
                          isOn
                            ? 'border-[#ff7a2f]/70 bg-[#ff7a2f]/[0.06]'
                            : 'border-white/[0.08] hover:border-white/[0.18] hover:bg-white/[0.02]'
                        }`}
                      >
                        <span className="pointer-events-none absolute top-2 left-2.5 text-[11px] font-medium text-[#8a91a3]">
                          {meta.providerShort}
                        </span>
                        {isOn && (
                          <span className="pointer-events-none absolute top-2 right-2 grid h-5 w-5 place-items-center rounded-full bg-[#ff7a2f] text-[#1f0e03]">
                            <Check className="h-3 w-3" strokeWidth={2.5} />
                          </span>
                        )}

                        <button
                          type="button"
                          aria-pressed={isOn}
                          onClick={() => toggleModel(m.id)}
                          className="flex w-full flex-col items-center gap-2 rounded-lg pb-2 focus:outline-none"
                        >
                          <span
                            style={{ backgroundColor: meta.color }}
                            className="grid h-11 w-11 place-items-center rounded-full text-[14px] font-medium text-[#0b0d14]"
                          >
                            {meta.badge}
                          </span>
                          <span className="text-[14px] font-medium leading-tight text-[#eef0f5] line-clamp-2">
                            {meta.shortName}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={!canCycle}
                          aria-label={`Reasoning effort for ${meta.shortName}: ${EFFORT_LABELS[eff]}`}
                          title={
                            canCycle
                              ? `Cycle effort (${m.supportedEfforts.map((e) => EFFORT_LABELS[e]).join(', ')})`
                              : `Fixed effort: ${EFFORT_LABELS[eff]}`
                          }
                          onClick={() => {
                            if (canCycle) cycleModelEffort(m);
                          }}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            hasCustomEffort
                              ? 'border-[#ff7a2f]/50 bg-[#ff7a2f]/10 text-[#ff7a2f]'
                              : 'border-white/[0.08] bg-white/[0.02] text-[#8a91a3]'
                          } ${
                            canCycle
                              ? 'hover:border-white/20 hover:text-[#eef0f5]'
                              : 'cursor-default opacity-75'
                          }`}
                        >
                          <span>{EFFORT_LABELS[eff]}</span>
                          {canCycle && (
                            <RotateCw className="h-2.5 w-2.5" strokeWidth={1.5} />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {hiddenModelCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllModels((v) => !v)}
                    className="mt-3 -ml-2 inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[13px] text-[#a3a9b8] hover:bg-white/[0.05] hover:text-[#eef0f5]"
                  >
                    {showAllModels ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                        Show fewer models
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {hiddenModelCount} more model
                        {hiddenModelCount === 1 ? '' : 's'}
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            {/* Map Region Selector */}
            <div className="geo-card p-6">
              <h2 className="mb-4 text-[17px] font-medium text-[#eef0f5]">
                2. Map Region
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(['standard', 'big_cities', 'mountain_regions'] as const).map(
                  (loc) => {
                    const info = LOCATION_META[loc];
                    const active = locationMode === loc;
                    return (
                      <button
                        key={loc}
                        type="button"
                        aria-pressed={active}
                        data-testid={`location-${loc}`}
                        onClick={() => setLocationMode(loc)}
                        className={`overflow-hidden rounded-xl border text-left ${
                          active
                            ? 'border-[#ff7a2f]/70 shadow-[0_0_0_1px_rgba(255,122,47,0.7)]'
                            : 'border-white/[0.08] hover:border-white/[0.18]'
                        }`}
                      >
                        <WorldMap
                          dots={info.dots}
                          viewBox="0 8 360 150"
                          className="block h-[88px] w-full"
                        />
                        <div className="px-3 py-3">
                          <div className="text-[14px] font-medium text-[#eef0f5]">
                            {info.title}
                          </div>
                          <div className="mt-0.5 text-[12px] text-[#8a91a3]">
                            {info.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            {/* Rounds, Timer, Panorama Source & AI Limits */}
            <div className="geo-card p-6 space-y-5">
              <h2 className="text-[17px] font-medium text-[#eef0f5]">
                3. Match Rules &amp; Street Source
              </h2>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <span className="mb-2 block text-[13px] font-medium text-[#a3a9b8]">
                    Rounds
                  </span>
                  <div className={segWrap}>
                    {[3, 5, 10].map((r) => (
                      <button
                        key={r}
                        type="button"
                        data-testid={`rounds-${r}`}
                        aria-pressed={totalRounds === r}
                        onClick={() => setTotalRounds(r)}
                        className={`${segItem(totalRounds === r)} tabular min-w-12`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="setup-round-timer"
                    className="mb-2 block text-[13px] font-medium text-[#a3a9b8]"
                  >
                    Round Timer
                  </label>
                  <select
                    id="setup-round-timer"
                    aria-label="Round Timer"
                    value={
                      roundDurationSec === null
                        ? 'none'
                        : String(roundDurationSec)
                    }
                    onChange={(e) =>
                      setRoundDurationSec(
                        e.target.value === 'none'
                          ? null
                          : Number(e.target.value)
                      )
                    }
                    className={inputCls}
                  >
                    <option value="none">No limit</option>
                    <option value="10">10s</option>
                    <option value="30">30s</option>
                    <option value="60">1 min</option>
                    <option value="120">2 min</option>
                    <option value="180">3 min</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-white/[0.08] pt-5 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="setup-provider"
                    className="mb-2 block text-[13px] font-medium text-[#a3a9b8]"
                  >
                    Panorama Provider
                  </label>
                  <select
                    id="setup-provider"
                    aria-label="Panorama Provider"
                    value={provider}
                    onChange={(e) =>
                      setProvider(e.target.value as PanoramaProviderChoice)
                    }
                    className={inputCls}
                  >
                    <option value="auto">Auto (best available)</option>
                    <option value="open">Open 360° procedural</option>
                    <option value="wikimedia">
                      Wikimedia 360°{' '}
                      {health?.configuredProviders.wikimedia
                        ? '(configured)'
                        : '(procedural fallback)'}
                    </option>
                    <option value="mapillary">
                      Mapillary 360°{' '}
                      {health?.configuredProviders.mapillary
                        ? '(configured)'
                        : '(procedural fallback)'}
                    </option>
                    <option value="google">
                      Google Street View{' '}
                      {health?.configuredProviders.google
                        ? '(configured)'
                        : '(procedural fallback)'}
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="setup-step-cap"
                    className="mb-2 block text-[13px] font-medium text-[#a3a9b8]"
                  >
                    AI Step Cap
                  </label>
                  <select
                    id="setup-step-cap"
                    aria-label="Step Cap"
                    value={String(maxStepsPerRound)}
                    onChange={(e) =>
                      setMaxStepsPerRound(Number(e.target.value))
                    }
                    className={inputCls}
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
                    htmlFor="setup-ai-timeout"
                    className="mb-2 block text-[13px] font-medium text-[#a3a9b8]"
                  >
                    AI Turn Timeout
                  </label>
                  <select
                    id="setup-ai-timeout"
                    aria-label="AI Turn Timeout"
                    value={String(timeoutSec)}
                    onChange={(e) => setTimeoutSec(Number(e.target.value))}
                    className={inputCls}
                  >
                    <option value="60">60 seconds</option>
                    <option value="120">120 seconds</option>
                    <option value="180">180 seconds</option>
                    <option value="240">240 seconds</option>
                  </select>
                </div>
              </div>

              {providerFallbackHint && (
                <p className="rounded-xl border border-[#e3b65c]/25 bg-[#e3b65c]/[0.07] px-3.5 py-2 text-xs text-[#e3b65c]">
                  {providerFallbackHint}
                </p>
              )}
            </div>
          </div>

          {/* Sticky Summary & Launch Card */}
          <aside className="geo-card p-6 lg:sticky lg:top-6">
            <h3 className="mb-2 text-[17px] font-medium text-[#eef0f5]">
              Your game
            </h3>

            <dl className="divide-y divide-white/[0.06] text-[14px]">
              {[
                ['Opponents', opponentsSummaryText],
                ['Map', LOCATION_META[locationMode].title],
                ['Rounds', String(totalRounds)],
                ['Timer', formatDurationLabel(roundDurationSec)],
                ...(allowsAi
                  ? [
                      [
                        'Effort',
                        `${EFFORT_LABELS[defaultEffort]}${
                          Object.keys(modelEfforts).length > 0
                            ? ' (custom)'
                            : ''
                        }`,
                      ] as const,
                    ]
                  : []),
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-3">
                  <dt className="text-[#8a91a3]">{k}</dt>
                  <dd className="tabular text-right font-medium text-[#eef0f5]">
                    {v}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="flex items-center gap-4 border-t border-white/[0.06] pt-4">
              <div className="flex-1">
                <div className="flex items-center gap-2 text-[14px] font-medium text-[#eef0f5]">
                  <Coins className="h-4 w-4 text-[#a3a9b8]" strokeWidth={1.5} />
                  <span>Confidence Betting</span>
                </div>
                <div className="mt-0.5 text-[13px] text-[#8a91a3]">
                  Start with 1,000 chips and wager on each pin
                </div>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="betting-toggle"
                aria-label="Confidence Betting Mode"
                aria-checked={bettingEnabled}
                onClick={() => setBettingEnabled((v) => !v)}
                className={`relative h-6 w-11 shrink-0 rounded-full ${
                  bettingEnabled ? 'bg-[#ff7a2f]' : 'bg-[#2a2f3b]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-[#eef0f5] shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                    bettingEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {effectiveMode !== 'spectator' && (
              <div className="mt-5">
                <label
                  htmlFor="setup-display-name"
                  className="mb-2 block text-[13px] text-[#a3a9b8]"
                >
                  Your Name
                </label>
                <input
                  id="setup-display-name"
                  type="text"
                  aria-label="Your Name"
                  maxLength={40}
                  value={humanName}
                  onChange={(e) => setHumanName(e.target.value)}
                  className={inputCls}
                />
              </div>
            )}

            <button
              type="button"
              data-testid="play-button"
              disabled={starting}
              onClick={handleStartFromSetup}
              className={`${btnPrimary} mt-6 h-12 w-full text-[16px]`}
            >
              <Play className="h-4 w-4 fill-current" strokeWidth={1.5} />
              <span>{startButtonLabel}</span>
            </button>
          </aside>
        </div>
        )}

        {/* Quiet footer */}
        <footer className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-[#8a91a3]">
          {lastGame && (
            <>
              <span>
                Last game{' '}
                <span className="geo-coord text-[#a3a9b8]">
                  {lastGame.score.toLocaleString()} pts
                </span>{' '}
                · {formatOrdinalRank(lastGame.rank)} of {lastGame.totalPlayers}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <button
            type="button"
            onClick={() => setSettingsModalTab('developer')}
            className="inline-flex items-center gap-1 rounded-md hover:text-[#eef0f5]"
          >
            Developers: connect your own agent via MCP
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </footer>
      </main>

      {settingsModalTab && (
        <SettingsModal
          initialTab={settingsModalTab}
          humanName={humanName}
          provider={provider}
          maxStepsPerRound={maxStepsPerRound}
          timeoutSec={timeoutSec}
          health={health}
          mcpStatus={mcpStatus}
          agyRunner={agyRunner}
          onRefreshModels={onRefreshModels}
          onSaveGeneral={(patch) => {
            setHumanName(patch.humanName);
            setProvider(patch.provider);
            setMaxStepsPerRound(patch.maxStepsPerRound);
            setTimeoutSec(patch.timeoutSec);
            saveUserPreferences({
              humanName: patch.humanName,
              provider: patch.provider,
              maxStepsPerRound: patch.maxStepsPerRound,
              timeoutSec: patch.timeoutSec,
            });
          }}
          onClose={() => setSettingsModalTab(null)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hero moment: a finished round, drawn on the map                     */
/* ------------------------------------------------------------------ */

const PREVIEW_TARGET = {
  city: 'Cape Town',
  country: 'South Africa',
  lat: -33.92,
  lng: 18.42,
};

const PREVIEW_GUESSES = [
  { name: 'You', badge: 'YO', color: '#60a5fa', lat: -33.96, lng: 25.6 },
  {
    name: 'Claude Sonnet',
    badge: 'C',
    color: '#f59e0b',
    lat: -29.86,
    lng: 31.02,
  },
  {
    name: 'Gemini Hydrogen',
    badge: 'H',
    color: '#818cf8',
    lat: -34.6,
    lng: -58.38,
  },
]
  .map((g) => {
    const km = haversineDistanceKm(
      g.lat,
      g.lng,
      PREVIEW_TARGET.lat,
      PREVIEW_TARGET.lng
    );
    return { ...g, km, score: calculateScore(km) };
  })
  .sort((a, b) => b.score - a.score);

function formatCoord(lat: number, lng: number) {
  const ns = lat < 0 ? 'S' : 'N';
  const ew = lng < 0 ? 'W' : 'E';
  return `${Math.abs(lat).toFixed(2)}° ${ns}  ${Math.abs(lng).toFixed(2)}° ${ew}`;
}

function RoundPreview() {
  const [tx, ty] = project(PREVIEW_TARGET.lng, PREVIEW_TARGET.lat);
  const best = PREVIEW_GUESSES[0];

  return (
    <figure
      aria-label="Example round result"
      className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11141c] shadow-[0_24px_64px_rgba(0,0,0,0.45)]"
    >
      <div className="flex h-12 items-center justify-between border-b border-white/[0.06] px-5">
        <span className="text-[13px] text-[#a3a9b8]">
          Round 3 of 5 · {PREVIEW_TARGET.city}, {PREVIEW_TARGET.country}
        </span>
        <span className="geo-coord hidden text-[12px] text-[#8a91a3] sm:inline">
          {formatCoord(PREVIEW_TARGET.lat, PREVIEW_TARGET.lng)}
        </span>
      </div>

      <WorldMap viewBox="96 70 144 72" className="block aspect-[2/1] w-full">
        {PREVIEW_GUESSES.map((g) => {
          const [gx, gy] = project(g.lng, g.lat);
          return (
            <g key={g.name}>
              <line
                x1={gx}
                y1={gy}
                x2={tx}
                y2={ty}
                stroke={g.color}
                strokeOpacity="0.8"
                strokeWidth="1.25"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
              <circle
                cx={gx}
                cy={gy}
                r="1.5"
                fill={g.color}
                stroke="#0b0d14"
                strokeWidth="0.5"
              />
            </g>
          );
        })}
        {/* Control flag at the true location */}
        <g transform={`translate(${tx - 2.4} ${ty - 2.4}) scale(0.24)`}>
          <rect
            x="1"
            y="1"
            width="18"
            height="18"
            rx="3"
            fill="#eef0f5"
            stroke="#0b0d14"
            strokeWidth="1.5"
          />
          <path d="M19 1v15a3 3 0 0 1-3 3H1z" fill="#ff7a2f" />
        </g>
      </WorldMap>

      <ol className="divide-y divide-white/[0.06]">
        {PREVIEW_GUESSES.map((g, i) => (
          <li
            key={g.name}
            className="flex h-12 items-center gap-3 px-5 text-[14px]"
          >
            <span className="geo-coord w-4 text-[12px] text-[#8a91a3]">
              {i + 1}
            </span>
            <span
              style={{ backgroundColor: g.color }}
              className="grid h-6 w-6 place-items-center rounded-full text-[10px] font-medium text-[#0b0d14]"
            >
              {g.badge}
            </span>
            <span className="flex-1 truncate text-[#eef0f5]">{g.name}</span>
            <span className="geo-coord w-24 text-right text-[13px] text-[#a3a9b8]">
              {Math.round(g.km).toLocaleString()} km
            </span>
            <span
              className={`geo-coord w-16 text-right text-[13px] ${
                g === best ? 'text-[#ff7a2f]' : 'text-[#eef0f5]'
              }`}
            >
              {g.score.toLocaleString()}
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
