'use client';

// Turns Axel's due reminder into the card he holds up (Done / Snooze / Skip),
// using today's workday status so reminders only run while you work. A desktop
// notification follows the card a moment later (skipped if you already
// answered); with Axel off or Apex in the background, the notification alone.

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, Coffee, Eye, Footprints, GlassWater, PersonStanding } from 'lucide-react';
import { pollWhileHealthy } from '@apex/shared-auth';
import type { MascotNotice } from '@apex/shared-ui/components/floating-mascot';
import { signalMascot } from '@apex/shared-ui/components/mascot-signal';
import { workdayApi } from '@/lib/api';
import { useMascotReminders } from './mascot-reminders';
import { notifyReminder, NOTIFY_AFTER_CARD_MS } from './reminder-notify';
import type { MascotDnd, MascotReminder, MascotSettings, ReminderIcon } from './mascot-settings';

export const REMINDER_ICON_NODES: Record<ReminderIcon, React.ReactNode> = {
  water: <GlassWater />,
  stretch: <PersonStanding />,
  eyes: <Eye />,
  coffee: <Coffee />,
  walk: <Footprints />,
  bell: <Bell />,
};

const NOTICE_MS = 20 * 1000; // ignored this long: it goes away (no nagging)

export function useAxelReminderNotice({ userId, settings, dnd }: {
  userId: string | undefined;
  settings: MascotSettings | null;
  dnd: MascotDnd;
}): MascotNotice | null {
  // Same query (and cache) as the workday bar and pause guard.
  const { data } = useQuery({
    queryKey: ['workday-today'],
    queryFn: () => workdayApi.getToday() as Promise<any>,
    refetchInterval: pollWhileHealthy(60_000),
    staleTime: 0,
    enabled: !!userId,
  });
  const workdayStatus: string | null = (data as any)?.session?.status ?? null;
  const onNotify = useCallback((r: MascotReminder) => notifyReminder(r.label, r.message, `apex-reminder-${r.id}`, true), []);
  const { active, finish } = useMascotReminders({ userId, settings, dnd, workdayStatus, onNotify });

  // Axel first, then the desktop notification (unless the card was answered by then).
  const answered = useRef<string | null>(null);
  useEffect(() => {
    if (!active) return;
    const key = `${active.reminder.id}-${active.shownAt}`;
    const t = window.setTimeout(() => {
      if (answered.current !== key) notifyReminder(active.reminder.label, active.reminder.message, `apex-reminder-${active.reminder.id}`, false);
    }, NOTIFY_AFTER_CARD_MS);
    return () => window.clearTimeout(t);
  }, [active]);

  return useMemo<MascotNotice | null>(() => {
    if (!active) return null;
    const r = active.reminder;
    const counted = r.goal > 0;
    return {
      key: `reminder-${r.id}-${active.shownAt}`,
      kicker: 'Reminder',
      icon: REMINDER_ICON_NODES[r.icon],
      title: r.label,
      message: r.message,
      progress: counted ? { value: active.count, max: r.goal, label: `${active.count} of ${r.goal} today` } : undefined,
      actions: [
        { id: 'done', label: 'Done ✓', primary: true },
        { id: 'snooze', label: 'Snooze 10 min' },
        { id: 'skip', label: 'Skip' },
      ],
      onAction: (id) => {
        answered.current = `${r.id}-${active.shownAt}`;
        const result = finish(id === 'done' ? 'done' : id === 'snooze' ? 'snooze' : 'skip');
        if (id === 'done' && result) {
          const n = result.count;
          signalMascot({
            kind: counted && n >= r.goal ? 'celebrate' : 'ack',
            text: counted ? (n >= r.goal ? `${n} of ${r.goal} today. Goal reached! 🎉` : `Nice! ${n} of ${r.goal} today.`) : 'Nice one!',
          });
        }
      },
      timeoutMs: NOTICE_MS,
      onTimeout: () => { finish('ignored'); },
    };
  }, [active, finish]);
}
