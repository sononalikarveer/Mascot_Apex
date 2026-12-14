'use client';

// When Axel gives a reminder (water by default): every N minutes, only while
// the workday runs (unless turned off), never during a break, a meeting or
// Do not disturb, never while you are typing or a popup is open, one at a time.
// Done / Skip / ignoring it start the next interval; Snooze asks again in 10
// minutes. Times and today's counts are saved per user in this browser and
// shared by all tabs (only the tab you are looking at shows the card).
// Axel off, or Apex in the background: the reminder comes as a notification
// instead (onNotify), so it is never lost.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MascotDnd, MascotReminder, MascotSettings } from './mascot-settings';

const SNOOZE_MIN = 10;
const CHECK_MS = 10 * 1000;
const TYPING_QUIET_MS = 4 * 1000; // wait this long after the last key press

interface ReminderState {
  v: 1;
  next: Record<string, number>; // when each reminder is next due (ms)
  day: string; // the day the counts are for, YYYY-MM-DD
  counts: Record<string, number>; // done today
}

const stateKey = (userId: string) => `apex.mascot.reminders.${userId}`;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function readState(userId: string): ReminderState {
  try {
    const raw = JSON.parse(window.localStorage.getItem(stateKey(userId)) ?? 'null');
    if (raw && raw.v === 1 && raw.next && raw.counts) {
      return raw.day === today() ? raw : { ...raw, day: today(), counts: {} };
    }
  } catch { /* storage blocked or bad value */ }
  return { v: 1, next: {}, day: today(), counts: {} };
}

function writeState(userId: string, state: ReminderState) {
  try { window.localStorage.setItem(stateKey(userId), JSON.stringify(state)); } catch { /* storage blocked */ }
}

const minutesOfDay = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Is this reminder meant to run right now (day and hours)? */
function inWindow(r: MascotReminder, now: Date): boolean {
  if (!r.days.includes(now.getDay())) return false;
  if (!r.from || !r.to) return true;
  const m = now.getHours() * 60 + now.getMinutes();
  const a = minutesOfDay(r.from), b = minutesOfDay(r.to);
  return a <= b ? m >= a && m < b : m >= a || m < b; // b < a: runs over midnight
}

/** Someone is busy: typing, in a text field, or in a popup. */
function userBusy(lastKeyAt: number): boolean {
  if (Date.now() - lastKeyAt < TYPING_QUIET_MS) return true;
  const el = document.activeElement as HTMLElement | null;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return true;
  return !!document.querySelector('[aria-modal="true"]');
}

export interface ActiveReminder {
  reminder: MascotReminder;
  shownAt: number;
  /** Done today, before this one. */
  count: number;
}

/**
 * The reminder to show now (or null), and what to do with the buttons.
 * workdayStatus: 'WORKING', 'ON_BREAK', … or null when unknown / not started.
 */
export function useMascotReminders({ userId, settings, dnd, workdayStatus, onNotify }: {
  userId: string | undefined;
  settings: MascotSettings | null;
  dnd: MascotDnd;
  workdayStatus: string | null;
  /** No card can be shown (Axel off, or Apex not in front): notify instead. */
  onNotify?: (r: MascotReminder) => void;
}) {
  const [active, setActive] = useState<ActiveReminder | null>(null);
  const lastKeyAt = useRef(0);
  useEffect(() => {
    const onKey = () => { lastKeyAt.current = Date.now(); };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // Can reminders run at all right now?
  const allowed = !!userId && !!settings && !settings.remindersPaused && !dnd
    && workdayStatus !== 'ON_BREAK' // breaks and meetings: quiet
    && (!settings.remindersWorkdayOnly || workdayStatus === 'WORKING');

  const latest = useRef({ allowed, settings, active, onNotify });
  latest.current = { allowed, settings, active, onNotify };

  const check = useCallback(() => {
    const { allowed: ok, settings: s, active: showing } = latest.current;
    if (!ok || !s || !userId || showing) return;
    const now = Date.now();
    const date = new Date(now);
    const state = readState(userId);
    let changed = false;
    let due: MascotReminder | null = null;
    for (const r of s.reminders) {
      if (!r.on || !inWindow(r, date)) continue;
      const every = r.everyMin * 60 * 1000;
      const next = state.next[r.id];
      // first time, or long out of date (app closed, overnight): start a fresh interval
      if (next === undefined || now - next > every || next - now > every) {
        state.next[r.id] = now + every;
        changed = true;
        continue;
      }
      if (next <= now && (!due || next < state.next[due.id])) due = r;
    }
    const front = document.visibilityState === 'visible';
    if (due && s.visible && front && !userBusy(lastKeyAt.current)) {
      // claim it, so another tab or a reload does not show it again
      state.next[due.id] = now + due.everyMin * 60 * 1000;
      changed = true;
      setActive({ reminder: due, shownAt: now, count: state.counts[due.id] ?? 0 });
    } else if (due && (!s.visible || !front)) {
      // Axel off, or Apex in the background: a notification instead of the card
      state.next[due.id] = now + due.everyMin * 60 * 1000;
      changed = true;
      latest.current.onNotify?.(due);
    }
    if (changed) writeState(userId, state);
  }, [userId]);

  useEffect(() => {
    if (!allowed) return;
    check();
    const t = window.setInterval(check, CHECK_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [allowed, check]);

  // Paused, Do not disturb, a break: put away a card that is showing.
  useEffect(() => { if (!allowed) setActive(null); }, [allowed]);

  const finish = useCallback((action: 'done' | 'snooze' | 'skip' | 'ignored') => {
    const a = latest.current.active;
    if (!a || !userId) return null;
    const state = readState(userId);
    const r = a.reminder;
    state.next[r.id] = Date.now() + (action === 'snooze' ? SNOOZE_MIN : r.everyMin) * 60 * 1000;
    if (action === 'done') state.counts[r.id] = (state.counts[r.id] ?? 0) + 1;
    writeState(userId, state);
    setActive(null);
    return { reminder: r, count: state.counts[r.id] ?? 0 };
  }, [userId]);

  /** Done today for each reminder (for the settings page). */
  const countsToday = useCallback((): Record<string, number> => (userId ? readState(userId).counts : {}), [userId]);

  return { active, finish, countsToday };
}

/** Today's counts without running the reminders (Settings page). */
export function readReminderCounts(userId: string): Record<string, number> {
  return readState(userId).counts;
}

/** "Try it now" in Settings: make this reminder due, so Axel shows it within a few seconds. */
export function makeReminderDueNow(userId: string, reminderId: string) {
  const state = readState(userId);
  state.next[reminderId] = Date.now() - 1000;
  writeState(userId, state);
}
