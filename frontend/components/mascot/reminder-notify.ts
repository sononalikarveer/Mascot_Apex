'use client';

// The usual notification for a reminder: a desktop (system) notification when
// the browser allows it. With Axel on, he shows the card first and this comes
// a moment after; with Axel off, this is the reminder (plus a small in-app
// message when desktop notifications are not allowed and Apex is in front).

import toast from 'react-hot-toast';

/** Seconds between Axel's card and the desktop notification. */
export const NOTIFY_AFTER_CARD_MS = 3_000;

export type NotifyPermission = 'unsupported' | 'default' | 'granted' | 'denied';
export function notifyPermission(): NotifyPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission as NotifyPermission;
}

/**
 * Show a reminder as a desktop notification. `tag` keeps one notification per
 * reminder even when several Apex tabs are open. `fallback`: when desktop
 * notifications are not allowed, show an in-app message instead (only if the
 * Apex tab is the one in front).
 */
export function notifyReminder(title: string, body: string, tag: string, fallback: boolean) {
  if (notifyPermission() === 'granted') {
    try {
      const n = new Notification(title, { body, tag, icon: '/mascots/axel-idle.webp', silent: false });
      n.onclick = () => { window.focus(); n.close(); };
      return;
    } catch { /* fall through */ }
  }
  if (fallback && document.visibilityState === 'visible') toast(`⏰ ${title}${body && body !== title ? ` — ${body}` : ''}`, { duration: 12_000 });
}

/** Ask for desktop notifications (must be called from a click). */
export async function askNotifyPermission(): Promise<NotifyPermission> {
  if (notifyPermission() === 'unsupported') return 'unsupported';
  try { return (await Notification.requestPermission()) as NotifyPermission; } catch { return notifyPermission(); }
}
