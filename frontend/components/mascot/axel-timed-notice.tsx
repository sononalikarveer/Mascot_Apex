'use client';

// One-time reminders you set in Quick access → Reminders ("Call the vendor at
// 3:00"). When one is due Axel holds up its card: Done / Snooze 10 min / In 1
// hour. During Do not disturb it waits and comes after. Ignored for a minute,
// it goes into the list as missed. A desktop notification follows the card a
// moment later (skipped if you already answered). If Axel is switched off, the
// desktop notification is the reminder (or an in-app message without permission).

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock } from 'lucide-react';
import { markTimedMissed, removeTimed, snoozeTimed, useTimedReminders } from '@apex/intelligence-dashboard';
import type { MascotNotice } from '@apex/shared-ui/components/floating-mascot';
import { signalMascot } from '@apex/shared-ui/components/mascot-signal';
import type { MascotDnd } from './mascot-settings';
import { notifyReminder, NOTIFY_AFTER_CARD_MS } from './reminder-notify';

const CHECK_MS = 5_000;
const SEEN_MS = 60_000;
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function useAxelTimedNotice({ userId, dnd, mascotOn }: {
  userId: string | undefined;
  dnd: MascotDnd;
  /** Axel is on screen; if not, due reminders show as a toast. */
  mascotOn: boolean;
}): MascotNotice | null {
  const items = useTimedReminders(userId);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), CHECK_MS); return () => window.clearInterval(t); }, []);

  const due = dnd ? undefined : items.find((r) => !r.missedAt && r.at <= now);

  // Axel switched off: the desktop notification is the reminder, once.
  const notified = useRef(new Set<string>());
  useEffect(() => {
    if (!userId || !due || mascotOn || notified.current.has(due.id)) return;
    notified.current.add(due.id);
    notifyReminder(due.text, `Reminder for ${clock(due.at)}`, `apex-timed-${due.id}`, true);
    removeTimed(userId, due.id);
  }, [userId, due, mascotOn]);

  // Axel on: his card first, then the desktop notification (unless answered by then).
  useEffect(() => {
    if (!userId || !due || !mascotOn) return;
    const t = window.setTimeout(() => notifyReminder(due.text, `Reminder for ${clock(due.at)}`, `apex-timed-${due.id}`, false), NOTIFY_AFTER_CARD_MS);
    return () => window.clearTimeout(t);
  }, [userId, due, mascotOn]);

  return useMemo<MascotNotice | null>(() => {
    if (!userId || !due || !mascotOn) return null;
    const late = Date.now() - due.at > 2 * 60_000;
    return {
      key: `timed-${due.id}-${due.at}`,
      kicker: 'Reminder',
      icon: <AlarmClock />,
      title: due.text,
      message: late ? `It was due at ${clock(due.at)}.` : `It’s ${clock(due.at)}.`,
      actions: [
        { id: 'done', label: 'Done ✓', primary: true },
        { id: 'snooze', label: 'Snooze 10 min' },
        { id: 'hour', label: 'In 1 hour' },
      ],
      onAction: (id) => {
        if (id === 'done') { removeTimed(userId, due.id); signalMascot({ kind: 'ack', text: 'Nice one!' }); }
        else snoozeTimed(userId, due.id, id === 'hour' ? 60 : 10);
      },
      timeoutMs: SEEN_MS,
      onTimeout: () => markTimedMissed(userId, due.id),
    };
  }, [userId, due, mascotOn]);
}
