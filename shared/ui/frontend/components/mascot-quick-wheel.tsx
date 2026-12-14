'use client';

// The mascot's quick-access wheel (v3): a blue digital fireball and one ring
// of up to 8 quick actions over a blurred page.
// - Aim with the mouse: the slot lights up and Axel, in the centre, turns to
//   look at it (without his pictures: a hand points at it). Its name and live
//   status sit on a glass label under him.
// - The inner layer stays empty until you aim at a slot that has shortcuts of
//   its own (e.g. Break / Meeting under Start work); then they fan out next to it.
// - "+" in the centre: customise. Change the wheel's slots (name, icon, link)
//   and the mascot's own controls (Do not disturb, interaction, ...).
// - Slots are saved per user in this browser (storageKey).
// Presentational + its own slot storage; FloatingMascot runs the timeline.
// Not part of the public shared/ui surface.

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion, useSpring } from 'motion/react';
import type { MotionValue } from 'motion/react';
import { Check, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';

export interface QuickAction {
  id: string;
  label: string;
  /** One line shown in the centre while the slot is aimed at. */
  description?: string;
  /** Key into the icons given to the wheel. */
  icon: string;
  /** A page inside the app (or a full URL): he teleports there. */
  href?: string;
  /** Something to do instead of opening a page (e.g. open search). */
  run?: () => void;
}

/** A shortcut inside a slot, shown in the inner layer while the slot is aimed at. */
export interface QuickSub {
  id: string;
  label: string;
  icon: ReactNode;
  run: () => void;
}

/** What a slot shows right now, by action id: a status line and its own shortcuts. */
export interface QuickLive {
  status?: string;
  subs?: QuickSub[];
}

/** One of the mascot's own controls, in the customise panel ("+" in the centre). */
export interface WheelControl {
  id: string;
  label: string;
  icon: ReactNode;
  /** Current value, shown next to the label (e.g. "Moderate", "1 hour"). */
  value?: string;
  /** One line about it. */
  description?: string;
  /** Choices shown under it, e.g. how long; clicking the control itself uses the usual one. */
  options?: { id: string; label: string }[];
  /** Stay open after it runs (a toggle you may click a few times). */
  keepOpen?: boolean;
  /** What it does; option is the chosen choice, if any. */
  run?: (option?: string) => void;
  /** Handled by the mascot itself. */
  builtin?: 'hide';
}

export const OUTER_SLOTS = 8;
const MAX_SUBS = 4;

// ── slot storage ────────────────────────────────────────────────────────────
export interface CustomSlot { id: string; label: string; icon: string; href: string }
export type StoredSlot = string | CustomSlot | null; // action id, own link, or empty
/** Fired when the slots are saved elsewhere (e.g. the Customise pop-up); detail = storage key. */
export const QUICK_SLOTS_EVENT = 'apex:mascot-wheel-slots';

function isCustom(v: unknown): v is CustomSlot {
  return !!v && typeof v === 'object' && typeof (v as CustomSlot).label === 'string'
    && typeof (v as CustomSlot).href === 'string' && typeof (v as CustomSlot).icon === 'string';
}

/** The saved slots, or null if none are saved yet. */
export function readQuickSlots(storageKey: string): StoredSlot[] | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null');
    // older saves kept 14 places (8 slots + 6 unused): the first 8 are the slots
    if (raw && Array.isArray(raw.slots) && raw.slots.length >= OUTER_SLOTS) {
      return raw.slots.slice(0, OUTER_SLOTS).map((s: unknown) => (typeof s === 'string' || s === null || isCustom(s) ? s : null));
    }
  } catch { /* storage blocked or bad value */ }
  return null;
}
/** Save the slots and tell an open wheel. */
export function writeQuickSlots(storageKey: string, slots: StoredSlot[]) {
  try { window.localStorage.setItem(storageKey, JSON.stringify({ v: 1, slots: slots.slice(0, OUTER_SLOTS) })); } catch { /* storage blocked */ }
  window.dispatchEvent(new CustomEvent(QUICK_SLOTS_EVENT, { detail: storageKey }));
}

export function useQuickSlots(defaults: QuickAction[], storageKey?: string) {
  const initial = useMemo<StoredSlot[]>(
    () => Array.from({ length: OUTER_SLOTS }, (_, i) => defaults[i]?.id ?? null),
    [defaults],
  );
  const [stored, setStored] = useState<StoredSlot[]>(initial);
  useEffect(() => {
    if (!storageKey) { setStored(initial); return; }
    const load = () => setStored(readQuickSlots(storageKey) ?? initial);
    load();
    // saved elsewhere (Customise pop-up, another tab): follow along
    const onSaved = (e: Event) => { if ((e as CustomEvent).detail === storageKey) load(); };
    const onStorage = (e: StorageEvent) => { if (e.key === storageKey) load(); };
    window.addEventListener(QUICK_SLOTS_EVENT, onSaved);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener(QUICK_SLOTS_EVENT, onSaved); window.removeEventListener('storage', onStorage); };
  }, [storageKey, initial]);

  const slots = useMemo<(QuickAction | null)[]>(() => stored.map((s) => {
    if (s === null) return null;
    if (typeof s === 'string') return defaults.find((d) => d.id === s) ?? null;
    return { id: s.id, label: s.label, icon: s.icon, href: s.href };
  }), [stored, defaults]);

  const save = useCallback((next: StoredSlot[]) => {
    setStored(next);
    if (!storageKey) return;
    try { window.localStorage.setItem(storageKey, JSON.stringify({ v: 1, slots: next })); } catch { /* storage blocked */ }
  }, [storageKey]);

  const setSlot = useCallback((i: number, value: { label: string; icon: string; href: string } | 'default' | null) => {
    const next = [...stored];
    if (value === 'default') next[i] = defaults[i]?.id ?? null;
    else if (value === null) next[i] = null;
    else next[i] = { id: `custom-${Date.now()}`, ...value };
    save(next);
  }, [stored, defaults, save]);

  return { slots, setSlot, defaults };
}

