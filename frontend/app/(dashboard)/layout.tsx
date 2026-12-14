'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { pollWhileHealthy } from '@apex/shared-auth';
import { openQuickAccess, QuickAccessHost, QuickAccessSlotsProvider, useTimedReminders, type QuickAccessSlots } from '@apex/intelligence-dashboard';
import { dashboardApi } from '@apex/intelligence-dashboard/api';
import { ticketTemplatesApi } from '@apex/operations-tickets-lifecycle/api';
import { useAuthStore } from '@/store/auth.store';
import { useTheme } from '@apex/shared-utilities/use-theme';
import { applyDisplayPreferences, readAppearancePreference, resolveTheme } from '@apex/shared-utilities/appearance-preferences';
import { settingsApi, workdayApi } from '@/lib/api';
import { Sidebar } from '@/components/layout/sidebar';
import { TopBar } from '@/components/layout/topbar';
import { ColdStartBanner } from '@apex/apps-web/components/cold-start-banner';
import { QuickActionPalette } from '@apex/shared-ui/components/QuickActionPalette';
import { FloatingMascot, readQuickSlots, writeQuickSlots, type QuickLive, type WheelControl } from '@apex/shared-ui/components/floating-mascot';
import { axelTipsFor } from '@/components/mascot/axel-tips';
import { AXEL_JUMP_ART, AXEL_LOOK_FACES, AXEL_QUICK_ACTIONS, AXEL_WHEEL_ICONS, WHEEL_EARLIER_DEFAULTS, WHEEL_RECOMMENDED, WHEEL_SHORTCUT_MOVES } from '@/components/mascot/axel-wheel';
import { AxelCustomise } from '@/components/mascot/axel-customise';
import { RemindersBoard } from '@/components/mascot/axel-reminders-board';
import { AXEL_FLIGHT_POSES } from '@/components/mascot/axel-flight';
import { useAxelReminderNotice } from '@/components/mascot/axel-reminder-notice';
import { useAxelTimedNotice } from '@/components/mascot/axel-timed-notice';
import { useAxelTipNotice } from '@/components/mascot/axel-tip-notice';
import { markMascotUsed } from '@/components/mascot/mascot-usage';
import { AxelShortcuts, requestAxelPause } from '@/components/mascot/axel-shortcuts';
import { shortcutLabel } from '@/components/mascot/mascot-shortcuts';
import {
  behaviourOf, endOfToday, LEVEL_PRESETS, MASCOT_HEIGHTS, minutesLabel, minutesShort, useMascotDnd, useMascotSettings,
  type MascotLevel,
} from '@/components/mascot/mascot-settings';
import { useTicketCreationGate } from '@apex/operations-tickets-lifecycle/components/ticket-creation-gate';
import { ActiveReviewBanner } from '@apex/operations-tickets-lifecycle/components/active-review-banner';
import { DesktopNotificationManager } from '@/components/notifications/DesktopNotificationManager';
import { WorkPauseGuard } from '@/components/workday/WorkPauseGuard';
import { MeetingInviteCenter } from '@/components/workday/MeetingInviteCenter';
import { AnnouncementOverlayGuard } from '@/components/announcements/AnnouncementOverlayGuard';
import { BreakWarningCenter } from '@/components/notifications/BreakWarningCenter';
import { syncStoredOwner } from '@apex/operations-tickets-lifecycle/shared/ticket-nav-state';
import {
  Ticket, CalendarDays, AlertTriangle, FolderKanban,
  Activity, LogIn, Moon, SlidersHorizontal, Droplets, Lightbulb, EyeOff, Settings as SettingsIcon, Coffee, Users,
  Copy, Pin, Plus, StickyNote, AlarmClock, TicketPlus, Link as LinkIcon,
} from 'lucide-react';

