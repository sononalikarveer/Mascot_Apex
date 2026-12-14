'use client';

// Axel's settings for one user, saved in this browser (localStorage). The
// Settings page writes them; the dashboard layout reads them and passes them to
// the mascot, which follows changes at once (same tab and other tabs).

import { useCallback, useEffect, useState } from 'react';
import { markMascotUsed } from './mascot-usage';

export type MascotSize = 'small' | 'medium' | 'large';
export type MascotLevel = 'little' | 'moderate' | 'high';
export type MascotCelebration = 'small' | 'normal' | 'big';
export type ReminderIcon = 'water' | 'stretch' | 'eyes' | 'coffee' | 'walk' | 'bell';
export const REMINDER_ICONS: ReminderIcon[] = ['water', 'stretch', 'eyes', 'coffee', 'walk', 'bell'];

/** A repeating reminder Axel gives you (water by default). */
export interface MascotReminder {
  id: string;
  label: string; // short name, e.g. "Water"
  message: string; // what Axel says
  icon: ReminderIcon;
  everyMin: number; // repeat every … minutes
  /** Optional active hours, "HH:MM" (both or neither). */
  from: string | null;
  to: string | null;
  /** Days it runs, 0 = Sunday … 6 = Saturday. */
  days: number[];
  on: boolean;
  /** Count how many times today it was done, toward this goal (0 = don't count). */
  goal: number;
}

/** A keyboard shortcut you set up: Alt (+ Shift) + a letter or number. */
export interface MascotShortcut {
  id: string;
  /** KeyboardEvent.code, e.g. "KeyN" or "Digit3". */
  code: string;
  shift: boolean;
  /** What it does: "slot:0"…"slot:7" (a wheel slot), "dnd", "summon", "wheel", "hide", "break", "meeting". */
  action: string;
}
export const MAX_SHORTCUTS = 4;

export const MAX_REMINDERS = 5;
/** How often a reminder can repeat, in minutes. */
export const REMINDER_EVERY = [15, 30, 45, 60, 90, 120, 180, 240] as const;
export const WATER_REMINDER: MascotReminder = {
  id: 'water', label: 'Water', message: 'Time for a glass of water 💧', icon: 'water',
  everyMin: 30, from: null, to: null, days: [0, 1, 2, 3, 4, 5, 6], on: true, goal: 8,
};

/** The individual behaviours an interaction level switches on or off. */
export interface MascotBehaviour {
  greeting: boolean; // says hello when you log in
  welcomeBack: boolean; // says hello when you come back after a while away
  idleMoves: boolean; // waves or thinks now and then on his own
  noticeCursor: boolean; // leans toward the cursor when it comes close
  celebration: MascotCelebration; // how big he reacts to a win (ticket approved...)
  jetpack: boolean; // right mouse button starts the jetpack
  shortcuts: boolean; // Alt+A calls him, Alt+W opens the wheel
}

export interface MascotSettings {
  v: 1;
  visible: boolean;
  size: MascotSize;
  startMinimised: boolean;
  /** A preset, or 'custom' when the switches under "Customise" were changed. */
  level: MascotLevel | 'custom';
  custom: MascotBehaviour;
  /** Do not disturb: the usual length (minutes) and the three quick choices. */
  dndDefault: number;
  dndOptions: [number, number, number];
  /** Reminders paused from the wheel. */
  remindersPaused: boolean;
  /** Your reminders (up to 5). */
  reminders: MascotReminder[];
  /** Reminders only while your workday is running (after Start Work). */
  remindersWorkdayOnly: boolean;
  /** Your own Alt shortcuts (up to 4). */
  shortcuts: MascotShortcut[];
  /** "Quiet tips today": no tips until this time (ms), or null. */
  tipsQuietUntil: number | null;
  /** Tip categories turned off ("No more like this"): pages, apex, axel, warnings. */
  tipCategoriesOff: string[];
}

/** The lengths offered for Do not disturb, in minutes. */
export const DND_LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240] as const;

export const LEVEL_PRESETS: Record<MascotLevel, MascotBehaviour> = {
  little: { greeting: false, welcomeBack: false, idleMoves: false, noticeCursor: false, celebration: 'small', jetpack: true, shortcuts: true },
  moderate: { greeting: true, welcomeBack: true, idleMoves: true, noticeCursor: true, celebration: 'normal', jetpack: true, shortcuts: true },
  high: { greeting: true, welcomeBack: true, idleMoves: true, noticeCursor: true, celebration: 'big', jetpack: true, shortcuts: true },
};

export const DEFAULT_MASCOT_SETTINGS: MascotSettings = {
  v: 1,
  visible: true,
  size: 'medium',
  startMinimised: false,
  level: 'moderate',
  custom: LEVEL_PRESETS.moderate,
  dndDefault: 60,
  dndOptions: [30, 60, 180],
  remindersPaused: false,
  reminders: [WATER_REMINDER],
  remindersWorkdayOnly: true,
  shortcuts: [],
  tipsQuietUntil: null,
  tipCategoriesOff: [],
};

