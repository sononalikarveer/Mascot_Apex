'use client';

// Parts of the Quick access panel the app supplies itself (they live with
// Axel): e.g. the reminders board, shared with Axel's own reminders.
// The app layout provides them; the panel falls back to its own if not.

import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

export interface QuickAccessSlots {
  /** The reminders board (one-time and repeating, the same as in Settings → Mascot). */
  reminders?: (userId: string) => ReactNode;
}

const SlotsContext = createContext<QuickAccessSlots>({});
export const QuickAccessSlotsProvider = SlotsContext.Provider;
export const useQuickAccessSlots = () => useContext(SlotsContext);
