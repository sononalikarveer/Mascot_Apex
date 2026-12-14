'use client';

// Settings → Mascot → Reminders: the same reminders board as in Quick access
// (one-time and repeating reminders, one input). Adding one here adds it there.

import type { MascotSettings } from '@/components/mascot/mascot-settings';
import { RemindersBoard, reminderSummary } from '@/components/mascot/axel-reminders-board';

/** Kept for anything that showed a repeating reminder's schedule. */
export const summary = reminderSummary;

export function MascotRemindersCard({ userId, settings, update, off }: {
  userId: string | undefined;
  settings: MascotSettings;
  update: (changes: Partial<MascotSettings>) => void;
  off: boolean;
}) {
  return (
    <section className="apex-card p-6" aria-labelledby="mascot-reminders">
      <h3 id="mascot-reminders" className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Reminders</h3>
      <p className="mb-3 mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
        The same reminders as in Quick access on the dashboard. When one is due, Axel taps his watch and holds up a card (Done, Snooze), then a desktop notification follows. Repeating ones never come during breaks, meetings or Do not disturb, or while you are typing.
      </p>
      {userId && <RemindersBoard userId={userId} settings={settings} update={update} off={off} />}
    </section>
  );
}
