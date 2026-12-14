// Intelligence Dashboard — overview frontend surface.
//
// Only the route-level screen is published. The eight widgets below it are
// component-internal and deliberately not re-exported.

export { default as DashboardScreen } from './screens/DashboardScreen';
export { PersonalHighlightsTopbar } from './screens/PersonalHighlightsSection';
// Quick access pop-ups (default tickets, notes, priorities, links): the host goes
// in the app layout once; openQuickAccess() opens one from anywhere.
export { QuickAccessHost } from './screens/QuickAccessHost';
export type { QuickPopupContext } from './screens/QuickAccessHost';
export { QuickAccessSlotsProvider } from './screens/quick-access-slots';
export type { QuickAccessSlots } from './screens/quick-access-slots';
export { openQuickAccess, QUICK_ACCESS_EVENT } from './screens/quick-access-events';
export type { QuickPopup, QuickAccessRequest } from './screens/quick-access-events';
// one-time reminders (Axel holds the card up when one is due) and the brain dump
export { useTimedReminders, addTimed, removeTimed, snoozeTimed, markTimedMissed, TIMED_LIMIT, useBrainDump } from './screens/quick-access-stores';
export type { TimedReminder } from './screens/quick-access-stores';
export type { RepeatingReminders } from './screens/RemindersQuick';
export type { WorkClockDnd } from './screens/WorkClockQuick';
export { DEFAULT_TEAM_PREFERENCES, readTeamPreferences } from '../team-preferences';
export type { TeamPreferences } from '../team-preferences';
