import { useEffect, useRef, useState } from 'react';
import { Check, Home, Link2, Menu, Settings, Terminal, WifiOff } from 'lucide-react';
import type { PublicGameState } from '@geoguessr-mcp/shared';
import {
  buildRoomInviteUrl,
  copyTextToClipboard,
} from '../lib/playerSession';

export interface TopHudProps {
  state: PublicGameState;
  wsConnected: boolean;
  isHost?: boolean;
  onOpenSettings: () => void;
  onOpenDeveloper?: () => void;
  onReturnHome: () => void;
}

function formatTime(sec: number | null): string {
  if (sec === null) return 'No limit';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function TopHud({
  state,
  wsConnected,
  isHost = true,
  onOpenSettings,
  onOpenDeveloper,
  onReturnHome,
}: TopHudProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const timerUrgent =
    state.timeRemainingSec !== null && state.timeRemainingSec <= 15;
  const timerWarn =
    state.timeRemainingSec !== null &&
    state.timeRemainingSec <= 30 &&
    !timerUrgent;

  const isMultiHuman =
    state.mode === 'pvp' ||
    state.mode === 'pvp_ai' ||
    (state.humans && state.humans.length > 1);

  const mcpStatus = state.mcpStatus;
  const mcpLabel =
    mcpStatus?.status === 'connected'
      ? `MCP Connected (${mcpStatus.activeMcpAgents})`
      : mcpStatus?.status === 'bridge_ready'
        ? 'MCP Ready'
        : 'MCP Offline';
  const mcpDotCls =
    mcpStatus?.status === 'connected'
      ? 'bg-[#4cc38a]'
      : mcpStatus?.status === 'bridge_ready'
        ? 'bg-[#e3b65c]'
        : 'bg-[#8a91a3]';

  return (
    <header className="pointer-events-none absolute top-3 sm:top-4 left-3 sm:left-4 right-3 sm:right-4 z-30 flex flex-wrap items-start justify-between gap-2 select-none">
      {/* Left: Quick Home + Menu button + Reconnecting indicator */}
      <div
        ref={menuRef}
        className="pointer-events-auto relative flex items-center gap-1.5 sm:gap-2"
      >
        <button
          type="button"
          data-testid="quick-return-home"
          aria-label="Return to Home"
          title="Return to Home"
          onClick={onReturnHome}
          className="geo-glass inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-2.5 text-[13px] sm:text-[14px] font-semibold text-[#eef0f5] hover:border-white/25 transition"
        >
          <Home className="h-4 w-4 text-[#8a91a3]" />
          <span className="hidden md:inline">Home</span>
        </button>

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((v) => !v)}
          className="geo-glass inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 sm:py-2.5 text-[13px] sm:text-[14px] font-semibold text-[#eef0f5] hover:border-white/25 transition"
        >
          <Menu className="h-4 w-4 text-[#8a91a3]" />
          <span className="hidden sm:inline">Menu</span>
        </button>

        {!wsConnected && (
          <div className="geo-glass inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-[#f2777b] border-[#e5484d]/30">
            <WifiOff className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reconnecting…</span>
          </div>
        )}

        {menuOpen && (
          <div
            role="menu"
            className="absolute top-12 left-0 w-56 rounded-2xl border border-white/15 bg-[#11141c]/95 p-1.5 shadow-2xl backdrop-blur-md"
          >
            {isHost && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSettings();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#eef0f5] hover:bg-white/10 transition"
              >
                <Settings className="h-4 w-4 text-[#8a91a3]" />
                <span>Change settings</span>
              </button>
            )}
            {onOpenDeveloper && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenDeveloper();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#eef0f5] hover:bg-white/10 transition"
              >
                <Terminal className="h-4 w-4 text-[#8a91a3]" />
                <span>Developer &amp; MCP</span>
              </button>
            )}
            <div className="my-1 h-px bg-white/10" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onReturnHome();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#f2777b] hover:bg-[#e5484d]/10 transition"
            >
              <Home className="h-4 w-4" />
              <span>Leave game</span>
            </button>
          </div>
        )}
      </div>

      {/* Center: Clean Stat Bar (Round, Time, Score [+ Chips if betting]) */}
      <div className="pointer-events-auto geo-glass flex items-stretch overflow-hidden">
        <div className="px-2.5 sm:px-5 py-1.5 sm:py-2 text-center border-r border-white/10">
          <small className="block text-[11px] sm:text-[12px] text-[#8a91a3]">
            Round
          </small>
          <b className="text-[16px] sm:text-[22px] font-semibold text-white leading-tight tabular">
            {state.currentRoundNumber} / {state.totalRounds}
          </b>
        </div>

        <div
          className={`px-2.5 sm:px-5 py-1.5 sm:py-2 text-center ${
            state.mode !== 'spectator' || state.bettingEnabled
              ? 'border-r border-white/10'
              : ''
          }`}
        >
          <small className="block text-[11px] sm:text-[12px] text-[#8a91a3]">
            Time
          </small>
          <b
            className={`text-[16px] sm:text-[22px] font-semibold leading-tight font-mono tabular ${
              timerUrgent
                ? 'text-[#e5484d]'
                : timerWarn
                  ? 'text-[#e3b65c]'
                  : 'text-white'
            }`}
          >
            {formatTime(state.timeRemainingSec)}
          </b>
        </div>

        {state.mode !== 'spectator' && (
          <div
            className={`px-2.5 sm:px-5 py-1.5 sm:py-2 text-center ${
              state.bettingEnabled ? 'border-r border-white/10' : ''
            }`}
          >
            <small className="block max-w-[110px] truncate text-[11px] sm:text-[12px] text-[#8a91a3]">
              {state.human.name || 'Score'}
            </small>
            <b className="text-[16px] sm:text-[22px] font-semibold text-white leading-tight tabular">
              {state.human.totalScore.toLocaleString()}
            </b>
          </div>
        )}

        {state.bettingEnabled && state.mode !== 'spectator' && (
          <div
            data-testid="top-hud-chips"
            className="px-2.5 sm:px-5 py-1.5 sm:py-2 text-center"
          >
            <small className="block text-[11px] sm:text-[12px] text-[#8a91a3]">
              Chips
            </small>
            <b className="text-[16px] sm:text-[22px] font-semibold text-[#e3b65c] leading-tight tabular">
              {state.human.chips.toLocaleString()}
            </b>
          </div>
        )}
      </div>

      {/* Right: Live MCP Status Badge + Room Code & Invite Link Pill */}
      <div className="pointer-events-auto flex items-center justify-end gap-1.5 sm:gap-2">
        <button
          type="button"
          data-testid="live-mcp-badge"
          onClick={() => onOpenDeveloper?.()}
          title="Developer & MCP connection status"
          className="geo-glass inline-flex items-center gap-2 px-2.5 sm:px-3 py-2 sm:py-2.5 text-[12px] sm:text-[13px] font-medium text-[#a3a9b8] hover:border-white/25 hover:text-white transition"
        >
          <span className={`inline-block h-2 w-2 rounded-full ${mcpDotCls}`} />
          <span>{mcpLabel}</span>
        </button>

        {isMultiHuman && state.roomCode && (
          <button
            type="button"
            data-testid="room-code"
            aria-label={`Room Code ${state.roomCode}`}
            title="Copy invite link"
            onClick={() => {
              const link = buildRoomInviteUrl(state.roomCode || '');
              void copyTextToClipboard(link).then((ok) => {
                if (!ok) return;
                setCopiedInvite(true);
                if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                copyTimerRef.current = setTimeout(
                  () => setCopiedInvite(false),
                  1800
                );
              });
            }}
            className="geo-glass inline-flex items-center gap-2 px-3 py-2 sm:py-2.5 text-[13px] sm:text-[14px] text-[#eef0f5] hover:border-white/25 transition"
          >
            <span className="hidden sm:inline text-[#8a91a3]">Room</span>
            <b className="font-mono font-medium text-white select-all">
              {state.roomCode}
            </b>
            <span className="text-[#8a91a3]">·</span>
            {copiedInvite ? (
              <Check className="h-4 w-4 text-[#ff7a2f]" />
            ) : (
              <Link2 className="h-4 w-4 text-[#8a91a3]" />
            )}
          </button>
        )}
      </div>
    </header>
  );
}
