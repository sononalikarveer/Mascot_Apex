'use client';

// Reminders, as a quick pop-up:
// - one-time reminders at a time you pick ("Call the vendor at 3:00"), or in
//   15 min / 30 min / 1 hour. Axel holds the card up when it is due (after Do
//   not disturb, if it is on). Kept in this browser for now.
// - your repeating reminders (water, stretch...) from Settings → Mascot, with
//   pause / resume.

import { useEffect, useState } from 'react';
import { AlarmClock, Bell, Pause, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { addTimed, removeTimed, TIMED_LIMIT, useTimedReminders } from './quick-access-stores';

/** Repeating reminders, handed in by the app layout (they live in Axel's settings). */
export interface RepeatingReminders {
  items: { id: string; label: string; every: number }[];
  paused: boolean;
  workdayOnly: boolean;
  setPaused: (paused: boolean) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function until(at: number, now: number) {
  const m = Math.round((at - now) / 60_000);
  if (m <= 0) return 'now';
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  return `in ${h}h${m % 60 ? ` ${m % 60}m` : ''}`;
}
const dayOf = (at: number) => {
  const d = new Date(at); const t = new Date();
  if (d.toDateString() === t.toDateString()) return '';
  t.setDate(t.getDate() + 1);
  return d.toDateString() === t.toDateString() ? 'Tomorrow, ' : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, `;
};
const every = (m: number) => (m % 60 === 0 ? `every ${m / 60 === 1 ? 'hour' : `${m / 60} hours`}` : `every ${m} min`);

export function RemindersQuick({ userId, repeating, onOpenPage, onStatus, autoFocus = true }: {
  userId: string;
  autoFocus?: boolean;
  repeating?: RepeatingReminders;
  onOpenPage: (href: string) => void;
  onStatus?: (line: string) => void;
}) {
  const items = useTimedReminders(userId);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 15_000); return () => window.clearInterval(t); }, []);
  const [text, setText] = useState('');
  const [time, setTime] = useState(() => { const d = new Date(Date.now() + 30 * 60_000); d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0); return hhmm(d); });

  const upcoming = items.filter((r) => !r.missedAt);
  const missed = items.filter((r) => r.missedAt);
  const next = upcoming[0];
  useEffect(() => {
    onStatus?.(next ? `Next: ${next.text} at ${clock(next.at)}` : 'Axel reminds you at the time you pick');
  }, [next, onStatus]);

  const add = (at: number) => {
    const label = text.trim() || 'Reminder';
    if (!addTimed(userId, label, at)) { toast.error(`You can have up to ${TIMED_LIMIT} reminders.`); return; }
    toast.success(`Axel will remind you at ${clock(at)}`);
    setText('');
  };
  const addAtTime = () => {
    const [h, m] = time.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return;
    const d = new Date(); d.setHours(h, m, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); // that time has passed today: tomorrow
    add(d.getTime());
  };

  return (
    <div>
      <div className="mb-4 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <input
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAtTime(); } }}
          maxLength={120}
          placeholder="Remind me to…"
          aria-label="What to remind you about"
          className="mb-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-rose-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
        />
        <div className="flex flex-wrap items-center gap-2">
          {[15, 30, 60].map((m) => (
            <button key={m} type="button" onClick={() => add(Date.now() + m * 60_000)} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-rose-950/40">
              In {m === 60 ? '1 hour' : `${m} min`}
            </button>
          ))}
          <span className="mx-1 text-xs text-slate-400">or at</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 outline-none focus:border-rose-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" style={{ width: 'auto' }} />
          <button type="button" onClick={addAtTime} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700">
            <Plus size={14} aria-hidden /> Add
          </button>
        </div>
      </div>

      {missed.length > 0 && (
        <>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-600">Missed</p>
          <ul className="mb-3 flex flex-col gap-1.5">
            {missed.map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2 dark:border-rose-900 dark:bg-rose-950/30">
                <Bell size={16} className="shrink-0 text-rose-600" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{r.text}</span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">Was due {dayOf(r.at)}{clock(r.at)}</span>
                </span>
                <button type="button" onClick={() => removeTimed(userId, r.id)} className="rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800">Dismiss</button>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Coming up</p>
      {upcoming.length === 0 ? (
        <p className="mb-3 rounded-xl border border-dashed border-slate-300 py-4 text-center text-sm text-slate-500 dark:border-slate-600">No reminders set. Type what and pick when.</p>
      ) : (
        <ul className="mb-3 flex flex-col gap-1.5">
          {upcoming.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
              <AlarmClock size={16} className="shrink-0 text-rose-500" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{r.text}</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">{dayOf(r.at)}{clock(r.at)} · {until(r.at, now)}</span>
              </span>
              <button type="button" onClick={() => removeTimed(userId, r.id)} aria-label={`Delete reminder: ${r.text}`} className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40">
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {repeating && (
        <div className="border-t border-slate-200 pt-3 dark:border-slate-700">
          <div className="mb-1.5 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"><Repeat size={12} aria-hidden /> Repeating{repeating.workdayOnly ? ' · while you work' : ''}</p>
            <button type="button" onClick={() => repeating.setPaused(!repeating.paused)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
              {repeating.paused ? <><Play size={12} aria-hidden /> Resume</> : <><Pause size={12} aria-hidden /> Pause</>}
            </button>
          </div>
          {repeating.items.length === 0 ? (
            <p className="text-xs text-slate-500">None. Add one in Settings → Mascot.</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {repeating.items.map((r) => (
                <li key={r.id} className={`rounded-full px-2.5 py-1 text-xs font-medium ${repeating.paused ? 'bg-slate-100 text-slate-400 line-through dark:bg-slate-800' : 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200'}`}>
                  {r.label} · {every(r.every)}
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => onOpenPage('/settings?tab=mascot')} className="mt-2 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300">Change them in Settings → Mascot</button>
        </div>
      )}
      <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">One-time reminders are kept in this browser for now.</p>
    </div>
  );
}
