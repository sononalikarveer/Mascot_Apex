'use client';

// Customise (Quick access pop-up, also "+" in the centre of Axel's wheel):
// - the wheel's 8 slots: reorder, swap, take off, add from the library or
//   your own link. Four are on everyone's wheel (mandatory): they can move but
//   not come off (none today). "Reset to default" puts back the default wheel.
// - Axel himself: show him, how much he talks and moves, tips, reminders.
// Slots are saved in this browser, like before; an open wheel follows at once.

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Lock, Orbit, Plus, RotateCcw, Shuffle, Sparkles, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { readQuickSlots, writeQuickSlots, type StoredSlot } from '@apex/shared-ui/components/floating-mascot';
import { requestMascot } from '@apex/shared-ui/components/mascot-signal';
import { cn } from '@apex/shared-utilities';
import { AXEL_QUICK_ACTIONS, AXEL_WHEEL_ICONS, WHEEL_MANDATORY, WHEEL_RECOMMENDED } from './axel-wheel';
import { endOfToday, LEVEL_PRESETS, type MascotLevel, type MascotSettings } from './mascot-settings';
import { shortcutLabel } from './mascot-shortcuts';

const SLOTS = 8;
const ICONS = AXEL_WHEEL_ICONS as Record<string, React.ReactNode>;
const action = (id: string) => AXEL_QUICK_ACTIONS.find((a) => a.id === id);
const tierOf = (id: string) => (WHEEL_MANDATORY.includes(id) ? 'mandatory' : WHEEL_RECOMMENDED.includes(id) ? 'recommended' : 'add-on') as keyof typeof TIER_LABEL;
const TIER_LABEL = { mandatory: 'On everyone’s wheel', recommended: 'On the default wheel', 'add-on': 'Add-on' } as const;
const LEVELS: { id: MascotLevel; label: string }[] = [{ id: 'little', label: 'Little' }, { id: 'moderate', label: 'Moderate' }, { id: 'high', label: 'High' }];

function Tile({ children, active }: { children: React.ReactNode; active?: boolean }) {
  return (
    <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4', active ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300')}>
      {children}
    </span>
  );
}
function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="relative h-6 w-10 shrink-0 rounded-full transition-colors" style={{ backgroundColor: on ? '#2563eb' : '#cbd5e1' }}>
      <span className={cn('absolute top-1 size-4 rounded-full bg-white shadow transition-all', on ? 'left-5' : 'left-1')} />
    </button>
  );
}

