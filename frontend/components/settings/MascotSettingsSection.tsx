'use client';

// Settings → Mascot: how Axel looks and how much he interacts. Changes apply to
// Axel at once and are saved for this account on this browser.

import { useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronDown, Moon, RotateCcw, Smile, Sparkles } from 'lucide-react';
import { useAuthStore } from '@apex/core-identity';
import { cn } from '@apex/shared-utilities';
import {
  behaviourOf, DND_LENGTHS, LEVEL_PRESETS, minutesLabel, resetMascotPosition, useMascotDnd, useMascotSettings,
  type MascotBehaviour, type MascotCelebration, type MascotLevel, type MascotSize,
} from '@/components/mascot/mascot-settings';
import { MascotRemindersCard } from './MascotRemindersCard';
import { MascotShortcutsCard } from './MascotShortcutsCard';
import { MascotTipsCard } from './MascotTipsCard';

function Toggle({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="relative h-6 w-10 flex-shrink-0 rounded-full transition-colors disabled:opacity-50"
      style={{ backgroundColor: checked ? 'var(--accent)' : 'var(--bg-tertiary)' }}
    >
      <span className={cn('absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-5' : 'left-1')} />
    </button>
  );
}

function Row({ label, desc, children }: { label: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-3 last:border-0" style={{ borderColor: 'var(--border-subtle)' }}>
      <div className="min-w-0">
        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{label}</p>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>{desc}</p>
      </div>
      {children}
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange, label, disabled = false }: {
  value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string; disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-shrink-0 rounded-lg border p-0.5" style={{ borderColor: 'var(--border-primary)' }}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          disabled={disabled}
          onClick={() => onChange(o.id)}
          className="rounded-md px-3 py-1 text-xs font-medium transition-colors disabled:opacity-50"
          style={{ backgroundColor: value === o.id ? 'var(--accent)' : 'transparent', color: value === o.id ? '#fff' : 'var(--text-secondary)' }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function LengthSelect({ value, onChange, label, disabled = false }: { value: number; onChange: (m: number) => void; label: string; disabled?: boolean }) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="apex-input flex-shrink-0 py-1 text-xs disabled:opacity-50"
      style={{ width: 'auto' }}
    >
      {DND_LENGTHS.map((m) => <option key={m} value={m}>{minutesLabel(m)}</option>)}
    </select>
  );
}

const LEVELS: { id: MascotLevel; title: string; desc: string; icon: React.ReactNode }[] = [
  { id: 'little', title: 'Little', desc: 'Stays calm and quiet. Talks only when you click him.', icon: <Moon size={18} /> },
  { id: 'moderate', title: 'Moderate', desc: 'Says hello, moves a little on his own, cheers your wins.', icon: <Smile size={18} /> },
  { id: 'high', title: 'High', desc: 'Lively and chatty, with bigger celebrations.', icon: <Sparkles size={18} /> },
];

const BEHAVIOURS: { key: Exclude<keyof MascotBehaviour, 'celebration'>; label: string; desc: string }[] = [
  { key: 'greeting', label: 'Greeting', desc: 'Says hello when you log in.' },
  { key: 'welcomeBack', label: 'Welcome back', desc: 'Says hello when you return after a few minutes away.' },
  { key: 'idleMoves', label: 'Moves on his own', desc: 'Waves or thinks now and then while you work.' },
  { key: 'noticeCursor', label: 'Notices your cursor', desc: 'Leans toward the mouse when it comes close.' },
  { key: 'jetpack', label: 'Jetpack', desc: 'Hold the right mouse button on him to fly him around.' },
  { key: 'shortcuts', label: 'Shortcuts', desc: 'Alt+A calls him over, Alt+W opens his quick-access wheel.' },
];

export function MascotSettingsSection() {
  const { user } = useAuthStore();
  const { settings, update } = useMascotSettings(user?.id);
  const { dnd, start: startDnd, end: endDnd } = useMascotDnd(user?.id);
  const [customOpen, setCustomOpen] = useState(false);

  if (!settings) return <div className="apex-card p-5 text-sm" role="status">Loading mascot settings…</div>;
  const behaviour = behaviourOf(settings);
  const off = !settings.visible;

  // Changing one switch turns the preset into "Custom", starting from what he does now.
  const setBehaviour = (changes: Partial<MascotBehaviour>) => update({ level: 'custom', custom: { ...behaviour, ...changes } });

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- small static mascot picture */}
        <img src="/mascots/axel-idle.webp" alt="" className="hidden h-24 w-auto flex-shrink-0 sm:block" />
        <div>
          <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>Mascot</h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Axel is your Apex helper. Choose how he looks and how much he talks to you.
          </p>
          <p className="mt-2 inline-block rounded px-3 py-1.5 text-xs font-medium" style={{ backgroundColor: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}>
            Changes apply right away and are saved for your account on this browser.
          </p>
        </div>
      </div>

      {/* ── Basics ── */}
      <section className="apex-card p-6" aria-labelledby="mascot-basics">
        <h3 id="mascot-basics" className="mb-1 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Basics</h3>
        <Row label="Show Axel" desc="Turn him off to hide him on every page.">
          <Toggle label="Show Axel" checked={settings.visible} onChange={(visible) => update({ visible })} />
        </Row>
        <Row label="Size" desc="How big he is on the screen.">
          <Segmented<MascotSize>
            label="Size"
            value={settings.size}
            disabled={off}
            onChange={(size) => update({ size })}
            options={[{ id: 'small', label: 'Small' }, { id: 'medium', label: 'Medium' }, { id: 'large', label: 'Large' }]}
          />
        </Row>
        <Row label="Start minimised" desc="Each new session he waits as a small round avatar until you open him.">
          <Toggle label="Start minimised" checked={settings.startMinimised} disabled={off} onChange={(startMinimised) => update({ startMinimised })} />
        </Row>
        <Row label="Position" desc="Lost him, or want him back in the corner?">
          <button
            type="button"
            disabled={off || !user?.id}
            onClick={() => { if (user?.id) { resetMascotPosition(user.id); toast.success('Axel is back in his corner'); } }}
            className="apex-btn apex-btn-secondary inline-flex flex-shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50"
          >
            <RotateCcw size={14} /> Reset position
          </button>
        </Row>
      </section>

      {/* ── How much Axel interacts ── */}
      <section className="apex-card space-y-4 p-6" aria-labelledby="mascot-interaction">
        <div>
          <h3 id="mascot-interaction" className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>How much Axel interacts with you</h3>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
            {settings.level === 'custom' ? 'Custom: you picked the behaviours below. Choose a level to go back to a preset.' : 'Pick a level. You can fine-tune it under Customise.'}
          </p>
        </div>
        <div role="radiogroup" aria-label="Interaction level" className="grid gap-3 sm:grid-cols-3">
          {LEVELS.map((l) => {
            const on = settings.level === l.id;
            return (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={off}
                onClick={() => update({ level: l.id, custom: LEVEL_PRESETS[l.id] })}
                className="rounded-xl border-2 p-4 text-left transition-colors disabled:opacity-50"
                style={{ borderColor: on ? 'var(--accent)' : 'var(--border-primary)', backgroundColor: on ? 'var(--accent-subtle)' : 'var(--surface-card)' }}
              >
                <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold" style={{ color: on ? 'var(--accent)' : 'var(--text-primary)' }}>
                  <span className="flex-shrink-0">{l.icon}</span>{l.title}{l.id === 'moderate' && <span className="text-xs font-normal" style={{ color: 'var(--text-tertiary)' }}>(default)</span>}
                </span>
                <span className="mt-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>{l.desc}</span>
              </button>
            );
          })}
        </div>

        <div className="border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <button
            type="button"
            aria-expanded={customOpen}
            onClick={() => setCustomOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 text-sm font-medium"
            style={{ color: 'var(--accent)' }}
          >
            <ChevronDown size={16} className={cn('transition-transform', customOpen && 'rotate-180')} />
            Customise
            {settings.level === 'custom' && <span className="rounded-full px-2 py-0.5 text-[11px]" style={{ backgroundColor: 'var(--accent-subtle)' }}>Custom</span>}
          </button>
          {customOpen && (
            <div className="mt-2">
              {BEHAVIOURS.map((b) => (
                <Row key={b.key} label={b.label} desc={b.desc}>
                  <Toggle label={b.label} checked={behaviour[b.key]} disabled={off} onChange={(v) => setBehaviour({ [b.key]: v })} />
                </Row>
              ))}
              <Row label="Celebrations" desc="How big he reacts when something good happens, like a ticket approved.">
                <Segmented<MascotCelebration>
                  label="Celebrations"
                  value={behaviour.celebration}
                  disabled={off}
                  onChange={(celebration) => setBehaviour({ celebration })}
                  options={[{ id: 'small', label: 'Small' }, { id: 'normal', label: 'Normal' }, { id: 'big', label: 'Big' }]}
                />
              </Row>
            </div>
          )}
        </div>
      </section>

      {/* ── Reminders ── */}
      <MascotRemindersCard userId={user?.id} settings={settings} update={update} off={off} />

      {/* ── Tips ── */}
      <MascotTipsCard userId={user?.id} settings={settings} update={update} off={off} />

      {/* ── Keyboard shortcuts ── */}
      <MascotShortcutsCard userId={user?.id} settings={settings} update={update} off={off} />

      {/* ── Do not disturb ── */}
      <section className="apex-card p-6" aria-labelledby="mascot-dnd">
        <h3 id="mascot-dnd" className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}><Moon size={16} /> Do not disturb</h3>
        <p className="mb-1 mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
          Axel waves goodbye and flies off the screen: no tips or reminders until he is back. Start it from the inner ring of his quick-access wheel (double-click him).
        </p>
        <Row label="Usual length" desc="Used when you click Do not disturb in the wheel.">
          <LengthSelect label="Usual length" value={settings.dndDefault} disabled={off} onChange={(dndDefault) => update({ dndDefault })} />
        </Row>
        <Row label="Quick choices" desc="The three lengths offered in the wheel, plus “Until I'm back”.">
          <div className="flex flex-wrap justify-end gap-1.5">
            {settings.dndOptions.map((m, i) => (
              <LengthSelect
                key={i}
                label={`Quick choice ${i + 1}`}
                value={m}
                disabled={off}
                onChange={(next) => {
                  const options = [...settings.dndOptions] as [number, number, number];
                  options[i] = next;
                  update({ dndOptions: options });
                }}
              />
            ))}
          </div>
        </Row>
        <Row label="Right now" desc={dnd ? (dnd.until === null ? 'Axel is away until you bring him back.' : `Axel is away until ${new Date(dnd.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`) : 'Axel is here.'}>
          <button
            type="button"
            disabled={off}
            onClick={() => (dnd ? endDnd() : startDnd(settings.dndDefault))}
            className="apex-btn apex-btn-secondary flex-shrink-0 px-3 py-1.5 text-xs disabled:opacity-50"
          >
            {dnd ? 'Bring him back' : `Start for ${minutesLabel(settings.dndDefault)}`}
          </button>
        </Row>
      </section>
    </div>
  );
}
