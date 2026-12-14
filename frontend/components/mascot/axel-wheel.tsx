// Axel's quick-access wheel: the default actions, the icons people can pick
// for their own slots, and the numbers that line the fireball up with his drawn
// moves (they come from mascots/rig/build-lottie-frames.mjs: re-check them
// whenever the animation is rebuilt with new art).
import {
  BarChart3, Bell, Bookmark, Briefcase, CalendarPlus, Clock, Coffee, Copy, FileText, Folder,
  Globe, Inbox, Link, ListTodo, Mail, Play, Search, Star, StickyNote, TicketPlus, Users, Zap,
} from 'lucide-react';
import type { QuickAction } from '@apex/shared-ui/components/floating-mascot';
import { openQuickAccess } from '@apex/intelligence-dashboard';

// Opens a keyboard-shortcut feature without the user pressing the keys.
const pressKeys = (init: KeyboardEventInit) => () =>
  window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));

// Everything that can go on the wheel. Everything on it can be changed; the
// default wheel is six options and two free slots (WHEEL_RECOMMENDED). Most
// open their Quick access pop-up on any page.
export const AXEL_QUICK_ACTIONS: QuickAction[] = [
  { id: 'links', label: 'Daily essentials', description: 'Your quick links', icon: 'link', run: () => openQuickAccess('links') },
  { id: 'notes', label: 'Notes', description: 'Your private notes', icon: 'notes', run: () => openQuickAccess('notes') },
  { id: 'todo', label: 'Daily priorities', description: 'Today’s tasks', icon: 'todo', run: () => openQuickAccess('todo') },
  { id: 'reminders', label: 'Reminders', description: 'Remind me at a time', icon: 'bell', run: () => openQuickAccess('reminders') },
  { id: 'tickets', label: 'Ticket', description: 'New ticket or a default one', icon: 'ticket-plus', href: '/tickets/new' },
  { id: 'apply-leave', label: 'Apply leave', description: 'Request time off', icon: 'calendar-plus', href: '/leave?apply=true' },
  // more to put on the wheel
  { id: 'default-ticket', label: 'Default tickets', description: 'Pre-filled tickets you raise often', icon: 'copy', run: () => openQuickAccess('tickets') },
  { id: 'dump', label: 'Brain dump', description: 'Write it down, sort it later', icon: 'inbox', run: () => openQuickAccess('dump') },
  { id: 'start-work', label: 'Work clock', description: 'Your workday, breaks and meetings', icon: 'clock', run: () => openQuickAccess('work') },
  { id: 'new-ticket', label: 'New ticket', description: 'The full new ticket form', icon: 'ticket-plus', href: '/tickets/new' },
  { id: 'break', label: 'Take a break', description: 'Break or meeting, from the dashboard', icon: 'coffee', href: '/dashboard' },
  { id: 'search', label: 'Search', description: 'Find anything (Ctrl+K)', icon: 'search', run: pressKeys({ key: 'k', code: 'KeyK', ctrlKey: true }) },
  { id: 'quick-actions', label: 'Quick actions', description: 'Action palette (Alt+K)', icon: 'zap', run: pressKeys({ key: 'k', code: 'KeyK', altKey: true }) },
];

/** Nothing is locked on the wheel: everyone can change every slot. */
export const WHEEL_MANDATORY: string[] = [];
/** The default wheel ("Reset to default"): six options, then two free slots. */
export const WHEEL_RECOMMENDED: (string | null)[] = ['links', 'notes', 'todo', 'reminders', 'tickets', 'apply-leave', null, null];
/** Earlier default wheels: a wheel still exactly like one of these was never changed, so it moves to the new default. */
export const WHEEL_EARLIER_DEFAULTS: (string | null)[][] = [
  ['new-ticket', 'default-ticket', 'notes', 'apply-leave', 'start-work', 'break', 'search', 'quick-actions'],
  ['default-ticket', 'notes', 'todo', 'dump', 'reminders', 'start-work', 'apply-leave', 'links'],
];
/** When the wheel moves to the new default, an Alt shortcut follows its action to its new slot. */
export const WHEEL_SHORTCUT_MOVES: Record<string, string> = { 'new-ticket': 'tickets', 'default-ticket': 'tickets' };

/** Axel looking toward each wheel direction (top, top-right, right, …), cut from mascots/sprites/look/axel-look-sheet.webp by mascots/rig/build-look.cjs: the wheel's centre. */
export const AXEL_LOOK_FACES = Array.from({ length: 8 }, (_, i) => `/mascots/axel/look/look-${i}.webp?v=3`);

// Icons for the slots and the editor's icon picker ("link" is the fallback).
export const AXEL_WHEEL_ICONS = {
  'ticket-plus': <TicketPlus aria-hidden />,
  copy: <Copy aria-hidden />,
  notes: <StickyNote aria-hidden />,
  'calendar-plus': <CalendarPlus aria-hidden />,
  play: <Play aria-hidden />,
  coffee: <Coffee aria-hidden />,
  search: <Search aria-hidden />,
  zap: <Zap aria-hidden />,
  link: <Link aria-hidden />,
  file: <FileText aria-hidden />,
  todo: <ListTodo aria-hidden />,
  star: <Star aria-hidden />,
  bookmark: <Bookmark aria-hidden />,
  folder: <Folder aria-hidden />,
  briefcase: <Briefcase aria-hidden />,
  users: <Users aria-hidden />,
  chart: <BarChart3 aria-hidden />,
  clock: <Clock aria-hidden />,
  bell: <Bell aria-hidden />,
  inbox: <Inbox aria-hidden />,
  mail: <Mail aria-hidden />,
  globe: <Globe aria-hidden />,
};

// Timing (ms after each move starts; 100 ms per drawing) and where his hand,
// the floor and the arrival portal are (fractions of the mascot box).
export const AXEL_JUMP_ART = {
  timing: {
    cubeAppearMs: 100, raisedMs: 400, windUpMs: 800, throwMs: 1000, // wheelOpen
    catchMs: 200, catchTotalMs: 800, // catch
    outCatchMs: 200, outWindUpMs: 500, outThrowMs: 700, outDiveMs: 1600, // portalOut
    inTotalMs: 1000, // portalIn
  },
  anchors: {
    palm: [0.42, 0.36] as [number, number],
    raised: [0.29, 0.33] as [number, number],
    windUp: [0.18, 0.36] as [number, number],
    release: [0.5, 0.58] as [number, number],
    floor: [0.52, 0.985] as [number, number],
    portalTop: [0.54, 0.04] as [number, number],
  },
};
