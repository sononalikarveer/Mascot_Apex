'use client';

// Daily priorities: add a task with its priority (High / Medium / Low), tick
// tasks off, change a priority with one click, clear the done ones. Saved on the server with your workspace (up to 30 tasks).

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { dashboardApi } from '../api';
import type { HomeWorkspace } from './home-types';

type Task = HomeWorkspace['checklist'][number];
type Priority = Task['priority'];
const LIMIT = 30;
const ORDER: Priority[] = ['HIGH', 'MEDIUM', 'LOW'];
const STYLE: Record<Priority, { label: string; chip: string; dot: string }> = {
  HIGH: { label: 'High', chip: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300', dot: '#e11d48' },
  MEDIUM: { label: 'Medium', chip: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300', dot: '#d97706' },
  LOW: { label: 'Low', chip: 'bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300', dot: '#0d9488' },
};
const next = (p: Priority): Priority => ORDER[(ORDER.indexOf(p) + 1) % ORDER.length];

export function PrioritiesQuick({ userId, onStatus, autoFocus = true }: { userId: string; onStatus?: (line: string) => void; autoFocus?: boolean }) {
  const qc = useQueryClient();
  const queryKey = ['home-workspace', userId];
  const { data, isPending, isError, refetch } = useQuery({
    queryKey,
    queryFn: () => dashboardApi.getHomeWorkspace() as Promise<HomeWorkspace>,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const save = useMutation({
    mutationFn: (checklist: Task[]) => dashboardApi.updateHomeWorkspace({ checklist }) as Promise<HomeWorkspace>,
    onMutate: async (checklist) => {
      // show the change at once; roll back if the server says no
      await qc.cancelQueries({ queryKey });
      const before = qc.getQueryData<HomeWorkspace>(queryKey);
      if (before) qc.setQueryData(queryKey, { ...before, checklist });
      return { before };
    },
    onError: (e: any, _v, ctx) => { if (ctx?.before) qc.setQueryData(queryKey, ctx.before); toast.error(e?.message ?? 'Your priorities could not be saved'); },
    onSuccess: (nextData) => qc.setQueryData(queryKey, nextData),
  });
  const [text, setText] = useState('');
  const [priority, setPriority] = useState<Priority>('MEDIUM');
  const input = useRef<HTMLInputElement>(null);

  const tasks = data?.checklist ?? [];
  const done = tasks.filter((t) => t.done).length;
  const open = tasks.length - done;
  const sorted = useMemo(() => [...tasks].sort((a, b) =>
    Number(a.done) - Number(b.done) || ORDER.indexOf(a.priority) - ORDER.indexOf(b.priority)), [tasks]);
  const statusLine = tasks.length ? `${done} of ${tasks.length} done${open ? ` · ${open} to go` : ' · all done'}` : 'Add what matters today';
  useEffect(() => { if (data) onStatus?.(statusLine); }, [data, statusLine, onStatus]);

  if (isPending) return <p className="py-6 text-center text-sm text-slate-500">Loading your priorities…</p>;
  if (isError) return <p className="py-6 text-center text-sm text-rose-600">Your priorities could not be loaded. <button type="button" onClick={() => refetch()} className="underline">Retry</button></p>;

  const add = () => {
    const value = text.trim();
    if (!value || tasks.length >= LIMIT) return;
    save.mutate([...tasks, { id: crypto.randomUUID(), text: value.slice(0, 160), done: false, priority }]);
    setText('');
    input.current?.focus();
  };
  const update = (id: string, patch: Partial<Task>) => save.mutate(tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); add(); }} className={`flex flex-wrap items-center gap-2 ${tasks.length ? 'mb-3' : ''}`}>
        <input
          ref={input}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={160}
          placeholder={tasks.length >= LIMIT ? 'You have 30 tasks: clear some first' : 'Add a task for today…'}
          disabled={tasks.length >= LIMIT}
          aria-label="New task"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
        />
        <div role="radiogroup" aria-label="Priority" className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
          {ORDER.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={priority === p}
              onClick={() => setPriority(p)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${priority === p ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}
            >
              {STYLE[p].label}
            </button>
          ))}
        </div>
        <button type="submit" disabled={!text.trim() || tasks.length >= LIMIT} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          <Plus size={15} aria-hidden /> Add
        </button>
      </form>

      {tasks.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {sorted.map((t) => (
            <li key={t.id} className="group flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
              <button
                type="button"
                onClick={() => update(t.id, { done: !t.done })}
                aria-label={`${t.done ? 'Mark not done' : 'Mark done'}: ${t.text}`}
                className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition ${t.done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 hover:border-emerald-500 dark:border-slate-500'}`}
              >
                {t.done && <Check size={12} strokeWidth={3} aria-hidden />}
              </button>
              <span className={`min-w-0 flex-1 text-sm ${t.done ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-100'}`}>{t.text}</span>
              <button
                type="button"
                onClick={() => update(t.id, { priority: next(t.priority) })}
                title="Click to change the priority"
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${STYLE[t.priority].chip}`}
              >
                {STYLE[t.priority].label}
              </button>
              <button
                type="button"
                onClick={() => save.mutate(tasks.filter((x) => x.id !== t.id))}
                aria-label={`Delete ${t.text}`}
                className="shrink-0 rounded-md p-1 text-slate-300 transition hover:bg-rose-50 hover:text-rose-600 group-hover:text-slate-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {done > 0 && (
        <div className="mt-2 flex justify-end">
          <button type="button" onClick={() => save.mutate(tasks.filter((t) => !t.done))} className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800">
            Clear {done} done
          </button>
        </div>
      )}
    </div>
  );
}
