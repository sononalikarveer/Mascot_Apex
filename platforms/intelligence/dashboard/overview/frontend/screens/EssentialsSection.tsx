'use client';

// Daily essentials: your quick links.
// - Four main links as cards (the ones you use most).
// - A fifth tile, "More", opens a list just below with every link you saved
//   (up to 20 in all: Excel sheets, SharePoint folders, tools...).
// - The pencil edits them: the four main ones, then the rest.
// Saved on the server with your private workspace.

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, ChevronDown, LayoutGrid, Pencil, Plus, Save, Star, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { dashboardApi } from '../api';
import type { HomeWorkspace } from './home-types';

type Link = HomeWorkspace['essentials'][number];
const MAIN = 4;
const PLACES = 5; // the server always keeps at least five places
const MAX = 20;
const COLORS = ['#2563eb', '#0891b2', '#7c3aed', '#16a34a', '#ea580c', '#db2777', '#0d9488', '#9333ea'];
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const placeholder = (i: number) => `Essential ${i + 1}`;
const okUrl = (u: string) => !u.trim() || /^https:\/\/[^\s]+$/i.test(u.trim());

function Avatar({ label, i, size = 30 }: { label: string; i: number; size?: number }) {
  const c = COLORS[i % COLORS.length];
  return (
    <span className="flex shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white shadow-sm" style={{ width: size, height: size, background: `linear-gradient(135deg, ${c}, ${c}cc)` }}>
      {(label.trim()[0] ?? '?').toUpperCase()}
    </span>
  );
}

