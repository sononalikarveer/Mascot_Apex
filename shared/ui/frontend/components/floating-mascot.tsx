'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentType, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  AnimatePresence, motion, animate, useMotionValue, useReducedMotion, useSpring, useTransform,
} from 'motion/react';
import type { AnimationPlaybackControls } from 'motion/react';
import { Flame, Minus, Moon } from 'lucide-react';
import type { MascotAction, MascotAnimationProps, MascotCommand } from './floating-mascot-animation';
import { MASCOT_REQUEST_EVENT, MASCOT_SIGNAL_EVENT, type MascotRequest, type MascotSignal } from './mascot-signal';
import { EnergyWave, Portal, ScanSweep, WHEEL_CENTRE_OFFSET_Y } from './mascot-jump-wheel';
import { createPilot, stepPilot, type Pilot } from './mascot-flight-pilot';
import { Fireball, OUTER_SLOTS, QuickWheel, useQuickSlots, type QuickAction, type QuickLive, type WheelControl } from './mascot-quick-wheel';

export type { QuickAction, QuickLive, QuickSub, WheelControl, StoredSlot, CustomSlot } from './mascot-quick-wheel';
export { readQuickSlots, writeQuickSlots, OUTER_SLOTS as WHEEL_SLOTS } from './mascot-quick-wheel';

const NO_ACTIONS: QuickAction[] = [];

// A brand mascot that lives over the app.
// - Animated with Lottie: idles (breathing, looking around), waves now and then
//   by itself, waves when you hover, hops and talks when you click.
// - Drag it: it first holds its ground (leans back, shakes its head), then gives
//   in and dangles from the pointer, legs kicking and swinging like a pendulum.
//   Dropped, it lands and glides to the nearest side edge.
// - Double-click it (or press Alt+W): it throws a blue digital fireball to the
//   middle of the screen, which bursts into the quick-access wheel (see
//   mascot-quick-wheel.tsx). Pick an action: the fireball flies back and he
//   catches it. A built-in action then runs; a page inside Apex makes him throw
//   it at the floor and dive into a portal while the page changes, and drop out
//   of a portal on the new page.
// - Hold the RIGHT mouse button on it: the jetpack engine warms up (a small
//   "Starting engine" bar), then it lifts off and follows the cursor while the
//   button is held. Let go: it flies to that spot and lands; dropped away from
//   the sides, it lands and then runs to the nearest side.
// - Click it for a tip: with a `solve` setup it plays its problem-solving story
//   (observe, think, idea, present) and projects the tip from its hologram
//   tablet as a holographic card.
// - Back after a few minutes away (no mouse or keyboard, or another tab): it
//   welcomes you back. When the cursor comes close, it leans in to notice it.
// - Summon it with a shortcut (Alt+A by default): a quick ignition, it jets over
//   to the cursor, lands beside it, presents a tip for the page, then flies
//   home. The shortcut again sends it home early.
// - Screens can signal real events (see mascot-signal.ts): a fist pump with a
//   confetti burst for a win, a confident nod for a step done, with a line.
// - Minimise it to a round avatar; it remembers its placement per browser.
// - People who turned animations off in their OS get a still picture.
// Purely presentational: the caller chooses the files, texts and storage key.

/** Drawn jetpack poses, each seen from 8 angles (see flightPoses). */
export type FlightFamily = 'stand' | 'crouch' | 'hover' | 'cruise' | 'fast';
export interface FlightPoses {
  /** Where every frame sits, as % of the mascot box (the same for all frames). */
  canvas: { left: number; top: number; width: number; height: number };
  /**
   * Per pose, 8 frames in angle order: front, front-right, right, back-right,
   * back, back-left, left, front-left. lean: how far the side views already
   * lean forward (degrees). tips: per frame, the ends of the drawn flames
   * [left %, top %], where the cloud trails start (none = engine idle).
   */
  families: Record<FlightFamily, { frames: string[]; lean: number; tips: [number, number][][] }>;
}

/**
 * A card the mascot holds up next to himself: a reminder ("Time for a glass of
 * water") or a tip, with a few buttons. One at a time.
 */
export interface MascotNotice {
  /** Different for every new notice (shows the card again). */
  key: string;
  /** Small heading, e.g. "Reminder". */
  kicker: string;
  icon: ReactNode;
  title: string;
  message: string;
  /** Optional progress, e.g. 4 of 8 glasses today. */
  progress?: { value: number; max: number; label: string };
  actions: { id: string; label: string; primary?: boolean }[];
  onAction: (id: string) => void;
  /** Put away on its own after this long (ms) once seen; onTimeout then. */
  timeoutMs?: number;
  onTimeout?: () => void;
}

export interface FloatingMascotProps {
  /** Still picture (transparent WebP/PNG): avatar, reduced-motion fallback. */
  src: string;
  /** Lottie JSON with the markers listed in floating-mascot-animation.tsx. Omit for a still mascot. */
  animationSrc?: string;
  /** Width ÷ height of the Lottie canvas, so the box is sized before it loads. */
  animationAspect?: number;
  /** Accessible description, e.g. "Axel, Apex OS mascot". */
  alt: string;
  /** Short name used in labels, e.g. "Axel". */
  name: string;
  /** Height of the full mascot in pixels. */
  height?: number;
  /** localStorage key for the saved placement; omit to not remember it. */
  storageKey?: string;
  /** Said once per browser session when the mascot first appears. */
  greeting?: string;
  /** Said in turn each time the mascot is clicked. */
  tips?: string[];
  /** Said when someone starts dragging it (it would rather stay). */
  resistLine?: string;
  /** Said when the right button is let go before the jetpack engine started. */
  igniteHint?: string;
  /**
   * How the still picture sits inside the round minimised avatar (56 px): its
   * width and offset in pixels. Tune per picture so the face is centred.
   */
  avatarCrop?: { width: number; left: number; top: number };
  /**
   * Where the two jetpack thrusters peek out behind the character, as
   * fractions of the mascot box: horizontal centres and top edge.
   */
  jetpack?: { left: [number, number]; top: number };
  /**
   * Drawn flight poses seen from 8 angles. When given, he flies in these
   * instead of the standing animation: he crouches while the engine starts,
   * hovers, cruises, speeds up and glides as his motion asks, turning smoothly
   * through the angles toward where he is going, then crouches and stands.
   */
  flightPoses?: FlightPoses;
  /** Waves or thinks now and then on his own. Default true. */
  idleMoves?: boolean;
  /** Leans toward the cursor when it comes close. Default true. */
  noticeCursor?: boolean;
  /**
   * How big he reacts to a "celebrate" signal: small = a confident nod,
   * normal = cheer with confetti, big = cheer with two bursts. Default normal.
   */
  celebration?: 'small' | 'normal' | 'big';
  /** Right mouse button starts the jetpack. Default true. */
  jetpackEnabled?: boolean;
  /** Start each browser session minimised to the round avatar. */
  startMinimized?: boolean;
  /** Change this number to send him back to his starting spot. */
  placementResetKey?: number;
  /**
   * Do not disturb: while set, he waves goodbye, flies off the screen and a small
   * chip shows how long he is away (until = ms time, or null = until called back).
   * Set back to null and he flies back in.
   */
  away?: { until: number | null } | null;
  /** The away chip was clicked: bring him back early. */
  onComeBack?: () => void;
  /**
   * A reminder or tip card he holds up. When he is minimised a dot on his
   * avatar shows there is something; open him to see it.
   */
  notice?: MascotNotice | null;
  /** Someone used one of his features (so tips can skip what they already know). */
  onFeatureUse?: (feature: 'wheel' | 'jetpack' | 'summon') => void;
  /**
   * Lightbulb for the `idea` move (played when it is clicked for a tip): where
   * the raised finger is, as fractions of the mascot box, and when the finger
   * is up, in ms after the move starts. Omit to show no bulb.
   */
  ideaBulb?: { left: number; top: number; showAtMs: number; hideAtMs: number };
  /**
   * The problem-solving story played on click (needs a `solve` move in the
   * animation). Positions are fractions of the mascot box; times are ms after
   * the move starts. The tip is projected from the tablet as a hologram card.
   */
  solve?: {
    bulb: { left: number; top: number; showAtMs: number; hideAtMs: number };
    tablet: { left: number; top: number };
    presentAtMs: number;
  };
  /** Said when someone comes back after being away for `awayMs`. */
  welcomeBack?: string;
  /** How long without mouse/keyboard (or with the tab hidden) counts as away. */
  awayMs?: number;
  /**
   * Keyboard shortcut that calls the mascot over (and, pressed again, sends it
   * home). `code` is a KeyboardEvent.code such as "KeyA". Set to null to turn off.
   */
  summonKey?: { code: string; alt?: boolean; ctrl?: boolean; shift?: boolean; label: string } | null;
  /** Height of the still picture as a fraction of the box (loading, reduced motion). */
  stillHeight?: number;
  /** Where the raised fist is in the cheer move, as fractions of the box. */
  cheerFist?: { left: number; top: number };
  /**
   * Hologram quick-jump wheel, opened by double-clicking the mascot or with
   * `shortcut` (Alt+W by default; null turns the shortcut off). `timing` (ms
   * after each move starts) and `anchors` (fractions of the box) match the
   * wheelOpen / catch / portalOut / portalIn moves of the animation.
   */
  jumpWheel?: {
    /** Default quick actions for the 8 slots. */
    items: QuickAction[];
    /** The mascot's own controls, in the wheel's customise panel ("+" in the centre). */
    controls?: WheelControl[];
    /** Live status and inner shortcuts per action id (e.g. Break / Meeting under Start work). */
    live?: Record<string, QuickLive>;
    /** "+" in the centre: open the full Customise pop-up (the wheel closes first). */
    onCustomise?: () => void;
    /** Head-and-shoulders from 8 angles: in the centre, he turns to look at what you aim at. */
    faces?: string[];
    /** Shortcut shown on each slot, e.g. "Alt+N" (index = slot). */
    slotKeys?: (string | undefined)[];
    /** Icons the slots and the editor can use, by key ("link" is the fallback). */
    icons: Record<string, ReactNode>;
    /** Saves the user's own slots in this browser. */
    storageKey?: string;
    currentPath?: string | null;
    onJump: (href: string) => void;
    shortcut?: { code: string; alt?: boolean; ctrl?: boolean; shift?: boolean; label: string } | null;
    timing: {
      cubeAppearMs: number; raisedMs: number; windUpMs: number; throwMs: number;
      catchMs: number; catchTotalMs: number;
      outCatchMs: number; outWindUpMs: number; outThrowMs: number; outDiveMs: number;
      inTotalMs: number;
    };
    anchors: {
      palm: [number, number]; raised: [number, number]; windUp: [number, number];
      release: [number, number]; floor: [number, number]; portalTop: [number, number];
    };
  };
}

type Side = 'left' | 'right';

interface Placement {
  side: Side;
  /** 0 = top of the free vertical space, 1 = bottom. Survives window resizes. */
  top: number;
  minimized: boolean;
}

interface Gesture {
  pointerId: number;
  startPX: number;
  startPY: number;
  startX: number;
  startY: number;
  phase: 'press' | 'resist' | 'carried';
  lastPX: number;
  lastT: number;
}

interface Puff { x: number; y: number; r: number; life: number }

const EDGE_GAP = 16;
const AVATAR_SIZE = 56;
const BUBBLE_MS = 4500;
const BUBBLE_ROOM = 110; // px a bubble needs above the mascot (three lines plus gap)
const DRAG_START_PX = 5; // movement before a press counts as a drag
const RESIST_PX = 70; // how far you must pull before the mascot gives in
const RESIST_GIVE = 0.22; // how much it stretches toward the pointer while resisting
const DOUBLE_CLICK_MS = 260; // a second click within this opens the wheel
const DEFAULT_WHEEL_KEY: { code: string; alt?: boolean; ctrl?: boolean; shift?: boolean; label: string } = { code: 'KeyW', alt: true, label: 'Alt+W' };
const CUBE_TO_WHEEL_S = 0.55;
const CUBE_BACK_S = 0.5;
const RUN_SPEED = 520; // px per second when he runs somewhere
const IGNITE_MS = 1000; // how long the jetpack engine takes to start
// Flight model: he has momentum and only so much thrust, so he cannot turn on
// the spot; quick changes of direction become curves, overshoots and loops.
const FLY_MAX_SPEED = 950; // px per second
const FLY_MAX_ACCEL = 2600; // px per second², the thrust; turning circle ≈ speed² / this
// Attitude: a jetpack pushes along the pilot's body, so his body tilts to point
// the thrust where it is needed: against gravity, against air drag, and toward
// the acceleration. These scale that to screen pixels.
const FLY_GRAVITY = 1600; // px/s² the jetpack holds him up against
const FLY_DRAG = 0.85; // per second: air drag, so he leans forward when cruising (about 27°)
const FLY_LEAN_ACCEL = 0.55; // how much speeding up or braking adds to the lean
const FLY_MAX_TILT = 40; // degrees: a real pilot rarely leans further
const FLY_RESPONSE = 0.12; // seconds he aims to take to match the speed he wants
const FLY_JERK = 14000; // px/s³: the engine spools up and down instead of snapping
const FLY_HIPS = '50% 64%'; // he tilts around his centre of mass, not his feet
const FLY_SLOW_RADIUS = 260; // starts braking this far from where he is going
const FLY_WAYPOINT_PX = 110; // a lap passes a waypoint this close, without stopping
const EDGE_LANDING_PX = 40; // landing this close to a side counts as "at the side"
const LAND_TO_RUN_MS = 650; // touch down, then start running
const HOLO_MS = 6000; // how long a holographic tip card stays up
const SUMMON_IGNITE_MS = 380; // a quick ignition when called
const SUMMON_GAP = 24; // he lands this far beside the cursor
const DEFAULT_SUMMON_KEY = { code: 'KeyA', alt: true, label: 'Alt+A' };
const CONFETTI_AT_MS = 420; // the fist goes up
const CONFETTI_MS = 1500;
const CONFETTI_COLOURS = ['#3b82f6', '#22d3ee', '#ffffff', '#1d4ed8', '#93c5fd'];
// Where the raised fist is, as fractions of the mascot box (cheer move).
const FIST = { left: 0.3, top: 0.16 };

