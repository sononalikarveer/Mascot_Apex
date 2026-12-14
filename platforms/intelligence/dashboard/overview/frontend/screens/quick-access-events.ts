// Opening a Quick access pop-up from anywhere (the side panel, Axel's wheel,
// a shortcut): one window event, handled by QuickAccessHost in the app layout.

export type QuickPopup = 'tickets' | 'notes' | 'todo' | 'links' | 'work' | 'leave' | 'dump' | 'reminders' | 'customise';

export interface QuickAccessRequest {
  popup: QuickPopup;
  /** Default tickets: open straight on this one's pre-filled form. */
  ticketId?: string;
  /** Default tickets: text from the brain dump for the description, and its line (taken off once raised). */
  carry?: string;
  dumpId?: string;
  /** Notes: open this note, or 'new' for a new one. */
  noteId?: string;
  /** Apply leave: start on a full or a half day. */
  leaveMode?: 'full' | 'half';
}

export const QUICK_ACCESS_EVENT = 'apex:quick-access-open';

export function openQuickAccess(popup: QuickPopup, options: Omit<QuickAccessRequest, 'popup'> = {}) {
  window.dispatchEvent(new CustomEvent<QuickAccessRequest>(QUICK_ACCESS_EVENT, { detail: { popup, ...options } }));
}
