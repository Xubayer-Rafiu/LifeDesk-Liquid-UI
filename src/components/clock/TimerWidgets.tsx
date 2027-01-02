import React, { useEffect, useState } from 'react';
import { Pause, Pencil, PictureInPicture2, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { TimerItem } from '../../types';
import { formatDuration } from '../../lib/datetime';
import { getAlarmSoundLabel } from '../../lib/audio';
import { PreStartState } from '../../hooks/usePreStartCountdown';

export function getLiveTimerRemaining(timer: TimerItem, nowMs = Date.now()): number {
  if (timer.status === 'running' && timer.startedAt !== null) {
    return Math.max(0, timer.remainingMs - (nowMs - timer.startedAt));
  }
  return timer.remainingMs;
}

/**
 * Isolated countdown tick hook so only actively running timer components
 * re-render at 250ms cadence instead of re-rendering the entire ClockModule tree.
 */
function useRunningTick(isRunning: boolean): number {
  const [tickNow, setTickNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isRunning) return;
    let id: number | null = null;
    const start = () => {
      if (id !== null || document.visibilityState === 'hidden') return;
      setTickNow(Date.now());
      id = window.setInterval(() => setTickNow(Date.now()), 500);
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isRunning]);

  return isRunning ? tickNow : Date.now();
}

interface SelectedTimerFocusCardProps {
  timer: TimerItem;
  preparing: boolean;
  preStartState: PreStartState;
  tmPreStartEnabled: boolean;
  tmPreStartSeconds: number;
  onUnlockAudio: () => void;
  onRequestStart: (id: string, usePreStart: boolean, preStartSeconds: number) => void;
  onPause: (id: string) => void;
  onReset: (id: string) => void;
  onAddMinute: (id: string) => void;
  onCancelPreStart: () => void;
  onOpenFloating: (timer: TimerItem) => void;
}

