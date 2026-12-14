// The mascot's "pilot": decides HOW he flies to where the cursor points.
//
// Plain, purposeful jetpack flight. He reacts a moment late (he does not chase
// the cursor with a fixed gap), follows where the cursor is heading rather than
// every wiggle, and flies there on a smooth, gentle arc that starts along the
// way he is already moving. Near the cursor he holds a hover with a small drift.
//
// It only plans: each step it returns a point to steer at and a speed. The
// jetpack physics in floating-mascot.tsx does the actual flying, with momentum.
// No React here, so it can be run and tested on its own.

export type Vec = [number, number];

export interface PilotInput {
  pos: Vec;
  vel: Vec;
  /** Where he has been asked to go (the cursor, or a landing spot). */
  target: Vec;
  /** follow: keep flying around the target; arrive: settle exactly on it. */
  mode: 'follow' | 'arrive';
  now: number; // ms
  dt: number; // s
  bounds: { maxX: number; maxY: number };
  maxSpeed: number; // px/s
}

export interface PilotOutput {
  /** The point to steer at. */
  aim: Vec;
  /** The speed he wants right now, px/s. */
  speed: number;
  /** Last stretch to the target: brake into it. */
  final: boolean;
}

interface Plan {
  pts: Vec[];
  len: number[]; // cumulative length at each point
  goal: Vec;
}

export interface Pilot {
  plan: Plan | null;
  s: number; // distance travelled along the plan
  pending: { at: number } | null;
  stillSince: number;
  lastTarget: Vec | null;
  /** The cursor, smoothed: he follows where it is heading, not every wiggle. */
  smooth: Vec | null;
  rand: () => number;
}

const REPLAN_PX = 80; // the cursor must move this far before he changes course
const LEAD_PX = 70; // how far ahead of him the steering point runs
const CRUISE = 0.8; // share of top speed he normally flies at
const BRAKE = 1500; // px/s²: he slows in time to stop where he is going
const SAMPLES = 40;

export function createPilot(rand: () => number = Math.random): Pilot {
  return { plan: null, s: 0, pending: null, stillSince: 0, lastTarget: null, smooth: null, rand };
}

const dist = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A smooth arc from where he is to the goal, starting along his current motion. */
function makePlan(pilot: Pilot, inp: PilotInput, goal: Vec): Plan {
  const pos = inp.pos, vel = inp.vel;
  const dx = goal[0] - pos[0], dy = goal[1] - pos[1];
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d;
  const speed = Math.hypot(vel[0], vel[1]);
  // a slight bow on longer trips: keep turning the way he already is, else a random side
  const cross = vel[0] * dy - vel[1] * dx;
  const side = speed > 200 && Math.abs(cross) > speed * d * 0.15 ? Math.sign(cross) : pilot.rand() < 0.5 ? -1 : 1;
  const bow = d < 160 ? 0 : d * (0.06 + pilot.rand() * 0.08) * side;
  const lead = Math.min(d * 0.3, speed * 0.2);
  const c1: Vec = speed > 1 ? [pos[0] + (vel[0] / speed) * lead, pos[1] + (vel[1] / speed) * lead] : [pos[0] + ux * d * 0.3, pos[1] + uy * d * 0.3];
  const c2: Vec = [goal[0] - ux * d * 0.3 - uy * bow, goal[1] - uy * d * 0.3 + ux * bow];
  const pts: Vec[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i / SAMPLES, m = 1 - t;
    pts.push([
      clampN(m * m * m * pos[0] + 3 * m * m * t * c1[0] + 3 * m * t * t * c2[0] + t * t * t * goal[0], 0, inp.bounds.maxX),
      clampN(m * m * m * pos[1] + 3 * m * m * t * c1[1] + 3 * m * t * t * c2[1] + t * t * t * goal[1], 0, inp.bounds.maxY),
    ]);
  }
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + dist(pts[i - 1], pts[i]));
  return { pts, len, goal };
}

/** Point at a distance s along the plan. */
function sample(plan: Plan, s: number): Vec {
  const { pts, len } = plan;
  if (s <= 0) return pts[0];
  if (s >= len[len.length - 1]) return pts[pts.length - 1];
  let lo = 0, hi = len.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (len[mid] <= s) lo = mid; else hi = mid; }
  const k = (s - len[lo]) / Math.max(1e-6, len[hi] - len[lo]);
  return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * k, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * k];
}

export function stepPilot(pilot: Pilot, inp: PilotInput): PilotOutput {
  // Is the cursor still? (for the hover drift)
  if (!pilot.lastTarget || dist(pilot.lastTarget, inp.target) > 2) pilot.stillSince = inp.now;
  pilot.lastTarget = inp.target;
  // follow: react to where the cursor is heading, not to every wiggle
  if (!pilot.smooth || inp.mode === 'arrive') pilot.smooth = [inp.target[0], inp.target[1]];
  else {
    const k = Math.min(1, inp.dt / 0.5);
    pilot.smooth = [pilot.smooth[0] + (inp.target[0] - pilot.smooth[0]) * k, pilot.smooth[1] + (inp.target[1] - pilot.smooth[1]) * k];
  }
  const target = pilot.smooth;

  // A big move of the cursor makes him change course, a moment later.
  if (!pilot.plan) {
    pilot.plan = makePlan(pilot, inp, target);
    pilot.s = 0;
  } else if (dist(target, pilot.plan.goal) > REPLAN_PX) {
    if (!pilot.pending) pilot.pending = { at: inp.now + (inp.mode === 'arrive' ? 60 : 120 + pilot.rand() * 100) };
    if (inp.now >= pilot.pending.at) {
      pilot.plan = makePlan(pilot, inp, target);
      pilot.s = 0;
      pilot.pending = null;
    }
  } else {
    pilot.pending = null;
  }
  const plan = pilot.plan;
  const total = plan.len[plan.len.length - 1];

  // Small cursor moves: bend the end of the route toward it (more near the end).
  const shift: Vec = [target[0] - plan.goal[0], target[1] - plan.goal[1]];
  const shifted = (p: Vec, s: number): Vec => {
    if (pilot.pending || total <= 0) return p;
    const w = (s / total) ** 2;
    return [p[0] + shift[0] * w, p[1] + shift[1] * w];
  };

  // Move the steering point along the route; it waits if he falls behind.
  const want = inp.maxSpeed * CRUISE;
  const ahead = dist(inp.pos, shifted(sample(plan, pilot.s), pilot.s));
  const wait = clampN((LEAD_PX * 1.8 - ahead) / (LEAD_PX * 0.8), 0, 1);
  pilot.s = Math.min(total, pilot.s + want * inp.dt * wait);

  const atEnd = pilot.s >= total - 0.5;
  let aim = shifted(sample(plan, pilot.s), pilot.s);
  // keep pace with the steering point, but never too fast to stop at the goal
  const toAim = dist(inp.pos, aim);
  let speed = Math.min(want * clampN(toAim / 60, 0.5, 1.15), Math.sqrt(2 * BRAKE * (total - pilot.s + toAim)));
  if (atEnd) {
    aim = target;
    speed = Math.min(want, Math.sqrt(2 * BRAKE * dist(inp.pos, aim)));
    if (inp.mode === 'follow' && inp.now - pilot.stillSince > 400) {
      // holding a hover by the cursor: a small, slow drift, never frozen
      const t = inp.now / 1000;
      aim = [target[0] + Math.sin(t * 0.7) * 10, target[1] + Math.sin(t * 1.1 + 1) * 6];
      speed = 90;
    }
  }
  return { aim, speed, final: atEnd };
}
