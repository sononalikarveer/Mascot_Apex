'use client';

// Quick access panel (dashboard → Quick access). Everything is right here and
// scrolls: Daily essentials (5 cards, more under "Show more"), Notes and Brain
// dump (two tabs; notes as the sticky-note stack), Daily priorities, Reminders,
// then actions: a ticket (New or Default), Apply leave, Create project, Add
// user. Default tickets and Apply leave open a small window in the centre.
// Everything here is private to you: nobody above you can read it.

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, BellRing, CalendarPlus, Clock, Copy, FolderPlus, Inbox, LayoutGrid, Link2, ListChecks, Plus, StickyNote, TicketPlus, UserPlus, X } from 'lucide-react';
import { useAuthStore } from '@apex/core-identity';
import { useTicketCreationGate } from '@apex/operations-tickets-lifecycle/components/ticket-creation-gate';
import { DumpQuick } from './DumpQuick';
import { EssentialsSection } from './EssentialsSection';
import { PrioritiesQuick } from './PrioritiesQuick';
import { RemindersQuick } from './RemindersQuick';
import { WorkspaceSection } from './WorkspaceSection';
import type { QuickPopup } from './quick-access-events';
import { useBrainDump } from './quick-access-stores';
import { useQuickAccessSlots } from './quick-access-slots';

/** How each pop-up looks in its own header. */
export const QUICK_POPUPS: Record<QuickPopup, { title: string; subtitle: string; icon: ReactNode; color: string }> = {
  tickets: { title: 'Default tickets', subtitle: 'Pick one for a pre-filled form.', icon: <Copy aria-hidden />, color: '#2f5bea' },
  links: { title: 'Daily essentials', subtitle: 'Your quick links. Only you see them.', icon: <Link2 aria-hidden />, color: '#0284c7' },
  notes: { title: 'Notes', subtitle: 'Six private notes. Only your account can read them.', icon: <StickyNote aria-hidden />, color: '#d97706' },
  todo: { title: 'Daily priorities', subtitle: 'Today’s tasks. Mark what matters most.', icon: <ListChecks aria-hidden />, color: '#16a34a' },
  dump: { title: 'Brain dump', subtitle: 'Get it out of your head; sort it later.', icon: <Inbox aria-hidden />, color: '#7c3aed' },
  reminders: { title: 'Reminders', subtitle: 'Axel reminds you at the time you pick.', icon: <BellRing aria-hidden />, color: '#e11d48' },
  customise: { title: 'Customise', subtitle: 'Your wheel and Axel.', icon: <LayoutGrid aria-hidden />, color: '#1d4ed8' },
  work: { title: 'Work clock', subtitle: 'Your workday: time, breaks and meetings.', icon: <Clock aria-hidden />, color: '#0891b2' },
  leave: { title: 'Apply leave', subtitle: 'Request time off.', icon: <CalendarPlus aria-hidden />, color: '#ea580c' },
};

function Tile({ color, children, size = 36 }: { color: string; children: ReactNode; size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-xl [&_svg]:h-[18px] [&_svg]:w-[18px]"
      style={{ width: size, height: size, color, backgroundColor: `${color}1a` }}
    >
      {children}
    </span>
  );
}