export const SelectedTimerFocusCard: React.FC<SelectedTimerFocusCardProps> = React.memo(({
  timer,
  preparing,
  preStartState,
  tmPreStartEnabled,
  tmPreStartSeconds,
  onUnlockAudio,
  onRequestStart,
  onPause,
  onReset,
  onAddMinute,
  onCancelPreStart,
  onOpenFloating,
}) => {
  const tickNow = useRunningTick(timer.status === 'running');
  const radius = 104;
  const circumference = 2 * Math.PI * radius;

  if (preparing) {
    const prepProgress =
      preStartState.totalSeconds > 0
        ? preStartState.remainingMs / (preStartState.totalSeconds * 1000)
        : 0;
    const prepOffset = circumference * (1 - prepProgress);
    return (
      <div className="dn-glass-card lg:col-span-6 rounded-2xl border-[var(--dn-accent-border)] bg-[var(--dn-accent-soft)] p-8 flex flex-col items-center justify-center text-center">
        <p className="text-xs font-semibold text-[var(--dn-accent-text)]">
          Preparing to Start — {timer.label}
        </p>
        <p className="text-xs text-[var(--dn-muted)] mt-0.5">
          Full timer duration ({formatDuration(timer.durationMs)}) starts after countdown
        </p>

        <div className="relative mt-6 h-60 w-60 flex items-center justify-center">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 240 240">
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke="var(--dn-ring-track)"
              strokeWidth="10"
            />
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke="var(--dn-accent)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={prepOffset}
            />
          </svg>
          <div className="absolute flex flex-col items-center">
            <span className="ld-clock-digits ld-glass-num-lg tabular-nums text-6xl font-bold text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
              {preStartState.remainingSeconds}
            </span>
            <span className="text-[11px] font-medium text-[var(--dn-accent-text)] mt-1">
              Get ready
            </span>
          </div>
        </div>

        <div className="mt-6 flex w-full sm:w-auto items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onCancelPreStart}
            className="inline-flex min-h-[48px] sm:min-h-[42px] w-full sm:w-auto items-center justify-center gap-2 rounded-full border border-[var(--dn-control-border)] bg-[var(--dn-surface)] px-6 py-2.5 text-sm sm:text-xs font-semibold text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            Cancel Countdown
          </button>
        </div>
      </div>
    );
  }

  const liveRem = getLiveTimerRemaining(timer, tickNow);
  const progress = timer.durationMs > 0 ? liveRem / timer.durationMs : 0;
  const dashOffset = circumference * (1 - progress);
  const statusLabel =
    timer.status === 'running'
      ? 'Counting down'
      : timer.status === 'paused'
      ? 'Paused'
      : timer.status === 'completed'
      ? 'Completed'
      : 'Ready';
  const ringColor =
    timer.status === 'completed'
      ? 'var(--dn-data)'
      : timer.status === 'paused'
      ? 'var(--dn-warn)'
      : 'var(--dn-accent)';
  const statusTextColor =
    timer.status === 'completed'
      ? 'var(--dn-data-text)'
      : timer.status === 'paused'
      ? 'var(--dn-warn-text)'
      : 'var(--dn-accent-text)';

  const totalSecRem = Math.ceil(liveRem / 1000);
  const prevSecLabel =
    timer.status === 'running' && totalSecRem > 0
      ? `${String((totalSecRem + 1) % 60).padStart(2, '0')}s`
      : null;
  const nextSecLabel =
    timer.status === 'running' && totalSecRem > 1
      ? `${String((totalSecRem - 1) % 60).padStart(2, '0')}s`
      : null;

  return (
    <div className="dn-glass-card ld-clock-well lg:col-span-6 rounded-2xl p-8 flex flex-col items-center justify-center">
      <p className="font-display text-sm font-semibold text-[var(--dn-text)]">
        {timer.label}
      </p>
      <p className="text-xs text-[var(--dn-subtle)] mt-0.5">
        <span style={{ color: statusTextColor }} className="font-semibold">
          {statusLabel}
        </span>{' '}
        · {getAlarmSoundLabel(timer.sound)}
      </p>

      <div className="relative mt-6 h-64 w-64 flex items-center justify-center">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 240 240">
          <circle
            cx="120"
            cy="120"
            r={radius}
            fill="none"
            stroke="var(--dn-ring-track)"
            strokeWidth="12"
          />
          <circle
            cx="120"
            cy="120"
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="absolute flex flex-col items-center">
          {prevSecLabel && (
            <span className="tabular-nums text-xs font-medium text-[var(--dn-dim)] dark:text-[var(--accent-secondary)] dark:opacity-45">
              {prevSecLabel}
            </span>
          )}
          <span className="ld-clock-digits ld-glass-num-lg tabular-nums text-4xl font-bold tracking-tight text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
            {formatDuration(liveRem)}
          </span>
          {nextSecLabel && (
            <span className="tabular-nums text-xs font-medium text-[var(--dn-dim)] dark:text-[var(--accent-secondary)] dark:opacity-45">
              {nextSecLabel}
            </span>
          )}
        </div>
      </div>

      <div className="mt-6 flex w-full sm:w-auto flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-2.5">
        {timer.status === 'running' ? (
          <button
            type="button"
            onClick={() => onPause(timer.id)}
            className="inline-flex min-h-[54px] sm:min-h-[44px] sm:min-w-[120px] items-center justify-center gap-2 rounded-full bg-[var(--dn-accent)] px-6 py-2.5 text-base sm:text-xs font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
          >
            <Pause className="h-5 w-5 sm:h-3.5 sm:w-3.5" />
            Pause
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onUnlockAudio();
              const shouldDelay = timer.status !== 'paused' && tmPreStartEnabled;
              onRequestStart(timer.id, shouldDelay, tmPreStartSeconds);
            }}
            className="inline-flex min-h-[54px] sm:min-h-[44px] sm:min-w-[120px] items-center justify-center gap-2 rounded-full bg-[var(--dn-accent)] px-6 py-2.5 text-base sm:text-xs font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
          >
            <Play className="h-5 w-5 sm:h-3.5 sm:w-3.5" />
            {timer.status === 'paused' ? 'Resume' : 'Start'}
          </button>
        )}
        <div className="grid grid-cols-2 sm:flex gap-2.5">
          <button
            type="button"
            onClick={() => onAddMinute(timer.id)}
            className="min-h-[48px] sm:min-h-[44px] rounded-xl border border-[var(--dn-data-border)] bg-[var(--dn-data-soft)] px-4 py-2 text-sm sm:text-xs font-semibold text-[var(--dn-data-text)] hover:opacity-90 active:scale-[0.98] transition-colors cursor-pointer"
          >
            +1 min
          </button>
          <button
            type="button"
            onClick={() => {
              if (preparing) onCancelPreStart();
              onReset(timer.id);
            }}
            className="inline-flex min-h-[48px] sm:min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-4 py-2 text-sm sm:text-xs font-semibold text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] active:scale-[0.98] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            Reset
          </button>
        </div>
        <button
          type="button"
          onClick={() => onOpenFloating(timer)}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-4 py-2 text-xs font-semibold text-[var(--dn-data-text)] hover:bg-[var(--dn-data-soft)] transition-colors cursor-pointer"
        >
          <PictureInPicture2 className="h-3.5 w-3.5" />
          Open Floating Window
        </button>
      </div>
    </div>
  );
});
SelectedTimerFocusCard.displayName = 'SelectedTimerFocusCard';

