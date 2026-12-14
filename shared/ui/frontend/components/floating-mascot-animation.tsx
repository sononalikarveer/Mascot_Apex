'use client';

// The animated body of FloatingMascot. Loaded only in the browser (the Lottie
// engine touches `document` as soon as it is imported), so FloatingMascot
// imports this file lazily. Not part of the public shared/ui surface.
//
// Contract with the animation file: it must carry these markers, each starting
// and ending on the rest pose so any one can follow any other.
//   idle    seamless loop (breathing, looking around)
//   wave    a hello
//   jump    a happy hop
//   resist  loop: holding his ground while someone tries to drag him
//   dangle  loop: being carried, legs kicking
//   fly     loop: jetpack flight
//   land    squash on touching down
//   think   a little routine: checks watch, fixes headphones, thinks
//   idea    thinks, then gets an idea (finger up)
//   run     loop: running, facing left (the parent mirrors it to run right)
//   jet     loop: jetpack pilot, hands in pockets, feet hanging
//   solve   problem-solving story: observe, think, idea, propose, present a hologram tablet, confirm
//   cheer   fist pump for a real win
//   ack     short confident nod for a done task
//   wheelOpen / catch / portalOut / portalIn   hologram cube throw, catch, dive into a portal, drop out of one
// Any Lottie with these markers can be dropped in, e.g. one made by a designer.

import { useEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { LottieSvg, type LottieHandle } from 'lottie-react';

export type MascotAction = 'idle' | 'wave' | 'jump' | 'resist' | 'dangle' | 'fly' | 'land' | 'think' | 'idea' | 'run' | 'jet' | 'solve' | 'cheer' | 'ack'
  | 'wheelOpen' | 'catch' | 'portalOut' | 'portalIn';

/** Moves that repeat until another move is asked for. */
const LOOPING: ReadonlySet<MascotAction> = new Set(['resist', 'dangle', 'fly', 'run', 'jet']);

export interface MascotCommand {
  action: MascotAction;
  /** Changes on every request, so the same action can be asked for twice. */
  id: number;
}

export interface MascotAnimationProps {
  src: string;
  command: MascotCommand | null;
  /** Wave now and then on its own while idle. */
  autonomous: boolean;
  /** First thing to play once loaded. */
  firstAction: MascotAction;
  onReady: () => void;
  /** Reports what is playing, so the parent can avoid interrupting a move. */
  onActionChange?: (action: MascotAction) => void;
  className?: string;
  style?: CSSProperties;
}

// Per idle loop (~4 s) there is this chance he does something on his own
// (about every 30 s): wave or run through his thinking routine.
const AUTONOMOUS_CHANCE = 0.14;
const AUTONOMOUS_MOVES: MascotAction[] = ['wave', 'think'];

export default function MascotAnimation({
  src, command, autonomous, firstAction, onReady, onActionChange, className, style,
}: MascotAnimationProps) {
  const lottieRef = useRef<LottieHandle>(null);
  const current = useRef<MascotAction>('idle');

  // Latest props for the stable subscription handlers below.
  const latest = useRef({ autonomous, firstAction, onReady, onActionChange });
  useEffect(() => {
    latest.current = { autonomous, firstAction, onReady, onActionChange };
  }, [autonomous, firstAction, onReady, onActionChange]);

  const play = useRef((action: MascotAction) => {
    current.current = action;
    latest.current.onActionChange?.(action);
    lottieRef.current?.playSegments({ marker: action });
  }).current;

  useEffect(() => {
    if (command) play(command.action);
  }, [command, play]);

  const subscriptions = useMemo(() => ({
    ready: () => {
      latest.current.onReady();
      play(latest.current.firstAction);
    },
    complete: () => {
      if (LOOPING.has(current.current)) {
        play(current.current);
        return;
      }
      if (current.current === 'idle' && latest.current.autonomous && Math.random() < AUTONOMOUS_CHANCE) {
        play(AUTONOMOUS_MOVES[Math.floor(Math.random() * AUTONOMOUS_MOVES.length)]);
        return;
      }
      play('idle');
    },
  }), [play]);

  return (
    <LottieSvg
      src={src}
      autoplay={false}
      loop={false}
      lottieRef={lottieRef}
      subscriptions={subscriptions}
      className={className}
      style={style}
      aria-hidden
    />
  );
}
