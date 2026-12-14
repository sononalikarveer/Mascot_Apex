// Everything Axel may tell you on his own: tips about the page you are on,
// Apex tips, features of his you have not tried, and warnings about your work.
// Each has a stable id (seen tips are never shown again) and a category (a
// whole category can be turned off with "No more like this").

export type TipCategory = 'pages' | 'apex' | 'axel' | 'warnings';

export const TIP_CATEGORIES: { id: TipCategory; label: string; desc: string }[] = [
  { id: 'pages', label: 'Tips about the page you are on', desc: 'How to get more out of tickets, Kanban, attendance, leave…' },
  { id: 'apex', label: 'Apex tips', desc: 'Handy keys and features, like Alt+K and Ctrl+K.' },
  { id: 'axel', label: 'Axel’s own features', desc: 'Only the ones you have not tried yet: his wheel, jetpack, Do not disturb…' },
  { id: 'warnings', label: 'Work warnings', desc: 'Workday not started, approvals waiting for you. At most once a day each.' },
];

/** What the tips can look at to decide if they fit right now. */
export interface TipContext {
  path: string;
  workdayStatus: string | null; // null: not started today
  used: Set<string>; // Axel / Apex features already used
  hasOwnShortcuts: boolean;
  remindersChanged: boolean;
  jetpackOn: boolean;
  isLead: boolean;
  leaveApprovals: number;
  ticketApprovals: number;
}

export interface AxelTip {
  id: string;
  category: TipCategory;
  title: string;
  text: string;
  /** Only on these pages (path prefixes). */
  pages?: string[];
  /** Only when this is true. */
  when?: (c: TipContext) => boolean;
  /** "Show me": the thing on the page to point at. */
  showMe?: () => Element | null;
  /** A button that opens a page instead (warnings). */
  open?: { label: string; href: string };
}

const byText = (selector: string, text: string) => () =>
  [...document.querySelectorAll(selector)].find((el) => el.textContent?.trim().startsWith(text)) ?? null;
const axel = () => document.querySelector('[role="complementary"][aria-label$="Apex OS mascot"]');
const settingsLink = () => document.querySelector('aside a[href="/settings"], nav a[href="/settings"]');