// ── blue digital fireball ──────────────────────────────────────────────────
export function Fireball({ x, y, visible }: { x: MotionValue<number>; y: MotionValue<number>; visible: boolean }) {
  // three ghosts that lag behind make the trail
  const t1x = useSpring(x, { stiffness: 700, damping: 45 });
  const t1y = useSpring(y, { stiffness: 700, damping: 45 });
  const t2x = useSpring(x, { stiffness: 380, damping: 40 });
  const t2y = useSpring(y, { stiffness: 380, damping: 40 });
  const t3x = useSpring(x, { stiffness: 220, damping: 36 });
  const t3y = useSpring(y, { stiffness: 220, damping: 36 });
  const ghost = (gx: MotionValue<number>, gy: MotionValue<number>, size: number, alpha: number) => (
    <motion.span
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-[46] block rounded-full"
      style={{
        x: gx, y: gy, width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2,
        background: `radial-gradient(circle, rgba(103,232,249,${alpha}) 0%, rgba(37,99,235,${alpha * 0.6}) 55%, transparent 72%)`,
        filter: 'blur(1px)',
      }}
      initial={false}
      animate={{ opacity: visible ? 1 : 0 }}
      transition={{ duration: 0.15 }}
    />
  );
  return (
    <>
      {ghost(t3x, t3y, 18, 0.35)}
      {ghost(t2x, t2y, 22, 0.5)}
      {ghost(t1x, t1y, 26, 0.7)}
      <motion.div
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 z-[47]"
        style={{ x, y, width: 30, height: 30, marginLeft: -15, marginTop: -15 }}
        initial={false}
        animate={{ opacity: visible ? 1 : 0, scale: visible ? 1 : 0.3 }}
        transition={{ duration: 0.18 }}
      >
        {/* halo */}
        <span className="absolute -inset-3 rounded-full" style={{ background: 'radial-gradient(circle, rgba(56,189,248,0.45), transparent 68%)' }} />
        {/* core */}
        <motion.span
          className="absolute inset-[5px] rounded-full"
          style={{ background: 'radial-gradient(circle at 40% 38%, #ffffff 0%, #a5f3fc 30%, #3b82f6 68%, #1e3a8a 100%)', boxShadow: '0 0 14px #22d3ee, 0 0 28px rgba(59,130,246,0.8)' }}
          animate={{ scale: [1, 1.12, 0.95, 1.08, 1] }}
          transition={{ duration: 0.5, repeat: Infinity, ease: 'linear' }}
        />
        {/* digital shards orbiting and flickering */}
        <motion.span className="absolute inset-0" animate={{ rotate: 360 }} transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}>
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return (
              <motion.span
                key={i}
                className="absolute block bg-cyan-200"
                style={{ left: 15 + Math.cos(a) * 14 - 1.5, top: 15 + Math.sin(a) * 14 - 1.5, width: 3, height: 3, boxShadow: '0 0 4px #67e8f9' }}
                animate={{ opacity: [1, 0.2, 1] }}
                transition={{ duration: 0.3 + (i % 3) * 0.12, repeat: Infinity }}
              />
            );
          })}
        </motion.span>
      </motion.div>
    </>
  );
}

