'use client';

// Brain dump, as a quick pop-up: type whatever is on your mind and press
// Enter. Later, turn each line into a ticket (through a default ticket), a
// task in Daily priorities or a note, or let it go. Kept in this browser.

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ListChecks, StickyNote, Ticket, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { dashboardApi } from '../api';
import type { HomeWorkspace } from './home-types';
import { openQuickAccess } from './quick-access-events';
import { addDump, clearDump, DUMP_LIMIT, removeDump, useBrainDump } from './quick-access-stores';

function ago(at: number) {
  const s = (Date.now() - at) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function DumpQuick({ userId, onStatus, autoFocus = true }: { userId: string; onStatus?: (line: string) => void; autoFocus?: boolean }) {
  const qc = useQueryClient();
  const items = useBrainDump(userId);
  const [text, setText] = useState('');
  const [sure, setSure] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { onStatus?.(items.length ? `${items.length} unsorted · kept in this browser` : 'Get it out of your head; sort it later'); }, [items.length, onStatus]);

  const queryKey = ['home-workspace', userId];
  const { data: workspace } = useQuery({
    queryKey,
    queryFn: () => dashboardApi.getHomeWorkspace() as Promise<HomeWorkspace>,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const saveWorkspace = useMutation({
    mutationFn: (patch: Partial<HomeWorkspace>) => dashboardApi.updateHomeWorkspace(patch) as Promise<HomeWorkspace>,
    onSuccess: (next) => qc.setQueryData(queryKey, next),
  });

  const capture = () => {
    const value = text.trim();
    if (!value) return;
    if (!addDump(userId, value)) { toast.error(`Your brain dump holds ${DUMP_LIMIT} lines. Sort a few first.`); return; }
    setText('');
    input.current?.focus();
  };

  const toTask = async (id: string, value: string) => {
    const tasks = workspace?.checklist ?? [];
    if (tasks.length >= 30) { toast.error('Daily priorities is full (30 tasks).'); return; }
    try {
      await saveWorkspace.mutateAsync({ checklist: [...tasks, { id: crypto.randomUUID(), text: value.slice(0, 160), done: false, priority: 'MEDIUM' }] });
      removeDump(userId, id);
      toast.success('Added to Daily priorities');
    } catch (e: any) { toast.error(e?.message ?? 'Could not add the task'); }
  };
  const toNote = async (id: string, value: string) => {
    const notes = workspace?.notes ?? [];
    const free = notes.findIndex((n) => !(n.updatedAt ?? n.createdAt));
    if (free < 0) { toast.error('All six notes are used. Delete one in Notes first.'); return; }
    const now = new Date().toISOString();
    const title = value.split('\n')[0].slice(0, 80).trim() || `Note ${free + 1}`;
    try {
      await saveWorkspace.mutateAsync({ notes: notes.map((n, i) => (i === free ? { ...n, title, content: value.slice(0, 1600), createdAt: now, updatedAt: now } : n)) });
      removeDump(userId, id);
      toast.success('Saved as a note');
    } catch (e: any) { toast.error(e?.message ?? 'Could not save the note'); }
  };

  return (
    <div>
      <textarea
        ref={input}
        autoFocus={autoFocus}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); capture(); } }}
        maxLength={500}
        rows={2}
        placeholder="Type whatever is on your mind and press Enter…"
        aria-label="Brain dump"
        className="w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
      />
      <p className="mb-3 mt-1 text-[11px] text-slate-500 dark:text-slate-400">Enter to add · Shift+Enter for a new line</p>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-sm text-slate-500 dark:border-slate-600">Nothing here yet. Write it down now, sort it when you have a minute.</p>
      ) : (
        <ul className="flex max-h-[46vh] flex-col gap-1.5 overflow-y-auto">
          {items.map((d) => (
            <li key={d.id} className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
              <p className="whitespace-pre-line text-sm text-slate-800 dark:text-slate-100">{d.text}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <span className="mr-auto text-[11px] text-slate-400">{ago(d.at)}</span>
                <button type="button" onClick={() => openQuickAccess('tickets', { carry: d.text, dumpId: d.id })} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40" title="Raise it as a ticket, from one of your default tickets">
                  <Ticket size={13} aria-hidden /> Ticket
                </button>
                <button type="button" disabled={saveWorkspace.isPending} onClick={() => toTask(d.id, d.text)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40" title="Add it to Daily priorities">
                  <ListChecks size={13} aria-hidden /> Task
                </button>
                <button type="button" disabled={saveWorkspace.isPending} onClick={() => toNote(d.id, d.text)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50 dark:text-amber-300 dark:hover:bg-amber-950/40" title="Save it as a note">
                  <StickyNote size={13} aria-hidden /> Note
                </button>
                <button type="button" onClick={() => removeDump(userId, d.id)} aria-label={`Let go of: ${d.text}`} title="Let it go" className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40">
                  <Trash2 size={13} aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
        <span>{items.length} of {DUMP_LIMIT} · only in this browser for now</span>
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => { if (sure) { clearDump(userId); setSure(false); } else setSure(true); }}
            onBlur={() => setSure(false)}
            className={`rounded-md px-2 py-1 font-semibold ${sure ? 'bg-rose-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}
          >
            {sure ? 'Yes, clear all' : 'Clear all'}
          </button>
        )}
      </div>
    </div>
  );
}
