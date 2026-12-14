'use client';

// Brain dump and timed reminders, kept in this browser per person (until they
// get a place on the server). Every change tells open pop-ups, the side panel
// and Axel at once, in this tab and in other tabs.

import { useEffect, useState } from 'react';

const CHANGED = 'apex:quick-access-store';

function read<T>(key: string): T[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(key) ?? '[]');
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
}
function write<T>(key: string, items: T[]) {
  try { window.localStorage.setItem(key, JSON.stringify(items)); } catch { /* storage blocked or full */ }
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: key }));
}
function useStored<T>(key: string | null): T[] {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    if (!key) { setItems([]); return; }
    const load = () => setItems(read<T>(key));
    load();
    const onChange = (e: Event) => { if ((e as CustomEvent).detail === key) load(); };
    const onStorage = (e: StorageEvent) => { if (e.key === key) load(); };
    window.addEventListener(CHANGED, onChange);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener(CHANGED, onChange); window.removeEventListener('storage', onStorage); };
  }, [key]);
  return items;
}
const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

// ── Brain dump ──────────────────────────────────────────────────────────────
export interface DumpItem { id: string; text: string; at: number }
export const DUMP_LIMIT = 50;
const dumpKey = (userId: string) => `apex.braindump.${userId}`;

export const useBrainDump = (userId: string | undefined) => useStored<DumpItem>(userId ? dumpKey(userId) : null);
export function addDump(userId: string, text: string): boolean {
  const items = read<DumpItem>(dumpKey(userId));
  if (items.length >= DUMP_LIMIT) return false;
  write(dumpKey(userId), [{ id: newId(), text: text.slice(0, 500), at: Date.now() }, ...items]);
  return true;
}
export function removeDump(userId: string, id: string) {
  write(dumpKey(userId), read<DumpItem>(dumpKey(userId)).filter((d) => d.id !== id));
}
export function clearDump(userId: string) { write(dumpKey(userId), []); }

// ── Timed reminders ─────────────────────────────────────────────────────────
export interface TimedReminder {
  id: string;
  text: string;
  /** When it is due (ms). */
  at: number;
  /** Shown but not answered: it waits in the list as missed. */
  missedAt?: number | null;
}
export const TIMED_LIMIT = 20;
const timedKey = (userId: string) => `apex.mascot.timed.${userId}`;

export const useTimedReminders = (userId: string | undefined) => useStored<TimedReminder>(userId ? timedKey(userId) : null);
export function addTimed(userId: string, text: string, at: number): boolean {
  const items = read<TimedReminder>(timedKey(userId));
  if (items.length >= TIMED_LIMIT) return false;
  write(timedKey(userId), [...items, { id: newId(), text: text.slice(0, 120), at, missedAt: null }].sort((a, b) => a.at - b.at));
  return true;
}
export function removeTimed(userId: string, id: string) {
  write(timedKey(userId), read<TimedReminder>(timedKey(userId)).filter((r) => r.id !== id));
}
export function snoozeTimed(userId: string, id: string, minutes: number) {
  write(timedKey(userId), read<TimedReminder>(timedKey(userId))
    .map((r) => (r.id === id ? { ...r, at: Date.now() + minutes * 60_000, missedAt: null } : r))
    .sort((a, b) => a.at - b.at));
}
export function markTimedMissed(userId: string, id: string) {
  write(timedKey(userId), read<TimedReminder>(timedKey(userId)).map((r) => (r.id === id ? { ...r, missedAt: Date.now() } : r)));
}
