'use client';

// Work clock, as a quick pop-up: a live clock, your status, punch-in time,
// time worked, breaks and meetings today; the same workday controls as the
// dashboard (start, break, meeting, resume, end day: every rule unchanged);
// and Axel's Do not disturb.

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Coffee, LogIn, Moon, Timer, UsersRound } from 'lucide-react';
import { api, pollWhileHealthy, unwrap } from '@apex/shared-auth';
import { WorkdayBar } from '@/components/workday/WorkdayBar';

/** Axel's Do not disturb, handed in by the app layout. */
export interface WorkClockDnd {
  /** null: not on; until null: until you bring him back. */
  away: { until: number | null } | null;
  options: number[];
  start: (minutes: number | null) => void;
  end: () => void;
}

const hm = (m: number) => { const w = Math.max(0, Math.floor(m)); const h = Math.floor(w / 60); return h ? `${h}h ${String(w % 60).padStart(2, '0')}m` : `${w % 60}m`; };
const short = (m: number) => (m % 60 === 0 ? `${m / 60}h` : `${m}m`);
const STATUS: Record<string, { label: string; dot: string }> = {
  WORKING: { label: 'Working', dot: '#22c55e' },
  ON_BREAK: { label: 'On break', dot: '#f59e0b' },
  IDLE: { label: 'Paused', dot: '#eab308' },
  ON_LEAVE: { label: 'On leave', dot: '#60a5fa' },
  LOGGED_OUT: { label: 'Day ended', dot: '#94a3b8' },
  LOGGED_IN: { label: 'Ready to start', dot: '#eab308' },
  AUTO_CLOSED: { label: 'Auto-closed', dot: '#f87171' },
  OFFLINE: { label: 'Not started', dot: '#94a3b8' },
};

export function WorkClockQuick({ dnd, onStatus }: { dnd?: WorkClockDnd; onStatus?: (line: string) => void }) {
  const { data, dataUpdatedAt } = useQuery({
    queryKey: ['workday-today'],
    queryFn: () => unwrap(api.get('/workday/today')) as Promise<any>, // same request as workdayApi.getToday()
    refetchInterval: pollWhileHealthy(60_000),
    staleTime: 0,
  });
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(t); }, []);

  const d = data as any;
  const session = d?.session;
  const status: string = session?.status ?? 'OFFLINE';
  const openBreak = session?.breakLogs?.find((b: any) => !b.endAt) ?? null;
  const inMeeting = status === 'ON_BREAK' && openBreak?.breakType === 'MEETING';
  const info = inMeeting ? { label: 'In a meeting', dot: '#3b82f6' } : (STATUS[status] ?? STATUS.OFFLINE);
  const sinceFetch = dataUpdatedAt ? Math.max(0, (now.getTime() - dataUpdatedAt) / 60_000) : 0;
  const worked = (d?.focusedWorkMinutes ?? d?.elapsedWorkMinutes ?? session?.totalWorkMinutes ?? 0) + (status === 'WORKING' ? sinceFetch : 0);
  const breaks = (d?.totalBreakMinutes ?? session?.totalBreakMinutes ?? 0) + (status === 'ON_BREAK' && !inMeeting ? sinceFetch : 0);
  const meetings = (d?.meetingMinutes ?? 0) + (inMeeting ? sinceFetch : 0);
  const startedAt = d?.firstStartTime ?? session?.startWorkAt;
  const punch = startedAt ? new Date(startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null;
  const awayFor = dnd?.away ? (dnd.away.until ? Math.max(0, Math.ceil((dnd.away.until - now.getTime()) / 60_000)) : null) : undefined;

  useEffect(() => {
    if (data) onStatus?.(`${info.label}${punch ? ` · punched in at ${punch}` : ''}`);
  }, [data, info.label, punch, onStatus]);

  const stats = [
    { icon: <LogIn size={15} aria-hidden />, label: 'Punched in', value: punch ?? '—' },
    { icon: <Timer size={15} aria-hidden />, label: 'Worked today', value: data ? hm(worked) : '—' },
    { icon: <Coffee size={15} aria-hidden />, label: 'Breaks', value: data ? hm(breaks) : '—' },
    { icon: <UsersRound size={15} aria-hidden />, label: 'Meetings', value: data ? `${d?.meetingCount ?? 0} · ${hm(meetings)}` : '—' },
  ];

  return (
    <div>
      <div className="mb-3 rounded-2xl px-5 py-4 text-center text-white" style={{ background: 'radial-gradient(circle at 50% 0%, #26375f, #0a1124)' }}>
        <p className="font-mono text-4xl font-bold tracking-tight tabular-nums">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</p>
        <p className="mt-0.5 text-xs text-slate-300">{now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">
          <span className="size-2 rounded-full" style={{ backgroundColor: info.dot }} /> {data ? info.label : 'Loading…'}
        </p>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
            <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{s.icon}{s.label}</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">{s.value}</p>
          </div>
        ))}
      </div>

      {/* the dashboard's own workday controls: start, break, meeting, resume, end day */}
      <div className="[&>div]:!mb-0">
        <WorkdayBar />
      </div>

      {dnd && (
        <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-700">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Moon size={13} aria-hidden /> Do not disturb
            <span className="font-medium normal-case tracking-normal">
              · {awayFor === undefined ? 'Axel is around' : awayFor === null ? 'on until you bring Axel back' : `on for ${awayFor} more min`}
            </span>
          </p>
          <div role="radiogroup" aria-label="Do not disturb" className="grid gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800" style={{ gridTemplateColumns: `repeat(${dnd.options.length + 2}, minmax(0, 1fr))` }}>
            {[{ id: 'off', label: 'Off' }, ...dnd.options.map((m) => ({ id: String(m), label: short(m) })), { id: 'manual', label: 'Until back' }].map((o) => {
              const on = o.id === 'off' ? !dnd.away : o.id === 'manual' ? !!dnd.away && dnd.away.until === null : false;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => (o.id === 'off' ? dnd.end() : dnd.start(o.id === 'manual' ? null : Number(o.id)))}
                  className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition ${on ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">Axel steps away: no tips or reminders until it ends.</p>
        </div>
      )}
    </div>
  );
}
