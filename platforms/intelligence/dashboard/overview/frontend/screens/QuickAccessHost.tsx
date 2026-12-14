'use client';

// Shows the Quick access pop-ups (default tickets, notes, priorities, links,
// work clock, apply leave) on any page. Mounted once in the app layout;
// opened with openQuickAccess() from the side panel, Axel's wheel or a shortcut.

import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { DefaultTicketsQuick } from '@apex/operations-tickets-lifecycle/components/default-ticket-quick';
import { ModalPortal } from '../components/ModalPortal';
import { DumpQuick } from './DumpQuick';
import { LeaveQuick } from './LeaveQuick';
import { LinksQuick } from './LinksQuick';
import { NotesQuick } from './NotesQuick';
import { PrioritiesQuick } from './PrioritiesQuick';
import { QuickAccessPopup } from './QuickAccessPanel';
import { RemindersQuick, type RepeatingReminders } from './RemindersQuick';
import { WorkClockQuick, type WorkClockDnd } from './WorkClockQuick';
import { QUICK_ACCESS_EVENT, type QuickAccessRequest, type QuickPopup } from './quick-access-events';
import { removeDump } from './quick-access-stores';

const WIDTH: Partial<Record<QuickPopup, number>> = { tickets: 560, notes: 640, customise: 860 };

/** What a pop-up supplied by the app (e.g. Customise) gets. */
export interface QuickPopupContext { close: () => void; openPage: (href: string) => void; onStatus: (line: string) => void }

export function QuickAccessHost({ userId, dnd, repeating, extra }: {
  userId: string;
  /** Axel's Do not disturb, shown in the Work clock pop-up. */
  dnd?: WorkClockDnd;
  /** Axel's repeating reminders, shown in the Reminders pop-up. */
  repeating?: RepeatingReminders;
  /** Pop-ups the app supplies itself (Customise: the wheel lives in the app). */
  extra?: Partial<Record<QuickPopup, (ctx: QuickPopupContext) => ReactNode>>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<(QuickAccessRequest & { at: number }) | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<QuickAccessRequest>).detail;
      if (!detail?.popup) return;
      setStatus(null);
      setOpen({ ...detail, at: Date.now() });
    };
    window.addEventListener(QUICK_ACCESS_EVENT, onOpen);
    return () => window.removeEventListener(QUICK_ACCESS_EVENT, onOpen);
  }, []);

  // Esc closes the pop-up only (the side panel under it stays open), and only
  // when nothing is open on top of it (e.g. the Break dialog from Work clock).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // a dialog opened after this pop-up (Break, Meeting, End day...) is on top: leave Esc to it
      const layer = document.querySelector('[data-quick-access-layer]');
      for (let el = layer?.nextElementSibling; el; el = el.nextElementSibling) {
        if (el instanceof HTMLElement && el.tagName === 'DIV' && getComputedStyle(el).position === 'fixed' && el.getClientRects().length > 0) return;
      }
      e.preventDefault();
      e.stopPropagation();
      setOpen(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  const close = useCallback(() => setOpen(null), []);
  const openPage = useCallback((href: string) => { setOpen(null); router.push(href); }, [router]);
  const onStatus = useCallback((line: string) => setStatus(line), []);

  if (!open) return null;
  const p = open.popup;
  return (
    <ModalPortal>
      <QuickAccessPopup key={open.at} popup={p} onClose={close} subtitle={status ?? undefined} width={WIDTH[p] ?? 560}>
        {p === 'tickets' && (
          <DefaultTicketsQuick
            startWith={open.ticketId}
            carry={open.carry ? { text: open.carry, onUsed: () => { if (open.dumpId) removeDump(userId, open.dumpId); } } : undefined}
            onOpenPage={openPage}
            onStatus={onStatus}
          />
        )}
        {p === 'notes' && <NotesQuick userId={userId} startWith={open.noteId} onStatus={onStatus} />}
        {p === 'todo' && <PrioritiesQuick userId={userId} onStatus={onStatus} />}
        {p === 'links' && <LinksQuick userId={userId} onStatus={onStatus} />}
        {p === 'work' && <WorkClockQuick dnd={dnd} onStatus={onStatus} />}
        {p === 'leave' && <LeaveQuick mode={open.leaveMode} onOpenPage={openPage} onStatus={onStatus} />}
        {extra?.[p] ? extra[p]!({ close, openPage, onStatus }) : (<>
        {p === 'dump' && <DumpQuick userId={userId} onStatus={onStatus} />}
        {p === 'reminders' && <RemindersQuick userId={userId} repeating={repeating} onOpenPage={openPage} onStatus={onStatus} />}
        </>)}
      </QuickAccessPopup>
    </ModalPortal>
  );
}
