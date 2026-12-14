'use client';

// When Axel offers a tip or a warning on his own, without being a distraction:
// - Little: no tips (warnings only). Moderate: at most one tip an hour. High:
//   about one every 20 minutes. "Quiet tips today" and Do not disturb stop them.
// - The first tip comes no sooner than 10 minutes after you open Apex, and only
//   after 20 seconds on a page without typing or a popup open.
// - A tip seen once never comes back; "No more like this" turns its kind off.
// - Warnings: at most once a day each, at least 20 minutes apart from any other.
// - One thing at a time: a reminder card always goes first.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Lightbulb } from 'lucide-react';
import { pollWhileHealthy } from '@apex/shared-auth';
import { dashboardApi } from '@apex/intelligence-dashboard/api';
import type { MascotNotice } from '@apex/shared-ui/components/floating-mascot';
import { signalMascot } from '@apex/shared-ui/components/mascot-signal';
import { workdayApi } from '@/lib/api';
import { AXEL_TIPS, tipText, type AxelTip, type TipContext } from './axel-tip-catalog';
import { WATER_REMINDER, type MascotDnd, type MascotSettings } from './mascot-settings';
import { readMascotUsage } from './mascot-usage';

const CHECK_MS = 5 * 1000;
const FIRST_TIP_AFTER_MS = 10 * 60 * 1000;
const FIRST_WARNING_AFTER_MS = 2 * 60 * 1000;
const WORKDAY_WARNING_AFTER_MS = 10 * 60 * 1000;
const PAGE_DWELL_MS = 20 * 1000;
const TYPING_QUIET_MS = 4 * 1000;
const WARNING_GAP_MS = 20 * 60 * 1000;
const TIP_GAP_MS = { moderate: 60 * 60 * 1000, high: 20 * 60 * 1000 } as const;
const SESSION_KEY = 'apex.mascot.session-start';
/** Settings → "Show a tip now" (for trying it out). */
export const TIP_NOW_EVENT = 'apex:mascot-tip-now';

interface TipState { v: 1; seen: string[]; lastAt: number; warned: Record<string, string> }
const stateKey = (userId: string) => `apex.mascot.tips.${userId}`;
const today = () => new Date().toDateString();

export function readTipState(userId: string): TipState {
  try {
    const raw = JSON.parse(window.localStorage.getItem(stateKey(userId)) ?? 'null');
    if (raw && raw.v === 1 && Array.isArray(raw.seen)) return { v: 1, seen: raw.seen, lastAt: Number(raw.lastAt) || 0, warned: raw.warned ?? {} };
  } catch { /* storage blocked or bad value */ }
  return { v: 1, seen: [], lastAt: 0, warned: {} };
}
function writeTipState(userId: string, s: TipState) {
  try { window.localStorage.setItem(stateKey(userId), JSON.stringify(s)); } catch { /* storage blocked */ }
}
/** Settings → "Start over": show tips already seen again. */
export function resetTipState(userId: string) {
  try { window.localStorage.removeItem(stateKey(userId)); } catch { /* storage blocked */ }
}

function sessionStart(): number {
  try {
    const s = Number(window.sessionStorage.getItem(SESSION_KEY));
    if (s) return s;
    const now = Date.now();
    window.sessionStorage.setItem(SESSION_KEY, String(now));
    return now;
  } catch {
    return Date.now();
  }
}

function busy(lastKeyAt: number): boolean {
  if (Date.now() - lastKeyAt < TYPING_QUIET_MS) return true;
  const el = document.activeElement as HTMLElement | null;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return true;
  return !!document.querySelector('[aria-modal="true"]');
}