const CARD = 'rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/70';
function Card({ title, subtitle, icon, color, right, children }: { title: string; subtitle?: string; icon: ReactNode; color: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className={CARD}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Tile color={color} size={30}>{icon}</Tile>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
            {subtitle && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function QuickAccessPanel({ userId, onOpen, onClose }: { userId: string; onOpen: (popup: QuickPopup) => void; onClose: () => void }) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const ticketGate = useTicketCreationGate();
  const roleName = String((user?.role as any)?.name ?? user?.role ?? '').toUpperCase();
  const canCreateProject = ['MANAGER', 'ADMIN', 'SUPER_ADMIN'].includes(roleName);
  const canAddUser = ['ADMIN', 'SUPER_ADMIN'].includes(roleName);
  const [tab, setTab] = useState<'notes' | 'dump'>('notes');
  const dump = useBrainDump(userId);
  const slots = useQuickAccessSlots();
  const go = (href: string) => { onClose(); router.push(href); };

  return (
    <div className="flex flex-col gap-4">
      <section className={CARD}><EssentialsSection userId={userId} /></section>

      <Card
        title={tab === 'notes' ? 'Notes' : 'Brain dump'}
        subtitle={tab === 'notes' ? 'Six private notes. Select one to unfold it.' : 'Write it down now, sort it later.'}
        icon={tab === 'notes' ? <StickyNote aria-hidden /> : <Inbox aria-hidden />}
        color={tab === 'notes' ? '#d97706' : '#7c3aed'}
        right={(
          <div role="tablist" aria-label="Notes or brain dump" className="flex shrink-0 rounded-lg bg-white p-0.5 shadow-sm dark:bg-slate-900">
            {([['notes', 'Notes'], ['dump', `Brain dump${dump.length ? ` · ${dump.length}` : ''}`]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${tab === id ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}>
                {label}
              </button>
            ))}
          </div>
        )}
      >
        {tab === 'notes' ? <WorkspaceSection userId={userId} drawer only="notes" /> : <DumpQuick userId={userId} autoFocus={false} />}
      </Card>

      <Card title="Daily priorities" subtitle="Your to-do list for today." icon={<ListChecks aria-hidden />} color="#16a34a">
        <PrioritiesQuick userId={userId} autoFocus={false} />
      </Card>

      <Card title="Reminders" subtitle="Axel reminds you at the time you pick." icon={<BellRing aria-hidden />} color="#e11d48">
        {slots.reminders ? slots.reminders(userId) : <RemindersQuick userId={userId} autoFocus={false} onOpenPage={go} />}
      </Card>

      <section className={CARD} aria-labelledby="qa-actions">
        <div className="mb-3">
          <h3 id="qa-actions" className="text-sm font-semibold text-slate-900 dark:text-slate-100">Get things done</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">The things you do every day, one click away.</p>
        </div>

        {/* Ticket: the main action, full width, with its two ways in */}
        <div className="mb-2.5 flex items-center gap-3 rounded-2xl border border-blue-100 bg-gradient-to-br from-white to-blue-50/80 p-3 shadow-sm dark:border-blue-900/60 dark:from-slate-900 dark:to-blue-950/40">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl text-white shadow-md shadow-blue-500/30" style={{ background: 'linear-gradient(135deg, #3b82f6, #1d4ed8)' }}>
            <TicketPlus size={20} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">Raise a ticket</span>
            <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{ticketGate.allowed ? 'Start fresh, or from one you saved' : ticketGate.reason ?? 'Ticket creation is unavailable'}</span>
          </span>
          <span className="flex shrink-0 gap-1.5">
            <button type="button" aria-disabled={!ticketGate.allowed || undefined} title={ticketGate.allowed ? 'The new ticket page' : ticketGate.reason ?? 'Ticket creation is unavailable'}
              onClick={() => { if (ticketGate.allowed) go('/tickets/new'); }}
              className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              style={{ background: 'linear-gradient(135deg, #3b82f6, #1d4ed8)' }}>
              <Plus size={13} aria-hidden /> New
            </button>
            <button type="button" title="Your default tickets" onClick={() => onOpen('tickets')}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 dark:border-blue-900 dark:bg-slate-900 dark:text-blue-300">
              <Copy size={13} aria-hidden /> Default
            </button>
          </span>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2.5">
          {[
            { id: 'leave', show: true, title: 'Apply leave', hint: 'Request time off', icon: <CalendarPlus size={18} aria-hidden />, from: '#fb923c', to: '#ea580c', shadow: 'shadow-orange-500/30', run: () => onOpen('leave') },
            { id: 'project', show: canCreateProject, title: 'Create project', hint: 'Start a new project', icon: <FolderPlus size={18} aria-hidden />, from: '#a78bfa', to: '#7c3aed', shadow: 'shadow-violet-500/30', run: () => go('/projects?create=1') },
            { id: 'user', show: canAddUser, title: 'Add user', hint: 'Invite a teammate', icon: <UserPlus size={18} aria-hidden />, from: '#34d399', to: '#059669', shadow: 'shadow-emerald-500/30', run: () => go('/users?create=1') },
          ].filter((a) => a.show).map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={a.run}
              className="group relative flex flex-col items-start gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 dark:border-slate-700 dark:bg-slate-900"
            >
              <span className={`flex size-10 items-center justify-center rounded-xl text-white shadow-md ${a.shadow}`} style={{ background: `linear-gradient(135deg, ${a.from}, ${a.to})` }}>{a.icon}</span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100">{a.title}</span>
                <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">{a.hint}</span>
              </span>
              <ArrowUpRight size={15} aria-hidden className="absolute right-2.5 top-2.5 text-slate-300 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-slate-600" />
            </button>
          ))}
        </div>
      </section>

      <p className="flex items-center gap-1.5 px-1 text-[11px] text-slate-500 dark:text-slate-400">
        Only you can see what is in this panel.
      </p>
    </div>
  );
}

/** The frame every quick access pop-up shares: coloured icon, title, close, scrolling body. */
export function QuickAccessPopup({ popup, onClose, children, subtitle, width = 560 }: {
  popup: QuickPopup;
  onClose: () => void;
  children: ReactNode;
  /** A live line instead of the usual one (e.g. "3 of 6 saved"). */
  subtitle?: string;
  width?: number;
}) {
  const info = QUICK_POPUPS[popup];
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus(); }, [popup]);
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4" role="presentation" data-quick-access-layer="">
      <button type="button" aria-label={`Close ${info.title}`} onClick={onClose} className="absolute inset-0 h-full w-full cursor-default bg-slate-900/30 backdrop-blur-[3px]" />
      <section
        role="dialog"
        aria-modal="true"
        data-quick-access=""
        aria-labelledby="quick-popup-title"
        className="relative flex max-h-[calc(100vh-48px)] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        style={{ maxWidth: width, animation: 'apex-quick-popup-in 180ms ease-out both' }}
      >
        <header className="flex items-center gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
          <Tile color={info.color} size={40}>{info.icon}</Tile>
          <div className="min-w-0 flex-1">
            <h2 id="quick-popup-title" className="truncate text-base font-bold text-slate-900 dark:text-slate-100">{info.title}</h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{subtitle ?? info.subtitle}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" title="Close (Esc)" className="apex-workspace-drawer-close"><X size={18} aria-hidden /></button>
        </header>
        <div className="min-h-0 overflow-y-auto px-5 py-4">{children}</div>
      </section>
    </div>
  );
}
