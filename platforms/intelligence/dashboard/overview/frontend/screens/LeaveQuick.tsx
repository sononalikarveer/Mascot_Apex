'use client';

// Apply leave, as a quick pop-up: your balance, the type, the dates (already
// set to the next working day), full or half day, and the reason (yours to
// write). The day count comes from the server, the same as on the Leave page,
// and the same rules apply: comp off must be fully covered by credits.
// Emergency leave and evidence stay on the Leave page ("Open full form").

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarCheck, CheckCircle2, ExternalLink, Info, Send } from 'lucide-react';
import { useAuthStore } from '@apex/core-identity';
import { leaveApi, compOffApi } from '@apex/workforce-leave/api';
import { signalMascot } from '@apex/shared-ui/components/mascot-signal';

const TYPES = [
  { id: 'ANNUAL', label: 'Annual' },
  { id: 'COMP_OFF', label: 'Comp off' },
  { id: 'UNPAID', label: 'Unpaid' },
] as const;
type LeaveType = (typeof TYPES)[number]['id'];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The next weekday after today. */
function nextWorkingDay() {
  const d = new Date();
  do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
  return iso(d);
}
const known = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

export function LeaveQuick({ mode, onOpenPage, onStatus }: {
  /** Open on a full day or a half day. */
  mode?: 'full' | 'half';
  onOpenPage: (href: string) => void;
  onStatus?: (line: string) => void;
}) {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user) as any;
  const first = useMemo(nextWorkingDay, []);
  const [type, setType] = useState<LeaveType>('ANNUAL');
  const [startDate, setStartDate] = useState(first);
  const [endDate, setEndDate] = useState(first);
  const [half, setHalf] = useState(mode === 'half');
  const [halfType, setHalfType] = useState<'FIRST_HALF' | 'SECOND_HALF'>('FIRST_HALF');
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { window.setTimeout(() => reasonRef.current?.focus(), 60); }, []);

  const { data: balance, isError: balanceFailed } = useQuery({
    queryKey: ['my-leave-balance', user?.id, 'generic'],
    queryFn: () => leaveApi.getBalance() as Promise<any>,
    enabled: !!user,
  });
  const { data: credits } = useQuery({
    queryKey: ['comp-off-mine', user?.id],
    queryFn: () => compOffApi.mine() as Promise<any[]>,
    enabled: !!user && type === 'COMP_OFF',
    staleTime: 60_000,
  });
  const datesOk = !!startDate && !!endDate && endDate >= startDate;
  const { data: durationRaw, isFetching: counting, isError: durationFailed } = useQuery({
    queryKey: ['leave-duration', startDate, endDate, half],
    queryFn: () => leaveApi.getDuration(startDate, endDate, half) as Promise<any>,
    enabled: datesOk,
    staleTime: 60_000,
  });
  const duration = datesOk ? known(durationRaw) : null;
  const left = known(balance?.balance);
  const compOff = Array.isArray(credits) ? credits.reduce((sum, c) => sum + Number(c.remainingMinutes ?? c.creditMinutes ?? 540), 0) / 540 : null;
  const compOffShort = type === 'COMP_OFF' && duration != null && compOff != null && duration > 0 && duration > compOff;

  useEffect(() => {
    onStatus?.(sent ? 'Sent for approval' : left != null ? `${left} days of leave left${known(balance?.pending) ? ` · ${balance.pending} pending` : ''}` : 'Request time off');
  }, [sent, left, balance?.pending, onStatus]);

  const create = useMutation({
    mutationFn: () => leaveApi.create({
      type, startDate, endDate, reason: reason.trim(), submissionMode: 'STANDARD',
      isHalfDay: half, halfDayType: half ? halfType : undefined,
    }),
    onSuccess: () => {
      signalMascot({ kind: 'ack', text: 'Leave request sent for approval.' });
      qc.invalidateQueries({ queryKey: ['leave', 'requests'] });
      qc.invalidateQueries({ queryKey: ['leave', 'stats'] });
      qc.invalidateQueries({ queryKey: ['my-leave-balance'] });
      setSent(true);
    },
    onError: (e: any) => setError(e?.message || 'The leave request could not be sent'),
  });

  const fullFormHref = `/leave?apply=true&startDate=${startDate}&endDate=${endDate}&type=${type}`;
  const canSend = datesOk && !!reason.trim() && !compOffShort && !create.isPending;

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <CheckCircle2 size={44} className="text-emerald-500" aria-hidden />
        <p className="text-base font-bold text-slate-900 dark:text-slate-100">Leave request sent</p>
        <p className="max-w-sm text-sm text-slate-500 dark:text-slate-400">It goes to your Team Lead or Manager for approval. You can follow it on the Leave page.</p>
        <button type="button" onClick={() => onOpenPage('/leave')} className="mt-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700">Open the Leave page</button>
      </div>
    );
  }

  const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100';
  const label = 'mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200';
  return (
    <div className="flex flex-col">
      <div className="mb-4 grid grid-cols-3 gap-2">
        {[['Days left', left], ['Pending', known(balance?.pending)], ['Used', known(balance?.approved)]].map(([name, n]) => (
          <div key={name as string} className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
            <p className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{name}</p>
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100">{n ?? '—'}</p>
          </div>
        ))}
      </div>
      {balanceFailed && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Your balance is unavailable right now. You can still send the request; the server checks it.</p>}

      <span className={label}>Type</span>
      <div role="radiogroup" aria-label="Leave type" className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
        {TYPES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={type === t.id} onClick={() => setType(t.id)}
            className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition ${type === t.id ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block"><span className={label}>From</span>
          <input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); if (endDate < e.target.value) setEndDate(e.target.value); }} className={field} />
        </label>
        <label className="block"><span className={label}>To</span>
          <input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className={field} />
        </label>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Full or half day" className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[{ id: false, label: 'Full day' }, { id: true, label: 'Half day' }].map((o) => (
            <button key={String(o.id)} type="button" role="radio" aria-checked={half === o.id} onClick={() => setHalf(o.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${half === o.id ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}>
              {o.label}
            </button>
          ))}
        </div>
        {half && (
          <select value={halfType} onChange={(e) => setHalfType(e.target.value as 'FIRST_HALF' | 'SECOND_HALF')} aria-label="Which half" className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" style={{ width: 'auto' }}>
            <option value="FIRST_HALF">Morning (first half)</option>
            <option value="SECOND_HALF">Afternoon (second half)</option>
          </select>
        )}
      </div>

      {datesOk && (
        <p className={`mb-3 flex items-start gap-2 rounded-lg px-3 py-2 text-xs font-medium ${compOffShort ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
          {compOffShort ? <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden /> : <CalendarCheck size={14} className="mt-px shrink-0" aria-hidden />}
          <span>
            {counting && duration == null ? 'Counting working days…'
              : durationFailed || duration == null ? 'The day count is unavailable; the server checks the dates when you send it.'
              : <>This request is <strong>{duration} working day{duration === 1 ? '' : 's'}</strong>{half ? ' (half day)' : ''}{type === 'ANNUAL' && left != null ? ` · ${left - duration} left after` : ''}.</>}
            {type === 'COMP_OFF' && compOff != null && (compOffShort ? ` You have ${compOff} comp off credit${compOff === 1 ? '' : 's'}: comp off can't be part-funded.` : ` ${compOff} comp off credit${compOff === 1 ? '' : 's'} available.`)}
          </span>
        </p>
      )}

      <label className={`mb-3 block rounded-xl p-2.5 ${reason.trim() ? 'bg-slate-50 dark:bg-slate-800/60' : 'bg-amber-50 ring-1 ring-amber-300 dark:bg-amber-950/30 dark:ring-amber-700'}`}>
        <span className={`${label} flex items-center`}>Reason<span className="ml-1.5 rounded bg-amber-100 px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide text-amber-800">You fill</span></span>
        <textarea ref={reasonRef} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={1000} placeholder="e.g. Family function out of town" className={field} />
      </label>

      <p className="mb-1 flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <Info size={12} className="mt-px shrink-0" aria-hidden /> It goes to your Team Lead or Manager for approval. Same-day emergency leave: use the full form.
      </p>

      <div className="sticky bottom-0 -mx-5 -mb-4 mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-5 py-3 dark:border-slate-700 dark:bg-slate-900">
        {error && <span className="w-full text-xs text-rose-600">{error}</span>}
        <button type="button" onClick={() => onOpenPage(fullFormHref)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">
          <ExternalLink size={14} aria-hidden /> Open full form
        </button>
        <span className="flex-1" />
        <button type="button" disabled={!canSend} onClick={() => { setError(null); create.mutate(); }} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
          <Send size={14} aria-hidden /> {create.isPending ? 'Sending…' : compOffShort ? 'Not enough comp off' : 'Send request'}
        </button>
      </div>
    </div>
  );
}
