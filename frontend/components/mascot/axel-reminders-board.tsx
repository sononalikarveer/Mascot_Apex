'use client';

// One reminders board, the same everywhere: Quick access, the Reminders
// pop-up and Settings → Mascot → Reminders. A reminder added in one place is
// there in the others.
// - One input: "Remind me to…", then Once (in 15 min / 30 min / 1 hour or at a
//   time) or Repeat (every N minutes; days, hours, icon and a daily goal under
//   the pencil).
// - When one is due, Axel holds up the card first and a desktop notification
//   follows; with Axel off, the desktop notification is the reminder.

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { AlarmClock, Bell, BellOff, Pause, Pencil, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import { cn } from '@apex/shared-utilities';
import { addTimed, removeTimed, TIMED_LIMIT, useTimedReminders } from '@apex/intelligence-dashboard';
import { REMINDER_ICON_NODES } from './axel-reminder-notice';
import { makeReminderDueNow, readReminderCounts } from './mascot-reminders';
import {
  MAX_REMINDERS, minutesLabel, REMINDER_EVERY, REMINDER_ICONS,
  type MascotReminder, type MascotSettings,
} from './mascot-settings';
import { askNotifyPermission, notifyPermission, type NotifyPermission } from './reminder-notify';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const GOALS = [0, 4, 5, 6, 7, 8, 9, 10, 12];
const RED = '#e11d48';

function daysLabel(days: number[]): string {
  if (days.length === 7) return 'every day';
  if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return 'Mon–Fri';
  if (days.length === 0) return 'no days';
  return [...days].sort().map((d) => DAY_NAMES[d]).join(', ');
}
export function reminderSummary(r: MascotReminder): string {
  return [`every ${minutesLabel(r.everyMin)}`, r.from && r.to ? `${r.from}–${r.to}` : null, daysLabel(r.days)].filter(Boolean).join(' · ');
}
const pad = (n: number) => String(n).padStart(2, '0');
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

function Switch({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
      className="relative h-6 w-10 flex-shrink-0 rounded-full transition-colors disabled:opacity-50" style={{ backgroundColor: checked ? RED : '#cbd5e1' }}>
      <span className={cn('absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-5' : 'left-1')} />
    </button>
  );
}

/** The full editor for a repeating reminder (name, what Axel says, icon, every, goal, hours, days). */
function Editor({ value, onSave, onCancel }: { value: MascotReminder; onSave: (r: MascotReminder) => void; onCancel: () => void }) {
  const [r, setR] = useState(value);
  const [hours, setHours] = useState(!!(value.from && value.to));
  const set = (changes: Partial<MascotReminder>) => setR((cur) => ({ ...cur, ...changes }));
  const ok = r.label.trim().length > 0 && r.message.trim().length > 0 && r.days.length > 0
    && (!hours || (/^\d\d:\d\d$/.test(r.from ?? '') && /^\d\d:\d\d$/.test(r.to ?? '') && r.from !== r.to));
  const label = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';
  const field = 'w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-rose-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100';
  return (
    <div className="mt-2 space-y-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
      <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
        <label className="block"><span className={label}>Name</span><input className={field} maxLength={24} value={r.label} onChange={(e) => set({ label: e.target.value })} placeholder="e.g. Stretch" /></label>
        <label className="block"><span className={label}>What Axel says</span><input className={field} maxLength={120} value={r.message} onChange={(e) => set({ message: e.target.value })} placeholder="e.g. Time to stand up and stretch" /></label>
      </div>
      <div>
        <span className={label}>Icon</span>
        <div className="flex flex-wrap gap-1.5">
          {REMINDER_ICONS.map((icon) => (
            <button key={icon} type="button" aria-label={`Icon ${icon}`} aria-pressed={r.icon === icon} onClick={() => set({ icon })}
              className={cn('flex size-8 items-center justify-center rounded-lg border-2 [&_svg]:size-4', r.icon === icon ? 'border-rose-500 text-rose-600' : 'border-slate-200 text-slate-500 dark:border-slate-700')}>
              {REMINDER_ICON_NODES[icon]}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className={label}>Repeat every</span>
          <select className={field} style={{ width: 'auto' }} value={r.everyMin} onChange={(e) => set({ everyMin: Number(e.target.value) })}>
            {REMINDER_EVERY.map((m) => <option key={m} value={m}>{minutesLabel(m)}</option>)}
          </select>
        </label>
        <label className="block"><span className={label}>Daily goal (counts “Done”)</span>
          <select className={field} style={{ width: 'auto' }} value={r.goal} onChange={(e) => set({ goal: Number(e.target.value) })}>
            {GOALS.map((g) => <option key={g} value={g}>{g === 0 ? 'No goal' : `${g} a day`}</option>)}
          </select>
        </label>
      </div>
      <div>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={hours} onChange={(e) => { setHours(e.target.checked); if (e.target.checked && !r.from) set({ from: '10:00', to: '19:00' }); }} />
          Only between certain hours
        </label>
        {hours && (
          <div className="mt-1.5 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="time" aria-label="From" className={field} style={{ width: 'auto' }} value={r.from ?? ''} onChange={(e) => set({ from: e.target.value })} /> to
            <input type="time" aria-label="To" className={field} style={{ width: 'auto' }} value={r.to ?? ''} onChange={(e) => set({ to: e.target.value })} />
          </div>
        )}
      </div>
      <div>
        <span className={label}>Days</span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const on = r.days.includes(d);
            return (
              <button key={d} type="button" aria-pressed={on} onClick={() => set({ days: on ? r.days.filter((x) => x !== d) : [...r.days, d] })}
                className={cn('rounded-md border px-2.5 py-1 text-xs font-medium', on ? 'border-rose-400 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : 'border-slate-200 text-slate-500 dark:border-slate-700')}>
                {DAY_NAMES[d]}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" disabled={!ok} onClick={() => onSave({ ...r, label: r.label.trim(), message: r.message.trim(), from: hours ? r.from : null, to: hours ? r.to : null })}
          className="rounded-lg bg-rose-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">Save</button>
        <button type="button" onClick={onCancel} className="rounded-lg px-4 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</button>
      </div>
    </div>
  );
}

export function RemindersBoard({ userId, settings, update, off = false, autoFocus = false }: {
  userId: string;
  settings: MascotSettings;
  update: (changes: Partial<MascotSettings>) => void;
  /** Axel switched off in Settings: repeating ones still come, as notifications. */
  off?: boolean;
  autoFocus?: boolean;
}) {
  const timed = useTimedReminders(userId);
  const [now, setNow] = useState(() => Date.now());
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    const tick = () => { setNow(Date.now()); setCounts(readReminderCounts(userId)); };
    tick();
    const t = window.setInterval(tick, 15_000);
    return () => window.clearInterval(t);
  }, [userId]);
  const [perm, setPerm] = useState<NotifyPermission>('unsupported');
  useEffect(() => { setPerm(notifyPermission()); }, []);

  const [text, setText] = useState('');
  const [mode, setMode] = useState<'once' | 'repeat'>('once');
  const [time, setTime] = useState(() => { const d = new Date(Date.now() + 30 * 60_000); d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; });
  const [every, setEvery] = useState<number>(60);
  const [editing, setEditing] = useState<string | null>(null);

  const list = settings.reminders;
  const upcoming = timed.filter((r) => !r.missedAt);
  const missed = timed.filter((r) => r.missedAt);

  const addOnce = (at: number) => {
    const label = text.trim() || 'Reminder';
    if (!addTimed(userId, label, at)) { toast.error(`You can have up to ${TIMED_LIMIT} one-time reminders.`); return; }
    toast.success(`Reminder set for ${clock(at)}`);
    setText('');
  };
  const addAtTime = () => {
    const [h, m] = time.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return;
    const d = new Date(); d.setHours(h, m, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); // passed today: tomorrow
    addOnce(d.getTime());
  };
  const addRepeat = () => {
    const value = text.trim();
    if (!value) { toast.error('Type what to remind you about.'); return; }
    if (list.length >= MAX_REMINDERS) { toast.error(`You can have up to ${MAX_REMINDERS} repeating reminders.`); return; }
    // the name is short (24 characters): cut at a word, the full text is what Axel says
    const cut = value.length <= 24 ? value : `${(value.slice(0, 23).match(/^(.*\S)\s/)?.[1] ?? value.slice(0, 23)).trim()}…`;
    const r: MascotReminder = { id: `r-${Date.now()}`, label: cut, message: value.slice(0, 120), icon: 'bell', everyMin: every, from: null, to: null, days: [1, 2, 3, 4, 5], on: true, goal: 0 };
    update({ reminders: [...list, r] });
    toast.success(`${r.label}: every ${minutesLabel(every)}, Mon–Fri`);
    setText('');
  };
  const saveRepeat = (r: MascotReminder) => { update({ reminders: list.map((x) => (x.id === r.id ? r : x)) }); setEditing(null); };
  const tryNow = (r: MascotReminder) => {
    makeReminderDueNow(userId, r.id);
    toast.success(settings.remindersWorkdayOnly ? 'It comes in a few seconds, if your workday is running.' : 'It comes in a few seconds.');
  };

  const chip = 'rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-rose-950/40';
  const heading = 'mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider';

  return (
    <div>
      {perm === 'default' && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          <Bell size={14} className="shrink-0" aria-hidden />
          <span className="flex-1">Get reminders as desktop notifications too, even when Apex is in the background.</span>
          <button type="button" onClick={async () => setPerm(await askNotifyPermission())} className="shrink-0 rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700">Turn on</button>
        </div>
      )}
      {perm === 'denied' && (
        <p className="mb-3 flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          <BellOff size={14} className="shrink-0" aria-hidden /> Desktop notifications are blocked in this browser; Axel’s card and in-app messages still work.
        </p>
      )}

      {/* the one input */}
      <div className="mb-4 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
        <input
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (mode === 'once') addAtTime(); else addRepeat(); } }}
          maxLength={120}
          placeholder="Remind me to…"
          aria-label="What to remind you about"
          className="mb-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-rose-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
        />
        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Once or repeat" className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {([['once', 'Once'], ['repeat', 'Repeat']] as const).map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={mode === id} onClick={() => setMode(id)}
                className={cn('rounded-md px-2.5 py-1 text-xs font-semibold transition', mode === id ? 'bg-white text-rose-700 shadow-sm dark:bg-slate-700 dark:text-rose-300' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400')}>
                {label}
              </button>
            ))}
          </div>
          {mode === 'once' ? (
            <>
              {[15, 30, 60].map((m) => <button key={m} type="button" onClick={() => addOnce(Date.now() + m * 60_000)} className={chip}>In {m === 60 ? '1 hour' : `${m} min`}</button>)}
              <span className="text-xs text-slate-400">or at</span>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 outline-none focus:border-rose-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" style={{ width: 'auto' }} />
              <button type="button" onClick={addAtTime} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"><Plus size={14} aria-hidden /> Add</button>
            </>
          ) : (
            <>
              <span className="text-xs text-slate-500">every</span>
              <select value={every} onChange={(e) => setEvery(Number(e.target.value))} aria-label="Repeat every" className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 outline-none focus:border-rose-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" style={{ width: 'auto' }}>
                {REMINDER_EVERY.map((m) => <option key={m} value={m}>{minutesLabel(m)}</option>)}
              </select>
              <span className="text-xs text-slate-400">Mon–Fri</span>
              <button type="button" onClick={addRepeat} disabled={list.length >= MAX_REMINDERS} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"><Plus size={14} aria-hidden /> Add</button>
            </>
          )}
        </div>
      </div>

      {missed.length > 0 && (
        <>
          <p className={`${heading} text-rose-600`}>Missed</p>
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

      <p className={`${heading} text-slate-500 dark:text-slate-400`}><AlarmClock size={12} aria-hidden /> Coming up</p>
      {upcoming.length === 0 ? (
        <p className="mb-3 rounded-xl border border-dashed border-slate-300 py-3 text-center text-xs text-slate-500 dark:border-slate-600">No one-time reminders. Type what and pick when.</p>
      ) : (
        <ul className="mb-3 flex flex-col gap-1.5">
          {upcoming.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
              <AlarmClock size={16} className="shrink-0 text-rose-500" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{r.text}</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">{dayOf(r.at)}{clock(r.at)} · {until(r.at, now)}</span>
              </span>
              <button type="button" onClick={() => removeTimed(userId, r.id)} aria-label={`Delete reminder: ${r.text}`} className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"><Trash2 size={14} aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}

      <div className="mb-1.5 flex items-center justify-between">
        <p className={`${heading} mb-0 text-slate-500 dark:text-slate-400`}><Repeat size={12} aria-hidden /> Repeating</p>
        <button type="button" onClick={() => update({ remindersPaused: !settings.remindersPaused })} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
          {settings.remindersPaused ? <><Play size={12} aria-hidden /> Resume all</> : <><Pause size={12} aria-hidden /> Pause all</>}
        </button>
      </div>
      {settings.remindersPaused && <p className="mb-1.5 text-[11px] text-amber-700 dark:text-amber-300">Repeating reminders are paused.</p>}
      {list.length === 0 ? (
        <p className="mb-2 rounded-xl border border-dashed border-slate-300 py-3 text-center text-xs text-slate-500 dark:border-slate-600">No repeating reminders. Choose Repeat above to add one.</p>
      ) : (
        <ul className="mb-2 flex flex-col gap-1.5">
          {list.map((r) => (
            <li key={r.id} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/50 [&_svg]:size-4">{REMINDER_ICON_NODES[r.icon]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{r.label}</span>
                  <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">{reminderSummary(r)}{r.goal > 0 ? ` · ${counts[r.id] ?? 0} of ${r.goal} today` : ''}</span>
                </span>
                <button type="button" disabled={!r.on || settings.remindersPaused} onClick={() => tryNow(r)} className="hidden text-[11px] font-semibold text-rose-700 hover:underline disabled:opacity-40 sm:inline dark:text-rose-300">Try it now</button>
                <button type="button" aria-label={`Edit ${r.label}`} onClick={() => setEditing(editing === r.id ? null : r.id)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"><Pencil size={14} aria-hidden /></button>
                <button type="button" aria-label={`Delete ${r.label}`} onClick={() => { update({ reminders: list.filter((x) => x.id !== r.id) }); toast.success(`${r.label} reminder removed`); }} className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"><Trash2 size={14} aria-hidden /></button>
                <Switch label={`${r.label} on`} checked={r.on} onChange={(on) => update({ reminders: list.map((x) => (x.id === r.id ? { ...x, on } : x)) })} />
              </div>
              {editing === r.id && <Editor value={r} onSave={saveRepeat} onCancel={() => setEditing(null)} />}
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-2.5 dark:border-slate-700">
        <span className="min-w-0">
          <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Repeating ones only during my workday</span>
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">After Start Work, never on a break or in a meeting.</span>
        </span>
        <Switch label="Repeating ones only during my workday" checked={settings.remindersWorkdayOnly} onChange={(remindersWorkdayOnly) => update({ remindersWorkdayOnly })} />
      </div>
      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
        {off ? 'Axel is off: reminders come as desktop notifications.' : 'Axel holds up the card first, then a desktop notification follows.'} One-time reminders are kept in this browser for now.
      </p>
    </div>
  );
}