interface ConfettiPiece { dx: number; dy: number; rot: number; size: number; colour: string; delay: number; round: boolean }
function makeConfetti(): ConfettiPiece[] {
  return Array.from({ length: 22 }, (_, i) => {
    const angle = (-160 + Math.random() * 140) * (Math.PI / 180); // mostly upward
    const speed = 70 + Math.random() * 120;
    return {
      dx: Math.cos(angle) * speed,
      dy: Math.sin(angle) * speed,
      rot: (Math.random() - 0.5) * 720,
      size: 4 + Math.random() * 4,
      colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
      delay: Math.random() * 0.08,
      round: i % 3 === 0,
    };
  });
}
const HOLO_WIDTH = 224;
const NOTICE_PX = 190; // the cursor this close gets noticed
const NOTICE_LEAN = 7; // degrees he leans toward it
const DEFAULT_PLACEMENT: Placement = { side: 'right', top: 1, minimized: false };
const DEFAULT_AVATAR_CROP = { width: 170, left: -58, top: -20 };
const DEFAULT_JETPACK: { left: [number, number]; top: number } = { left: [0.2, 0.76], top: 0.27 };
const GREETED_KEY = 'apex.mascot.greeted';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function readPlacement(key?: string): Placement {
  if (!key) return DEFAULT_PLACEMENT;
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) ?? 'null');
    if (saved && (saved.side === 'left' || saved.side === 'right') && typeof saved.top === 'number') {
      return { side: saved.side, top: clamp(saved.top, 0, 1), minimized: saved.minimized === true };
    }
  } catch { /* storage blocked or bad value: use the default */ }
  return DEFAULT_PLACEMENT;
}

function writePlacement(key: string | undefined, placement: Placement) {
  if (!key) return;
  try { window.localStorage.setItem(key, JSON.stringify(placement)); } catch { /* storage blocked */ }
}

const STARTED_MINIMISED_KEY = 'apex.mascot.started-minimised';

/** True the first time it is asked (for this key) in this browser session. */
function firstTimeThisSession(key = GREETED_KEY): boolean {
  try {
    if (window.sessionStorage.getItem(key)) return false;
    window.sessionStorage.setItem(key, '1');
  } catch { /* storage blocked: greet anyway */ }
  return true;
}