/** "45 min", "1 hour", "1.5 hours". */
export function minutesLabel(m: number): string {
  if (m < 60) return `${m} min`;
  const h = m / 60;
  return `${h} ${h === 1 ? 'hour' : 'hours'}`;
}
/** "45m", "1h", "1.5h". */
export const minutesShort = (m: number) => (m < 60 ? `${m}m` : `${m / 60}h`);

/** Mascot height in pixels for each size. */
export const MASCOT_HEIGHTS: Record<MascotSize, number> = { small: 180, medium: 226, large: 270 };

/** What he actually does: the preset, or the custom switches. */
export function behaviourOf(s: MascotSettings): MascotBehaviour {
  return s.level === 'custom' ? s.custom : LEVEL_PRESETS[s.level];
}

const SETTINGS_EVENT = 'apex:mascot-settings';
const RESET_EVENT = 'apex:mascot-reset-position';
const settingsKey = (userId: string) => `apex.mascot.settings.${userId}`;
/** Where the mascot keeps its position (see the storageKey passed to it). */
export const mascotPlacementKey = (userId: string) => `apex.mascot.${userId}`;

const DND_EVENT = 'apex:mascot-dnd';
const dndKey = (userId: string) => `apex.mascot.dnd.${userId}`;

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;
const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);

const TIME = /^([01]d|2[0-3]):[0-5]d$/;
function readReminder(r: any): MascotReminder | null {
  if (!r || typeof r.id !== 'string' || typeof r.label !== 'string' || typeof r.message !== 'string') return null;
  const from = typeof r.from === 'string' && TIME.test(r.from) ? r.from : null;
  const to = typeof r.to === 'string' && TIME.test(r.to) ? r.to : null;
  return {
    id: r.id,
    label: r.label.slice(0, 24),
    message: r.message.slice(0, 120),
    icon: oneOf(r.icon, REMINDER_ICONS, 'bell'),
    everyMin: REMINDER_EVERY.includes(r.everyMin) ? r.everyMin : 30,
    from: from && to ? from : null,
    to: from && to ? to : null,
    days: Array.isArray(r.days) ? r.days.filter((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6) : [0, 1, 2, 3, 4, 5, 6],
    on: bool(r.on, true),
    goal: Number.isInteger(r.goal) && r.goal >= 0 && r.goal <= 20 ? r.goal : 0,
  };
}

export function readMascotSettings(userId: string): MascotSettings {
  try {
    const raw = JSON.parse(window.localStorage.getItem(settingsKey(userId)) ?? 'null');
    if (!raw || raw.v !== 1) return DEFAULT_MASCOT_SETTINGS;
    const d = DEFAULT_MASCOT_SETTINGS;
    const c = raw.custom ?? {};
    return {
      v: 1,
      visible: bool(raw.visible, d.visible),
      size: oneOf(raw.size, ['small', 'medium', 'large'] as const, d.size),
      startMinimised: bool(raw.startMinimised, d.startMinimised),
      level: oneOf(raw.level, ['little', 'moderate', 'high', 'custom'] as const, d.level),
      custom: {
        greeting: bool(c.greeting, d.custom.greeting),
        welcomeBack: bool(c.welcomeBack, d.custom.welcomeBack),
        idleMoves: bool(c.idleMoves, d.custom.idleMoves),
        noticeCursor: bool(c.noticeCursor, d.custom.noticeCursor),
        celebration: oneOf(c.celebration, ['small', 'normal', 'big'] as const, d.custom.celebration),
        jetpack: bool(c.jetpack, d.custom.jetpack),
        shortcuts: bool(c.shortcuts, d.custom.shortcuts),
      },
      dndDefault: DND_LENGTHS.includes(raw.dndDefault) ? raw.dndDefault : d.dndDefault,
      dndOptions: Array.isArray(raw.dndOptions) && raw.dndOptions.length === 3 && raw.dndOptions.every((m: number) => DND_LENGTHS.includes(m as never))
        ? [raw.dndOptions[0], raw.dndOptions[1], raw.dndOptions[2]] : d.dndOptions,
      remindersPaused: bool(raw.remindersPaused, d.remindersPaused),
      reminders: Array.isArray(raw.reminders) ? raw.reminders.map(readReminder).filter(Boolean).slice(0, MAX_REMINDERS) as MascotReminder[] : d.reminders,
      remindersWorkdayOnly: bool(raw.remindersWorkdayOnly, d.remindersWorkdayOnly),
      shortcuts: Array.isArray(raw.shortcuts)
        ? raw.shortcuts.filter((k: any) => k && typeof k.id === 'string' && typeof k.code === 'string' && typeof k.action === 'string')
          .map((k: any) => ({ id: k.id, code: k.code, shift: k.shift === true, action: k.action })).slice(0, MAX_SHORTCUTS)
        : d.shortcuts,
      tipsQuietUntil: typeof raw.tipsQuietUntil === 'number' && raw.tipsQuietUntil > Date.now() ? raw.tipsQuietUntil : null,
      tipCategoriesOff: Array.isArray(raw.tipCategoriesOff) ? raw.tipCategoriesOff.filter((c: unknown) => typeof c === 'string') : d.tipCategoriesOff,
    };
  } catch {
    return DEFAULT_MASCOT_SETTINGS; // storage blocked or bad value
  }
}

export function writeMascotSettings(userId: string, settings: MascotSettings) {
  try { window.localStorage.setItem(settingsKey(userId), JSON.stringify(settings)); } catch { /* storage blocked */ }
  window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: { userId } }));
}