export function EssentialsSection({ userId, heading = true }: { userId: string; heading?: boolean }) {
  const qc = useQueryClient();
  const queryKey = ['home-workspace', userId];
  const { data, isPending, isError, refetch } = useQuery({
    queryKey,
    queryFn: () => dashboardApi.getHomeWorkspace() as Promise<HomeWorkspace>,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const save = useMutation({
    mutationFn: (essentials: Link[]) => dashboardApi.updateHomeWorkspace({ essentials }) as Promise<HomeWorkspace>,
    onSuccess: (next) => qc.setQueryData(queryKey, next),
  });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Link[] | null>(null);
  const wrap = useRef<HTMLDivElement>(null);

  // the list below the cards closes on a click outside it
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const links = data?.essentials ?? [];
  const main = links.slice(0, MAIN);
  const more = links.slice(MAIN).filter((l) => l.url);
  const saved = links.filter((l) => l.url);

  const startEdit = () => {
    setOpen(false);
    const first = links.slice(0, MAIN).map((l) => ({ ...l }));
    const rest = links.slice(MAIN).filter((l) => l.url).map((l) => ({ ...l }));
    setEditing([...first, ...rest]);
  };
  const header = heading && (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Daily essentials</h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Your quick links. Only you see them.</p>
      </div>
      {!editing && (
        <button type="button" onClick={startEdit} title="Edit links" aria-label="Edit links" className="rounded-lg p-2 text-slate-500 hover:bg-white hover:text-blue-700 dark:hover:bg-slate-900">
          <Pencil size={15} aria-hidden />
        </button>
      )}
    </div>
  );

  if (isPending) return <>{header}<p className="text-xs text-slate-500">Loading your links…</p></>;
  if (isError) return <>{header}<p className="text-xs text-rose-600">Your links could not be loaded. <button type="button" onClick={() => refetch()} className="underline">Retry</button></p></>;

  if (editing) {
    const bad = editing.map((l) => !okUrl(l.url));
    const set = (i: number, patch: Partial<Link>) => setEditing(editing.map((x, j) => (j === i ? { ...x, ...patch } : x)));
    const row = (l: Link, i: number) => (
      <div key={l.id}>
        <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.3fr)_auto] items-center gap-2">
          <input value={l.label} maxLength={40} placeholder={i < MAIN ? placeholder(i) : 'Name, e.g. Sales sheet'} aria-label={`Link ${i + 1} name`} onChange={(e) => set(i, { label: e.target.value })}
            className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" />
          <input value={l.url} maxLength={500} placeholder="https://…" aria-label={`Link ${i + 1} address`} aria-invalid={bad[i]} onChange={(e) => set(i, { url: e.target.value })}
            className={`min-w-0 rounded-lg border bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 outline-none focus:border-blue-500 dark:bg-slate-900 dark:text-slate-100 ${bad[i] ? 'border-rose-400' : 'border-slate-300 dark:border-slate-600'}`} />
          <button type="button" aria-label={i < MAIN ? `Empty main link ${i + 1}` : `Remove link ${i + 1}`} title={i < MAIN ? 'Empty this card' : 'Remove'}
            onClick={() => (i < MAIN ? set(i, { label: placeholder(i), url: '' }) : setEditing(editing.filter((_, j) => j !== i)))}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800">
            <X size={14} aria-hidden />
          </button>
        </div>
        {bad[i] && <p className="mt-0.5 text-[11px] text-rose-600">Start the link with https://</p>}
      </div>
    );
    return (
      <div>
        {header}
        <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto pr-1">
          <p className="flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400"><Star size={11} aria-hidden /> Main links (the 4 cards)</p>
          {editing.slice(0, MAIN).map((l, i) => row(l, i))}
          <p className="mt-1 flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400"><LayoutGrid size={11} aria-hidden /> More links</p>
          {editing.length <= MAIN && <p className="text-[11px] text-slate-500">None yet. Add your sheets, folders and tools here.</p>}
          {editing.slice(MAIN).map((l, j) => row(l, j + MAIN))}
        </div>
        {editing.length < MAX && (
          <button type="button" onClick={() => setEditing([...editing, { id: `essential-${Date.now()}`, label: '', url: '' }])} className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40">
            <Plus size={13} aria-hidden /> Add a link ({editing.length} of {MAX})
          </button>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={() => setEditing(null)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700">Cancel</button>
          <button
            type="button"
            disabled={save.isPending || bad.some(Boolean)}
            onClick={async () => {
              const first = editing.slice(0, MAIN).map((l, i) => ({ ...l, label: l.label.trim() || placeholder(i), url: l.url.trim() }));
              const rest = editing.slice(MAIN).filter((l) => l.url.trim()).map((l) => ({ ...l, label: l.label.trim() || host(l.url.trim()), url: l.url.trim() }));
              const all = [...first, ...rest];
              // the server keeps at least five places: an empty one fills the gap
              while (all.length < PLACES) all.push({ id: `essential-${all.length + 1}`, label: placeholder(all.length), url: '' });
              try { await save.mutateAsync(all); toast.success('Links saved'); setEditing(null); }
              catch (e: any) { toast.error(e?.message ?? 'Your links could not be saved'); }
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            <Save size={13} aria-hidden /> {save.isPending ? 'Saving…' : 'Save links'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={wrap} className="relative" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
      {header}
      <div className="grid grid-cols-5 gap-2">
        {main.map((l, i) => (l.url ? (
          <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" title={`${l.label} · ${host(l.url)}`}
            className="group flex min-h-[74px] flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-1.5 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md dark:border-slate-700 dark:bg-slate-900">
            <Avatar label={l.label} i={i} />
            <span className="w-full truncate text-[11px] font-semibold text-slate-700 group-hover:text-blue-700 dark:text-slate-200">{l.label}</span>
          </a>
        ) : (
          <button key={l.id} type="button" onClick={startEdit}
            className="flex min-h-[74px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-white/60 px-1.5 text-center text-[11px] font-medium text-slate-400 transition hover:border-blue-300 hover:text-blue-700 dark:border-slate-600 dark:bg-slate-900">
            <Plus size={15} aria-hidden /><span className="w-full truncate">Add link</span>
          </button>
        )))}
        {/* "More": every link you saved, in a list just below */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="true"
          className="group relative flex min-h-[74px] flex-col items-center justify-center gap-1 overflow-hidden rounded-xl px-1.5 text-center text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400"
          style={{ background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 55%, #a855f7 100%)' }}
        >
          <span aria-hidden className="pointer-events-none absolute -right-4 -top-4 size-12 rounded-full bg-white/15" />
          <span className="flex items-center gap-1 text-[13px] font-bold">
            {more.length ? `+${more.length}` : <LayoutGrid size={16} aria-hidden />}
            <ChevronDown size={14} className={`transition ${open ? 'rotate-180' : ''}`} aria-hidden />
          </span>
          <span className="text-[11px] font-semibold text-white/90">More links</span>
        </button>
      </div>

      {open && (
        <div role="dialog" aria-label="All your links" className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900" style={{ animation: 'apex-quick-popup-in 160ms ease-out both' }}>
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100">All your links <span className="font-medium text-slate-400">· {saved.length} of {MAX}</span></p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"><X size={14} aria-hidden /></button>
          </div>
          {saved.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-slate-500">No links yet. Add your sheets, SharePoint folders and tools.</p>
          ) : (
            <ul className="max-h-64 overflow-y-auto p-1.5">
              {saved.map((l) => {
                const i = links.indexOf(l);
                return (
                  <li key={l.id}>
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-indigo-50 dark:hover:bg-slate-800">
                      <Avatar label={l.label} i={i} size={26} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1 truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {l.label}{i < MAIN && <Star size={10} className="shrink-0 fill-amber-400 text-amber-400" aria-label="Main link" />}
                        </span>
                        <span className="block truncate text-[10.5px] text-slate-500">{host(l.url)}</span>
                      </span>
                      <ArrowUpRight size={14} className="shrink-0 text-slate-300 transition group-hover:text-indigo-600" aria-hidden />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="border-t border-slate-100 p-1.5 dark:border-slate-800">
            <button type="button" onClick={startEdit} className="flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-slate-800">
              <Pencil size={12} aria-hidden /> Manage links
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