interface SavedTimerRowProps {
  timer: TimerItem;
  active: boolean;
  preparing: boolean;
  preStartRemainingSeconds: number;
  tmPreStartEnabled: boolean;
  tmPreStartSeconds: number;
  onSelect: (id: string) => void;
  onUnlockAudio: () => void;
  onRequestStart: (id: string, usePreStart: boolean, preStartSeconds: number) => void;
  onPause: (id: string) => void;
  onCancelPreStart: () => void;
  onEdit: (timer: TimerItem) => void;
  onRequestDelete: (timer: TimerItem) => void;
}

export const SavedTimerRow: React.FC<SavedTimerRowProps> = React.memo(({
  timer,
  active,
  preparing,
  preStartRemainingSeconds,
  tmPreStartEnabled,
  tmPreStartSeconds,
  onSelect,
  onUnlockAudio,
  onRequestStart,
  onPause,
  onCancelPreStart,
  onEdit,
  onRequestDelete,
}) => {
  const tickNow = useRunningTick(timer.status === 'running');
  const rem = getLiveTimerRemaining(timer, tickNow);

  return (
    <div
      onClick={() => onSelect(timer.id)}
      className={`dn-glass-card flex items-center justify-between gap-4 rounded-2xl p-4 transition-colors cursor-pointer ${
        preparing
          ? 'border-[var(--dn-accent-border)] bg-[var(--dn-accent-soft)]'
          : active
          ? 'border-[var(--dn-data-border)] bg-[var(--dn-data-soft)]'
          : 'hover:border-[var(--dn-control-border)]'
      }`}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold text-[var(--dn-text)]">
            {timer.label}
          </span>
          <span
            className={`text-xs ${
              preparing
                ? 'font-semibold text-[var(--dn-accent-text)]'
                : timer.status === 'running'
                ? 'font-semibold text-[var(--dn-data-text)]'
                : 'text-[var(--dn-subtle)] capitalize'
            }`}
          >
            ·{' '}
            {preparing
              ? `Preparing (${preStartRemainingSeconds}s)`
              : timer.status === 'running'
              ? 'Counting down'
              : timer.status}
          </span>
        </div>
        <div className="ld-clock-digits ld-glass-num-sm mt-1 tabular-nums text-xl font-bold text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
          {formatDuration(rem)}
        </div>
      </div>
      <div
        className="flex items-center gap-1.5 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        {preparing ? (
          <button
            type="button"
            onClick={onCancelPreStart}
            className="rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface)] p-2 text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer"
            aria-label="Cancel pre-start countdown"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : timer.status === 'running' ? (
          <button
            type="button"
            onClick={() => onPause(timer.id)}
            className="rounded-xl bg-[var(--dn-warn)] p-2 text-[var(--dn-warn-fg)] hover:opacity-90 transition-colors cursor-pointer"
            aria-label="Pause timer"
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onUnlockAudio();
              const shouldDelay = timer.status !== 'paused' && tmPreStartEnabled;
              onSelect(timer.id);
              onRequestStart(timer.id, shouldDelay, tmPreStartSeconds);
            }}
            className="rounded-xl bg-[var(--dn-accent)] p-2 text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
            aria-label="Start timer"
          >
            <Play className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onEdit(timer)}
          className="rounded-xl p-2 text-[var(--dn-subtle)] hover:bg-[var(--dn-surface-hover)] hover:text-[var(--dn-text)] transition-colors cursor-pointer"
          aria-label="Edit timer"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onRequestDelete(timer)}
          className="rounded-xl p-2 text-[var(--dn-subtle)] hover:bg-[var(--dn-accent-soft)] hover:text-[var(--dn-accent-text)] transition-colors cursor-pointer"
          aria-label="Delete timer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
});
SavedTimerRow.displayName = 'SavedTimerRow';