/** Put Axel back in his starting spot (bottom right). */
export function resetMascotPosition(userId: string) {
  try { window.localStorage.removeItem(mascotPlacementKey(userId)); } catch { /* storage blocked */ }
  window.dispatchEvent(new CustomEvent(RESET_EVENT, { detail: { userId } }));
}

/**
 * The user's mascot settings, kept up to date when they change (this tab or
 * another one). `settings` is null until loaded in the browser, so the mascot
 * never flashes with the defaults first. `resetKey` goes up each time the
 * position is reset.
 */
export function useMascotSettings(userId: string | undefined) {
  const [settings, setSettings] = useState<MascotSettings | null>(null);
  const [resetKey, setResetKey] = useState(0);

  useEffect(() => {
    if (!userId) { setSettings(null); return; }
    setSettings(readMascotSettings(userId));
    const reload = () => setSettings(readMascotSettings(userId));
    const onSettings = (e: Event) => { if ((e as CustomEvent).detail?.userId === userId) reload(); };
    const onReset = (e: Event) => { if ((e as CustomEvent).detail?.userId === userId) setResetKey((k) => k + 1); };
    const onStorage = (e: StorageEvent) => { if (e.key === settingsKey(userId)) reload(); };
    window.addEventListener(SETTINGS_EVENT, onSettings);
    window.addEventListener(RESET_EVENT, onReset);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SETTINGS_EVENT, onSettings);
      window.removeEventListener(RESET_EVENT, onReset);
      window.removeEventListener('storage', onStorage);
    };
  }, [userId]);

  const update = useCallback((changes: Partial<MascotSettings>) => {
    if (!userId) return;
    const next = { ...readMascotSettings(userId), ...changes };
    writeMascotSettings(userId, next);
    setSettings(next);
  }, [userId]);

  return { settings, update, resetKey };
}

// ── Do not disturb ────────────────────────────────────────────────────────────
// Axel steps away until a time, or until you bring him back. Kept apart from the
// settings because it is a moment, not a preference. Survives page reloads and
// is shared by all tabs.

/** null = not in Do not disturb; until null = until you bring him back. */
export type MascotDnd = { until: number | null } | null;

function readDnd(userId: string): MascotDnd {
  try {
    const raw = JSON.parse(window.localStorage.getItem(dndKey(userId)) ?? 'null');
    if (!raw || !('until' in raw)) return null;
    if (raw.until === null) return { until: null };
    if (typeof raw.until === 'number' && raw.until > Date.now()) return { until: raw.until };
  } catch { /* storage blocked or bad value */ }
  return null;
}

function writeDnd(userId: string, dnd: MascotDnd) {
  try {
    if (dnd) window.localStorage.setItem(dndKey(userId), JSON.stringify(dnd));
    else window.localStorage.removeItem(dndKey(userId));
  } catch { /* storage blocked */ }
  window.dispatchEvent(new CustomEvent(DND_EVENT, { detail: { userId } }));
}

/** Do not disturb for this user: start it (minutes, or null = until I'm back), end it. */
export function useMascotDnd(userId: string | undefined) {
  const [dnd, setDnd] = useState<MascotDnd>(null);
  useEffect(() => {
    if (!userId) { setDnd(null); return; }
    const reload = () => setDnd(readDnd(userId));
    reload();
    const onDnd = (e: Event) => { if ((e as CustomEvent).detail?.userId === userId) reload(); };
    const onStorage = (e: StorageEvent) => { if (e.key === dndKey(userId)) reload(); };
    window.addEventListener(DND_EVENT, onDnd);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener(DND_EVENT, onDnd); window.removeEventListener('storage', onStorage); };
  }, [userId]);

  // the time is up: he comes back
  useEffect(() => {
    if (!userId || !dnd || dnd.until === null) return;
    const t = window.setTimeout(() => writeDnd(userId, null), Math.max(0, dnd.until - Date.now()));
    return () => window.clearTimeout(t);
  }, [userId, dnd]);

  const start = useCallback((minutes: number | null) => {
    if (!userId) return;
    writeDnd(userId, { until: minutes === null ? null : Date.now() + minutes * 60 * 1000 });
    markMascotUsed(userId, 'dnd');
  }, [userId]);
  const end = useCallback(() => { if (userId) writeDnd(userId, null); }, [userId]);
  return { dnd, start, end };
}

/** The end of today (local time), for "quiet tips today". */
export function endOfToday(): number {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}