export function AxelCustomise({ userId, settings, update, onOpenPage, onClose, onStatus }: {
  userId: string;
  settings: MascotSettings | null;
  update: (changes: Partial<MascotSettings>) => void;
  onOpenPage: (href: string) => void;
  onClose: () => void;
  onStatus?: (line: string) => void;
}) {
  const key = `apex.mascot.wheel.${userId}`;
  const [slots, setSlots] = useState<StoredSlot[]>(() => readQuickSlots(key) ?? WHEEL_RECOMMENDED);
  const [pick, setPick] = useState<number | null>(null);
  const [own, setOwn] = useState<{ label: string; href: string; icon: string } | null>(null);
  const [sure, setSure] = useState(false);

  const save = (next: StoredSlot[], note?: string) => { setSlots(next); writeQuickSlots(key, next); if (note) toast.success(note); };
  const ids = slots.map((s) => (typeof s === 'string' ? s : null));
  const used = slots.filter(Boolean).length;
  const missing = WHEEL_MANDATORY.filter((id) => !ids.includes(id));
  const library = AXEL_QUICK_ACTIONS.filter((a) => !ids.includes(a.id));
  const keys = useMemo(() => {
    const out: Record<number, string> = {};
    settings?.shortcuts.forEach((k) => { if (k.action.startsWith('slot:')) out[Number(k.action.slice(5))] = shortcutLabel(k); });
    return out;
  }, [settings?.shortcuts]);
  useEffect(() => {
    onStatus?.(`${used} of ${SLOTS} slots used · every slot is yours to change`);
  }, [used, onStatus]);

  /** Where a new item goes: the slot being swapped, else the first empty one. */
  const place = (value: StoredSlot, label: string) => {
    const at = pick ?? slots.findIndex((s) => s === null);
    if (at < 0) { toast('The wheel holds 8. Press Swap on a slot first, then pick its replacement.'); return false; }
    const old = slots[at];
    if (typeof old === 'string' && WHEEL_MANDATORY.includes(old)) { toast.error('That one is on everyone’s wheel. Pick another slot.'); return false; }
    save(slots.map((s, i) => (i === at ? value : s)), `${label} is in slot ${at + 1}`);
    setPick(null);
    return true;
  };
  const addMandatory = (id: string) => {
    let at = pick ?? slots.findIndex((s) => s === null);
    if (at < 0) { for (let i = SLOTS - 1; i >= 0; i--) { const s = slots[i]; if (!(typeof s === 'string' && WHEEL_MANDATORY.includes(s))) { at = i; break; } } }
    if (at < 0) return;
    save(slots.map((s, i) => (i === at ? id : s)), `${action(id)?.label} is in slot ${at + 1}`);
    setPick(null);
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= SLOTS) return;
    const next = [...slots];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
    if (pick === i) setPick(j);
  };
  const ownOk = !!own && own.label.trim().length > 0 && (/^\/[^\s]*$/.test(own.href.trim()) || /^https:\/\/[^\s]+$/.test(own.href.trim()));

  const level = settings?.level ?? 'moderate';
  const tipsQuiet = !!settings && settings.tipsQuietUntil !== null && settings.tipsQuietUntil > Date.now();

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      {/* ── wheel slots ── */}
      <section>
        <p className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <span>Wheel slots</span><span>{used}/{SLOTS}</span>
        </p>
        {missing.length > 0 && (
          <div className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            Everyone’s wheel has {missing.map((id) => action(id)?.label).join(', ')}. Add {missing.length === 1 ? 'it' : 'them'}:
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              {missing.map((id) => (
                <button key={id} type="button" onClick={() => addMandatory(id)} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-semibold text-amber-900 shadow-sm hover:bg-amber-100 dark:bg-slate-900 dark:text-amber-200">
                  <Plus size={12} aria-hidden /> {action(id)?.label}
                </button>
              ))}
            </span>
          </div>
        )}
        <ol className="flex flex-col gap-1.5">
          {slots.map((s, i) => {
            const a = typeof s === 'string' ? action(s) : null;
            const custom = s && typeof s === 'object' ? s : null;
            const label = a?.label ?? custom?.label ?? null;
            const icon = a ? ICONS[a.icon] : custom ? (ICONS[custom.icon] ?? ICONS.link) : null;
            const locked = !!a && WHEEL_MANDATORY.includes(a.id);
            const picking = pick === i;
            return (
              <li key={i} className={cn('flex items-center gap-2 rounded-xl border px-2 py-1.5 transition', picking ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-200 dark:bg-blue-950/40 dark:ring-blue-900' : 'border-slate-200 dark:border-slate-700')}>
                <span className="w-5 text-center text-xs font-bold text-slate-400">{i + 1}</span>
                {label ? <Tile>{icon}</Tile> : <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-slate-400 dark:border-slate-600"><Plus size={14} aria-hidden /></span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{label ?? 'Empty'}</span>
                  <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {a ? TIER_LABEL[tierOf(a.id)] : custom ? `Your link · ${custom.href}` : picking ? 'Pick something from the library' : 'Free slot'}
                    {keys[i] ? ` · ${keys[i]}` : ''}
                  </span>
                </span>
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move slot ${i + 1} up`} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"><ChevronUp size={15} aria-hidden /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === SLOTS - 1} aria-label={`Move slot ${i + 1} down`} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"><ChevronDown size={15} aria-hidden /></button>
                {locked ? (
                  <span className="inline-flex w-[86px] items-center justify-center gap-1 text-[11px] font-semibold text-slate-400" title="On everyone’s wheel: it can move, but not come off"><Lock size={12} aria-hidden /> Fixed</span>
                ) : (
                  <span className="flex w-[86px] justify-end gap-1">
                    <button type="button" onClick={() => setPick(picking ? null : i)} className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold', picking ? 'bg-blue-600 text-white' : 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800')}>
                      <Shuffle size={11} aria-hidden /> {picking ? 'Picking' : label ? 'Swap' : 'Fill'}
                    </button>
                    {label && <button type="button" onClick={() => save(slots.map((x, j) => (j === i ? null : x)))} aria-label={`Take ${label} off the wheel`} title="Take it off" className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"><X size={14} aria-hidden /></button>}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {/* ── library + Axel ── */}
      <section className="flex flex-col gap-4">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{pick !== null ? `Put in slot ${pick + 1}` : 'Library'}</p>
          {(pick !== null || slots.every(Boolean)) && (
            <p className={cn('mb-2 rounded-lg px-3 py-2 text-xs', pick !== null ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200' : 'bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>
              {pick !== null ? <>Pick what goes in slot <strong>{pick + 1}</strong>, or press <strong>Picking</strong> again to cancel.</> : <>The wheel holds 8. Press <strong>Swap</strong> on a slot, then pick its replacement here.</>}
            </p>
          )}
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {library.map((a) => (
              <button key={a.id} type="button" onClick={() => place(a.id, a.label)} title={a.description} className="flex items-center gap-2 rounded-xl border border-slate-200 px-2 py-1.5 text-left transition hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:hover:bg-slate-800">
                <Tile>{ICONS[a.icon]}</Tile>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">{a.label}</span>
                  <span className="block truncate text-[10.5px] text-slate-500 dark:text-slate-400">{a.description}</span>
                </span>
              </button>
            ))}
            {!own && (
              <button type="button" onClick={() => setOwn({ label: '', href: '', icon: 'link' })} className="flex items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-2 py-1.5 text-left text-[13px] font-semibold text-slate-600 hover:border-blue-400 hover:text-blue-700 dark:border-slate-600 dark:text-slate-300">
                <span className="flex size-8 items-center justify-center"><Plus size={16} aria-hidden /></span> Your own link…
              </button>
            )}
          </div>
          {own && (
            <div className="mt-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <div className="mb-2 grid grid-cols-2 gap-2">
                <input value={own.label} onChange={(e) => setOwn({ ...own, label: e.target.value })} maxLength={22} placeholder="Name, e.g. Bug report" aria-label="Link name" className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" />
                <input value={own.href} onChange={(e) => setOwn({ ...own, href: e.target.value })} placeholder="/tickets/new or https://…" aria-label="Link" className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" />
              </div>
              <div className="mb-2 flex flex-wrap gap-1" role="radiogroup" aria-label="Icon">
                {Object.entries(ICONS).map(([k, node]) => (
                  <button key={k} type="button" role="radio" aria-checked={own.icon === k} aria-label={`Icon ${k}`} onClick={() => setOwn({ ...own, icon: k })} className={cn('flex size-7 items-center justify-center rounded-md border [&_svg]:size-3.5', own.icon === k ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/50' : 'border-transparent text-slate-500 hover:border-slate-300')}>{node}</button>
                ))}
              </div>
              {own.href.trim() && !ownOk && <p className="mb-2 text-[11px] text-amber-700">Start with / for a page in Apex, or https:// for a website.</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setOwn(null)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</button>
                <button type="button" disabled={!ownOk} onClick={() => { if (own && place({ id: `custom-${Date.now()}`, label: own.label.trim(), icon: own.icon, href: own.href.trim() }, own.label.trim())) setOwn(null); }} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Add to the wheel</button>
              </div>
            </div>
          )}
        </div>

        {settings && (
          <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"><Sparkles size={12} aria-hidden /> Axel</p>
            <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
              <div className="flex items-center justify-between gap-3 py-2"><span className="text-sm text-slate-800 dark:text-slate-100">Show Axel on screen</span><Switch on={settings.visible} label="Show Axel on screen" onChange={(v) => update({ visible: v })} /></div>
              <div className="flex items-center justify-between gap-3 py-2">
                <span className="text-sm text-slate-800 dark:text-slate-100">How much he talks and moves</span>
                <span role="radiogroup" aria-label="Interaction" className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                  {LEVELS.map((l) => (
                    <button key={l.id} type="button" role="radio" aria-checked={level === l.id} onClick={() => update({ level: l.id, custom: LEVEL_PRESETS[l.id] })} className={cn('rounded-md px-2 py-1 text-xs font-semibold', level === l.id ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500')}>{l.label}</button>
                  ))}
                </span>
              </div>
              {level === 'custom' && <p className="pb-2 text-[11px] text-slate-500">Set to Custom in Settings → Mascot. Pick a level to replace it.</p>}
              <div className="flex items-center justify-between gap-3 py-2"><span className="text-sm text-slate-800 dark:text-slate-100">Tips{tipsQuiet ? ' (quiet today)' : ''}</span><Switch on={!tipsQuiet} label="Tips" onChange={(v) => update({ tipsQuietUntil: v ? null : endOfToday() })} /></div>
              <div className="flex items-center justify-between gap-3 py-2"><span className="text-sm text-slate-800 dark:text-slate-100">Repeating reminders</span><Switch on={!settings.remindersPaused} label="Repeating reminders" onChange={(v) => update({ remindersPaused: !v })} /></div>
            </div>
            <button type="button" onClick={() => onOpenPage('/settings?tab=mascot')} className="mt-1 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300">All Axel settings</button>
          </div>
        )}
      </section>

      <div className="sticky bottom-0 -mx-5 -mb-4 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-5 py-3 md:col-span-2 dark:border-slate-700 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => { if (!sure) { setSure(true); return; } save([...WHEEL_RECOMMENDED], 'Wheel reset to the default'); setSure(false); setPick(null); }}
          onBlur={() => setSure(false)}
          className={cn('inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold', sure ? 'bg-amber-500 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}
        >
          <RotateCcw size={14} aria-hidden /> {sure ? 'Yes, reset the wheel' : 'Reset to default'}
        </button>
        <span className="flex-1" />
        <button type="button" onClick={() => { onClose(); window.setTimeout(() => requestMascot({ action: 'wheel' }), 150); }} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          <Orbit size={15} aria-hidden /> Open the wheel
        </button>
      </div>
    </div>
  );
}