interface CircularTimerCardProps {
  timer: TimerItem;
  selected: boolean;
  preparing: boolean;
  preStartState: PreStartState;
  tmPreStartEnabled: boolean;
  tmPreStartSeconds: number;
  onSelect: (id: string) => void;
  onUnlockAudio: () => void;
  onRequestStart: (id: string, usePreStart: boolean, preStartSeconds: number) => void;
  onPause: (id: string) => void;
  onReset: (id: string) => void;
  onAddMinute: (id: string) => void;
  onCancelPreStart: () => void;
  onEdit: (timer: TimerItem) => void;
  onRequestDelete: (timer: TimerItem) => void;
  onOpenFloating: (timer: TimerItem) => void;
}

export const CircularTimerCard: React.FC<CircularTimerCardProps> = React.memo(({
  timer,
  selected,
  preparing,
  preStartState,
  tmPreStartEnabled,
  tmPreStartSeconds,
  onSelect,
  onUnlockAudio,
  onRequestStart,
  onPause,
  onReset,
  onAddMinute,
  onCancelPreStart,
  onEdit,
  onRequestDelete,
  onOpenFloating,
}) => {
  const tickNow = useRunningTick(timer.status === 'running');
  const liveRem = getLiveTimerRemaining(timer, tickNow);

  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  const rawProgress = preparing
    ? preStartState.totalSeconds > 0
      ? preStartState.remainingMs / (preStartState.totalSeconds * 1000)
      : 0
    : timer.durationMs > 0
    ? liveRem / timer.durationMs
    : 0;

  const progress = Math.max(0, Math.min(1, rawProgress));
  const dashOffset = circumference * (1 - progress);

  const ringColor = preparing
    ? 'var(--dn-accent)'
    : timer.status === 'completed'
    ? 'var(--dn-data)'
    : timer.status === 'paused'
    ? 'var(--dn-warn)'
    : 'var(--dn-accent)';

  const statusText = preparing
    ? `Preparing (${preStartState.remainingSeconds}s)`
    : timer.status === 'running'
    ? 'Counting down'
    : timer.status === 'paused'
    ? 'Paused'
    : timer.status === 'completed'
    ? 'Completed'
    : 'Ready';

  const statusColor = preparing
    ? 'var(--dn-accent-text)'
    : timer.status === 'completed'
    ? 'var(--dn-data-text)'
    : timer.status === 'paused'
    ? 'var(--dn-warn-text)'
    : timer.status === 'running'
    ? 'var(--dn-data-text)'
    : 'var(--dn-subtle)';

  return (
    <div
      onClick={() => onSelect(timer.id)}
      className={`dn-glass-card flex flex-col justify-between rounded-2xl p-4 transition-colors cursor-pointer ${
        preparing
          ? 'border-[var(--dn-accent-border)] bg-[var(--dn-accent-soft)]'
          : selected
          ? 'border-[var(--dn-data-border)]'
          : 'hover:border-[var(--dn-control-border)]'
      }`}
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate font-display text-sm font-semibold text-[var(--dn-text)]">
            {timer.label}
          </h3>
          <p className="text-[11px] text-[var(--dn-subtle)]">
            <span className="font-semibold" style={{ color: statusColor }}>
              {statusText}
            </span>{' '}
            · Total {formatDuration(timer.durationMs)}
          </p>
        </div>

        <div
          className="flex items-center gap-0.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onOpenFloating(timer)}
            className="rounded-lg p-1.5 text-[var(--dn-subtle)] hover:bg-[var(--dn-surface-hover)] hover:text-[var(--dn-data-text)] transition-colors cursor-pointer"
            aria-label="Open floating timer window"
            title="Open Floating Window"
          >
            <PictureInPicture2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onEdit(timer)}
            className="rounded-lg p-1.5 text-[var(--dn-subtle)] hover:bg-[var(--dn-surface-hover)] hover:text-[var(--dn-text)] transition-colors cursor-pointer"
            aria-label="Edit timer"
            title="Edit timer"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRequestDelete(timer)}
            className="rounded-lg p-1.5 text-[var(--dn-subtle)] hover:bg-[var(--dn-accent-soft)] hover:text-[var(--dn-accent-text)] transition-colors cursor-pointer"
            aria-label="Delete timer"
            title="Delete timer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Circular Ring Gauge */}
      <div className="relative my-4 mx-auto flex h-36 w-36 items-center justify-center">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 140 140">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="var(--dn-ring-track)"
            strokeWidth="9"
          />
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="absolute flex flex-col items-center text-center">
          <span className="ld-clock-digits ld-glass-num-md tabular-nums text-2xl font-bold tracking-tight text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
            {preparing ? `${preStartState.remainingSeconds}s` : formatDuration(liveRem)}
          </span>
          <span className="text-[10px] font-medium text-[var(--dn-dim)]">
            {preparing ? 'Get ready' : `${Math.round(progress * 100)}%`}
          </span>
        </div>
      </div>

      {/* Individual Card Controls */}
      <div
        className="flex items-center justify-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        {preparing ? (
          <button
            type="button"
            onClick={onCancelPreStart}
            className="inline-flex flex-1 h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface)] px-3 text-xs font-semibold text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        ) : timer.status === 'running' ? (
          <button
            type="button"
            onClick={() => onPause(timer.id)}
            className="inline-flex flex-1 h-9 items-center justify-center gap-1.5 rounded-xl bg-[var(--dn-warn)] px-3 text-xs font-semibold text-[var(--dn-warn-fg)] hover:opacity-90 transition-colors cursor-pointer"
          >
            <Pause className="h-3.5 w-3.5" />
            Pause
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onUnlockAudio();
              const shouldDelay = timer.status !== 'paused' && tmPreStartEnabled;
              onSelect(timer.id);
              onRequestStart(timer.id, shouldDelay, tmPreStartSeconds);
            }}
            className="inline-flex flex-1 h-9 items-center justify-center gap-1.5 rounded-xl bg-[var(--dn-accent)] px-3 text-xs font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {timer.status === 'paused' ? 'Resume' : 'Start'}
          </button>
        )}
        <button
          type="button"
          onClick={() => onAddMinute(timer.id)}
          className="h-9 rounded-xl border border-[var(--dn-data-border)] bg-[var(--dn-data-soft)] px-2.5 text-xs font-semibold text-[var(--dn-data-text)] hover:opacity-90 transition-colors cursor-pointer"
          title="Add 1 minute"
        >
          +1m
        </button>
        <button
          type="button"
          onClick={() => {
            if (preparing) onCancelPreStart();
            onReset(timer.id);
          }}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer"
          aria-label="Reset timer"
          title="Reset timer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
});
CircularTimerCard.displayName = 'CircularTimerCard';