const LEVEL_NAMES: Record<MascotLevel, string> = { little: 'Little', moderate: 'Moderate', high: 'High' };
const NEXT_LEVEL: Record<MascotLevel, MascotLevel> = { little: 'moderate', moderate: 'high', high: 'little' };

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, hasHydrated } = useAuthStore();
  const { setCompanyDefaults } = useTheme(user?.id);
  const router = useRouter();
  const pathname = usePathname();
  // The user's mascot settings (Settings → Mascot), followed live.
  const { settings: mascotSettings, update: updateMascot, resetKey: mascotResetKey } = useMascotSettings(user?.id);
  const { dnd: mascotDnd, start: startMascotDnd, end: endMascotDnd } = useMascotDnd(user?.id);
  // Reminders (water by default): the card Axel holds up when one is due.
  const mascotNotice = useAxelReminderNotice({ userId: hasHydrated && isAuthenticated ? user?.id : undefined, settings: mascotSettings, dnd: mascotDnd });
  // One-time reminders from Quick access → Reminders: they go first.
  const timedNotice = useAxelTimedNotice({ userId: hasHydrated && isAuthenticated ? user?.id : undefined, dnd: mascotDnd, mascotOn: !!mascotSettings?.visible });
  const mascotBehaviour = mascotSettings ? behaviourOf(mascotSettings) : null;
  const mascotShortcuts = mascotBehaviour?.shortcuts ?? true;
  const mascotJetpack = mascotBehaviour?.jetpack ?? true;
  // no tips about features the user switched off
  const mascotTips = useMemo(() => axelTipsFor(pathname).filter((tip) =>
    (mascotJetpack || !tip.includes('right mouse button')) && (mascotShortcuts || !tip.includes('Alt+A'))),
  [pathname, mascotJetpack, mascotShortcuts]);
  // The default wheel is six options and two free slots. Once, a wheel nobody
  // changed (still an earlier default) moves to it, and Alt shortcuts follow
  // their action to its new slot. A wheel someone changed is left alone.
  useEffect(() => {
    if (!user?.id || !mascotSettings) return;
    const key = `apex.mascot.wheel.${user.id}`;
    const flag = `apex.mascot.wheel-v3.${user.id}`;
    try {
      if (window.localStorage.getItem(flag)) return;
      window.localStorage.setItem(flag, '1');
      const saved = readQuickSlots(key);
      const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);
      const earlier = saved ? WHEEL_EARLIER_DEFAULTS.find((d) => same(saved, d)) : WHEEL_EARLIER_DEFAULTS[1];
      if (!earlier) return; // changed by the person: keep it
      writeQuickSlots(key, [...WHEEL_RECOMMENDED]);
      let moved = false;
      const shortcuts = mascotSettings.shortcuts.map((k) => {
        if (!k.action.startsWith('slot:')) return k;
        const was = earlier[Number(k.action.slice(5))];
        const now = was ? WHEEL_RECOMMENDED.indexOf(WHEEL_SHORTCUT_MOVES[was] ?? was) : -1;
        if (now < 0 || `slot:${now}` === k.action) return k;
        moved = true;
        return { ...k, action: `slot:${now}` };
      });
      if (moved) updateMascot({ shortcuts });
    } catch { /* storage blocked */ }
  }, [user?.id, mascotSettings, updateMascot]);
  // Load the wheel's pages in the background so a teleport swaps the page at once.
  useEffect(() => { AXEL_QUICK_ACTIONS.forEach((a) => { if (a.href?.startsWith('/')) router.prefetch(a.href); }); }, [router]);
  // Axel's own controls: in the wheel's customise panel ("+" in the centre).
  const mascotControls = useMemo<WheelControl[]>(() => {
    if (!mascotSettings) return [];
    const level = mascotSettings.level;
    const tipsQuiet = mascotSettings.tipsQuietUntil !== null && mascotSettings.tipsQuietUntil > Date.now();
    return [
      mascotDnd
        ? { id: 'dnd', label: 'Bring Axel back', icon: <Moon />, value: 'Away now', description: 'End Do not disturb now.', run: endMascotDnd }
        : {
          id: 'dnd', label: 'Do not disturb', icon: <Moon />, value: minutesLabel(mascotSettings.dndDefault),
          description: 'Axel steps away: no tips or reminders. Click for the usual time, or pick one:',
          options: [...mascotSettings.dndOptions.map((m) => ({ id: String(m), label: minutesShort(m) })), { id: 'manual', label: "Until I'm back" }],
          run: (option?: string) => startMascotDnd(option === 'manual' ? null : Number(option ?? mascotSettings.dndDefault)),
        },
      {
        id: 'level', label: 'Interaction', icon: <SlidersHorizontal />, keepOpen: true,
        value: level === 'custom' ? 'Custom' : LEVEL_NAMES[level],
        description: 'How much Axel talks and moves. Click to change.',
        run: () => { const next = level === 'custom' ? 'moderate' : NEXT_LEVEL[level]; updateMascot({ level: next, custom: LEVEL_PRESETS[next] }); },
      },
      {
        id: 'reminders', label: 'Reminders', icon: <Droplets />, keepOpen: true,
        value: mascotSettings.remindersPaused ? 'Paused' : 'On',
        description: 'Pause or resume your reminders, like drinking water.',
        run: () => updateMascot({ remindersPaused: !mascotSettings.remindersPaused }),
      },
      {
        id: 'tips', label: 'Tips', icon: <Lightbulb />, keepOpen: true,
        value: tipsQuiet ? 'Quiet today' : 'On',
        description: tipsQuiet ? 'Tips are off until tomorrow. Click to turn them back on.' : 'Click for no tips until tomorrow.',
        run: () => updateMascot({ tipsQuietUntil: tipsQuiet ? null : endOfToday() }),
      },
      { id: 'hide', label: 'Hide Axel', icon: <EyeOff />, builtin: 'hide', description: 'Shrink him to the small round avatar.' },
      { id: 'settings', label: 'All settings', icon: <SettingsIcon />, description: 'Everything about Axel, in Settings.', run: () => router.push('/settings?tab=mascot') },
    ];
  }, [mascotSettings, mascotDnd, startMascotDnd, endMascotDnd, updateMascot, router]);
  // What the wheel slots show right now: your workday status, and Break / Meeting /
  // Do not disturb as shortcuts inside the work slots.
  const { data: workdayToday } = useQuery({
    queryKey: ['workday-today'],
    queryFn: () => workdayApi.getToday() as Promise<any>,
    refetchInterval: pollWhileHealthy(60_000),
    staleTime: 0,
    enabled: hasHydrated && isAuthenticated && !!user?.id,
  });
  // Default tickets and notes: counts on the wheel, and your top three default
  // tickets / your last note as shortcuts inside those slots.
  const signedIn = hasHydrated && isAuthenticated && !!user?.id;
  const { data: defaultTickets } = useQuery({
    queryKey: ['quick-ticket-templates'],
    queryFn: () => ticketTemplatesApi.list() as Promise<{ templates: any[] }>,
    staleTime: 60_000,
    enabled: signedIn,
  });
  const { data: workspace } = useQuery({
    queryKey: ['home-workspace', user?.id],
    queryFn: () => dashboardApi.getHomeWorkspace() as Promise<any>,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    enabled: signedIn,
  });
  const timedReminders = useTimedReminders(signedIn ? user?.id : undefined);
  const mascotLive = useMemo<Record<string, QuickLive>>(() => {
    const session = (workdayToday as any)?.session ?? null;
    const status: string | null = session?.status ?? null;
    const openBreak = session?.breakLogs?.find((b: any) => !b.endAt) ?? null;
    const label = !session ? 'Not started'
      : status === 'WORKING' ? 'Working'
      : status === 'ON_BREAK' ? (openBreak?.breakType === 'MEETING' ? 'In a meeting' : 'On break')
      : status === 'IDLE' ? 'Idle' : 'Day ended';
    const pause = status === 'WORKING' ? [
      { id: 'break', label: 'Break', icon: <Coffee aria-hidden />, run: () => requestAxelPause('break') },
      { id: 'meeting', label: 'Meeting', icon: <Users aria-hidden />, run: () => requestAxelPause('meeting') },
    ] : [];
    const dnd = mascotDnd
      ? { id: 'dnd', label: 'Bring Axel back', icon: <Moon aria-hidden />, run: endMascotDnd }
      : { id: 'dnd', label: 'Do not disturb', icon: <Moon aria-hidden />, run: () => startMascotDnd(mascotSettings?.dndDefault ?? 60) };
    const templates = [...(defaultTickets?.templates ?? [])]
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || a.displayOrder - b.displayOrder);
    const notes: any[] = workspace?.notes ?? [];
    const written = notes.filter((n) => n.updatedAt ?? n.createdAt);
    const firstWord = (text: string, max = 10) => { const w = text.trim().split(/\s+/)[0] ?? ''; return w.length > max ? `${w.slice(0, max - 1)}…` : w; };
    const essentials: any[] = (workspace?.essentials ?? []).slice(0, 4).filter((l: any) => l.url);
    const tasks: any[] = workspace?.checklist ?? [];
    const upcoming = timedReminders.filter((r) => !r.missedAt);
    const repeating = (mascotSettings?.reminders ?? []).filter((r) => r.on).length;
    return {
      // Daily essentials: your four main links, by their first word
      links: {
        status: workspace ? (essentials.length ? `${essentials.length} main links` : 'None yet') : undefined,
        subs: essentials.length
          ? essentials.map((l: any) => ({ id: l.id, label: firstWord(l.label), icon: <LinkIcon aria-hidden />, run: () => window.open(l.url, '_blank', 'noopener,noreferrer') }))
          : [{ id: 'add', label: 'Add links', icon: <Plus aria-hidden />, run: () => openQuickAccess('links') }],
      },
      todo: { status: workspace ? (tasks.length ? `${tasks.filter((t: any) => t.done).length}/${tasks.length} done` : 'Nothing yet') : undefined },
      // Reminders: what is coming up (or a new one)
      reminders: {
        status: upcoming[0] ? `Next ${new Date(upcoming[0].at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : repeating ? `${repeating} repeating` : 'None set',
        subs: upcoming.length
          ? upcoming.slice(0, 3).map((r) => ({ id: r.id, label: firstWord(r.text, 11), icon: <AlarmClock aria-hidden />, run: () => openQuickAccess('reminders') }))
          : [{ id: 'new', label: 'New', icon: <Plus aria-hidden />, run: () => openQuickAccess('reminders') }],
      },
      // Ticket: a new one (the page) or a default one (the list)
      tickets: {
        status: defaultTickets ? `${templates.length} default` : undefined,
        subs: [
          { id: 'new', label: 'New ticket', icon: <TicketPlus aria-hidden />, run: () => router.push('/tickets/new') },
          { id: 'default', label: 'Default', icon: <Copy aria-hidden />, run: () => openQuickAccess('tickets') },
        ],
      },
      'start-work': { status: label, subs: [...pause, dnd] },
      break: { status: label, subs: pause },
      'default-ticket': {
        status: defaultTickets ? `${templates.length} saved` : undefined,
        subs: templates.slice(0, 3).map((t) => ({
          id: t.id, label: t.name.length > 12 ? `${t.name.slice(0, 11)}…` : t.name,
          icon: t.isPinned ? <Pin aria-hidden /> : <Copy aria-hidden />,
          run: () => openQuickAccess('tickets', { ticketId: t.id }),
        })),
      },
      // Notes: your saved notes (up to three), or a new one
      notes: {
        status: workspace ? (written.length ? `${written.length} saved` : 'None yet') : undefined,
        subs: written.length
          ? written.slice(0, 3).map((n: any) => ({ id: n.id, label: n.title.length > 11 ? `${n.title.slice(0, 10)}…` : n.title, icon: <StickyNote aria-hidden />, run: () => openQuickAccess('notes', { noteId: n.id }) }))
          : [{ id: 'new', label: 'New note', icon: <Plus aria-hidden />, run: () => openQuickAccess('notes', { noteId: 'new' }) }],
      },
    };
  }, [workdayToday, mascotDnd, endMascotDnd, startMascotDnd, mascotSettings?.dndDefault, mascotSettings?.reminders, defaultTickets, workspace, timedReminders, router]);
  const mascotJumpWheel = useMemo(() => ({
    items: AXEL_QUICK_ACTIONS,
    controls: mascotControls,
    live: mascotLive,
    onCustomise: () => openQuickAccess('customise'),
    faces: AXEL_LOOK_FACES,
    // your own Alt shortcuts, shown on the wheel slots they run
    slotKeys: Array.from({ length: 8 }, (_, i) => {
      const k = mascotSettings?.shortcuts.find((sc) => sc.action === `slot:${i}`);
      return k ? shortcutLabel(k) : undefined;
    }),
    icons: AXEL_WHEEL_ICONS,
    storageKey: user?.id ? `apex.mascot.wheel.${user.id}` : undefined,
    currentPath: pathname,
    // pages inside Apex open here; outside websites open in a new tab
    onJump: (href: string) => { if (href.startsWith('https://') || href.startsWith('http://')) window.open(href, '_blank', 'noopener,noreferrer'); else router.push(href); },
    // shortcuts switched off in Settings → Mascot: no Alt+W
    ...(mascotShortcuts ? {} : { shortcut: null }),
    ...AXEL_JUMP_ART,
  }), [pathname, router, user?.id, mascotShortcuts, mascotControls, mascotLive, mascotSettings?.shortcuts]);
  // One reminders board everywhere (Quick access panel, Reminders pop-up, Settings → Mascot).
  const quickSlots = useMemo<QuickAccessSlots>(() => (mascotSettings ? {
    reminders: (id: string) => <RemindersBoard userId={id} settings={mascotSettings} update={updateMascot} off={!mascotSettings.visible} />,
  } : {}), [mascotSettings, updateMascot]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const roleName = (user?.role as any)?.name ?? user?.role ?? '';
  const isLeadOrAbove = ['TEAM_LEAD', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'].includes(roleName);
  const isManagerOrAbove = ['MANAGER', 'ADMIN', 'SUPER_ADMIN'].includes(roleName);
  const ticketGate = useTicketCreationGate({ enabled: hasHydrated && isAuthenticated });
  // Tips and warnings Axel offers on his own (a reminder always goes first).
  const tipNotice = useAxelTipNotice({
    userId: hasHydrated && isAuthenticated ? user?.id : undefined,
    settings: mascotSettings,
    dnd: mascotDnd,
    reminderShowing: !!mascotNotice || !!timedNotice,
    pathname: pathname ?? '',
    isLead: isLeadOrAbove,
    onOpen: (href) => router.push(href),
    onMute: (category) => {
      if (!mascotSettings) return;
      updateMascot({ tipCategoriesOff: [...new Set([...mascotSettings.tipCategoriesOff, category])] });
    },
  });

  // Only decide auth AFTER the persisted store has rehydrated from localStorage.
  // Redirecting while hasHydrated is false is what logged users out on every refresh:
  // on first render the store is empty, so the old check fired /login before the
  // saved token loaded. Every other auth consumer in the app already waits on this flag.
  useEffect(() => {
    if (hasHydrated && !isAuthenticated) router.replace('/login');
  }, [hasHydrated, isAuthenticated, router]);

  useEffect(() => {
    if (!hasHydrated || !isAuthenticated) return;
    applyDisplayPreferences(user?.id);
    settingsApi.getCompany().then((company: any) => {
      const theme = company?.defaultTheme === 'john-wick-dark' ? 'john-wick-dark' : 'technoedge-light';
      const accent = ['royal-blue', 'emerald', 'violet', 'gold', 'crimson', 'slate'].includes(company?.defaultAccent)
        ? company.defaultAccent : 'royal-blue';
      setCompanyDefaults(theme, accent);
    }).catch(() => { /* A saved device preference still works offline. */ });
  }, [hasHydrated, isAuthenticated, setCompanyDefaults, user?.id]);

  useEffect(() => {
    if (!hasHydrated || !isAuthenticated || !user?.id) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const syncDeviceTheme = () => {
      if (readAppearancePreference(user.id, 'theme') === 'system') {
        document.documentElement.setAttribute('data-theme', resolveTheme('system'));
      }
    };
    media.addEventListener('change', syncDeviceTheme);
    return () => media.removeEventListener('change', syncDeviceTheme);
  }, [hasHydrated, isAuthenticated, user?.id]);

  // Saved page state (filters, scroll, New Ticket draft) belongs to one user:
  // keep only the signed-in user's fresh entries; with nobody signed in, none.
  useEffect(() => {
    if (!hasHydrated) return;
    try { syncStoredOwner(window.sessionStorage, isAuthenticated ? user?.id : null, Date.now()); } catch { /* storage blocked */ }
  }, [hasHydrated, isAuthenticated, user?.id]);

  // Alt+K shortcut for Quick Action Palette (Ctrl+K is taken by CommandPalette in TopBar)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        markMascotUsed(user?.id, 'palette');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [user?.id]);

  // Show the spinner while the store is still rehydrating (auth unknown) or while an
  // unauthenticated user is being redirected — protected content is never rendered
  // without a confirmed session, so route protection is unchanged.
  if (!hasHydrated || !isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  const paletteActions = [
    ...(!ticketGate.allowed ? [] : [{
      id: 'new-ticket',
      label: 'Create New Ticket',
      description: 'Open a new support or task ticket',
      icon: <Ticket size={15} />,
      shortcut: 'N',
      category: 'tickets',
      onClick: () => router.push('/tickets/new'),
    }]),
    {
      id: 'due-today',
      label: 'View Due Today',
      description: 'Tickets due today in your scope',
      icon: <CalendarDays size={15} />,
      shortcut: 'D',
      category: 'tickets',
      onClick: () => router.push('/tickets?filter=due-today'),
    },
    {
      id: 'high-priority',
      label: isLeadOrAbove ? 'High Priority Tickets' : 'My High Priority Tickets',
      description: isLeadOrAbove ? 'View high priority items in your scope' : 'View your high priority work',
      icon: <AlertTriangle size={15} />,
      category: 'tickets',
      onClick: () => router.push('/tickets?priority=HIGH'),
    },
    isLeadOrAbove
      ? {
        id: 'leave-review',
        label: 'Review Leave Requests',
        description: 'Leave requests and approvals in your scope',
        icon: <CalendarDays size={15} />,
        shortcut: 'L',
        category: 'hr',
        onClick: () => router.push('/leave'),
      }
      : {
        id: 'leave-self',
        label: 'Apply or View Leave',
        description: 'Open your own leave requests',
        icon: <CalendarDays size={15} />,
        shortcut: 'L',
        category: 'hr',
        onClick: () => router.push('/leave'),
      },
    {
      id: 'projects',
      label: 'Open Projects',
      description: 'View projects available to your role',
      icon: <FolderKanban size={15} />,
      shortcut: 'P',
      category: 'projects',
      onClick: () => router.push('/projects'),
    },
    ...(isLeadOrAbove ? [{
      id: 'team',
      label: 'Check Team Availability',
      description: 'Open roster and live team status',
      icon: <Activity size={15} />,
      category: 'team',
      onClick: () => router.push('/team'),
    }] : []),
    ...(isLeadOrAbove ? [{
      id: 'activity',
      label: isManagerOrAbove ? 'Activity Log' : 'Team Activity Log',
      description: 'View scoped operational activity',
      icon: <Activity size={15} />,
      category: 'workday',
      onClick: () => router.push('/admin/activity'),
    }] : []),
    {
      id: 'login',
      label: 'Start Workday',
      description: 'Log in to start your working session',
      icon: <LogIn size={15} />,
      category: 'workday',
      onClick: () => router.push('/dashboard'),
    },
  ];

  return (
    <div className="flex h-screen overflow-hidden" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Sidebar mobileOpen={mobileNavOpen} onMobileClose={() => setMobileNavOpen(false)} />
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <TopBar onOpenMenu={() => setMobileNavOpen(true)} menuOpen={mobileNavOpen} />
        {/* While the viewer's own review timer runs (from the ledger), on every page */}
        <ActiveReviewBanner />
        <main id="apex-main-content" className="flex-1 overflow-y-auto p-3 sm:p-6"><QuickAccessSlotsProvider value={quickSlots}>{children}</QuickAccessSlotsProvider></main>
      </div>
      <ColdStartBanner />
      {/* New command palette — Alt+K */}
      <QuickActionPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        actions={paletteActions}
      />
      {/* Device push opt-in. Reminder timing and delivery are owned by the backend. */}
      <DesktopNotificationManager />
      <WorkPauseGuard />
      <MeetingInviteCenter />
      <AnnouncementOverlayGuard />
      <BreakWarningCenter />
      {/* Brand mascot: animated, draggable, remembers its spot per user on this browser. */}
      {/* Quick access pop-ups (default tickets, notes...): opened from the panel or Axel's wheel. */}
      {hasHydrated && isAuthenticated && user?.id && (
        <QuickAccessHost
          userId={user.id}
          dnd={mascotSettings ? { away: mascotDnd, options: mascotSettings.dndOptions, start: startMascotDnd, end: endMascotDnd } : undefined}
          extra={{
            ...(mascotSettings ? { reminders: () => <RemindersBoard userId={user.id} settings={mascotSettings} update={updateMascot} off={!mascotSettings.visible} autoFocus /> } : {}),
            customise: (ctx) => (
              <AxelCustomise userId={user.id} settings={mascotSettings} update={updateMascot} onOpenPage={ctx.openPage} onClose={ctx.close} onStatus={ctx.onStatus} />
            ),
          }}
          repeating={mascotSettings ? {
            items: mascotSettings.reminders.filter((r) => r.on).map((r) => ({ id: r.id, label: r.label, every: r.everyMin })),
            paused: mascotSettings.remindersPaused,
            workdayOnly: mascotSettings.remindersWorkdayOnly,
            setPaused: (paused) => updateMascot({ remindersPaused: paused }),
          } : undefined}
        />
      )}
      {mascotSettings && (
        <AxelShortcuts
          userId={user?.id}
          shortcuts={mascotSettings.shortcuts}
          dnd={mascotDnd}
          startDnd={startMascotDnd}
          endDnd={endMascotDnd}
          dndDefault={mascotSettings.dndDefault}
          mascotOn={mascotSettings.visible}
          onJump={mascotJumpWheel.onJump}
        />
      )}
      {mascotSettings?.visible && mascotBehaviour && <FloatingMascot
        src="/mascots/axel-idle.webp"
        animationSrc="/mascots/axel.lottie.json"
        animationAspect={277 / 726}
        height={MASCOT_HEIGHTS[mascotSettings.size]}
        stillHeight={0.784}
        cheerFist={{ left: 0.3, top: 0.256 }}
        avatarCrop={{ width: 120, left: -45, top: -6 }}
        jetpack={{ left: [0.218, 0.79], top: 0.353 }}
        flightPoses={AXEL_FLIGHT_POSES}
        ideaBulb={{ left: 0.595, top: 0.27, showAtMs: 533, hideAtMs: 1200 }}
        alt="Axel, Apex OS mascot"
        name="Axel"
        storageKey={user?.id ? `apex.mascot.${user.id}` : undefined}
        greeting={mascotBehaviour.greeting ? `Hi ${(user?.name ?? '').split(' ')[0] || 'there'}! I'm Axel. Drag me anywhere, or click me for a tip.` : undefined}
        tips={mascotTips}
        solve={{
          bulb: { left: 0.757, top: 0.311, showAtMs: 800, hideAtMs: 1200 },
          tablet: { left: 0.892, top: 0.401 },
          presentAtMs: 1467,
        }}
        welcomeBack={mascotBehaviour.welcomeBack ? `Welcome back, ${(user?.name ?? '').split(' ')[0] || 'there'}! Need a hand? Click me.` : undefined}
        awayMs={mascotSettings.level === 'high' ? 60 * 1000 : undefined}
        jumpWheel={mascotJumpWheel}
        summonKey={mascotBehaviour.shortcuts ? undefined : null}
        idleMoves={mascotBehaviour.idleMoves}
        noticeCursor={mascotBehaviour.noticeCursor}
        celebration={mascotBehaviour.celebration}
        jetpackEnabled={mascotBehaviour.jetpack}
        startMinimized={mascotSettings.startMinimised}
        placementResetKey={mascotResetKey}
        away={mascotDnd}
        onComeBack={endMascotDnd}
        notice={timedNotice ?? mascotNotice ?? tipNotice}
        onFeatureUse={(feature) => markMascotUsed(user?.id, feature)}
      />}
    </div>
  );
}