export const AXEL_TIPS: AxelTip[] = [
  // ── the page you are on ──
  { id: 'dash-break', category: 'pages', pages: ['/dashboard'], title: 'Taking a break?', text: 'Use Break so your time is tracked properly. Apex reminds you when it runs long.', when: (c) => c.workdayStatus === 'WORKING', showMe: () => document.querySelector('.apex-hero-quick-action-break') },
  { id: 'dash-quick-access', category: 'pages', pages: ['/dashboard'], title: 'Quick access', text: 'Quick access opens your workspace drawer with your recent work, right from the dashboard.', showMe: () => document.querySelector('.apex-hero-quick-action-primary') },
  { id: 'tickets-chips', category: 'pages', pages: ['/tickets'], title: 'Filter your tickets', text: 'Use the status chips (Open, In Progress, Under Review, Done) to narrow the list.' },
  { id: 'tickets-overdue', category: 'pages', pages: ['/tickets'], title: 'Overdue tickets', text: 'Tickets tagged OVERDUE are past their due date. The Overdue filter shows only those.' },
  { id: 'tickets-mine', category: 'pages', pages: ['/tickets'], title: 'Just your work', text: 'My Tickets narrows the list to the work assigned to you.' },
  { id: 'kanban-move', category: 'pages', pages: ['/kanban'], title: 'Moving cards', text: 'Use Move → and ← Back on a card to push it to the next column or bring it back.' },
  { id: 'kanban-focus', category: 'pages', pages: ['/kanban'], title: 'Focus the board', text: 'Search or pick a department to see only the cards you care about.' },
  { id: 'projects-health', category: 'pages', pages: ['/projects'], title: 'Project health', text: 'Each card shows the project health (Healthy or At Risk), its progress and any overdue tickets.' },
  { id: 'attendance-fix', category: 'pages', pages: ['/attendance'], title: 'Something wrong?', text: 'If your attendance looks wrong, request a fix from My Corrections.' },
  { id: 'attendance-colours', category: 'pages', pages: ['/attendance'], title: 'Calendar colours', text: 'The calendar colours every day: present, late, half day, leave, absent and more.' },
  { id: 'leave-balance', category: 'pages', pages: ['/leave'], title: 'Your leave balance', text: 'Your balance shows the days allocated, used and pending, before you apply.' },

  // ── Apex tips ──
  { id: 'apex-alt-k', category: 'apex', title: 'Quick actions', text: 'Press Alt+K for quick actions: a new ticket, leave, projects and more, without leaving the page.', when: (c) => !c.used.has('palette') },
  { id: 'apex-ctrl-k', category: 'apex', title: 'Search everything', text: 'Ctrl+K searches tickets, people and pages from anywhere in Apex.', showMe: byText('header button, button', 'Search') },

  // ── Axel's features you have not tried ──
  { id: 'axel-wheel', category: 'axel', title: 'My quick-access wheel', text: 'Double-click me (or press Alt+W) to open my wheel: your favourite pages and actions, one click away.', when: (c) => !c.used.has('wheel'), showMe: axel },
  { id: 'axel-dnd', category: 'axel', title: 'Need to focus?', text: 'Open my wheel and pick Do not disturb in the middle ring: I’ll step away and come back later.', when: (c) => c.used.has('wheel') && !c.used.has('dnd'), showMe: axel },
  { id: 'axel-shortcuts', category: 'axel', title: 'Your own shortcuts', text: 'Make your own keys, like Alt+N for a new ticket: Settings → Mascot → Keyboard shortcuts.', when: (c) => !c.hasOwnShortcuts, showMe: settingsLink },
  { id: 'axel-jetpack', category: 'axel', title: 'My jetpack', text: 'Hold the right mouse button on me to start my jetpack, then steer me with your mouse.', when: (c) => c.jetpackOn && !c.used.has('jetpack'), showMe: axel },
  { id: 'axel-summon', category: 'axel', title: 'Call me over', text: 'Press Alt+A anywhere and I’ll fly over to help with the page you are on.', when: (c) => !c.used.has('summon') },
  { id: 'axel-reminders', category: 'axel', title: 'Your reminders', text: 'I remind you to drink water while you work. Change it, or add your own, in Settings → Mascot.', when: (c) => !c.remindersChanged, showMe: settingsLink },

  // ── warnings (at most once a day each) ──
  { id: 'warn-workday', category: 'warnings', title: 'Workday not started', text: 'You haven’t started your workday yet. Start Work on the dashboard so your time is tracked.', when: (c) => c.workdayStatus === null && !c.path.startsWith('/dashboard'), open: { label: 'Go to dashboard', href: '/dashboard' } },
  { id: 'warn-leave-approvals', category: 'warnings', title: 'Leave requests waiting', text: 'leave', when: (c) => c.isLead && c.leaveApprovals > 0 && !c.path.startsWith('/leave') && !c.path.startsWith('/dashboard'), open: { label: 'Review them', href: '/leave?tab=needs-action' } },
  { id: 'warn-ticket-approvals', category: 'warnings', title: 'Tickets waiting for you', text: 'tickets', when: (c) => c.isLead && c.ticketApprovals > 0 && !c.path.startsWith('/tickets') && !c.path.startsWith('/dashboard'), open: { label: 'Review them', href: '/tickets?tab=approvals' } },
];

/** The words of a warning that depends on a count. */
export function tipText(tip: AxelTip, c: TipContext): string {
  if (tip.id === 'warn-leave-approvals') return `${c.leaveApprovals} leave ${c.leaveApprovals === 1 ? 'request is' : 'requests are'} waiting for your decision.`;
  if (tip.id === 'warn-ticket-approvals') return `${c.ticketApprovals} ${c.ticketApprovals === 1 ? 'ticket is' : 'tickets are'} waiting for your approval.`;
  return tip.text;
}