/** Point at something on the page: scroll to it and ring it for a few seconds. */
function spotlight(el: Element) {
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  window.setTimeout(() => {
    const r = el.getBoundingClientRect();
    const ring = document.createElement('div');
    ring.setAttribute('aria-hidden', 'true');
    Object.assign(ring.style, {
      position: 'fixed', left: `${r.left - 8}px`, top: `${r.top - 8}px`, width: `${r.width + 16}px`, height: `${r.height + 16}px`,
      border: '3px solid #22d3ee', borderRadius: '14px', boxShadow: '0 0 0 9999px rgba(2,6,23,0.28), 0 0 24px rgba(34,211,238,0.7)',
      zIndex: '60', pointerEvents: 'none',
    });
    document.body.appendChild(ring);
    ring.animate([{ transform: 'scale(1.12)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 300, easing: 'ease-out' });
    ring.animate([{ borderColor: '#22d3ee' }, { borderColor: '#a5f3fc' }, { borderColor: '#22d3ee' }], { duration: 900, iterations: 3, delay: 300 });
    window.setTimeout(() => ring.remove(), 3200);
  }, 350);
}

export function useAxelTipNotice({ userId, settings, dnd, reminderShowing, pathname, isLead, onOpen, onMute }: {
  userId: string | undefined;
  settings: MascotSettings | null;
  dnd: MascotDnd;
  reminderShowing: boolean;
  pathname: string;
  isLead: boolean;
  onOpen: (href: string) => void;
  /** "No more like this": turn a category off. */
  onMute: (category: string) => void;
}): MascotNotice | null {
  const { data: workday } = useQuery({
    queryKey: ['workday-today'],
    queryFn: () => workdayApi.getToday() as Promise<any>,
    refetchInterval: pollWhileHealthy(60_000),
    staleTime: 0,
    enabled: !!userId,
  });
  const { data: kpis } = useQuery({
    queryKey: ['home-kpis'],
    queryFn: () => dashboardApi.getHomeKpis(),
    refetchInterval: pollWhileHealthy(5 * 60_000),
    enabled: !!userId && isLead,
  });
  const [active, setActive] = useState<{ tip: AxelTip; text: string; shownAt: number; hasShowMe: boolean } | null>(null);
  const lastKeyAt = useRef(0);
  const pageSince = useRef(Date.now());
  const forcedAt = useRef(0); // "Show a tip now": valid for a few seconds only
  useEffect(() => { pageSince.current = Date.now(); }, [pathname]);
  useEffect(() => {
    sessionStart();
    const onKey = () => { lastKeyAt.current = Date.now(); };
    const onNow = () => { forcedAt.current = Date.now(); };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener(TIP_NOW_EVENT, onNow);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener(TIP_NOW_EVENT, onNow); };
  }, []);

  const latest = useRef({ settings, dnd, reminderShowing, pathname, isLead, active, workday, kpis });
  latest.current = { settings, dnd, reminderShowing, pathname, isLead, active, workday, kpis };

  useEffect(() => {
    if (!userId) return;
    const check = () => {
      const L = latest.current;
      const s = L.settings;
      const force = Date.now() - forcedAt.current < 5000;
      if (!s || !s.visible || L.dnd || L.reminderShowing || L.active) return;
      if (document.visibilityState !== 'visible' || busy(lastKeyAt.current)) return;
      const now = Date.now();
      if (!force && now - pageSince.current < PAGE_DWELL_MS) return;
      forcedAt.current = 0;

      const level = s.level === 'custom' ? 'moderate' : s.level;
      const off = new Set(s.tipCategoriesOff);
      const tipsQuiet = s.tipsQuietUntil !== null && s.tipsQuietUntil > now;
      const state = readTipState(userId);
      const sinceStart = now - sessionStart();
      const mine = (L.kpis as any)?.mine;
      const ctx: TipContext = {
        path: L.pathname,
        workdayStatus: (L.workday as any)?.session?.status ?? null,
        used: readMascotUsage(userId),
        hasOwnShortcuts: s.shortcuts.length > 0,
        remindersChanged: s.reminders.length !== 1 || JSON.stringify(s.reminders[0]) !== JSON.stringify(WATER_REMINDER),
        jetpackOn: s.level === 'custom' ? s.custom.jetpack : true,
        isLead: L.isLead,
        leaveApprovals: Number(mine?.leaveApprovals) || 0,
        ticketApprovals: Number(mine?.pendingTicketApprovals) || 0,
      };
      const fits = (t: AxelTip) => !off.has(t.category)
        && (!t.pages || t.pages.some((p) => ctx.path === p || ctx.path.startsWith(`${p}/`)))
        && (!t.when || t.when(ctx));

      // 1) a warning (also on "Little"), once a day each, spaced out
      let pick: AxelTip | undefined;
      if (force || (sinceStart >= FIRST_WARNING_AFTER_MS && now - state.lastAt >= WARNING_GAP_MS)) {
        pick = AXEL_TIPS.find((t) => t.category === 'warnings' && state.warned[t.id] !== today() && fits(t)
          && (force || t.id !== 'warn-workday' || sinceStart >= WORKDAY_WARNING_AFTER_MS));
      }
      // 2) a tip: this page first, then Axel's features, then Apex tips
      if (!pick && level !== 'little' && !tipsQuiet
        && (force || (sinceStart >= FIRST_TIP_AFTER_MS && now - state.lastAt >= TIP_GAP_MS[level]))) {
        const fresh = AXEL_TIPS.filter((t) => t.category !== 'warnings' && !state.seen.includes(t.id) && fits(t));
        pick = fresh.find((t) => t.category === 'pages') ?? fresh.find((t) => t.category === 'axel') ?? fresh[0];
      }
      if (!pick) {
        if (force) signalMascot({ kind: 'ack', text: 'No new tips for this page right now. Try another page!' });
        return;
      }
      state.lastAt = now;
      if (pick.category === 'warnings') state.warned[pick.id] = today();
      else state.seen = [...state.seen, pick.id];
      writeTipState(userId, state);
      setActive({ tip: pick, text: tipText(pick, ctx), shownAt: now, hasShowMe: !!pick.showMe?.() });
    };
    const t = window.setInterval(check, CHECK_MS);
    const onNow = () => window.setTimeout(check, 50);
    window.addEventListener(TIP_NOW_EVENT, onNow);
    return () => { window.clearInterval(t); window.removeEventListener(TIP_NOW_EVENT, onNow); };
  }, [userId]);

  // a reminder, Do not disturb or a new page puts a tip away
  useEffect(() => { if (dnd || reminderShowing) setActive(null); }, [dnd, reminderShowing]);
  useEffect(() => { setActive((a) => (a && a.tip.pages ? null : a)); }, [pathname]);

  return useMemo<MascotNotice | null>(() => {
    if (!active) return null;
    const { tip } = active;
    const warning = tip.category === 'warnings';
    const actions: MascotNotice['actions'] = [];
    if (tip.open) actions.push({ id: 'open', label: tip.open.label, primary: true });
    else if (active.hasShowMe) actions.push({ id: 'show', label: 'Show me', primary: true });
    actions.push({ id: 'got', label: 'Got it', primary: actions.length === 0 });
    actions.push({ id: 'mute', label: warning ? 'Don’t warn me about this' : 'No more like this' });
    return {
      key: `tip-${tip.id}-${active.shownAt}`,
      kicker: warning ? 'Heads up' : 'Did you know?',
      icon: warning ? <AlertTriangle /> : <Lightbulb />,
      title: tip.title,
      message: active.text,
      actions,
      onAction: (id) => {
        setActive(null);
        if (id === 'open' && tip.open) onOpen(tip.open.href);
        if (id === 'show') { const el = tip.showMe?.(); if (el) spotlight(el); }
        if (id === 'mute') onMute(tip.category);
      },
      timeoutMs: warning ? 20 * 1000 : 12 * 1000,
      onTimeout: () => setActive(null),
    };
  }, [active, onOpen, onMute]);
}