export function FloatingMascot({
  src, animationSrc, animationAspect = 0.46, alt, name, height = 200, storageKey,
  greeting, tips = [], resistLine = 'Hey! I like it here…',
  igniteHint = 'My jetpack needs a second to start. Hold the right button on me, then steer with your mouse.',
  avatarCrop = DEFAULT_AVATAR_CROP, jetpack = DEFAULT_JETPACK, ideaBulb, solve, welcomeBack, awayMs = 3 * 60 * 1000,
  summonKey = DEFAULT_SUMMON_KEY, stillHeight = 0.88, cheerFist = FIST, jumpWheel, flightPoses,
  idleMoves = true, noticeCursor = true, celebration = 'normal', jetpackEnabled = true, startMinimized = false, placementResetKey = 0,
  away = null, onComeBack, notice = null, onFeatureUse,
}: FloatingMascotProps) {
  const reduceMotion = useReducedMotion();
  const moverRef = useRef<HTMLDivElement>(null);
  const draggedRef = useRef(false);
  const placedOnceRef = useRef(false);
  const commandId = useRef(0);
  const tipIndex = useRef(0);
  const tipsKey = tips.join('|');
  useEffect(() => { tipIndex.current = 0; }, [tipsKey]);
  const actionRef = useRef<MascotAction>('idle');
  const gestureRef = useRef<Gesture | null>(null);
  const listenersRef = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void } | null>(null);
  const moveAnims = useRef<AnimationPlaybackControls[]>([]);
  const swingReset = useRef<number | undefined>(undefined);
  const clickTimer = useRef<number | undefined>(undefined);
  const flyingRef = useRef(false);
  const flameRefs = useRef<(HTMLDivElement | null)[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const puffs = useRef<Puff[]>([]);
  const lastTips = useRef<([number, number] | null)[]>([null, null]);
  const trailLoop = useRef<number | undefined>(undefined);
  // Puffs come out of the thrusters only while this is on.
  const trailOnRef = useRef(false);
  // Right-button jetpack steering (see startJet).
  const jetRef = useRef<{
    pointerId: number;
    cx: number; cy: number; // the cursor
    phase: 'ignite' | 'flying' | 'arriving';
    igniteTimer?: number;
    rumble?: number;
    raf?: number;
  } | null>(null);
  const jetListeners = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void } | null>(null);
  const runAfterLanding = useRef<number | undefined>(undefined);
  // Do not disturb: true from the moment he starts leaving until he has landed back.
  const awayRef = useRef(false);
  // The flight in progress (top-left position and velocity, px and px/s).
  const flightRef = useRef<{
    px: number; py: number; vx: number; vy: number;
    mode: 'follow' | 'route' | 'arrive';
    target: [number, number];
    route: [number, number][];
    onArrive: () => void;
    raf?: number;
    bob?: number;
    pilot?: Pilot; // picks his route (follow / arrive flights)
    svx?: number; // velocity smoothed over ~0.2 s, for choosing drawings
    svy?: number;
    ax?: number; // the acceleration the engine is giving now (it spools, so it lags)
    ay?: number;
    exit?: boolean; // flying off the screen: no window walls, done once outside
  } | null>(null);
  // Afterburner: flame length follows speed and how hard he is accelerating.
  const thrust = useMotionValue(1);
  // Ignition readout, 0-100.
  const ignition = useMotionValue(0);
  const ignitionText = useTransform(ignition, (v) => `${Math.round(v)}%`);
  const ignitionWidth = useTransform(ignition, (v) => `${v}%`);

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  // Lean pivots at the feet (holding ground, banking in flight);
  // swing pivots near the head (dangling from the pointer).
  const leanTarget = useMotionValue(0);
  const lean = useSpring(leanTarget, { stiffness: 220, damping: 18 });
  const swingTarget = useMotionValue(0);
  const swing = useSpring(swingTarget, { stiffness: 120, damping: 7 });
  // In flight: tilt around the hips, following the thrust with inertia (it lags
  // and overshoots a little), plus a squash when the jetpack pushes hard.
  const tiltTarget = useMotionValue(0);
  const tilt = useSpring(tiltTarget, { stiffness: 80, damping: 11 });
  const squashY = useMotionValue(1);
  const squashX = useMotionValue(1);

  const [placement, setPlacement] = useState<Placement | null>(null);
  const placementRef = useRef<Placement | null>(null);
  const [Animation, setAnimation] = useState<ComponentType<MascotAnimationProps> | null>(null);
  const [animationReady, setAnimationReady] = useState(false);
  const [command, setCommand] = useState<MascotCommand | null>(null);
  const [bubble, setBubble] = useState<string | null>(null);
  const [bubbleBelow, setBubbleBelow] = useState(false);
  const [greetNow, setGreetNow] = useState(false);
  const [flying, setFlying] = useState(false);
  const [engine, setEngine] = useState<'off' | 'starting' | 'on'>('off');
  const [engineBelow, setEngineBelow] = useState(false);
  const [bulbOn, setBulbOn] = useState(false);
  const [bulbAt, setBulbAt] = useState<{ left: number; top: number } | null>(null);
  // Holographic tip card projected from the tablet.
  const [holoTip, setHoloTip] = useState<string | null>(null);
  const [confetti, setConfetti] = useState<{ id: number; pieces: ConfettiPiece[] } | null>(null);
  const confettiTimers = useRef<number[]>([]);
  useEffect(() => () => confettiTimers.current.forEach((t) => window.clearTimeout(t)), []);
  const [holoBelow, setHoloBelow] = useState(false);
  const holoTimers = useRef<number[]>([]);
  useEffect(() => () => holoTimers.current.forEach((t) => window.clearTimeout(t)), []);
  // While running, which way he faces; the drawn run faces left.
  const [runFacing, setRunFacing] = useState<'left' | 'right' | null>(null);
  const skipGlideRef = useRef(false);
  const bulbTimers = useRef<number[]>([]);
  useEffect(() => () => bulbTimers.current.forEach((t) => window.clearTimeout(t)), []);

  const animated = Boolean(animationSrc) && !reduceMotion;

  useEffect(() => { placementRef.current = placement; }, [placement]);

  // Load the Lottie engine in the browser only, and only when it is needed.
  useEffect(() => {
    if (!animated || Animation) return;
    let cancelled = false;
    import('./floating-mascot-animation').then((mod) => {
      if (!cancelled) setAnimation(() => mod.default);
    }).catch(() => { /* stays a still picture */ });
    return () => { cancelled = true; };
  }, [animated, Animation]);

  // Where the mascot should sit for a placement, given its current size.
  const targetFor = useCallback((p: Placement) => {
    const el = moverRef.current;
    if (!el) return null;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const freeHeight = Math.max(0, window.innerHeight - h - EDGE_GAP * 2);
    return {
      x: p.side === 'left' ? EDGE_GAP : window.innerWidth - w - EDGE_GAP,
      y: EDGE_GAP + p.top * freeHeight,
    };
  }, []);

  // Load the saved placement and decide on the greeting once we are in the browser.
  const greetDecided = useRef<boolean | null>(null);
  const startMinimizedRef = useRef(startMinimized);
  startMinimizedRef.current = startMinimized;
  useEffect(() => {
    const saved = readPlacement(storageKey);
    // "Start minimised": the first page of a session opens him as the avatar.
    setPlacement(startMinimizedRef.current && firstTimeThisSession(STARTED_MINIMISED_KEY) ? { ...saved, minimized: true } : saved);
    // Decided once per mount (effects run twice in development).
    if (greeting && greetDecided.current === null) greetDecided.current = firstTimeThisSession();
    setGreetNow(Boolean(greeting) && greetDecided.current === true);
  }, [storageKey, greeting]);

  const stopMoves = () => {
    moveAnims.current.forEach((a) => a.stop());
    moveAnims.current = [];
  };

  // ── drawn flight poses (8 angles) ──────────────────────────────────────────
  // Angles: 0 front, 1 front-right, 2 right, 3 back-right, 4 back, 5 back-left,
  // 6 left, 7 front-left. He turns one angle at a time, so a change of
  // direction plays as a turn, never a jump between drawings.
  type Pose = { fam: FlightFamily; a: number };
  const [pose, setPoseState] = useState<Pose | null>(null);
  const poseRef = useRef<Pose | null>(null);
  // a scripted run of frames (take-off, landing) that the flight must not override
  const poseScript = useRef<{ timers: number[]; landing: boolean } | null>(null);
  // a new pose must be wanted for a moment, and each shows for a while
  const famCandidate = useRef<{ fam: FlightFamily; since: number } | null>(null);
  const famShownAt = useRef(0);
  const yawTarget = useRef(1); // the angle he is turning toward
  const yawStepAt = useRef(0);
  const slowSince = useRef(0);
  const setPose = useCallback((next: Pose | null) => {
    const cur = poseRef.current;
    if (cur === next || (cur && next && cur.fam === next.fam && cur.a === next.a)) return;
    if (!cur || !next || cur.fam !== next.fam) famShownAt.current = performance.now();
    poseRef.current = next;
    setPoseState(next);
  }, []);
  const stopPoseScript = useCallback(() => {
    poseScript.current?.timers.forEach((t) => window.clearTimeout(t));
    poseScript.current = null;
  }, []);
  // facing: keep the current angle, or turn three-quarters toward the middle of the screen
  const angleNow = useCallback(() => {
    if (poseRef.current) return poseRef.current.a;
    const r = moverRef.current?.getBoundingClientRect();
    return r && r.left + r.width / 2 > window.innerWidth / 2 ? 7 : 1;
  }, []);
  const playPoses = useCallback((steps: [FlightFamily, number, number?][], then?: () => void, landing = false) => {
    stopPoseScript();
    const start = angleNow();
    const script = { timers: [] as number[], landing };
    poseScript.current = script;
    famCandidate.current = null;
    let at = 0;
    steps.forEach(([fam, ms, a], i) => {
      const next = { fam, a: a ?? start };
      if (i === 0) setPose(next);
      else script.timers.push(window.setTimeout(() => { if (poseScript.current === script) setPose(next); }, at));
      at += ms;
    });
    script.timers.push(window.setTimeout(() => {
      if (poseScript.current !== script) return;
      poseScript.current = null;
      then?.();
    }, at));
  }, [angleNow, setPose, stopPoseScript]);
  useEffect(() => () => stopPoseScript(), [stopPoseScript]);
  // load the frames a little after the page settles, so the first flight is smooth
  useEffect(() => {
    if (!flightPoses) return;
    const timer = window.setTimeout(() => {
      Object.values(flightPoses.families).forEach((f) => f.frames.forEach((src) => { const img = new Image(); img.src = src; }));
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [flightPoses]);

  // Move to the placement: jump there the first time, glide afterwards.
  useEffect(() => {
    if (!placement) return;
    const target = targetFor(placement);
    if (!target) return;
    if (!placedOnceRef.current || reduceMotion) {
      x.set(target.x);
      y.set(target.y);
      placedOnceRef.current = true;
      return;
    }
    // Already on its way there on foot (see runTo).
    if (skipGlideRef.current) { skipGlideRef.current = false; return; }
    const spring = { type: 'spring' as const, stiffness: 320, damping: 30 };
    const ax = animate(x, target.x, spring);
    const ay = animate(y, target.y, spring);
    return () => { ax.stop(); ay.stop(); };
  }, [placement, reduceMotion, targetFor, x, y]);

  // Keep it on screen when the window is resized.
  useEffect(() => {
    if (!placement) return;
    const onResize = () => {
      if (flyingRef.current || gestureRef.current || jetRef.current) return;
      const target = targetFor(placement);
      if (target) { x.set(target.x); y.set(target.y); }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [placement, targetFor, x, y]);

  // Speech bubbles fade away on their own.
  useEffect(() => {
    if (!bubble) return;
    const timer = window.setTimeout(() => setBubble(null), BUBBLE_MS);
    return () => window.clearTimeout(timer);
  }, [bubble]);

  const update = (next: Placement) => {
    setPlacement(next);
    writePlacement(storageKey, next);
  };

  // Settings → Reset position: back to the starting corner.
  const resetSeen = useRef(placementResetKey);
  useEffect(() => {
    if (placementResetKey === resetSeen.current) return;
    resetSeen.current = placementResetKey;
    if (flyingRef.current || gestureRef.current || jetRef.current) return;
    setPlacement(DEFAULT_PLACEMENT);
    writePlacement(storageKey, DEFAULT_PLACEMENT);
  }, [placementResetKey, storageKey]);

  // A new size: keep him on the same edge and height of the window.
  const sizeSeen = useRef(height);
  useEffect(() => {
    if (height === sizeSeen.current) return;
    sizeSeen.current = height;
    const p = placementRef.current;
    if (!p || flyingRef.current || gestureRef.current || jetRef.current) return;
    const t = targetFor(p);
    if (t) { x.set(t.x); y.set(t.y); }
  }, [height, targetFor, x, y]);

  const act = useCallback((action: MascotAction) => {
    commandId.current += 1;
    setCommand({ action, id: commandId.current });
  }, []);

  // Show a speech bubble above the mascot, or below it when there is no room
  // above (mascot parked near the top of the window), so it is never cut off.
  const say = useCallback((text: string) => {
    const top = moverRef.current?.getBoundingClientRect().top ?? Infinity;
    setBubbleBelow(top < BUBBLE_ROOM);
    setBubble(text);
  }, []);

  const handleReady = useCallback(() => {
    setAnimationReady(true);
    if (greetNow && greeting) say(greeting);
  }, [greetNow, greeting, say]);

  useEffect(() => {
    if (!flightPoses) return;
    if (engine === 'starting' && !flyingRef.current) playPoses([['stand', 160], ['crouch', 60000]]);
    if (engine === 'off' && !flyingRef.current && !poseScript.current?.landing) { stopPoseScript(); setPose(null); }
  }, [engine, flightPoses, playPoses, setPose, stopPoseScript]);

  const handleActionChange = useCallback((action: MascotAction) => { actionRef.current = action; }, []);

  // ── cloud trails ──────────────────────────────────────────────────────────
  const runTrails = useCallback(() => {
    if (trailLoop.current !== undefined) return;
    let last = performance.now();
    const step = (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) { trailLoop.current = undefined; return; }
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(window.innerWidth * dpr) || canvas.height !== Math.round(window.innerHeight * dpr)) {
        canvas.width = Math.round(window.innerWidth * dpr);
        canvas.height = Math.round(window.innerHeight * dpr);
      }
      const dt = Math.min(64, now - last);
      last = now;

      // New puffs at each flame tip, filled in along the path so the trail is a line.
      if (trailOnRef.current) {
        flameRefs.current.forEach((flame, i) => {
          if (!flame) return;
          const marker = flame.querySelector('[data-tip]');
          const r = (marker ?? flame).getBoundingClientRect();
          const tip: [number, number] = marker ? [r.left + r.width / 2, r.top + r.height / 2] : [r.left + r.width / 2, r.bottom - 2];
          let prev = lastTips.current[i] ?? tip;
          if (Math.hypot(tip[0] - prev[0], tip[1] - prev[1]) > 45) prev = tip; // a new drawing: start afresh
          const dist = Math.hypot(tip[0] - prev[0], tip[1] - prev[1]);
          const steps = Math.max(1, Math.ceil(dist / 5));
          for (let s = 1; s <= steps; s++) {
            const k = s / steps;
            puffs.current.push({ x: prev[0] + (tip[0] - prev[0]) * k, y: prev[1] + (tip[1] - prev[1]) * k, r: 2 + 1.6 * thrust.get(), life: 1 });
          }
          lastTips.current[i] = tip;
        });
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.shadowColor = 'rgba(148, 163, 184, 0.55)';
      ctx.shadowBlur = 6;
      puffs.current = puffs.current.filter((p) => {
        p.life -= dt / 1100;
        p.r += dt * 0.012;
        if (p.life <= 0) return false;
        ctx.globalAlpha = p.life * 0.85;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        return true;
      });
      ctx.globalAlpha = 1;

      if (trailOnRef.current || puffs.current.length > 0) {
        trailLoop.current = requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        trailLoop.current = undefined;
      }
    };
    trailLoop.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => () => {
    if (trailLoop.current !== undefined) cancelAnimationFrame(trailLoop.current);
    stopMoves();
  }, []);

  // ── flight model ──────────────────────────────────────────────────────────
  // Each frame he steers toward his target with limited thrust (Reynolds
  // "seek/arrive"): velocity changes gradually, so paths curve, overshoot and
  // loop back like a jet, and he brakes into a hover when he gets there.
  const stopFlight = () => {
    const f = flightRef.current;
    if (f?.raf) cancelAnimationFrame(f.raf);
    flightRef.current = null;
  };

  const startFlight = (
    mode: 'follow' | 'route' | 'arrive',
    target: [number, number],
    route: [number, number][],
    onArrive: () => void,
    exit = false,
  ) => {
    const el = moverRef.current;
    if (!el) return;
    stopFlight();
    stopMoves();
    const f = { px: x.get(), py: y.get(), vx: 0, vy: -60, mode, target, route, onArrive, pilot: createPilot(), exit } as NonNullable<typeof flightRef.current>;
    flightRef.current = f;
    let last = performance.now();
    const tick = (now: number) => {
      if (flightRef.current !== f) return;
      // Fixed small steps: if frames come late (busy or background tab), the
      // physics catches up in 16 ms steps instead of one big jump.
      const elapsed = Math.min(0.25, Math.max(0.001, (now - last) / 1000));
      last = now;
      const steps = Math.max(1, Math.ceil(elapsed / 0.016));
      const dt = elapsed / steps;
      const w = el.offsetWidth, h = el.offsetHeight;
      const maxX = window.innerWidth - w, maxY = window.innerHeight - h;
      let ax = 0, ay = 0, dist = 0, finalLeg = true;
      for (let step = 0; step < steps; step++) {
        let tx: number, ty: number, wanted: number;
        if (f.mode !== 'route' && f.pilot) {
          // The pilot picks the route: he steers at a point running ahead along it.
          const plan = stepPilot(f.pilot, {
            pos: [f.px, f.py], vel: [f.vx, f.vy], target: f.target, mode: f.mode,
            now: now - (steps - 1 - step) * dt * 1000, dt, bounds: { maxX, maxY }, maxSpeed: FLY_MAX_SPEED,
          });
          [tx, ty] = plan.aim;
          finalLeg = plan.final;
          dist = Math.hypot(tx - f.px, ty - f.py);
          // the pilot sets the pace (and brakes in time); ease into the very end
          wanted = finalLeg ? Math.min(plan.speed, FLY_MAX_SPEED * Math.min(1, dist / FLY_SLOW_RADIUS)) : plan.speed;
        } else {
          [tx, ty] = f.route[0];
          finalLeg = f.route.length === 1;
          dist = Math.hypot(tx - f.px, ty - f.py);
          // full speed, braking only on the last approach
          wanted = finalLeg ? FLY_MAX_SPEED * Math.min(1, dist / FLY_SLOW_RADIUS) : FLY_MAX_SPEED;
        }
        const dx = tx - f.px, dy = ty - f.py;
        // the push he would like, limited to what the jetpack can give
        let wx = ((dist > 0.01 ? (dx / dist) * wanted : 0) - f.vx) / FLY_RESPONSE;
        let wy = ((dist > 0.01 ? (dy / dist) * wanted : 0) - f.vy) / FLY_RESPONSE;
        const wm = Math.hypot(wx, wy);
        if (wm > FLY_MAX_ACCEL) { wx *= FLY_MAX_ACCEL / wm; wy *= FLY_MAX_ACCEL / wm; }
        // the engine spools toward that push instead of changing it instantly
        const jx = wx - (f.ax ?? 0), jy = wy - (f.ay ?? 0);
        const jm = Math.hypot(jx, jy);
        const jk = jm > FLY_JERK * dt ? (FLY_JERK * dt) / jm : 1;
        f.ax = (f.ax ?? 0) + jx * jk;
        f.ay = (f.ay ?? 0) + jy * jk;
        ax = f.ax;
        ay = f.ay;
        f.vx += ax * dt;
        f.vy += ay * dt;
        f.px += f.vx * dt;
        f.py += f.vy * dt;
        // the window is a wall: stop there instead of leaving it
        if (!f.exit && (f.px < 0 || f.px > maxX)) { f.px = clamp(f.px, 0, maxX); f.vx *= -0.25; }
        if (!f.exit && (f.py < 0 || f.py > maxY)) { f.py = clamp(f.py, 0, maxY); f.vy *= -0.25; }
        if (f.mode === 'route' && f.route.length > 1 && dist < FLY_WAYPOINT_PX) f.route.shift();
        // smoothed velocity: drawings follow the trend, not every small wobble
        const sk = Math.min(1, dt / 0.22);
        f.svx = (f.svx ?? 0) + (f.vx - (f.svx ?? 0)) * sk;
        f.svy = (f.svy ?? 0) + (f.vy - (f.svy ?? 0)) * sk;
      }
      if (f.exit && (f.px > window.innerWidth + 20 || f.px < -w - 20 || f.py < -h - 20)) {
        flightRef.current = null; // gone off the screen
        f.onArrive();
        return;
      }
      const speed = Math.hypot(f.vx, f.vy);
      // hover bob: a slow float up and down when he is nearly still
      f.bob = (f.bob ?? 0) + elapsed;
      const calm = Math.max(0, 1 - speed / 140);
      const bob = Math.sin(f.bob * Math.PI * 2 * 1.2) * 3 * calm;
      // a hovering pilot keeps making small balance corrections
      const sway = Math.sin(f.bob * 1.9) * 1.6 * calm;
      const wobble = (Math.sin(f.bob * 2.3) + Math.sin(f.bob * 3.7 + 1)) * 0.9 * calm;
      x.set(f.px + sway);
      y.set(f.py + bob);

      // Attitude. The jetpack must supply: hold-up against gravity, push against
      // drag, and the acceleration. His body points along that thrust, so he
      // leans into a turn, leans forward when cruising, leans back to brake,
      // and stands upright in a hover. (Screen y points down.)
      const tx2 = FLY_LEAN_ACCEL * ax + FLY_DRAG * f.vx;
      const ty2 = FLY_LEAN_ACCEL * ay + FLY_DRAG * f.vy - FLY_GRAVITY;
      // A jetpack can only push up along his body: when he drops faster than
      // gravity (a dive, cutting thrust) he stays roughly upright rather than flipping.
      const up = Math.max(-ty2, FLY_GRAVITY * 0.35);
      const bodyTilt = (Math.atan2(tx2, up) * 180) / Math.PI + wobble;
      if (flightPoses && !poseScript.current) {
        // Which pose (from his smoothed speed) and which angle (from his direction).
        const cur = poseRef.current;
        const svx = f.svx ?? 0, svy = f.svy ?? 0, sp = Math.hypot(svx, svy);
        const curFam = cur?.fam ?? 'hover';
        let fam: FlightFamily;
        if (sp < (curFam === 'hover' ? 240 : 170)) fam = 'hover';
        else if (sp > (curFam === 'fast' ? 520 : 640)) fam = 'fast';
        else fam = 'cruise';
        let nextFam = curFam;
        const c = famCandidate.current;
        if (fam === curFam) famCandidate.current = null;
        else if (!c || c.fam !== fam) famCandidate.current = { fam, since: now };
        else if (now - c.since > 150 && now - famShownAt.current > 280) { nextFam = fam; famCandidate.current = null; }
        // Angle: face where he is going (down = front, right = right side, up =
        // back...), changing target only past a margin; when he has been slow for
        // a while he turns to face the screen.
        const a0 = cur?.a ?? angleNow();
        if (nextFam === 'hover') {
          // drifting slowly: just face three-quarters toward the side he drifts to
          if (svx > 120) yawTarget.current = 1;
          else if (svx < -120) yawTarget.current = 7;
          else if (now - slowSince.current > 1500) yawTarget.current = a0 === 0 ? 0 : a0 <= 4 ? 1 : 7;
          if (Math.abs(svx) > 120) slowSince.current = now;
        } else {
          const deg = (((Math.atan2(svx, svy) * 180) / Math.PI) % 360 + 360) % 360;
          const off = Math.abs((((deg - yawTarget.current * 45) % 360) + 540) % 360 - 180);
          if (off > 30) yawTarget.current = Math.round(deg / 45) % 8;
          slowSince.current = now;
        }
        let a = a0;
        if (a !== yawTarget.current && now - yawStepAt.current > (sp > 500 ? 70 : 90)) {
          // one angle at a time; a half turn goes round through the front
          const diff = (yawTarget.current - a + 8) % 8;
          let dir = diff < 4 ? 1 : -1;
          if (diff === 4) dir = a !== 0 && (8 - a) % 8 <= 4 ? 1 : -1;
          a = (a + dir + 8) % 8;
          yawStepAt.current = now;
        }
        if (!cur || nextFam !== cur.fam || a !== cur.a) setPose({ fam: nextFam, a });
      }
      const shown = flightPoses ? poseRef.current : null;
      if (shown && flightPoses) {
        // the side views already lean; the body only tilts by what is left over
        const drawn = flightPoses.families[shown.fam].lean * Math.sin((shown.a * Math.PI) / 4);
        tiltTarget.set(clamp((bodyTilt - drawn) * 0.4, -10, 10));
      } else {
        tiltTarget.set(clamp(bodyTilt, -FLY_MAX_TILT, FLY_MAX_TILT));
      }
      // squash a little when the push is hard
      const push = Math.hypot(tx2, ty2) / FLY_GRAVITY;
      const sq = clamp((push - 1) * 0.045, 0, 0.06);
      squashY.set(1 - sq);
      squashX.set(1 + sq * 0.6);
      // legs swing behind the acceleration (pivot near the head)
      swingTarget.set(clamp((ax / FLY_MAX_ACCEL) * 7, -7, 7));
      thrust.set(clamp(0.7 + (speed / FLY_MAX_SPEED) * 0.7 + (Math.hypot(ax, ay) / FLY_MAX_ACCEL) * 0.6, 0.6, 2.1));

      if (finalLeg && f.mode !== 'follow' && dist < 3 && speed < 30) {
        flightRef.current = null;
        f.onArrive();
        return;
      }
      f.raf = requestAnimationFrame(tick);
    };
    f.raf = requestAnimationFrame(tick);
  };

  const beginFlying = () => {
    setHoloTip(null);
    flyingRef.current = true;
    trailOnRef.current = true;
    lastTips.current = [null, null];
    thrust.set(1);
    setFlying(true);
    setBubble(null);
    act('jet');
    if (flightPoses) {
      // spring up out of the crouch into a hover, then fly
      const a = angleNow();
      yawTarget.current = a;
      slowSince.current = performance.now();
      playPoses([['hover', 260, a]]);
    }
    runTrails();
  };

  const endFlying = () => {
    leanTarget.set(0);
    tiltTarget.set(0);
    swingTarget.set(0);
    squashY.set(0.94);
    squashX.set(1.035);
    animate(squashY, 1, { type: 'spring', stiffness: 420, damping: 16 });
    animate(squashX, 1, { type: 'spring', stiffness: 420, damping: 16 });
    trailOnRef.current = false;
    flyingRef.current = false;
    setFlying(false);
    if (flightPoses) {
      // knees take the weight, he turns to face the screen, stands; then back to the animation
      act('idle');
      let a = angleNow();
      const steps: [FlightFamily, number, number?][] = [['crouch', 130, a]];
      while (a !== 0) { a = (a + (a <= 4 ? -1 : 1) + 8) % 8; steps.push(['crouch', 70, a]); }
      steps.push(['stand', 240, 0]);
      playPoses(steps, () => setPose(null), true);
    } else {
      act('land');
    }
  };

  // ── hover and click ───────────────────────────────────────────────────────
  const handleHover = () => {
    if (draggedRef.current || gestureRef.current || flyingRef.current || jetRef.current || wheelBusy() || actionRef.current !== 'idle') return;
    act('wave');
  };

  const handleClick = () => {
    if (draggedRef.current || flyingRef.current || jetRef.current || wheelBusy()) return;
    if (!jumpWheel) { singleClick(); return; }
    // wait a moment: a second click makes it a double-click (the wheel)
    if (clickTimer.current !== undefined) {
      window.clearTimeout(clickTimer.current);
      clickTimer.current = undefined;
      openWheel();
      return;
    }
    clickTimer.current = window.setTimeout(() => { clickTimer.current = undefined; singleClick(); }, DOUBLE_CLICK_MS);
  };

  const singleClick = () => {
    const shownMs = giveTip();
    if (summonedRef.current) {
      // called over and clicked again: stay for this tip too, then go home
      summonTimers.current.forEach((id) => window.clearTimeout(id));
      summonTimers.current = [window.setTimeout(sendHome, shownMs + 400)];
    }
  };

  // Present the next tip: the problem-solving story with a hologram card when
  // set up, otherwise the idea move and a speech bubble. Returns how long it shows.
  const giveTip = (): number => {
    const tip = tips.length > 0 ? tips[tipIndex.current % tips.length] : null;
    if (tip) tipIndex.current += 1;
    const showBulb = (b: { left: number; top: number; showAtMs: number; hideAtMs: number }) => {
      bulbTimers.current.forEach((id) => window.clearTimeout(id));
      setBulbOn(false);
      setBulbAt({ left: b.left, top: b.top });
      bulbTimers.current = [
        window.setTimeout(() => setBulbOn(true), b.showAtMs),
        window.setTimeout(() => setBulbOn(false), b.hideAtMs + 250),
      ];
    };
    if (animated && solve) {
      // Observe, think, idea (bulb), propose… then present the tip as a hologram.
      act('solve');
      setBubble(null);
      showBulb(solve.bulb);
      holoTimers.current.forEach((id) => window.clearTimeout(id));
      setHoloTip(null);
      if (tip) {
        holoTimers.current = [
          window.setTimeout(() => {
            const top = moverRef.current?.getBoundingClientRect().top ?? Infinity;
            setHoloBelow(top < BUBBLE_ROOM + 30);
            setHoloTip(tip);
          }, solve.presentAtMs),
          window.setTimeout(() => setHoloTip(null), solve.presentAtMs + HOLO_MS),
        ];
      }
      return solve.presentAtMs + HOLO_MS;
    }
    if (animated) {
      // He thinks, then gets an idea (finger up, lightbulb) as the tip appears.
      act('idea');
      if (ideaBulb) showBulb(ideaBulb);
    }
    if (tip) say(tip);
    return BUBBLE_MS;
  };

  // ── running: when he moves on his own, he runs there, facing the way ─────
  const runTo = (p: Placement): boolean => {
    const target = targetFor(p);
    if (!target) return false;
    const dx = target.x - x.get();
    const dist = Math.hypot(dx, target.y - y.get());
    if (dist < 24) return false;
    stopMoves();
    setRunFacing(dx > 0 ? 'right' : 'left');
    act('run');
    const duration = clamp(dist / RUN_SPEED, 0.35, 2.4);
    const ease = [0.3, 0.05, 0.4, 1] as const; // quick start, easy stop
    const ax = animate(x, target.x, { duration, ease });
    const ay = animate(y, target.y, { duration, ease });
    moveAnims.current = [ax, ay];
    void Promise.all([ax, ay]).then(() => {
      setRunFacing(null);
      if (actionRef.current === 'run') act('idle');
    });
    return true;
  };

  // ── right-button jetpack: warm up, follow the cursor, land where let go ──
  const blockMenu = useCallback((e: Event) => e.preventDefault(), []);

  const endJetListeners = () => {
    const l = jetListeners.current;
    if (l) {
      window.removeEventListener('pointermove', l.move);
      window.removeEventListener('pointerup', l.up);
      window.removeEventListener('pointercancel', l.up);
      jetListeners.current = null;
    }
    // The browser opens its menu just after the right button comes up: keep it shut a moment longer.
    window.setTimeout(() => window.removeEventListener('contextmenu', blockMenu), 400);
  };

  const startJet = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!animated || (placementRef.current?.minimized ?? true)) return;
    if (flyingRef.current || gestureRef.current || jetRef.current || wheelBusy()) return;
    window.clearTimeout(runAfterLanding.current);
    cancelSummon();
    stopMoves();
    setRunFacing(null);
    setBubble(null);
    const top = moverRef.current?.getBoundingClientRect().top ?? Infinity;
    setEngineBelow(top < BUBBLE_ROOM);
    setEngine('starting');
    thrust.set(0.5);
    ignition.set(0);
    animate(ignition, 100, { duration: IGNITE_MS / 1000, ease: 'linear' });
    act('idle');
    // the engine rumbles while it warms up
    let flip = false;
    const rumble = window.setInterval(() => { flip = !flip; leanTarget.set(flip ? 2.5 : -2.5); }, 55);
    jetRef.current = { pointerId: e.pointerId, cx: e.clientX, cy: e.clientY, phase: 'ignite', rumble };
    jetRef.current.igniteTimer = window.setTimeout(liftOff, IGNITE_MS);
    const move = (ev: PointerEvent) => {
      if (!jetRef.current || ev.pointerId !== jetRef.current.pointerId) return;
      jetRef.current.cx = ev.clientX;
      jetRef.current.cy = ev.clientY;
    };
    const up = (ev: PointerEvent) => {
      if (!jetRef.current || ev.pointerId !== jetRef.current.pointerId) return;
      // another button coming up while the right one is still held is not the end
      if (ev.type === 'pointerup' && (ev.buttons & 2) !== 0) return;
      releaseJet();
    };
    jetListeners.current = { move, up };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('contextmenu', blockMenu);
  };

  function liftOff() {
    const jet = jetRef.current;
    if (!jet) return;
    onFeatureUse?.('jetpack');
    window.clearInterval(jet.rumble);
    jet.phase = 'flying';
    setEngine('on');
    beginFlying();
    // Chase the cursor (cursor at his chest), with momentum.
    const el = moverRef.current;
    startFlight('follow', [x.get(), y.get()], [], () => undefined);
    const steer = () => {
      const j = jetRef.current;
      const f = flightRef.current;
      if (!j || !f || j.phase !== 'flying' || !el) return;
      f.target = [j.cx - el.offsetWidth / 2, j.cy - el.offsetHeight * 0.45];
      j.raf = requestAnimationFrame(steer);
    };
    jet.raf = requestAnimationFrame(steer);
  }

  function releaseJet() {
    const jet = jetRef.current;
    if (!jet) return;
    endJetListeners();
    if (jet.phase === 'ignite') {
      // let go before the engine was ready: nothing happens
      window.clearTimeout(jet.igniteTimer);
      window.clearInterval(jet.rumble);
      leanTarget.set(0);
      jetRef.current = null;
      setEngine('off');
      say(igniteHint);
      return;
    }
    // fly on to where the button came up, brake into a hover, land
    jet.phase = 'arriving';
    if (jet.raf) cancelAnimationFrame(jet.raf);
    const f = flightRef.current;
    const el = moverRef.current;
    if (f && el) {
      f.mode = 'arrive';
      f.target = [
        clamp(jet.cx - el.offsetWidth / 2, 0, window.innerWidth - el.offsetWidth),
        clamp(jet.cy - el.offsetHeight * 0.45, 0, window.innerHeight - el.offsetHeight),
      ];
      f.onArrive = touchDown;
    } else {
      touchDown();
    }
  }

  function touchDown() {
    const jet = jetRef.current;
    if (jet?.raf) cancelAnimationFrame(jet.raf);
    jetRef.current = null;
    stopFlight();
    setEngine('off');
    endFlying();
    const el = moverRef.current;
    const current = placementRef.current;
    if (!el || !current) return;
    const rect = el.getBoundingClientRect();
    const side: Side = rect.left + rect.width / 2 < window.innerWidth / 2 ? 'left' : 'right';
    const freeHeight = Math.max(1, window.innerHeight - rect.height - EDGE_GAP * 2);
    const top = clamp((rect.top - EDGE_GAP) / freeHeight, 0, 1);
    const next = { ...current, side, top };
    const atSide = rect.left <= EDGE_GAP + EDGE_LANDING_PX || rect.right >= window.innerWidth - EDGE_GAP - EDGE_LANDING_PX;
    if (atSide) {
      update(next); // landed by a side: settle onto it
      return;
    }
    // landed in the open: touch down, then run to the nearest side
    runAfterLanding.current = window.setTimeout(() => {
      if (gestureRef.current || jetRef.current || flyingRef.current) return;
      const ran = runTo(next);
      skipGlideRef.current = ran;
      update(next);
    }, LAND_TO_RUN_MS);
  }

  useEffect(() => () => {
    const jet = jetRef.current;
    if (jet) {
      window.clearTimeout(jet.igniteTimer);
      window.clearInterval(jet.rumble);
      if (jet.raf) cancelAnimationFrame(jet.raf);
    }
    window.clearTimeout(runAfterLanding.current);
    stopFlight();
    endJetListeners();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup on unmount only
  }, []);

  // ── hologram quick-jump wheel ───────────────────────────────────────────
  const wheelPhase = useRef<'closed' | 'opening' | 'open' | 'closing' | 'jumping'>('closed');
  const wheelBusy = () => wheelPhase.current !== 'closed';
  const [wheel, setWheel] = useState<{ state: 'open' | 'folding'; chosen: number | null } | null>(null);
  const [wheelHl, setWheelHl] = useState(0);
  const wheelTimers = useRef<number[]>([]);
  const cubeX = useMotionValue(0);
  const cubeY = useMotionValue(0);
  const [cubeOn, setCubeOn] = useState(false);
  const [wave, setWave] = useState<{ id: number; x: number; y: number } | null>(null);
  const [portal, setPortal] = useState<{ x: number; y: number; w: number; open: boolean; flip: boolean } | null>(null);
  const [sweep, setSweep] = useState<number | null>(null);
  // The "stage" holds Axel himself: it slides into / out of a portal, clipped at the box edge.
  const stageY = useMotionValue(0);
  const [stageClip, setStageClip] = useState(false);
  const [stageHidden, setStageHidden] = useState(false);
  const jumpTarget = useRef<{ label: string; at: number; fromPath: string | null } | null>(null);
  useEffect(() => () => wheelTimers.current.forEach((t) => window.clearTimeout(t)), []);

  const { slots: wheelSlots, setSlot: setWheelSlot, defaults: wheelDefaults } = useQuickSlots(jumpWheel?.items ?? NO_ACTIONS, jumpWheel?.storageKey);
  const currentPath = jumpWheel?.currentPath ?? null;
  const currentIndex = -1; // quick actions don't mark "you are here"

  const later = (ms: number, fn: () => void) => { wheelTimers.current.push(window.setTimeout(fn, Math.max(0, ms))); };
  const anchorAt = ([fx, fy]: [number, number]) => {
    const r = moverRef.current?.getBoundingClientRect();
    return r ? { x: r.left + fx * r.width, y: r.top + fy * r.height } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  };
  const wheelCentre = () => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 + WHEEL_CENTRE_OFFSET_Y });
  const cubeTo = (p: { x: number; y: number }) => {
    animate(cubeX, p.x, { duration: 0.12 });
    animate(cubeY, p.y, { duration: 0.12 });
  };
  // The cube flies along a curve (a quadratic arc lifted by `lift` px).
  const flyCube = (from: { x: number; y: number }, to: { x: number; y: number }, seconds: number, lift: number) => {
    const cx = (from.x + to.x) / 2, cy = (from.y + to.y) / 2 + lift;
    return animate(0, 1, {
      duration: seconds,
      ease: [0.3, 0, 0.35, 1],
      onUpdate: (t) => {
        const u = 1 - t;
        cubeX.set(u * u * from.x + 2 * u * t * cx + t * t * to.x);
        cubeY.set(u * u * from.y + 2 * u * t * cy + t * t * to.y);
      },
    });
  };
  const canAnimateWheel = () => animated && !awayRef.current && !!moverRef.current && moverRef.current.offsetWidth > 0;

  const openWheel = () => {
    if (!jumpWheel || wheelBusy() || gestureRef.current || jetRef.current || flyingRef.current) return;
    const p = placementRef.current;
    if (!p) return;
    window.clearTimeout(runAfterLanding.current);
    setBubble(null);
    setHoloTip(null);
    // start on the first quick access (when he is away the wheel opens on its customise panel)
    setWheelHl(Math.max(0, wheelSlots.findIndex(Boolean)));
    onFeatureUse?.('wheel');
    if (!canAnimateWheel() && (!p.minimized || awayRef.current)) {
      wheelPhase.current = 'open';
      setWheel({ state: 'open', chosen: null });
      return;
    }
    wheelPhase.current = 'opening';
    if (p.minimized) { update({ ...p, minimized: false }); later(280, openWheelNow); } else openWheelNow();
  };

  function openWheelNow() {
    if (!jumpWheel) return;
    const T = jumpWheel.timing, A = jumpWheel.anchors;
    stopMoves();
    setRunFacing(null);
    act('wheelOpen');
    // the cube forms on his palm and follows his hand
    later(T.cubeAppearMs + 60, () => { const pt = anchorAt(A.palm); cubeX.set(pt.x); cubeY.set(pt.y - 8); setCubeOn(true); });
    later(T.raisedMs, () => cubeTo(anchorAt(A.raised)));
    later(T.windUpMs, () => cubeTo(anchorAt(A.windUp)));
    later(T.throwMs, () => {
      const from = anchorAt(A.release);
      cubeX.set(from.x);
      cubeY.set(from.y);
      const c = wheelCentre();
      void flyCube(from, c, CUBE_TO_WHEEL_S, -150).then(() => {
        if (wheelPhase.current !== 'opening') return;
        setWave({ id: Date.now(), x: c.x, y: c.y });
        setCubeOn(false); // the fireball bursts into the wheel
        later(900, () => setWave(null));
        wheelPhase.current = 'open';
        setWheel({ state: 'open', chosen: null });
      });
    });
  }

  // Esc / click outside: the wheel folds into the cube, it flies back, he catches it.
  const closeWheel = (line?: string, then?: () => void) => {
    if (!jumpWheel || wheelPhase.current !== 'open') return;
    if (!canAnimateWheel()) {
      setWheel(null);
      wheelPhase.current = 'closed';
      if (line) say(line);
      then?.();
      return;
    }
    const T = jumpWheel.timing, A = jumpWheel.anchors;
    wheelPhase.current = 'closing';
    setWheel({ state: 'folding', chosen: null });
    later(240, () => {
      setWheel(null);
      const c = wheelCentre();
      cubeX.set(c.x); cubeY.set(c.y); setCubeOn(true); // the wheel folds back into the fireball
      void flyCube(c, anchorAt(A.raised), CUBE_BACK_S, -110);
      later(CUBE_BACK_S * 1000 - T.catchMs, () => act('catch'));
      later(CUBE_BACK_S * 1000 + 300, () => setCubeOn(false)); // fades out as he lowers his hand
      later(CUBE_BACK_S * 1000 - T.catchMs + T.catchTotalMs, () => {
        wheelPhase.current = 'closed';
        if (line) say(line);
        then?.();
      });
    });
  };

  // A slot was chosen: cube back, cube at the floor, portal, dive, page change, arrival.
  const chooseWheel = (i: number) => {
    if (!jumpWheel || wheelPhase.current !== 'open') return;
    const item = wheelSlots[i];
    if (!item) return;
    if (!item.href) { closeWheel(undefined, item.run); return; } // built-in action (e.g. search)
    const href = item.href;
    if (href.startsWith('https://') || href.startsWith('http://')) { closeWheel(undefined, () => jumpWheel.onJump(href)); return; } // outside website
    if (href === currentPath) { closeWheel(); return; } // that page is already open
    if (!canAnimateWheel()) {
      setWheel(null);
      wheelPhase.current = 'closed';
      jumpWheel.onJump(href);
      return;
    }
    const T = jumpWheel.timing, A = jumpWheel.anchors;
    wheelPhase.current = 'jumping';
    setWheel({ state: 'folding', chosen: i });
    later(300, () => {
      setWheel(null);
      const c = wheelCentre();
      cubeX.set(c.x); cubeY.set(c.y); setCubeOn(true); // the wheel folds back into the fireball
      void flyCube(c, anchorAt(A.raised), CUBE_BACK_S, -110);
      // start his catch so the catching frame lands with the cube
      later(CUBE_BACK_S * 1000 - T.outCatchMs, () => {
        act('portalOut');
        later(T.outWindUpMs, () => cubeTo(anchorAt(A.windUp)));
        later(T.outThrowMs, () => {
          const from = anchorAt(A.release);
          cubeX.set(from.x);
          cubeY.set(from.y);
          const floor = anchorAt(A.floor);
          void flyCube(from, { x: floor.x, y: floor.y - 4 }, 0.22, -24).then(() => {
            setCubeOn(false);
            const w = Math.max(110, (moverRef.current?.offsetWidth ?? 86) * 1.35);
            setPortal({ x: floor.x, y: floor.y, w, open: true, flip: false });
          });
        });
        later(T.outDiveMs, () => {
          // dive: he drops through the floor line into the portal
          setStageClip(true);
          const h = moverRef.current?.offsetHeight ?? 220;
          void animate(stageY, h * 1.05, { duration: 0.32, ease: [0.5, 0, 0.9, 0.6] }).then(() => {
            setStageHidden(true);
            setPortal((pp) => (pp ? { ...pp, open: false } : pp));
            jumpTarget.current = { label: item.label, at: Date.now(), fromPath: currentPath };
            jumpWheel.onJump(href);
            later(3000, () => arriveRef.current()); // in case the page takes long
          });
        });
      });
    });
  };

  // A slot's own shortcut (inner layer) was clicked: close, then do it.
  const chooseSub = (run: () => void) => {
    if (!jumpWheel || wheelPhase.current !== 'open') return;
    closeWheel(undefined, run);
  };

  // One of Axel's own controls (customise panel) was clicked.
  const wheelControls = jumpWheel?.controls ?? [];
  const chooseControl = (k: number, option?: string) => {
    if (!jumpWheel || wheelPhase.current !== 'open') return;
    const c = wheelControls[k];
    if (!c) return;
    if (c.keepOpen) { c.run?.(option); return; } // a toggle: stays open and shows the new value
    closeWheel(undefined, () => {
      if (c.builtin === 'hide') {
        const p = placementRef.current;
        if (p && !p.minimized) update({ ...p, minimized: true });
        return;
      }
      c.run?.(option);
    });
  };

  // A shortcut ran one of the outer slots: do it straight away, no wheel.
  const runSlot = (i: number) => {
    if (!jumpWheel) return;
    const item = wheelSlots[i];
    if (!item) { if (!awayRef.current) say(`Wheel slot ${i + 1} is empty. Double-click me to set it up.`); return; }
    if (item.href) {
      if (item.href === currentPath) { if (!awayRef.current) say(`You're already on ${item.label}.`); return; }
      jumpWheel.onJump(item.href);
      return;
    }
    item.run?.();
  };

  // On the new page: a portal opens above his spot and he drops out of it.
  const arriveRef = useRef<() => void>(() => undefined);
  arriveRef.current = () => {
    const jt = jumpTarget.current;
    if (!jt || !jumpWheel) return;
    jumpTarget.current = null;
    const T = jumpWheel.timing, A = jumpWheel.anchors;
    const p = placementRef.current;
    const home = p && targetFor(p);
    if (home) { x.set(home.x); y.set(home.y); }
    stageY.set(0);
    setSweep(Date.now()); // the new page sweeps in
    later(700, () => setSweep(null));
    later(140, () => {
      const top = anchorAt(A.portalTop);
      const r = moverRef.current?.getBoundingClientRect();
      setPortal({ x: top.x, y: top.y, w: Math.max(100, (r?.width ?? 86) * 1.25), open: true, flip: true });
      stageY.set(-(r?.height ?? 220) * 0.6);
      setStageClip(true);
      setStageHidden(false);
      act('portalIn');
      void animate(stageY, 0, { duration: 0.34, ease: [0.3, 0.55, 0.5, 1] }).then(() => setStageClip(false));
      later(460, () => setPortal((pp) => (pp ? { ...pp, open: false } : pp)));
      later(1100, () => setPortal(null));
      later(T.inTotalMs, () => {
        act('idle');
        say(jt.label);
        wheelPhase.current = 'closed';
      });
    });
  };
  // The page changed: come out (give the sweep a moment first).
  useEffect(() => {
    const jt = jumpTarget.current;
    if (!jt || currentPath === jt.fromPath) return;
    const t = window.setTimeout(() => arriveRef.current(), Math.max(0, 380 - (Date.now() - jt.at)));
    return () => window.clearTimeout(t);
  }, [currentPath]);

  // Keys while the wheel is open; the shortcut opens / closes it.
  const wheelKeys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  wheelKeys.current = (e) => {
    const sc = jumpWheel ? (jumpWheel.shortcut === undefined ? DEFAULT_WHEEL_KEY : jumpWheel.shortcut) : null;
    const isShortcut = !!sc && !e.repeat && e.code === sc.code
      && !!e.altKey === !!sc.alt && !!e.ctrlKey === !!sc.ctrl && !!e.shiftKey === !!sc.shift && !e.metaKey;
    if (isShortcut) {
      e.preventDefault();
      if (wheelPhase.current === 'open') closeWheel(); else openWheel();
      return;
    }
    if (wheelPhase.current !== 'open' || !wheel || wheel.state !== 'open') return;
    const n = OUTER_SLOTS;
    const present = (k: number) => !!wheelSlots[k];
    const step = (from: number, dir: 1 | -1) => { let k = from; for (let c = 0; c < n; c++) { k = (k + dir + n) % n; if (present(k)) return k; } return from; };
    if (e.key === 'Escape') { e.preventDefault(); closeWheel(); return; }
    if (e.key === 'Enter') { e.preventDefault(); chooseWheel(wheelHl); return; }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); setWheelHl((h) => step(h, 1)); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); setWheelHl((h) => step(h, -1)); return; }
    const digit = Number(e.key);
    if (Number.isInteger(digit) && digit >= 1 && digit <= OUTER_SLOTS && wheelSlots[digit - 1]) { e.preventDefault(); chooseWheel(digit - 1); }
  };
  useEffect(() => {
    if (!jumpWheel) return;
    const onKey = (e: KeyboardEvent) => wheelKeys.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [jumpWheel]);

  // ── summon: a shortcut calls him over to the cursor, he helps, flies home ─
  const summonedRef = useRef(false);
  const summonTimers = useRef<number[]>([]);
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const onMove = (e: PointerEvent) => { lastPointer.current = { x: e.clientX, y: e.clientY }; };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);
  useEffect(() => () => summonTimers.current.forEach((t) => window.clearTimeout(t)), []);

  // Stop a summon where it is (someone grabbed or steered him).
  const cancelSummon = () => {
    summonTimers.current.forEach((t) => window.clearTimeout(t));
    summonTimers.current = [];
    summonedRef.current = false;
  };

  const sendHome = () => {
    summonTimers.current.forEach((t) => window.clearTimeout(t));
    summonTimers.current = [];
    if (!summonedRef.current) return;
    summonedRef.current = false;
    if (gestureRef.current || jetRef.current) return;
    const p = placementRef.current;
    const home = p && targetFor(p);
    if (!home) return;
    setHoloTip(null);
    setBulbOn(false);
    const landHome = () => { setEngine('off'); endFlying(); };
    if (flyingRef.current && flightRef.current) {
      // still on the way out: turn round
      flightRef.current.target = [home.x, home.y];
      flightRef.current.onArrive = landHome;
      return;
    }
    if (Math.hypot(home.x - x.get(), home.y - y.get()) < 4) { setEngine('off'); return; } // never left
    setEngine('on');
    beginFlying();
    startFlight('arrive', [home.x, home.y], [], landHome);
  };

  const summon = () => {
    if (gestureRef.current || jetRef.current || wheelBusy() || awayRef.current) return;
    if (summonedRef.current) { sendHome(); return; }
    if (flyingRef.current) return;
    const p = placementRef.current;
    if (!p) return;
    if (!animated) { giveTip(); return; }
    window.clearTimeout(runAfterLanding.current);
    summonedRef.current = true;
    onFeatureUse?.('summon');
    const go = () => {
      const el = moverRef.current;
      if (!el || !summonedRef.current) return;
      const w = el.offsetWidth, h = el.offsetHeight;
      const cur = lastPointer.current ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      // land beside the cursor, on whichever side has room
      const onLeft = cur.x + SUMMON_GAP + w > window.innerWidth - EDGE_GAP;
      const tx = clamp(onLeft ? cur.x - SUMMON_GAP - w : cur.x + SUMMON_GAP, EDGE_GAP, window.innerWidth - w - EDGE_GAP);
      const ty = clamp(cur.y - h * 0.55, EDGE_GAP, window.innerHeight - h - EDGE_GAP);
      stopMoves();
      setRunFacing(null);
      setBubble(null);
      setHoloTip(null);
      setEngineBelow(el.getBoundingClientRect().top < BUBBLE_ROOM);
      setEngine('starting');
      thrust.set(0.5);
      ignition.set(0);
      animate(ignition, 100, { duration: SUMMON_IGNITE_MS / 1000, ease: 'linear' });
      summonTimers.current.push(window.setTimeout(() => {
        setEngine('on');
        beginFlying();
        startFlight('arrive', [tx, ty], [], () => {
          setEngine('off');
          endFlying();
          // touch down, then help with the page you are on, then head home
          summonTimers.current.push(window.setTimeout(() => {
            const shownMs = giveTip();
            summonTimers.current.push(window.setTimeout(sendHome, shownMs + 400));
          }, 650));
        });
      }, SUMMON_IGNITE_MS));
    };
    if (p.minimized) {
      update({ ...p, minimized: false });
      summonTimers.current.push(window.setTimeout(go, 280)); // let him unfold first
    } else {
      go();
    }
  };

  const summonRef = useRef(summon);
  summonRef.current = summon;
  useEffect(() => {
    if (!summonKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.code !== summonKey.code) return;
      if (!!e.altKey !== !!summonKey.alt || !!e.ctrlKey !== !!summonKey.ctrl || !!e.shiftKey !== !!summonKey.shift || e.metaKey) return;
      e.preventDefault();
      summonRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [summonKey]);

  // ── Do not disturb: a sad little wave, off he flies; back when it ends ────
  const [awayShown, setAwayShown] = useState(false); // gone: show the chip instead of him
  const awayTimers = useRef<number[]>([]);
  useEffect(() => () => awayTimers.current.forEach((t) => window.clearTimeout(t)), []);
  const awayAtStart = useRef(!!away);
  // Out of sight: stop the engine and flight quietly (no landing).
  const vanish = () => {
    stopFlight();
    trailOnRef.current = false;
    flyingRef.current = false;
    setFlying(false);
    setEngine('off');
    stopPoseScript();
    setPose(null);
    tiltTarget.set(0);
    act('idle');
    setAwayShown(true);
  };
  const goAway = (until: number | null) => {
    awayRef.current = true;
    cancelSummon();
    window.clearTimeout(runAfterLanding.current);
    setHoloTip(null);
    setBulbOn(false);
    const p = placementRef.current;
    const el = moverRef.current;
    if (awayAtStart.current || !animated || !p || p.minimized || !el || jetRef.current || gestureRef.current) {
      awayAtStart.current = false;
      vanish();
      return;
    }
    if (flyingRef.current) { stopFlight(); flyingRef.current = false; setFlying(false); }
    stopMoves();
    const mins = until === null ? null : Math.max(1, Math.round((until - Date.now()) / 60000));
    say(mins === null ? 'Okay, I\'ll give you some space. Call me when you need me! 👋' : `Okay, I'll give you some space. See you in ${mins >= 60 ? `${+(mins / 60).toFixed(1)} ${mins === 60 ? 'hour' : 'hours'}` : `${mins} min`}! 👋`);
    act('wave');
    awayTimers.current.push(window.setTimeout(() => {
      if (!awayRef.current) return;
      setBubble(null);
      setEngineBelow(el.getBoundingClientRect().top < BUBBLE_ROOM);
      setEngine('starting');
      thrust.set(0.5);
      ignition.set(0);
      animate(ignition, 100, { duration: SUMMON_IGNITE_MS / 1000, ease: 'linear' });
      awayTimers.current.push(window.setTimeout(() => {
        if (!awayRef.current) return;
        setEngine('on');
        beginFlying();
        // up and out over the nearer side of the window
        const r = el.getBoundingClientRect();
        const right = r.left + r.width / 2 > window.innerWidth / 2;
        const out: [number, number] = [right ? window.innerWidth + r.width + 120 : -r.width * 2 - 120, Math.max(-r.height, r.top - 180)];
        startFlight('route', out, [out], vanish, true);
      }, SUMMON_IGNITE_MS));
    }, 1500));
  };
  const comeBack = () => {
    awayTimers.current.forEach((t) => window.clearTimeout(t));
    awayTimers.current = [];
    const p = placementRef.current;
    const el = moverRef.current;
    const home = p && targetFor(p);
    const land = () => { awayRef.current = false; say('I\'m back! Need anything?'); };
    if (!animated || !p || p.minimized || !el || !home) { setAwayShown(false); stopFlight(); land(); return; }
    // in from the side he lives on
    const w = el.offsetWidth;
    x.set(p.side === 'right' ? window.innerWidth + w + 40 : -w - 40);
    y.set(Math.max(EDGE_GAP, home.y - 140));
    setAwayShown(false);
    setEngine('on');
    beginFlying();
    startFlight('arrive', [home.x, home.y], [], () => { setEngine('off'); endFlying(); land(); });
  };
  const awayActive = !!away;
  const awayUntil = away?.until ?? null;
  useEffect(() => {
    if (!placement) return; // wait until he has a place
    if (awayActive && !awayRef.current) goAway(awayUntil);
    else if (!awayActive && awayRef.current) comeBack();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when Do not disturb starts or ends
  }, [awayActive, placement === null]);
  // remaining time on the chip
  const [, setAwayTick] = useState(0);
  useEffect(() => {
    if (!awayShown || awayUntil === null) return;
    const t = window.setInterval(() => setAwayTick((n) => n + 1), 30 * 1000);
    return () => window.clearInterval(t);
  }, [awayShown, awayUntil]);

  // ── notice card (reminders, tips) ─────────────────────────────────────────
  const noticeShown = !!notice && !!placement && !placement.minimized && !awayShown && !flying && !wheel;
  const noticeKey = notice?.key ?? null;
  useEffect(() => {
    if (!noticeKey || !noticeShown) return;
    setBubble(null);
    setHoloTip(null);
    if (animated && actionRef.current === 'idle') act('ack'); // he lifts his eyes from his watch: here you go
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per new notice, when it can be seen
  }, [noticeKey, noticeShown]);
  const noticeRef = useRef(notice);
  noticeRef.current = notice;
  useEffect(() => {
    const ms = noticeRef.current?.timeoutMs;
    if (!noticeKey || !noticeShown || !ms) return;
    const t = window.setTimeout(() => noticeRef.current?.onTimeout?.(), ms);
    return () => window.clearTimeout(t);
  }, [noticeKey, noticeShown]);

  // ── requests (your keyboard shortcuts) ────────────────────────────────────
  const requestRef = useRef<(r: MascotRequest) => void>(() => undefined);
  requestRef.current = (r) => {
    if (r.action === 'slot') { runSlot(r.index); return; }
    if (r.action === 'wheel') { if (wheelPhase.current === 'open') closeWheel(); else openWheel(); return; }
    if (awayRef.current) return; // Do not disturb: he is not here to be called or hidden
    if (r.action === 'summon') { summon(); return; }
    if (r.action === 'toggle-hide') {
      const p = placementRef.current;
      if (!p || flyingRef.current || jetRef.current || gestureRef.current || wheelBusy()) return;
      update({ ...p, minimized: !p.minimized });
    }
  };
  useEffect(() => {
    const onRequest = (e: Event) => { const d = (e as CustomEvent<MascotRequest>).detail; if (d) requestRef.current(d); };
    window.addEventListener(MASCOT_REQUEST_EVENT, onRequest);
    return () => window.removeEventListener(MASCOT_REQUEST_EVENT, onRequest);
  }, []);

  // ── real events: screens signal a win or a step done ────────────────────
  const reactRef = useRef<(signal: MascotSignal) => void>(() => undefined);
  reactRef.current = (signal) => {
    const p = placementRef.current;
    if (!p || p.minimized || awayRef.current) return;
    if (gestureRef.current || jetRef.current || flyingRef.current || wheelBusy()) return; // busy flying, being moved, or teleporting
    setHoloTip(null);
    // a small celebration is just the confident nod
    const kind = signal.kind === 'celebrate' && celebration === 'small' ? 'ack' : signal.kind;
    if (animated) act(kind === 'celebrate' ? 'cheer' : 'ack');
    if (signal.text) say(signal.text);
    if (kind === 'celebrate' && animated) {
      confettiTimers.current.forEach((t) => window.clearTimeout(t));
      const bursts = celebration === 'big' ? [0, 650] : [0];
      confettiTimers.current = bursts.flatMap((delay, i) => [
        window.setTimeout(() => setConfetti({ id: Date.now() + i, pieces: makeConfetti() }), CONFETTI_AT_MS + delay),
        window.setTimeout(() => setConfetti(null), CONFETTI_AT_MS + delay + CONFETTI_MS),
      ]);
    }
  };
  useEffect(() => {
    const onSignal = (e: Event) => {
      const detail = (e as CustomEvent<MascotSignal>).detail;
      if (detail && (detail.kind === 'celebrate' || detail.kind === 'ack')) reactRef.current(detail);
    };
    window.addEventListener(MASCOT_SIGNAL_EVENT, onSignal);
    return () => window.removeEventListener(MASCOT_SIGNAL_EVENT, onSignal);
  }, []);

  // ── welcome back: greet someone returning after a while away ────────────
  const lastActive = useRef(Date.now());
  const hiddenSince = useRef<number | null>(null);
  const latestGreet = useRef<() => void>(() => undefined);
  latestGreet.current = () => {
    if (!welcomeBack || !placementRef.current || placementRef.current.minimized || awayRef.current) return;
    if (gestureRef.current || flyingRef.current || jetRef.current) return;
    say(welcomeBack);
    if (animated && actionRef.current === 'idle') act('wave');
  };
  useEffect(() => {
    if (!welcomeBack) return;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastActive.current >= awayMs) latestGreet.current();
      lastActive.current = now;
    };
    const onVisibility = () => {
      if (document.hidden) { hiddenSince.current = Date.now(); return; }
      const away = hiddenSince.current !== null && Date.now() - hiddenSince.current >= awayMs;
      hiddenSince.current = null;
      lastActive.current = Date.now();
      if (away) latestGreet.current();
    };
    window.addEventListener('pointermove', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointermove', onActivity);
      window.removeEventListener('keydown', onActivity);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [welcomeBack, awayMs]);

  // ── cursor awareness: lean in toward a cursor that comes close ───────────
  const noticing = useRef(false);
  useEffect(() => {
    if (!animated || !noticeCursor) { if (noticing.current) { noticing.current = false; leanTarget.set(0); } return; }
    let raf = 0;
    let px = 0, py = 0;
    const update = () => {
      raf = 0;
      const el = moverRef.current;
      const busy = gestureRef.current || flyingRef.current || jetRef.current || placementRef.current?.minimized || awayRef.current;
      if (!el || busy) { noticing.current = false; return; }
      const r = el.getBoundingClientRect();
      const dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height / 2);
      const near = Math.hypot(dx, dy) < NOTICE_PX && actionRef.current !== 'run';
      if (near) {
        noticing.current = true;
        leanTarget.set(clamp((dx / NOTICE_PX) * NOTICE_LEAN, -NOTICE_LEAN, NOTICE_LEAN));
      } else if (noticing.current) {
        noticing.current = false;
        leanTarget.set(0);
      }
    };
    const onMove = (e: PointerEvent) => {
      px = e.clientX; py = e.clientY;
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => { window.removeEventListener('pointermove', onMove); if (raf) cancelAnimationFrame(raf); };
  }, [animated, leanTarget, noticeCursor]);

  // ── dragging: hold ground, give in, dangle, land ─────────────────────────
  const followTo = (tx: number, ty: number) => {
    stopMoves();
    const spring = { type: 'spring' as const, stiffness: 520, damping: 32 };
    moveAnims.current = [animate(x, tx, spring), animate(y, ty, spring)];
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button === 2) { if (jetpackEnabled) startJet(e); return; }
    if (e.button !== 0 || flyingRef.current || gestureRef.current || jetRef.current || wheelBusy()) return;
    window.clearTimeout(runAfterLanding.current);
    gestureRef.current = {
      pointerId: e.pointerId,
      startPX: e.clientX,
      startPY: e.clientY,
      startX: x.get(),
      startY: y.get(),
      phase: 'press',
      lastPX: e.clientX,
      lastT: performance.now(),
    };
    listenersRef.current = { move: handleWindowMove, up: handleWindowUp };
    window.addEventListener('pointermove', handleWindowMove);
    window.addEventListener('pointerup', handleWindowUp);
    window.addEventListener('pointercancel', handleWindowUp);
  };

  const removeWindowListeners = () => {
    const l = listenersRef.current;
    if (!l) return;
    window.removeEventListener('pointermove', l.move);
    window.removeEventListener('pointerup', l.up);
    window.removeEventListener('pointercancel', l.up);
    listenersRef.current = null;
  };

  // Window-level listeners (not pointer capture) so a plain click still reaches the buttons.
  function handleWindowMove(e: PointerEvent) {
    const g = gestureRef.current;
    const el = moverRef.current;
    if (!g || e.pointerId !== g.pointerId || !el) return;
    const dx = e.clientX - g.startPX;
    const dy = e.clientY - g.startPY;
    const dist = Math.hypot(dx, dy);
    const minimizedNow = placementRef.current?.minimized ?? false;

    if (g.phase === 'press') {
      if (dist < DRAG_START_PX) return;
      draggedRef.current = true;
      setBubble(null);
      setHoloTip(null);
      cancelSummon();
      stopMoves();
      setRunFacing(null); // grabbed mid-run
      if (minimizedNow || !animated) {
        g.phase = 'carried';
      } else {
        g.phase = 'resist';
        act('resist');
        say(resistLine);
      }
    }

    if (g.phase === 'resist') {
      if (dist < RESIST_PX) {
        x.set(g.startX + dx * RESIST_GIVE);
        y.set(g.startY + dy * RESIST_GIVE);
        // Lean away from the pull, feet planted.
        leanTarget.set(clamp(-dx * 0.18, -12, 12));
        return;
      }
      // Gives in: let go of the ground and hang from the pointer.
      g.phase = 'carried';
      leanTarget.set(0);
      setBubble(null);
      act('dangle');
    }

    // Carried: follow the pointer (inside the window) and swing like a pendulum.
    const maxX = window.innerWidth - el.offsetWidth;
    const maxY = window.innerHeight - el.offsetHeight;
    followTo(clamp(g.startX + dx, 0, maxX), clamp(g.startY + dy, 0, maxY));
    const now = performance.now();
    const vx = (e.clientX - g.lastPX) / Math.max(1, now - g.lastT);
    g.lastPX = e.clientX;
    g.lastT = now;
    // Pivot is at the top, so a negative angle swings the feet right: they
    // trail behind when he is carried left, and the other way round.
    swingTarget.set(clamp(vx * 18, -28, 28));
    window.clearTimeout(swingReset.current);
    swingReset.current = window.setTimeout(() => swingTarget.set(0), 90);
  }

  function handleWindowUp(e: PointerEvent) {
    const g = gestureRef.current;
    if (!g || e.pointerId !== g.pointerId) return;
    removeWindowListeners();
    gestureRef.current = null;
    swingTarget.set(0);
    leanTarget.set(0);

    if (g.phase === 'resist') {
      // Let go before it gave in: spring back to its spot.
      followTo(g.startX, g.startY);
      act('idle');
    } else if (g.phase === 'carried') {
      const el = moverRef.current;
      const current = placementRef.current;
      if (el && current) {
        const rect = el.getBoundingClientRect();
        const side: Side = rect.left + rect.width / 2 < window.innerWidth / 2 ? 'left' : 'right';
        const freeHeight = Math.max(1, window.innerHeight - rect.height - EDGE_GAP * 2);
        const top = clamp((rect.top - EDGE_GAP) / freeHeight, 0, 1);
        const next = { ...current, side, top };
        stopMoves();
        // Full-size and animated: he runs to the edge. Otherwise he glides.
        const ran = animated && !current.minimized && runTo(next);
        skipGlideRef.current = ran;
        update(next);
        if (!ran && animated && !current.minimized) act('land');
      }
    }
    // Let the click that ends a drag pass without counting as a click.
    window.setTimeout(() => { draggedRef.current = false; }, 0);
  }
  useEffect(() => () => {
    removeWindowListeners();
    window.clearTimeout(swingReset.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup on unmount only
  }, []);

  const minimized = placement?.minimized ?? false;
  const boxWidth = Math.round(height * animationAspect);
  const showStill = !animated || !animationReady;

  return (
    <>
      {/* Cloud trails from the jetpack, drawn over the page but under the mascot. */}
      <canvas
        ref={canvasRef}
        aria-hidden
        className="pointer-events-none fixed inset-0 z-[39] hidden sm:block"
        style={{ width: '100vw', height: '100vh' }}
      />
      {jumpWheel && (
        <>
          <Fireball x={cubeX} y={cubeY} visible={cubeOn} />
          {portal && <Portal x={portal.x} y={portal.y} width={portal.w} open={portal.open} flip={portal.flip} />}
          {wave && <EnergyWave key={wave.id} id={wave.id} x={wave.x} y={wave.y} />}
          {sweep && <ScanSweep key={sweep} id={sweep} />}
          {wheel && (
            <QuickWheel
              slots={wheelSlots}
              icons={jumpWheel.icons}
              defaults={wheelDefaults}
              onSetSlot={setWheelSlot}
              highlight={wheelHl}
              currentIndex={currentIndex}
              state={wheel.state}
              chosen={wheel.chosen}
              onHighlight={setWheelHl}
              onChoose={chooseWheel}
              onCancel={() => closeWheel()}
              controls={wheelControls}
              onControl={chooseControl}
              slotKeys={jumpWheel.slotKeys}
              live={jumpWheel.live}
              onSub={chooseSub}
              away={!!away}
              onCustomise={jumpWheel.onCustomise ? () => closeWheel(undefined, jumpWheel.onCustomise) : undefined}
              faces={jumpWheel.faces}
            />
          )}
        </>
      )}
      {/* Do not disturb: where he went, and a way to call him back early. */}
      <AnimatePresence>
        {awayShown && (
          <motion.button
            key="away-chip"
            type="button"
            onClick={() => onComeBack?.()}
            title={`Bring ${name} back`}
            aria-label={`${name} is away${awayUntil !== null ? `, back in ${Math.max(1, Math.ceil((awayUntil - Date.now()) / 60000))} minutes` : ''}. Bring ${name} back`}
            className={`fixed bottom-4 z-40 hidden items-center gap-2 rounded-full border border-cyan-300/50 bg-[#061426]/90 px-3 py-1.5 text-[12px] font-medium text-cyan-50 shadow-[0_0_16px_rgba(34,211,238,0.25)] outline-none backdrop-blur-sm hover:border-cyan-200 focus-visible:ring-2 focus-visible:ring-cyan-300 sm:flex ${placement?.side === 'left' ? 'left-4' : 'right-4'}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2 }}
          >
            <Moon size={13} className="text-cyan-300" aria-hidden />
            <span>{name} is away</span>
            {awayUntil !== null && (() => {
              const m = Math.max(1, Math.ceil((awayUntil - Date.now()) / 60000));
              return <span className="font-mono text-[11px] text-cyan-200/80">{m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`}</span>;
            })()}
            <span className="text-cyan-300/70">· bring back</span>
          </motion.button>
        )}
      </AnimatePresence>
      <motion.div
        ref={moverRef}
        role="complementary"
        aria-label={`${name}, Apex OS mascot`}
        aria-keyshortcuts={[summonKey?.label, jumpWheel ? (jumpWheel.shortcut === undefined ? DEFAULT_WHEEL_KEY.label : jumpWheel.shortcut?.label) : undefined].filter(Boolean).join(' ') || undefined}
        className="group fixed left-0 top-0 z-40 hidden cursor-grab touch-none select-none sm:block active:cursor-grabbing"
        style={{ x, y, visibility: awayShown ? 'hidden' : undefined, pointerEvents: awayShown ? 'none' : undefined }}
        onPointerDown={handlePointerDown}
        onContextMenu={(e) => { if (jetpackEnabled) e.preventDefault(); }}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={placement ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.9 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
      >
        {minimized ? (
          <motion.div className="relative" style={{ rotate: swing, transformOrigin: '50% 10%' }}>
            <button
              type="button"
              onClick={() => { if (!draggedRef.current && placement) update({ ...placement, minimized: false }); }}
              aria-label={`Show ${name}`}
              title={`Show ${name}`}
              className="relative block overflow-hidden rounded-full border-2 border-blue-500 bg-[#0B1220] shadow-[0_6px_18px_rgba(11,18,32,0.35)] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
              style={{ width: AVATAR_SIZE, height: AVATAR_SIZE }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- tiny static asset; next/image adds nothing here */}
              <img src={src} alt="" draggable={false} className="pointer-events-none absolute max-w-none" style={avatarCrop} />
            </button>
            {notice && (
              <motion.span
                aria-hidden
                className="pointer-events-none absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full bg-cyan-400 ring-2 ring-white"
                animate={{ scale: [1, 1.25, 1] }}
                transition={{ duration: 1.4, repeat: Infinity }}
              />
            )}
            {notice && <span className="sr-only">{name} has something for you: {notice.title}</span>}
          </motion.div>
        ) : (
          <div className="relative" style={{ width: boxWidth, height }}>
            {/* Ignition readout while the jetpack engine spins up. */}
            <AnimatePresence>
              {engine === 'starting' && (
                <motion.div
                  key="ignition"
                  role="status"
                  aria-label="Jetpack ignition"
                  className={`pointer-events-none absolute left-1/2 z-10 w-32 rounded-md border border-cyan-400/40 bg-[#070d19]/95 px-2 py-1.5 shadow-[0_0_14px_rgba(34,211,238,0.25)] ${engineBelow ? 'top-full mt-2' : 'bottom-full mb-2'}`}
                  style={{ x: '-50%' }}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.12, ease: 'easeOut' }}
                >
                  <div className="flex items-center justify-between font-mono text-[9.5px] font-semibold uppercase tracking-[0.2em] text-cyan-200">
                    <span className="flex items-center gap-1">
                      <Flame size={10} className="text-cyan-300" aria-hidden />
                      Ignition
                    </span>
                    <motion.span>{ignitionText}</motion.span>
                  </div>
                  <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-cyan-950">
                    <motion.div
                      className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.9)]"
                      style={{ width: ignitionWidth }}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Confetti from the raised fist when something good happens. */}
            {confetti && (
              <div key={confetti.id} aria-hidden className="pointer-events-none absolute inset-0 z-30">
                {confetti.pieces.map((c, i) => (
                  <motion.span
                    key={i}
                    className="absolute block"
                    style={{
                      left: `${cheerFist.left * 100}%`,
                      top: `${cheerFist.top * 100}%`,
                      width: c.size,
                      height: c.round ? c.size : c.size * 0.45,
                      borderRadius: c.round ? '50%' : 1,
                      background: c.colour,
                      boxShadow: '0 0 4px rgba(59,130,246,0.6)',
                    }}
                    initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
                    animate={{
                      x: [0, c.dx * 0.7, c.dx],
                      y: [0, c.dy * 0.8, c.dy + 90], // up and out, then falls
                      rotate: c.rot,
                      opacity: [1, 1, 0],
                    }}
                    transition={{ duration: CONFETTI_MS / 1000, delay: c.delay, ease: 'easeOut', times: [0, 0.45, 1] }}
                  />
                ))}
              </div>
            )}

            {/* Holographic tip card, projected from the tablet he holds up. */}
            <AnimatePresence>
              {holoTip && solve && (() => {
                const cardLeft = placement?.side === 'left' ? 0 : boxWidth - HOLO_WIDTH;
                const tx = solve.tablet.left * boxWidth - cardLeft;
                const ty = solve.tablet.top * height;
                // light cone from the tablet to the card's near edge
                const coneTop = holoBelow ? ty : -8;
                const coneH = holoBelow ? height + 8 - ty : ty + 8;
                const apexY = holoBelow ? 0 : coneH;
                const edgeY = holoBelow ? coneH : 0;
                return (
                  <motion.div key="holo" className="pointer-events-none absolute inset-0 z-20" exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
                    <motion.svg
                      aria-hidden
                      className="absolute overflow-visible"
                      style={{ left: cardLeft, top: coneTop }}
                      width={HOLO_WIDTH}
                      height={coneH}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: [0, 0.9, 0.55, 0.8] }}
                      transition={{ duration: 0.45 }}
                    >
                      <defs>
                        <linearGradient id="apex-holo-cone" x1="0" y1={holoBelow ? 0 : 1} x2="0" y2={holoBelow ? 1 : 0}>
                          <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.55" />
                          <stop offset="100%" stopColor="#67e8f9" stopOpacity="0.05" />
                        </linearGradient>
                      </defs>
                      <polygon points={`${tx},${apexY} 10,${edgeY} ${HOLO_WIDTH - 10},${edgeY}`} fill="url(#apex-holo-cone)" />
                    </motion.svg>
                    <motion.div
                      role="status"
                      className={`absolute overflow-hidden rounded-lg border border-cyan-300/60 bg-[#061426]/90 px-3 py-2 text-cyan-50 shadow-[0_0_22px_rgba(34,211,238,0.35)] backdrop-blur-sm ${holoBelow ? 'top-full mt-2' : 'bottom-full mb-2'}`}
                      style={{ left: cardLeft, width: HOLO_WIDTH, transformOrigin: holoBelow ? '50% 0%' : '50% 100%' }}
                      initial={{ opacity: 0, scaleY: 0.15, scaleX: 0.6 }}
                      animate={{ opacity: [0, 1, 0.7, 1], scaleY: 1, scaleX: 1 }}
                      transition={{ duration: 0.4, ease: 'easeOut' }}
                    >
                      {/* scan lines */}
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-0 opacity-30"
                        style={{ background: 'repeating-linear-gradient(to bottom, rgba(103,232,249,0.18) 0px, rgba(103,232,249,0.18) 1px, transparent 1px, transparent 3px)' }}
                      />
                      <div className="relative flex items-center gap-1.5 font-mono text-[9px] font-semibold uppercase tracking-[0.22em] text-cyan-300">
                        <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm border border-cyan-300/70 text-[8px] leading-none">A</span>
                        Apex tip
                      </div>
                      <div className="relative mt-1 text-[12.5px] leading-snug">{holoTip}</div>
                    </motion.div>
                  </motion.div>
                );
              })()}
            </AnimatePresence>

            {/* Notice card (reminder or tip), held up beside him. */}
            <AnimatePresence>
              {noticeShown && notice && (
                <motion.div
                  key={notice.key}
                  role="status"
                  aria-live="polite"
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute z-20 w-64 overflow-hidden rounded-xl border border-cyan-300/60 bg-[#061426]/95 p-3 text-cyan-50 shadow-[0_0_22px_rgba(34,211,238,0.3)] backdrop-blur-sm ${bubbleBelow ? 'top-full mt-2' : 'bottom-full mb-2'} ${placement?.side === 'left' ? 'left-0' : 'right-0'}`}
                  style={{ transformOrigin: bubbleBelow ? '50% 0%' : '50% 100%' }}
                  initial={{ opacity: 0, scaleY: 0.2, scaleX: 0.7 }}
                  animate={{ opacity: 1, scaleY: 1, scaleX: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.28, ease: 'easeOut' }}
                >
                  <span aria-hidden className="pointer-events-none absolute inset-0 opacity-25" style={{ background: 'repeating-linear-gradient(to bottom, rgba(103,232,249,0.16) 0px, rgba(103,232,249,0.16) 1px, transparent 1px, transparent 3px)' }} />
                  <div className="relative font-mono text-[9px] font-semibold uppercase tracking-[0.22em] text-cyan-300">{notice.kicker}</div>
                  <div className="relative mt-1.5 flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-cyan-300/40 bg-cyan-300/10 text-cyan-200 [&_svg]:h-[18px] [&_svg]:w-[18px]">{notice.icon}</span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold leading-tight text-white">{notice.title}</div>
                      <div className="mt-0.5 text-[12px] leading-snug text-cyan-50/90">{notice.message}</div>
                    </div>
                  </div>
                  {notice.progress && (
                    <div className="relative mt-2.5">
                      <div className="h-1.5 overflow-hidden rounded-full bg-cyan-300/15">
                        <div className="h-full rounded-full bg-cyan-300" style={{ width: `${Math.min(100, (notice.progress.value / Math.max(1, notice.progress.max)) * 100)}%` }} />
                      </div>
                      <div className="mt-1 text-[10.5px] text-cyan-200/80">{notice.progress.label}</div>
                    </div>
                  )}
                  <div className="relative mt-2.5 flex flex-wrap gap-1.5">
                    {notice.actions.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => notice.onAction(a.id)}
                        className={`rounded-md px-2.5 py-1 text-[11.5px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-white ${a.primary ? 'bg-cyan-300 text-[#06223f] hover:bg-cyan-200' : 'border border-cyan-300/40 text-cyan-100 hover:border-cyan-200'}`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Speech bubble, on the side facing the middle of the screen. */}
            <AnimatePresence>
              {bubble && (
                <motion.div
                  key={bubble}
                  role="status"
                  initial={{ opacity: 0, y: 6, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className={`pointer-events-none absolute ${bubbleBelow ? 'top-full mt-2' : 'bottom-full mb-1'} w-56 rounded-xl border border-blue-500/50 bg-[#0B1220] px-3 py-2 text-[12.5px] leading-snug text-blue-50 shadow-[0_10px_24px_rgba(11,18,32,0.35)] ${placement?.side === 'left' ? 'left-0' : 'right-0'}`}
                >
                  {bubble}
                  <span
                    aria-hidden
                    className={`absolute h-2.5 w-2.5 rotate-45 border-blue-500/50 ${bubbleBelow ? '-top-[5px] border-l border-t' : '-bottom-[5px] border-b border-r'} bg-[#0B1220] ${placement?.side === 'left' ? 'left-8' : 'right-8'}`}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Stage: Axel himself. It slides into / out of a portal, clipped at the box edge. */}
            <div className={`absolute inset-0 ${stageClip ? 'overflow-hidden' : ''}`} style={{ opacity: stageHidden ? 0 : 1 }}>
            <motion.div className="absolute inset-0" style={{ y: stageY }}>
            <motion.div className="absolute inset-0" style={{ rotate: lean, transformOrigin: '50% 100%' }}>
            <motion.div className="absolute inset-0" style={{ rotate: tilt, scaleX: squashX, scaleY: squashY, transformOrigin: FLY_HIPS }}>
              <motion.div className="absolute inset-0" style={{ rotate: swing, transformOrigin: '50% 8%' }}>
                {/* Idea: a glowing lightbulb pops above the raised finger. */}
                <AnimatePresence>
                  {bulbOn && bulbAt && (
                    <motion.svg
                      key="bulb"
                      aria-hidden
                      viewBox="0 0 24 30"
                      width={20}
                      height={25}
                      className="pointer-events-none absolute z-10"
                      style={{
                        left: `${bulbAt.left * 100}%`,
                        top: `${bulbAt.top * 100}%`,
                        x: '-50%',
                        y: '-108%',
                        filter: 'drop-shadow(0 0 5px rgba(96,165,250,0.95))',
                      }}
                      initial={{ opacity: 0, scale: 0.3 }}
                      animate={{ opacity: 1, scale: [0.3, 1.2, 1] }}
                      exit={{ opacity: 0, scale: 0.6 }}
                      transition={{ duration: 0.3, ease: 'easeOut' }}
                    >
                      <g stroke="#bfe9ff" strokeWidth="1.6" strokeLinecap="round">
                        <line x1="12" y1="0.8" x2="12" y2="3" />
                        <line x1="3.2" y1="4.2" x2="4.8" y2="5.8" />
                        <line x1="20.8" y1="4.2" x2="19.2" y2="5.8" />
                        <line x1="0.8" y1="12" x2="3" y2="12" />
                        <line x1="23.2" y1="12" x2="21" y2="12" />
                      </g>
                      <path d="M12 5.5a6.5 6.5 0 0 0-3.8 11.8c.7.5 1.1 1.3 1.1 2.1v.6h5.4v-.6c0-.8.4-1.6 1.1-2.1A6.5 6.5 0 0 0 12 5.5Z" fill="#eaf6ff" stroke="#3b82f6" strokeWidth="1.2" />
                      <path d="M10 22.3h4M10.4 24.6h3.2" stroke="#3b82f6" strokeWidth="1.4" strokeLinecap="round" />
                    </motion.svg>
                  )}
                </AnimatePresence>

                {/* Jetpack: two thrusters behind the back, blue flames below. */}
                <AnimatePresence>
                  {!flightPoses && (flying || engine !== 'off') && jetpack.left.map((left, i) => (
                    <motion.div
                      key={left}
                      aria-hidden
                      className="pointer-events-none absolute"
                      style={{ left: `${left * 100}%`, top: `${jetpack.top * 100}%`, width: 11, marginLeft: -5.5 }}
                      initial={{ opacity: 0, scale: 0.6 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.6 }}
                      transition={{ duration: 0.2 }}
                    >
                      <div className="h-[34px] w-[11px] rounded-full border border-blue-500 bg-[#0B1220] shadow-[0_0_6px_rgba(59,130,246,0.7)]">
                        <div className="mx-auto mt-[6px] h-[3px] w-[7px] rounded-full bg-blue-400" />
                      </div>
                      <motion.div style={{ scaleY: thrust, transformOrigin: '50% 0%' }}>
                      <motion.div
                        ref={(node) => { flameRefs.current[i] = node; }}
                        className="mx-auto -mt-[2px] h-[26px] w-[9px]"
                        style={{
                          transformOrigin: '50% 0%',
                          borderRadius: '50% 50% 50% 50% / 30% 30% 70% 70%',
                          background: 'linear-gradient(to bottom, #ffffff 0%, #bfe9ff 22%, #3b82f6 62%, rgba(59,130,246,0) 100%)',
                          filter: 'drop-shadow(0 0 4px rgba(96,165,250,0.9))',
                        }}
                        animate={engine === 'starting'
                          // sputtering while the engine starts
                          ? { scaleY: [0.25, 0.6, 0.2, 0.5, 0.25], opacity: [0.5, 1, 0.35, 0.9, 0.5] }
                          : { scaleY: [1, 1.3, 0.9, 1.2, 1], scaleX: [1, 0.85, 1.05, 0.9, 1], opacity: 1 }}
                        transition={{ duration: 0.24, repeat: Infinity, ease: 'linear' }}
                      />
                      </motion.div>
                    </motion.div>
                  ))}
                </AnimatePresence>

                {/* Drawn flight frames (flames are in the drawings); trails start at the flame ends. */}
                {flightPoses && (pose || flying || engine !== 'off') && (() => {
                  const c = flightPoses.canvas;
                  const tips = pose ? flightPoses.families[pose.fam].tips[pose.a] ?? [] : [];
                  return (
                    <div aria-hidden className="pointer-events-none absolute inset-0">
                      {tips.map(([l, t], i) => (
                        <div
                          key={`${pose?.fam}-${pose?.a}-${i}`}
                          ref={(node) => { flameRefs.current[i] = node; }}
                          className="absolute h-px w-px"
                          style={{ left: `${l}%`, top: `${t}%` }}
                        >
                          <span data-tip className="absolute inset-0" />
                        </div>
                      ))}
                      <div className="absolute inset-0 drop-shadow-[0_10px_14px_rgba(11,18,32,0.28)]">
                        {(Object.keys(flightPoses.families) as FlightFamily[]).flatMap((fam) => flightPoses.families[fam].frames.map((src, a) => (
                          // eslint-disable-next-line @next/next/no-img-element -- small static frames swapped while flying
                          <img
                            key={`${fam}-${a}`}
                            src={src}
                            alt=""
                            draggable={false}
                            className="absolute max-w-none select-none"
                            style={{
                              left: `${c.left}%`, top: `${c.top}%`, width: `${c.width}%`, height: `${c.height}%`,
                              opacity: pose?.fam === fam && pose.a === a ? 1 : 0,
                              transition: 'opacity 110ms ease-out',
                            }}
                          />
                        )))}
                      </div>
                    </div>
                  );
                })()}

                <button
                  type="button"
                  onClick={handleClick}
                  onPointerEnter={handleHover}
                  aria-label={`Say hi to ${name}`}
                  className="relative block h-full w-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  {animated && Animation && (
                    <Animation
                      src={animationSrc as string}
                      command={command}
                      autonomous={idleMoves}
                      firstAction={greetNow ? 'wave' : 'idle'}
                      onReady={handleReady}
                      onActionChange={handleActionChange}
                      className="pointer-events-none absolute inset-0 drop-shadow-[0_10px_14px_rgba(11,18,32,0.28)]"
                      style={{
                        opacity: animationReady && !pose ? 1 : 0,
                        transform: runFacing === 'right' ? 'scaleX(-1)' : undefined,
                      }}
                    />
                  )}
                  {showStill && (
                    // eslint-disable-next-line @next/next/no-img-element -- tiny static asset; next/image adds nothing here
                    <img
                      src={src}
                      alt={alt}
                      draggable={false}
                      className="pointer-events-none absolute bottom-0 left-1/2 w-auto max-w-none -translate-x-1/2 drop-shadow-[0_10px_14px_rgba(11,18,32,0.28)]"
                      style={{ height: `${stillHeight * 100}%` }}
                    />
                  )}
                  {!showStill && <span className="sr-only">{alt}</span>}
                </button>
              </motion.div>
            </motion.div>
            </motion.div>
            </motion.div>
            </div>

            {!flying && !wheelBusy() && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => { if (placement) { setBubble(null); update({ ...placement, minimized: true }); } }}
                aria-label={`Minimise ${name}`}
                title={`Minimise ${name}`}
                className="absolute -right-1 top-6 flex h-6 w-6 items-center justify-center rounded-full border border-blue-500/60 bg-[#0B1220] text-blue-200 opacity-0 shadow transition-opacity focus:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-blue-400 group-hover:opacity-100"
              >
                <Minus size={14} aria-hidden />
              </button>
            )}
          </div>
        )}
      </motion.div>
    </>
  );
}