// ── the wheel ──────────────────────────────────────────────────────────────
function useViewportSize() {
  const [size, setSize] = useState({ w: 1280, h: 800 });
  useEffect(() => {
    const update = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return size;
}

const SLOT_DEG = 360 / OUTER_SLOTS;
const SUB_DEG = 34;
const rad = (deg: number) => (deg * Math.PI) / 180;
/** Angles are degrees clockwise from 12 o'clock. */
const at = (c: number, r: number, deg: number) => ({ x: c + r * Math.sin(rad(deg)), y: c - r * Math.cos(rad(deg)) });
const f2 = (n: number) => n.toFixed(2);

/** A ring piece from r1 to r2 between two angles, with a gap of `gap` px on each side. */
function sector(c: number, r1: number, r2: number, a1: number, a2: number, gap: number) {
  const g1 = (gap / 2 / r1) * (180 / Math.PI), g2 = (gap / 2 / r2) * (180 / Math.PI);
  const p1 = at(c, r2, a1 + g2), p2 = at(c, r2, a2 - g2), p3 = at(c, r1, a2 - g1), p4 = at(c, r1, a1 + g1);
  const large = a2 - a1 > 180 ? 1 : 0;
  return `M ${f2(p1.x)} ${f2(p1.y)} A ${r2} ${r2} 0 ${large} 1 ${f2(p2.x)} ${f2(p2.y)} L ${f2(p3.x)} ${f2(p3.y)} A ${r1} ${r1} 0 ${large} 0 ${f2(p4.x)} ${f2(p4.y)} Z`;
}
function arcPath(c: number, r: number, a1: number, a2: number) {
  const p1 = at(c, r, a1), p2 = at(c, r, a2);
  return `M ${f2(p1.x)} ${f2(p1.y)} A ${r} ${r} 0 0 1 ${f2(p2.x)} ${f2(p2.y)}`;
}

export interface QuickWheelProps {
  slots: (QuickAction | null)[];
  icons: Record<string, ReactNode>;
  /** Defaults per slot, for "Reset to default" in the editor. */
  defaults: QuickAction[];
  highlight: number;
  currentIndex: number;
  state: 'open' | 'folding';
  chosen: number | null;
  onHighlight: (i: number) => void;
  onChoose: (i: number) => void;
  onCancel: () => void;
  onSetSlot: (i: number, value: { label: string; icon: string; href: string } | 'default' | null) => void;
  /** The mascot's own controls, in the customise panel. */
  controls: WheelControl[];
  /** A control was clicked (k = its place in the list), with a choice if one was picked. */
  onControl: (k: number, option?: string) => void;
  /** Shortcut for each slot, e.g. "Alt+N". */
  slotKeys?: (string | undefined)[];
  /** Live status and inner shortcuts, by action id. */
  live?: Record<string, QuickLive>;
  /** An inner shortcut was clicked. */
  onSub: (run: () => void) => void;
  /** The mascot is away (Do not disturb): open on the customise panel, where he can be called back. */
  away?: boolean;
  /** "+" in the centre opens the full Customise pop-up instead of the small panel (not while away). */
  onCustomise?: () => void;
  /** Axel looking toward each wheel direction (top, top-right, right, bottom-right, bottom, bottom-left, left, top-left): the centre shows the one you aim at. */
  faces?: string[];
}

export function QuickWheel({
  slots, icons, defaults, highlight, currentIndex, state, chosen, onHighlight, onChoose, onCancel, onSetSlot,
  controls, onControl, slotKeys, live, onSub, away = false, onCustomise, faces,
}: QuickWheelProps) {
  const { w, h } = useViewportSize();
  const D = Math.round(Math.max(460, Math.min(680, Math.min(w, h) * 0.86)));
  const C = D / 2;
  const k = C / 320; // sizes below are from a 640 px drawing
  const RO = 296 * k, RI = 158 * k, SO = 150 * k, SI = 104 * k, DISC = 96 * k, NOTCH = 306 * k;
  const HUB = Math.max(20, 23 * k);
  const folding = state === 'folding';
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [sheet, setSheet] = useState(away && controls.length > 0);
  const customise = () => { if (onCustomise && !away) onCustomise(); else setSheet((v) => !v); };
  const [hubHot, setHubHot] = useState(false);
  const [sub, setSub] = useState(-1);
  const [subsFor, setSubsFor] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const firstAim = useRef(true);
  useEffect(() => { ref.current?.focus(); }, []);

  const liveOf = (i: number) => { const s = slots[i]; return s ? live?.[s.id] : undefined; };
  // the inner layer fans out a moment after you settle on a slot
  useEffect(() => {
    setSubsFor(null);
    setSub(-1);
    const t = window.setTimeout(() => setSubsFor(highlight), firstAim.current ? 420 : 260);
    firstAim.current = false;
    return () => window.clearTimeout(t);
  }, [highlight]);
  const quiet = folding || editMode || editing !== null || sheet;
  const subs = !quiet && subsFor === highlight ? (liveOf(highlight)?.subs ?? []).slice(0, MAX_SUBS) : [];
  const subStart = highlight * SLOT_DEG - (subs.length * SUB_DEG) / 2;
  const subAngle = (j: number) => subStart + (j + 0.5) * SUB_DEG;
  const subIndexAt = (ang: number) => {
    if (!subs.length) return -1;
    const rel = (((ang - subStart) % 360) + 360) % 360;
    return rel < subs.length * SUB_DEG ? Math.floor(rel / SUB_DEG) : -1;
  };

  // the clock hand takes the short way round to what you aim at
  const target = sub >= 0 && subs[sub] ? subAngle(sub) : highlight * SLOT_DEG;
  const [arm, setArm] = useState(target);
  // Axel in the centre looks toward the target: only his front-facing angles
  // (never his back), leaning a little toward it (up, down, left, right).
  const face = (((Math.round(target / SLOT_DEG) % 8) + 8) % 8); // one picture per direction
  const lean = { x: Math.sin(rad(target)) * 3, y: -Math.cos(rad(target)) * 3 };
  const STAGE = DISC - 4; // Axel's round stage fills the centre
  useEffect(() => {
    setArm((a) => a + ((((target - a) % 360) + 540) % 360) - 180);
  }, [target]);

  const aim = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || quiet) return;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - (r.left + C), dy = e.clientY - (r.top + C);
    const dist = Math.hypot(dx, dy);
    // the centre: Axel's portrait (with his faces) or the + button
    const onHub = faces ? dist < STAGE : dist < HUB + 4;
    if (onHub !== hubHot) setHubHot(onHub);
    if (faces ? onHub : dist < HUB + 10) return;
    let ang = (Math.atan2(dx, -dy) * 180) / Math.PI;
    if (ang < 0) ang += 360;
    const j = subIndexAt(ang);
    if (j >= 0 && dist <= SO + 4) { // inside the inner layer's arc: stay on this slot
      const nj = dist >= SI - 2 ? j : -1;
      if (nj !== sub) setSub(nj);
      return;
    }
    if (sub !== -1) setSub(-1);
    const i = Math.round(ang / SLOT_DEG) % OUTER_SLOTS;
    if (i !== highlight) onHighlight(i);
  };

  const clickSlot = (i: number) => {
    if (folding) return;
    if (editMode || !slots[i]) { setEditing(i); return; }
    onChoose(i);
  };
  // a click anywhere on the wheel acts on what you are aiming at
  const clickWheel = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('button') || t.closest('[role="dialog"]') !== ref.current) return; // buttons and panels handle their own clicks
    const el = ref.current;
    if (!el || folding || editing !== null || sheet) return;
    const r = el.getBoundingClientRect();
    const dist = Math.hypot(e.clientX - (r.left + C), e.clientY - (r.top + C));
    if (faces ? dist < STAGE : dist < HUB + 4) { if (!faces) customise(); return; } // Axel himself does nothing; Customise sits under the wheel
    if (dist > RO + 24) { onCancel(); return; }
    if (sub >= 0 && subs[sub]) { onSub(subs[sub].run); return; }
    clickSlot(highlight);
  };

  const hl = slots[highlight] ?? null;
  const hlSub = sub >= 0 ? subs[sub] : undefined;
  const centreName = editMode ? 'Change slots' : hlSub ? hlSub.label : hl ? hl.label : 'Empty slot';
  const centreStatus = editMode
    ? 'Click a slot to change it'
    : hlSub ? `${hl?.label ?? ''} shortcut` : hl ? (liveOf(highlight)?.status ?? hl.description ?? '') : 'Click to add a quick action';

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editing !== null) return; // the editor handles its own keys
    if (e.key === 'Escape' && (sheet || editMode)) { e.preventDefault(); e.stopPropagation(); setSheet(false); setEditMode(false); return; }
    if ((e.key === '+' || e.key === '=') && !folding) { e.preventDefault(); e.stopPropagation(); setEditMode(false); customise(); return; }
    if (sheet) e.stopPropagation(); // arrows, numbers and Enter stay in the panel
  };

  return (
    <motion.div
      className="fixed inset-0 z-[45] flex items-center justify-center"
      onPointerDown={(e) => { if (e.target === e.currentTarget && editing === null) onCancel(); }}
      onContextMenu={(e) => { e.preventDefault(); if (editing === null) onCancel(); }}
    >
      {/* dark blur over the page */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(circle at 50% 50%, rgba(10,18,40,0.5), rgba(6,10,24,0.8))', backdropFilter: 'blur(7px)', WebkitBackdropFilter: 'blur(7px)' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: folding ? 0 : 1 }}
        transition={{ duration: 0.25 }}
      />

      {/* extra wrapper: keeps the app's generic modal styles (grey tint, frame) off the wheel */}
      <div className="relative">
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Quick access"
        tabIndex={-1}
        className="relative outline-none focus:outline-none"
        style={{ width: D, height: D, outline: 'none' }}
        initial={{ scale: 0.86, rotate: -10 }}
        animate={folding ? { scale: 0.9, rotate: 0 } : { scale: 1, rotate: 0 }}
        transition={folding ? { duration: 0.2 } : { type: 'spring', stiffness: 260, damping: 20 }}
        onPointerMove={aim}
        onPointerDown={aim}
        onPointerLeave={() => setHubHot(false)}
        onClick={clickWheel}
        onKeyDown={onKeyDown}
      >
        <svg width={D} height={D} className="absolute inset-0 overflow-visible" aria-hidden>
          <defs>
            <radialGradient id={`${uid}seg`} cx={C} cy={C} r={RO} gradientUnits="userSpaceOnUse">
              <stop offset="0.53" stopColor="#22355f" /><stop offset="1" stopColor="#0e1730" />
            </radialGradient>
            <radialGradient id={`${uid}act`} cx={C} cy={C} r={RO} gradientUnits="userSpaceOnUse">
              <stop offset="0.53" stopColor="#4b74f2" /><stop offset="1" stopColor="#2340b0" />
            </radialGradient>
            <radialGradient id={`${uid}disc`} cx={C} cy={C - 24 * k} r={120 * k} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#26375f" /><stop offset="1" stopColor="#0a1124" />
            </radialGradient>
            <filter id={`${uid}glow`} x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="7" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <circle cx={C} cy={C} r={NOTCH} fill="none" stroke="rgba(130,165,255,0.16)" strokeWidth="1" />

          {/* the 8 slots */}
          {slots.map((s, i) => {
            const a = i * SLOT_DEG;
            const hot = i === highlight && !editMode;
            const pop = hot ? 7 : 0;
            const num = at(C, 276 * k, a + SLOT_DEG / 2 - 8);
            return (
              <g key={i} style={{ transform: `translate(${f2(pop * Math.sin(rad(a)))}px, ${f2(-pop * Math.cos(rad(a)))}px)`, transition: 'transform .18s ease-out' }}>
                <motion.path
                  d={sector(C, RI, RO, a - SLOT_DEG / 2, a + SLOT_DEG / 2, 8)}
                  fill={hot ? `url(#${uid}act)` : s ? `url(#${uid}seg)` : 'rgba(14,23,48,0.55)'}
                  stroke={hot ? '#9cc0ff' : 'rgba(150,180,255,0.18)'}
                  strokeWidth={hot ? 1.5 : 1}
                  strokeDasharray={s ? undefined : '4 5'}
                  filter={hot ? `url(#${uid}glow)` : undefined}
                  style={{ transformOrigin: `${C}px ${C}px` }}
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={folding
                    ? (chosen === i ? { scale: [1, 1.05, 0.15], opacity: [1, 1, 0] } : { scale: 0.15, opacity: 0 })
                    : { scale: 1, opacity: 1 }}
                  transition={folding
                    ? { duration: chosen === i ? 0.36 : 0.22, ease: 'easeIn' }
                    : { duration: 0.35, delay: 0.028 * i, ease: 'easeOut' }}
                />
                <motion.g initial={{ opacity: 0 }} animate={{ opacity: folding ? 0 : 1 }} transition={{ delay: folding ? 0 : 0.15 + 0.028 * i }}>
                  <circle cx={num.x} cy={num.y} r={9} fill={hot ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.07)'} />
                  <text x={num.x} y={num.y + 3.5} textAnchor="middle" fontSize="10" fontWeight="700" fill={hot ? '#fff' : '#8aa2d6'}>{i + 1}</text>
                </motion.g>
              </g>
            );
          })}

          {/* inner layer: the aimed slot's own shortcuts */}
          {subs.map((sb, j) => (
            <motion.path
              key={`${highlight}-${sb.id}`}
              d={sector(C, SI, SO, subStart + j * SUB_DEG, subStart + (j + 1) * SUB_DEG, 5)}
              fill={j === sub ? '#4f7cff' : 'rgba(70,105,210,0.42)'}
              stroke={j === sub ? '#c9dcff' : 'rgba(160,190,255,0.35)'}
              strokeWidth="1"
              style={{ transformOrigin: `${C}px ${C}px` }}
              initial={{ scale: 0.86, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.22, delay: j * 0.035, ease: 'easeOut' }}
            />
          ))}

          {/* the centre disc */}
          <motion.g initial={{ opacity: 0 }} animate={{ opacity: folding ? 0 : 1 }} transition={{ duration: 0.2 }}>
            <circle cx={C} cy={C} r={DISC} fill={`url(#${uid}disc)`} stroke="rgba(150,180,255,0.35)" strokeWidth="1.2" />
          </motion.g>
        </svg>

        {/* a glowing notch on the rim where Axel looks (and the hand, without his faces) */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          initial={{ rotate: arm, opacity: 0 }}
          animate={{ rotate: arm, opacity: folding || editMode ? 0 : 1 }}
          transition={{ rotate: { type: 'spring', stiffness: 300, damping: 18 }, opacity: { duration: 0.2 } }}
        >
          <svg width={D} height={D} className="overflow-visible" style={{ filter: 'drop-shadow(0 0 3px rgba(134,182,255,0.9))' }}>
            <path d={arcPath(C, NOTCH, -SLOT_DEG / 2 + 3, SLOT_DEG / 2 - 3)} fill="none" stroke="#86b6ff" strokeWidth="4" strokeLinecap="round" style={{ opacity: sub >= 0 ? 0 : 1, transition: 'opacity .15s' }} />
            {!faces && <path d={`M ${C} ${C + 16 * k} L ${C} ${C - 88 * k}`} stroke="#8fb8ff" strokeWidth="3" strokeLinecap="round" />}
            {!faces && <path d={`M ${C} ${C - 100 * k} l -7 15 h 14 z`} fill="#cfe0ff" />}
          </svg>
        </motion.div>

        {/* slot contents: icon, name, status, own shortcut */}
        {slots.map((s, i) => {
          const a = i * SLOT_DEG;
          const hot = i === highlight && !editMode;
          const p = at(C, 226 * k + (hot ? 7 : 0), a);
          const st = s ? liveOf(i)?.status : undefined;
          return (
            <motion.button
              key={i}
              type="button"
              role="menuitem"
              aria-label={s
                ? `${i + 1}, ${s.label}${st ? `, ${st}` : ''}${slotKeys?.[i] ? `, ${slotKeys[i]}` : ''}${i === currentIndex ? ', you are here' : ''}`
                : `Add a quick action in slot ${i + 1}`}
              className="absolute flex flex-col items-center justify-center gap-0.5 rounded-lg text-center outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              style={{ left: p.x, top: p.y, width: Math.min(118, 112 * k), x: '-50%', y: '-50%', transition: 'left .18s ease-out, top .18s ease-out' }}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={folding ? { opacity: 0, scale: 0.4 } : { opacity: 1, scale: 1 }}
              transition={folding ? { duration: 0.16 } : { duration: 0.26, delay: 0.08 + 0.028 * i }}
              onPointerEnter={() => { if (!quiet) onHighlight(i); }}
              onFocus={() => onHighlight(i)}
              onClick={() => clickSlot(i)}
            >
              {s ? (
                <>
                  <span className={`${hot ? 'text-white' : 'text-[#b4c8ff]'} mb-0.5 [&_svg]:h-[22px] [&_svg]:w-[22px] [&_svg]:stroke-[1.8]`}>
                    {icons[s.icon] ?? icons.link}
                  </span>
                  <span className={`max-w-full truncate text-[13px] font-semibold leading-tight ${hot ? 'text-white' : 'text-[#dce7ff]'}`}>{s.label}</span>
                  {st && <span className={`max-w-full truncate text-[10.5px] leading-tight ${hot ? 'text-[#dbe6ff]' : 'text-[#8aa2d6]'}`}>{st}</span>}
                  {slotKeys?.[i] && <span className={`font-mono text-[9px] leading-tight ${hot ? 'text-[#dbe6ff]' : 'text-[#8aa2d6]/80'}`}>{slotKeys[i]}</span>}
                </>
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-[#9cc0ff]/50 text-[#9cc0ff]">
                  <Plus size={15} aria-hidden />
                </span>
              )}
            </motion.button>
          );
        })}

        {/* inner layer buttons */}
        {subs.map((sb, j) => {
          const p = at(C, 127 * k, subAngle(j));
          return (
            <motion.button
              key={`${highlight}-${sb.id}`}
              type="button"
              role="menuitem"
              aria-label={`${sb.label} (${hl?.label ?? ''})`}
              className={`absolute flex flex-col items-center justify-center gap-0.5 rounded-md text-center outline-none focus-visible:ring-2 focus-visible:ring-sky-300 [&_svg]:h-[15px] [&_svg]:w-[15px] ${j === sub ? 'text-white' : 'text-[#cfe0ff]'}`}
              style={{ left: p.x, top: p.y, width: 74 * k, x: '-50%', y: '-50%' }}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, delay: j * 0.035 }}
              onPointerEnter={() => setSub(j)}
              onFocus={() => setSub(j)}
              onClick={() => onSub(sb.run)}
            >
              {sb.icon}
              <span className="max-w-full truncate text-[9.5px] font-semibold leading-tight">{sb.label}</span>
            </motion.button>
          );
        })}

        {/* centre: Axel's stage, he looks at what you aim at; the name on a glass label */}
        {faces ? (
          <>
            {/* a slow light ring around the stage */}
            <motion.div
              aria-hidden
              className="pointer-events-none absolute rounded-full"
              style={{ left: C - STAGE - 3, top: C - STAGE - 3, width: (STAGE + 3) * 2, height: (STAGE + 3) * 2, background: 'conic-gradient(from 0deg, rgba(103,232,249,0) 0deg, rgba(103,232,249,0.9) 60deg, rgba(79,124,255,0.15) 140deg, rgba(167,139,250,0.8) 230deg, rgba(103,232,249,0) 320deg)', WebkitMask: 'radial-gradient(circle, transparent calc(100% - 3px), #000 calc(100% - 2.5px))', mask: 'radial-gradient(circle, transparent calc(100% - 3px), #000 calc(100% - 2.5px))' }}
              initial={{ opacity: 0, rotate: 0 }}
              animate={folding || editMode ? { opacity: 0, rotate: 360 } : { opacity: 1, rotate: 360 }}
              transition={{ rotate: { duration: 7, ease: 'linear', repeat: Infinity }, opacity: { duration: 0.3 } }}
            />
            <motion.div
              aria-hidden
              className="pointer-events-none absolute overflow-hidden rounded-full"
              style={{ left: C - STAGE, top: C - STAGE, width: STAGE * 2, height: STAGE * 2, background: 'radial-gradient(circle at 50% 30%, #2c4a8a 0%, #12204a 45%, #070d22 80%)', boxShadow: hubHot ? 'inset 0 0 26px rgba(103,232,249,0.35), 0 0 30px rgba(79,124,255,0.45)' : 'inset 0 0 22px rgba(2,6,23,0.8), 0 0 18px rgba(79,124,255,0.25)', transition: 'box-shadow .2s' }}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={folding || editMode ? { opacity: 0, scale: 0.7 } : { opacity: 1, scale: 1 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
            >
              {/* backlight behind his head */}
              <span className="absolute left-1/2 top-[30%] h-[55%] w-[55%] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: 'radial-gradient(circle, rgba(103,232,249,0.35), transparent 70%)' }} />
              <motion.div className="absolute inset-0" animate={{ y: [0, -2.5, 0] }} transition={{ duration: 4, ease: 'easeInOut', repeat: Infinity }}>
                <motion.div className="absolute inset-0" animate={{ x: lean.x, y: lean.y }} transition={{ type: 'spring', stiffness: 220, damping: 22 }}>
                  {faces.map((src, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={src} src={src} alt="" draggable={false} className="absolute inset-x-0 top-[2%] h-[104%] w-full select-none object-cover object-top" style={{ opacity: i === face ? 1 : 0, transition: 'opacity 180ms ease-out' }} />
                  ))}
                </motion.div>
              </motion.div>
              {/* the stage fades into the label at the bottom */}
              <span className="absolute inset-x-0 bottom-0 h-[38%]" style={{ background: 'linear-gradient(to top, rgba(7,13,34,0.95), rgba(7,13,34,0))' }} />
            </motion.div>
            {/* the glass label: what you aim at */}
            <motion.div
              className="pointer-events-none absolute flex flex-col items-center rounded-2xl border px-3.5 py-1.5 text-center"
              style={{ left: C, top: C + STAGE * 0.62, x: '-50%', maxWidth: STAGE * 1.9, borderColor: 'rgba(165,196,255,0.35)', background: 'linear-gradient(180deg, rgba(30,48,96,0.82), rgba(10,18,44,0.9))', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', boxShadow: '0 6px 18px rgba(2,6,23,0.55), inset 0 1px 0 rgba(255,255,255,0.12)' }}
              initial={{ opacity: 0, y: 6 }}
              animate={folding || editMode ? { opacity: 0, y: 6 } : { opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: folding ? 0 : 0.12 }}
            >
              <span aria-live="polite" className="max-w-full truncate text-[13.5px] font-bold leading-tight text-white">{centreName}</span>
              {centreStatus && <span className="max-w-full truncate text-[10.5px] leading-tight text-[#9fd8ff]">{centreStatus}</span>}
            </motion.div>
          </>
        ) : (
          <motion.div
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{ width: DISC * 1.8, height: DISC * 2 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: folding ? 0 : 1 }}
            transition={{ duration: 0.2 }}
          >
            <span aria-live="polite" className="absolute inset-x-0 truncate px-1 text-center text-[14.5px] font-bold text-white" style={{ top: DISC + HUB + 8, textShadow: '0 1px 3px #0d1530' }}>{centreName}</span>
            <span className="absolute inset-x-0 truncate px-2 text-center text-[10.5px] text-[#9db4e8]" style={{ top: DISC + HUB + 28 }}>{centreStatus}</span>
          </motion.div>
        )}
        {editMode ? (
          <button
            type="button"
            onClick={() => setEditMode(false)}
            className="absolute left-1/2 top-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full bg-[#9cc0ff] px-3 py-1.5 text-[12px] font-semibold text-[#0d1530] outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Check size={13} aria-hidden /> Done
          </button>
        ) : !faces && (
          <motion.button
            type="button"
            aria-label="Customise the wheel and Axel"
            aria-expanded={sheet}
            onClick={customise}
            title="Customise"
            className="absolute flex items-center justify-center rounded-full border-2 text-white outline-none focus-visible:ring-2 focus-visible:ring-white"
            style={{ width: HUB * 2, height: HUB * 2, left: '50%', top: '50%', marginLeft: -HUB, marginTop: -HUB, backgroundColor: hubHot || sheet ? '#3b6cf6' : '#1d4ed8', borderColor: '#a9c4ff' }}
            initial={{ opacity: 0, scale: 0.5 }}
            animate={folding ? { opacity: 0, scale: 0.5 } : { opacity: 1, scale: hubHot ? 1.12 : 1 }}
            transition={{ duration: 0.15 }}
          >
            <Plus size={Math.round(HUB * 0.95)} strokeWidth={2.6} aria-hidden />
          </motion.button>
        )}

        {/* customise: the wheel's slots and Axel's own controls */}
        <AnimatePresence>
          {sheet && (
            <CustomiseSheet
              controls={controls}
              maxHeight={D * 0.82}
              onControl={onControl}
              onEditSlots={() => { setSheet(false); setEditMode(true); }}
              onClose={() => { setSheet(false); ref.current?.focus(); }}
            />
          )}
        </AnimatePresence>

        {/* editor for one slot */}
        <AnimatePresence>
          {editing !== null && (
            <SlotEditor
              key={editing}
              index={editing}
              slot={slots[editing]}
              icons={icons}
              defaultAction={defaults[editing] ?? null}
              onSave={(v) => { onSetSlot(editing, v); setEditing(null); }}
              onClose={() => setEditing(null)}
            />
          )}
        </AnimatePresence>
      </motion.div>
      {faces && !editMode && (
        <motion.button
          type="button"
          onClick={customise}
          aria-label="Customise the wheel and Axel"
          className="group absolute left-1/2 top-full mt-3 inline-flex -translate-x-1/2 items-center gap-2 rounded-full border px-4 py-1.5 text-[12px] font-semibold text-[#dbe7ff] outline-none transition hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300"
          style={{ borderColor: 'rgba(165,196,255,0.35)', background: 'linear-gradient(180deg, rgba(37,58,115,0.75), rgba(13,22,52,0.85))', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', boxShadow: '0 6px 18px rgba(2,6,23,0.5), inset 0 1px 0 rgba(255,255,255,0.1)' }}
          initial={{ opacity: 0, y: -6 }}
          animate={folding ? { opacity: 0, y: -6 } : { opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: folding ? 0 : 0.2 }}
        >
          <Pencil size={13} aria-hidden className="text-[#67e8f9] transition group-hover:rotate-[-12deg]" /> Customise
          <kbd className="rounded border border-white/15 bg-white/5 px-1 text-[10px] font-medium text-[#9fb3df]">+</kbd>
        </motion.button>
      )}
      <motion.div
        aria-hidden
        className={`pointer-events-none absolute left-1/2 top-full flex -translate-x-1/2 gap-3.5 whitespace-nowrap text-[11.5px] text-[#9fb3df] ${faces ? 'mt-14' : 'mt-3'}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: folding ? 0 : 1 }}
        transition={{ delay: 0.3 }}
      >
        <span>Aim with the mouse</span>
        <span>1–8 open</span>
        <span>← → move</span>
        <span>Enter open</span>
        {!faces && <span>Centre + customise</span>}
        <span>Esc close</span>
      </motion.div>
      </div>
    </motion.div>
  );
}

function CustomiseSheet({ controls, maxHeight, onControl, onEditSlots, onClose }: {
  controls: WheelControl[];
  maxHeight: number;
  onControl: (k: number, option?: string) => void;
  onEditSlots: () => void;
  onClose: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  return (
    <motion.div
      role="dialog"
      aria-label="Customise"
      className="absolute left-1/2 top-1/2 z-10 w-[300px] overflow-y-auto rounded-2xl border border-[#9cc0ff]/40 bg-[#0d1530]/[0.97] p-3.5 text-left backdrop-blur-md"
      style={{ maxHeight, boxShadow: '0 18px 50px rgba(2,6,23,0.6), 0 0 30px rgba(79,124,255,0.25)', x: '-50%', y: '-50%' }}
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.15 }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[13px] font-semibold text-white">Customise</span>
        <button type="button" aria-label="Close" onClick={onClose} className="rounded p-0.5 text-[#9db4e8] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300">
          <X size={15} aria-hidden />
        </button>
      </div>
      <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[#8aa2d6]">Wheel</p>
      <button
        ref={first}
        type="button"
        onClick={onEditSlots}
        className="mb-3 flex w-full items-center gap-2 rounded-lg border border-[#9cc0ff]/25 px-2.5 py-2 text-left text-[12.5px] text-[#dce7ff] outline-none hover:border-[#9cc0ff]/60 hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-sky-300"
      >
        <Pencil size={14} aria-hidden className="text-[#9cc0ff]" />
        <span className="flex-1">Change the 8 slots</span>
        <span className="text-[10.5px] text-[#8aa2d6]">name, icon, link</span>
      </button>
      {controls.length > 0 && <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[#8aa2d6]">Axel</p>}
      <div className="flex flex-col gap-1">
        {controls.map((c, n) => (
          <div key={c.id} className="rounded-lg border border-transparent hover:border-[#9cc0ff]/25">
            <button
              type="button"
              title={c.description}
              onClick={() => onControl(n)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left outline-none hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-sky-300 [&_svg]:h-[15px] [&_svg]:w-[15px]"
            >
              <span className="text-[#9cc0ff]">{c.icon}</span>
              <span className="flex-1 text-[12.5px] text-[#dce7ff]">{c.label}</span>
              {c.value && <span className="text-[11px] font-medium text-[#9db4e8]">{c.value}</span>}
            </button>
            {c.options && (
              <div className="flex flex-wrap gap-1 px-2.5 pb-1.5 pl-[33px]" role="group" aria-label={`${c.label}: choose`}>
                {c.options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onControl(n, o.id)}
                    className="rounded-full border border-[#9cc0ff]/40 bg-[#4f7cff]/10 px-2 py-0.5 text-[10.5px] font-medium text-[#dbe6ff] outline-none hover:border-[#9cc0ff] hover:bg-[#4f7cff]/30 focus-visible:ring-2 focus-visible:ring-sky-300"
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </motion.div>
  );
}

function SlotEditor({ index, slot, icons, defaultAction, onSave, onClose }: {
  index: number;
  slot: QuickAction | null;
  icons: Record<string, ReactNode>;
  defaultAction: QuickAction | null;
  onSave: (value: { label: string; icon: string; href: string } | 'default' | null) => void;
  onClose: () => void;
}) {
  const [label, setLabel] = useState(slot?.label ?? '');
  const [href, setHref] = useState(slot?.href ?? '');
  const [icon, setIcon] = useState(slot?.icon && icons[slot.icon] ? slot.icon : 'link');
  const linkOk = /^\/[^\s]*$/.test(href.trim()) || /^https:\/\/[^\s]+$/.test(href.trim());
  const canSave = label.trim().length > 0 && linkOk;
  const firstField = useRef<HTMLInputElement>(null);
  useEffect(() => { firstField.current?.focus(); }, []);

  return (
    <motion.div
      role="dialog"
      aria-label={`Edit quick access ${index + 1}`}
      className="absolute left-1/2 top-1/2 z-10 w-[280px] rounded-xl border border-cyan-300/50 bg-[#061426]/95 p-3.5 text-left"
      style={{ boxShadow: '0 0 30px rgba(34,211,238,0.25)', x: '-50%', y: '-50%' }}
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.15 }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
        if (e.key === 'Enter' && canSave) onSave({ label: label.trim(), icon, href: href.trim() });
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="mb-2.5 flex items-center justify-between">
        <span className="text-[12px] font-semibold text-white">Quick access {index + 1}</span>
        <button type="button" aria-label="Close editor" onClick={onClose} className="rounded p-0.5 text-cyan-200/70 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-cyan-300">
          <X size={14} aria-hidden />
        </button>
      </div>
      {slot?.run && !slot.href && (
        <p className="mb-2 rounded-md bg-cyan-400/10 px-2 py-1.5 text-[11px] leading-snug text-cyan-100/80">
          &ldquo;{slot.label}&rdquo; is a built-in action. Save a link to replace it.
        </p>
      )}
      <label className="mb-2 block">
        <span className="mb-1 block text-[10.5px] font-medium uppercase tracking-wide text-cyan-200/70">Name</span>
        <input
          ref={firstField}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={22}
          placeholder="e.g. Bug report"
          className="w-full rounded-md border border-cyan-300/30 bg-[#0b1d38] px-2 py-1.5 text-[12.5px] text-white outline-none placeholder:text-slate-500 focus:border-cyan-300"
        />
      </label>
      <label className="mb-2 block">
        <span className="mb-1 block text-[10.5px] font-medium uppercase tracking-wide text-cyan-200/70">Link</span>
        <input
          value={href}
          onChange={(e) => setHref(e.target.value)}
          placeholder="/tickets/new"
          className="w-full rounded-md border border-cyan-300/30 bg-[#0b1d38] px-2 py-1.5 font-mono text-[12px] text-white outline-none placeholder:text-slate-500 focus:border-cyan-300"
        />
        {href.trim() && !linkOk && (
          <span className="mt-1 block text-[10.5px] text-amber-300">Start with / for a page in Apex, or https:// for a website.</span>
        )}
      </label>
      <div className="mb-3">
        <span className="mb-1 block text-[10.5px] font-medium uppercase tracking-wide text-cyan-200/70">Icon</span>
        <div className="grid grid-cols-8 gap-1">
          {Object.entries(icons).map(([key, node]) => (
            <button
              key={key}
              type="button"
              aria-label={`Icon ${key}`}
              aria-pressed={icon === key}
              onClick={() => setIcon(key)}
              className={`flex h-7 items-center justify-center rounded-md border outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 [&_svg]:h-[15px] [&_svg]:w-[15px] ${icon === key ? 'border-cyan-300 bg-cyan-300/20 text-white' : 'border-transparent text-cyan-200/70 hover:border-cyan-300/40'}`}
            >
              {node}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={!canSave}
          onClick={() => onSave({ label: label.trim(), icon, href: href.trim() })}
          className="inline-flex items-center gap-1 rounded-md bg-cyan-300 px-2.5 py-1.5 text-[11.5px] font-semibold text-[#06223f] outline-none disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-white"
        >
          <Check size={12} aria-hidden /> Save
        </button>
        {slot && (
          <button type="button" onClick={() => onSave(null)} className="inline-flex items-center gap-1 rounded-md border border-cyan-300/30 px-2 py-1.5 text-[11.5px] text-cyan-100 outline-none hover:border-cyan-300/70 focus-visible:ring-2 focus-visible:ring-cyan-300">
            <Trash2 size={12} aria-hidden /> Remove
          </button>
        )}
        {defaultAction && slot?.id !== defaultAction.id && (
          <button type="button" onClick={() => onSave('default')} className="inline-flex items-center gap-1 rounded-md border border-cyan-300/30 px-2 py-1.5 text-[11.5px] text-cyan-100 outline-none hover:border-cyan-300/70 focus-visible:ring-2 focus-visible:ring-cyan-300">
            <RotateCcw size={12} aria-hidden /> Default ({defaultAction.label})
          </button>
        )}
      </div>
    </motion.div>
  );
}
