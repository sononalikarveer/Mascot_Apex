// What Axel (the mascot) says when he is clicked, by page.
// Page tips come first, then a few general ones. Keep each tip short and true
// to what the page actually shows.

const GENERAL_TIPS = [
  'Press Alt+K for quick actions, or Ctrl+K to search anything.',
  'Press Alt+A anywhere and I will fly over to help.',
  'Hold the right mouse button on me to start my jetpack, then steer me with your mouse.',
  'Double-click me for your quick-access wheel. Use Edit in its centre to add your own links.',
];

const PAGE_TIPS: { prefix: string; tips: string[] }[] = [
  {
    prefix: '/dashboard',
    tips: [
      'Start Work begins your workday. You need an active workday before you can create tickets.',
      'The tiles up top show your open tickets, approvals waiting for you and active projects at a glance.',
    ],
  },
  {
    prefix: '/tickets',
    tips: [
      'Use the status chips (Open, In Progress, Under Review, Done) to narrow the list.',
      'Tickets tagged OVERDUE are past their due date. The Overdue filter shows only those.',
      'My Tickets narrows the list to the work assigned to you.',
      'Punch in first: creating a ticket needs an active workday.',
    ],
  },
  {
    prefix: '/kanban',
    tips: [
      'Use Move → and ← Back on a card to push it to the next column or bring it back.',
      'Search or pick a department to focus the board.',
    ],
  },
  {
    prefix: '/projects',
    tips: [
      'Each card shows the project health (Healthy or At Risk), its progress and any overdue tickets.',
      'Filter by status or department to find a project fast.',
    ],
  },
  {
    prefix: '/attendance',
    tips: [
      "Today's workday, breaks and punches are at the top of My Attendance.",
      'The calendar colours every day: present, late, half day, leave, absent and more.',
      'Something wrong in your attendance? Request a fix from My Corrections.',
    ],
  },
  {
    prefix: '/leave',
    tips: [
      'Apply Leave starts a new request.',
      'Needs Action lists the requests waiting for your decision.',
      'Your balance shows the days allocated, used and pending.',
    ],
  },
];

export function axelTipsFor(pathname: string | null): string[] {
  const page = PAGE_TIPS.find((p) => pathname === p.prefix || pathname?.startsWith(`${p.prefix}/`));
  return [...(page?.tips ?? []), ...GENERAL_TIPS];
}
