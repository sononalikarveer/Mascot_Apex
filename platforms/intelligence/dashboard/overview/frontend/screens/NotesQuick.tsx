'use client';

// Notes, as a quick pop-up: how many are saved, which are new today and
// pinned, a search, and a card for each. Click one to edit it; "New note"
// takes the next free place. Apex keeps six private notes per person on the
// server; pins are remembered in this browser.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Lock, Pin, PinOff, Plus, Save, Search, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { dashboardApi } from '../api';
import type { HomeWorkspace } from './home-types';

type Note = HomeWorkspace['notes'][number];

const TONES = [
  { bg: '#eff5ff', line: '#3b82f6' },
  { bg: '#f5f3ff', line: '#8b5cf6' },
  { bg: '#fffbeb', line: '#f59e0b' },
  { bg: '#fdf2f8', line: '#ec4899' },
  { bg: '#f0fdf4', line: '#22c55e' },
  { bg: '#eef2ff', line: '#6366f1' },
];
const LIMIT = 6;
const isWritten = (n: Note) => !!(n.updatedAt ?? n.createdAt);
const isToday = (v: string | null) => !!v && new Date(v).toDateString() === new Date().toDateString();
function ago(v: string | null) {
  if (!v) return '';
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
const defaultTitle = (i: number) => `Note ${i + 1}`;

function usePins(userId: string) {
  const key = `apex.notes.pinned.${userId}`;
  const [pins, setPins] = useState<string[]>([]);
  useEffect(() => {
    try { const raw = JSON.parse(window.localStorage.getItem(key) ?? '[]'); setPins(Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : []); } catch { setPins([]); }
  }, [key]);
  const toggle = (id: string) => setPins((cur) => {
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage blocked */ }
    return next;
  });
  return { pins, toggle };
}

