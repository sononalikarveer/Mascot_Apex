// Tell the mascot that something worth reacting to just happened.
// Screens call signalMascot() after a successful action; the FloatingMascot
// (if it is on screen) reacts. Nothing happens when there is no mascot, so
// calling it is always safe. No domain knowledge here: just a kind and a line.

export type MascotSignalKind =
  /** A real win, e.g. a ticket approved: fist pump and confetti. */
  | 'celebrate'
  /** A step done, e.g. a ticket created or a request submitted: a confident nod. */
  | 'ack';

export interface MascotSignal {
  kind: MascotSignalKind;
  /** What the mascot says, e.g. "Ticket approved. Great work!" */
  text?: string;
}

export const MASCOT_SIGNAL_EVENT = 'apex:mascot-signal';

export function signalMascot(signal: MascotSignal): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<MascotSignal>(MASCOT_SIGNAL_EVENT, { detail: signal }));
}

// Ask the mascot to do something (keyboard shortcuts the person set up).
// Like signalMascot: nothing happens when there is no mascot.

export type MascotRequest =
  /** Call him over to the cursor, or send him home. */
  | { action: 'summon' }
  /** Open or close his quick-access wheel. */
  | { action: 'wheel' }
  /** Minimise him to the round avatar, or open him again. */
  | { action: 'toggle-hide' }
  /** Run one of the wheel's outer slots (0-7), without opening the wheel. */
  | { action: 'slot'; index: number };

export const MASCOT_REQUEST_EVENT = 'apex:mascot-request';

export function requestMascot(request: MascotRequest): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<MascotRequest>(MASCOT_REQUEST_EVENT, { detail: request }));
}
