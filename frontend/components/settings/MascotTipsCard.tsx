'use client';

// Settings → Mascot → Tips: how often, which kinds, quiet today, and two
// buttons for trying it out.

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { cn } from '@apex/shared-utilities';
import { TIP_CATEGORIES } from '@/components/mascot/axel-tip-catalog';
import { readTipState, resetTipState, TIP_NOW_EVENT } from '@/components/mascot/axel-tip-notice';
import { endOfToday, type MascotSettings } from '@/components/mascot/mascot-settings';

function Switch({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled}
      onClick={() => onChange(!checked)}
      className="relative h-6 w-10 flex-shrink-0 rounded-full transition-colors disabled:opacity-50"
      style={{ backgroundColor: checked ? 'var(--accent)' : 'var(--bg-tertiary)' }}
    >
      <span className={cn('absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-5' : 'left-1')} />
    </button>
  );
}

const HOW_OFTEN: Record<string, string> = {
  little: 'Little: no tips, only important work warnings.',
  moderate: 'Moderate: at most one tip an hour, the first one 10 minutes after you open Apex.',
  high: 'High: about one tip every 20 minutes.',
  custom: 'Custom: at most one tip an hour.',
};

export function MascotTipsCard({ userId, settings, update, off }: {
  userId: string | undefined;
  settings: MascotSettings;
  update: (changes: Partial<MascotSettings>) => void;
  off: boolean;
}) {
  const [seen, setSeen] = useState(0);
  useEffect(() => { if (userId) setSeen(readTipState(userId).seen.length); }, [userId]);
  const quiet = settings.tipsQuietUntil !== null && settings.tipsQuietUntil > Date.now();
  const offSet = new Set(settings.tipCategoriesOff);

  return (
    <section className="apex-card p-6" aria-labelledby="mascot-tips">
      <h3 id="mascot-tips" className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Tips</h3>
      <p className="mb-2 mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
        Now and then Axel holds up a short tip. Only after you have been on a page for a little while without typing, never twice the same, never during Do not disturb. {HOW_OFTEN[settings.level]}
      </p>

      {TIP_CATEGORIES.map((c) => (
        <div key={c.id} className="flex items-center justify-between gap-4 border-b py-3 last:border-0" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="min-w-0">
            <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{c.label}</p>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>{c.desc}</p>
          </div>
          <Switch
            label={c.label}
            checked={!offSet.has(c.id)}
            disabled={off}
            onChange={(on) => update({ tipCategoriesOff: on ? settings.tipCategoriesOff.filter((x) => x !== c.id) : [...settings.tipCategoriesOff, c.id] })}
          />
        </div>
      ))}

      <div className="flex items-center justify-between gap-4 border-t py-3" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="min-w-0">
          <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Quiet today</p>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>{quiet ? 'No tips until tomorrow (warnings still come).' : 'No tips until tomorrow. Also in the middle ring of Axel’s wheel.'}</p>
        </div>
        <Switch label="Quiet today" checked={quiet} disabled={off} onChange={(on) => update({ tipsQuietUntil: on ? endOfToday() : null })} />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button" disabled={off}
          onClick={() => { window.dispatchEvent(new CustomEvent(TIP_NOW_EVENT)); toast('Axel will show a tip for this page in a moment.'); }}
          className="apex-btn apex-btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
        >
          Show a tip now
        </button>
        <button
          type="button" disabled={off || !userId}
          onClick={() => { if (userId) { resetTipState(userId); setSeen(0); toast.success('Tips you have seen will show again.'); } }}
          className="apex-btn apex-btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
        >
          Start over
        </button>
        <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>{seen} {seen === 1 ? 'tip' : 'tips'} seen so far</span>
      </div>
    </section>
  );
}