export function NotesQuick({ userId, startWith, onStatus }: {
  userId: string;
  /** A note id, or 'new'. */
  startWith?: string;
  onStatus?: (line: string) => void;
}) {
  const qc = useQueryClient();
  const queryKey = ['home-workspace', userId];
  const { data, isPending, isError, refetch } = useQuery({
    queryKey,
    queryFn: () => dashboardApi.getHomeWorkspace() as Promise<HomeWorkspace>,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const save = useMutation({
    mutationFn: (notes: Note[]) => dashboardApi.updateHomeWorkspace({ notes }) as Promise<HomeWorkspace>,
    onSuccess: (next) => qc.setQueryData(queryKey, next),
  });
  const { pins, toggle } = usePins(userId);
  const [editing, setEditing] = useState<string | null>(startWith ?? null);
  const [q, setQ] = useState('');

  const notes = data?.notes ?? [];
  const written = notes.filter(isWritten);
  const newToday = written.filter((n) => isToday(n.createdAt)).length;
  const pinned = written.filter((n) => pins.includes(n.id)).length;
  const freeIndex = notes.findIndex((n) => !isWritten(n));
  useEffect(() => {
    if (data) onStatus?.(`${written.length} of ${LIMIT} saved${newToday ? ` · ${newToday} new today` : ''} · only you can read them`);
  }, [data, written.length, newToday, onStatus]);

  if (isPending) return <p className="py-6 text-center text-sm text-slate-500">Loading your notes…</p>;
  if (isError) return <p className="py-6 text-center text-sm text-rose-600">Your notes could not be loaded. <button type="button" onClick={() => refetch()} className="underline">Retry</button></p>;

  const writeAt = async (index: number, patch: Partial<Note> | 'clear') => {
    const now = new Date().toISOString();
    const next = notes.map((n, i) => {
      if (i !== index) return n;
      if (patch === 'clear') return { ...n, title: defaultTitle(i), content: '', createdAt: null, updatedAt: null };
      return { ...n, ...patch, createdAt: n.createdAt ?? now, updatedAt: now };
    });
    await save.mutateAsync(next);
  };

  if (editing) {
    const index = editing === 'new' ? freeIndex : notes.findIndex((n) => n.id === editing);
    if (index < 0) {
      return (
        <div className="py-6 text-center text-sm text-slate-500">
          {editing === 'new' ? 'All six places are used. Delete a note you no longer need to write a new one.' : 'That note is gone.'}
          <button type="button" onClick={() => setEditing(null)} className="ml-1 underline">See all notes</button>
        </div>
      );
    }
    return (
      <NoteEditor
        key={notes[index].id}
        note={notes[index]}
        index={index}
        isNew={editing === 'new'}
        pinned={pins.includes(notes[index].id)}
        saving={save.isPending}
        onPin={() => toggle(notes[index].id)}
        onBack={() => setEditing(null)}
        onSave={async (title, content) => {
          try {
            const firstLine = content.trim().split('\n')[0]?.slice(0, 80).trim();
            await writeAt(index, { title: title.trim() || firstLine || defaultTitle(index), content });
            toast.success('Note saved');
            setEditing(null);
          } catch (e: any) { toast.error(e?.message ?? 'The note could not be saved'); }
        }}
        onDelete={async () => {
          try { await writeAt(index, 'clear'); if (pins.includes(notes[index].id)) toggle(notes[index].id); toast.success('Note deleted'); setEditing(null); } catch (e: any) { toast.error(e?.message ?? 'The note could not be deleted'); }
        }}
      />
    );
  }

  const term = q.trim().toLowerCase();
  const shown = written
    .filter((n) => !term || `${n.title} ${n.content}`.toLowerCase().includes(term))
    .sort((a, b) => Number(pins.includes(b.id)) - Number(pins.includes(a.id)) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));

  return (
    <div>
      <div className="mb-3 grid grid-cols-3 gap-2">
        {[['Saved', `${written.length}`], ['New today', `${newToday}`], ['Pinned', `${pinned}`]].map(([label, n]) => (
          <div key={label} className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
            <p className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p>
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100">{n}</p>
          </div>
        ))}
      </div>
      {written.length > 3 && (
        <label className="mb-3 flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 focus-within:border-blue-500 dark:border-slate-600">
          <Search size={15} className="text-slate-400" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" aria-label="Search notes" className="w-full bg-transparent text-sm outline-none dark:text-slate-100" />
        </label>
      )}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {freeIndex >= 0 && !term && (
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="flex min-h-[120px] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-sm font-semibold text-slate-500 transition hover:border-blue-400 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 dark:border-slate-600 dark:text-slate-400"
          >
            <Plus size={20} aria-hidden /> New note
            <span className="text-[11px] font-normal">{LIMIT - written.length} of {LIMIT} places free</span>
          </button>
        )}
        {shown.map((n) => {
          const i = notes.findIndex((x) => x.id === n.id);
          const tone = TONES[i % TONES.length];
          const isPinned = pins.includes(n.id);
          return (
            <div key={n.id} className="relative">
              <button
                type="button"
                onClick={() => setEditing(n.id)}
                className="flex min-h-[120px] w-full flex-col rounded-xl border border-slate-200 p-3 text-left shadow-sm transition hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 dark:border-slate-700"
                style={{ backgroundColor: tone.bg, borderTop: `3px solid ${tone.line}` }}
              >
                <span className="flex items-center gap-2 pr-7">
                  <span className="truncate text-sm font-bold text-slate-900">{n.title}</span>
                  {isToday(n.createdAt) && <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-px text-[9px] font-bold text-white">NEW</span>}
                </span>
                <span className="mt-1 line-clamp-3 whitespace-pre-line text-xs leading-5 text-slate-700">{n.content || 'No text yet'}</span>
                <span className="mt-auto pt-2 text-[10.5px] text-slate-500">Edited {ago(n.updatedAt ?? n.createdAt)}</span>
              </button>
              <button
                type="button"
                onClick={() => toggle(n.id)}
                aria-label={isPinned ? `Unpin ${n.title}` : `Pin ${n.title}`}
                aria-pressed={isPinned}
                className={`absolute right-2 top-2.5 rounded-md p-1 transition hover:bg-white/70 ${isPinned ? 'text-blue-700' : 'text-slate-400'}`}
              >
                {isPinned ? <Pin size={14} aria-hidden /> : <PinOff size={14} aria-hidden />}
              </button>
            </div>
          );
        })}
      </div>
      {written.length === 0 && <p className="mt-3 text-center text-xs text-slate-500">No notes yet. Your first one is a click away.</p>}
      {term && shown.length === 0 && <p className="mt-3 text-center text-xs text-slate-500">No note matches “{q}”.</p>}
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
        <span className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400"><Lock size={12} aria-hidden /> Only your account can read these notes.</span>
        <button
          type="button"
          disabled={freeIndex < 0}
          title={freeIndex < 0 ? 'All six places are used. Delete a note to write a new one.' : undefined}
          onClick={() => setEditing('new')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Plus size={14} aria-hidden /> New note
        </button>
      </div>
    </div>
  );
}

function NoteEditor({ note, index, isNew, pinned, saving, onPin, onBack, onSave, onDelete }: {
  note: Note;
  index: number;
  isNew: boolean;
  pinned: boolean;
  saving: boolean;
  onPin: () => void;
  onBack: () => void;
  onSave: (title: string, content: string) => void;
  onDelete: () => void;
}) {
  const startTitle = isNew ? '' : note.title;
  const [title, setTitle] = useState(startTitle);
  const [content, setContent] = useState(isNew ? '' : note.content);
  const [sure, setSure] = useState<'delete' | 'leave' | null>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { body.current?.focus(); }, []);
  const tone = TONES[index % TONES.length];
  const dirty = title !== startTitle || content !== (isNew ? '' : note.content);
  const empty = !title.trim() && !content.trim();
  const back = () => { if (dirty && sure !== 'leave') { setSure('leave'); return; } onBack(); };
  const words = useMemo(() => (content.trim() ? content.trim().split(/\s+/).length : 0), [content]);

  return (
    <div className="flex flex-col">
      <div className="rounded-xl p-3" style={{ backgroundColor: tone.bg, borderTop: `3px solid ${tone.line}` }}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          placeholder={defaultTitle(index)}
          aria-label="Note title"
          className="w-full border-0 border-b border-slate-900/15 bg-transparent pb-2 text-base font-bold text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-600"
        />
        <textarea
          ref={body}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          maxLength={1600}
          rows={9}
          placeholder="Start writing…"
          aria-label="Note text"
          className="mt-2 w-full resize-y border-0 bg-transparent p-0 text-sm leading-6 text-slate-800 outline-none"
        />
        <p className="text-right text-[10.5px] text-slate-500">{words} {words === 1 ? 'word' : 'words'} · {content.length}/1600</p>
      </div>
      {sure && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {sure === 'delete' ? 'Delete this note? Its text is removed for good.' : 'You have changes that are not saved. Click “All notes” again to leave without saving.'}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={back} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><ArrowLeft size={15} aria-hidden /> All notes</button>
        <span className="flex-1" />
        {!isNew && (
          <button
            type="button"
            onClick={() => (sure === 'delete' ? onDelete() : setSure('delete'))}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold ${sure === 'delete' ? 'bg-rose-600 text-white hover:bg-rose-700' : 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'}`}
          >
            <Trash2 size={14} aria-hidden /> {sure === 'delete' ? 'Yes, delete' : 'Delete'}
          </button>
        )}
        {!isNew && (
          <button type="button" onClick={onPin} aria-pressed={pinned} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">
            {pinned ? <PinOff size={14} aria-hidden /> : <Pin size={14} aria-hidden />} {pinned ? 'Unpin' : 'Pin'}
          </button>
        )}
        <button
          type="button"
          disabled={saving || empty || !dirty}
          onClick={() => onSave(title, content)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Save size={14} aria-hidden /> {saving ? 'Saving…' : 'Save note'}
        </button>
      </div>
    </div>
  );
}
