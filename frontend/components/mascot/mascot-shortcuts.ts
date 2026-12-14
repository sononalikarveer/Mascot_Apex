'use client';

// Your own keyboard shortcuts for Axel and Apex: always Alt (+ Shift) plus a
// letter G–Z or a number 1–9, so they never clash with Windows, the browser or
// Apex's own shortcuts. They do nothing while you are typing in a text box.

import { useEffect, useRef } from 'react';
import { AXEL_QUICK_ACTIONS } from './axel-wheel';
import type { MascotShortcut } from './mascot-settings';

/** Taken by Windows, the browser or Apex: never allowed. */
const BLOCKED: Record<string, string> = {
  KeyA: 'Alt+A already calls Axel.',
  KeyK: 'Alt+K already opens quick actions.',
  KeyW: 'Alt+W already opens Axel’s wheel.',
  KeyD: 'Alt+D jumps to the browser’s address bar.',
  KeyE: 'Alt+E opens the browser menu.',
  KeyF: 'Alt+F opens the browser menu.',
};
/** Used by some browsers' menus (Firefox): allowed, with a note. */
const MENU_KEYS = new Set(['KeyV', 'KeyS', 'KeyT', 'KeyH']);

const isLetter = (code: string) => /^Key[A-Z]$/.test(code);
const isDigit = (code: string) => /^Digit[1-9]$/.test(code);

/** "Alt+N", "Alt+Shift+3". */
export function shortcutLabel(k: { code: string; shift: boolean }): string {
  const key = isLetter(k.code) ? k.code.slice(3) : isDigit(k.code) ? k.code.slice(5) : k.code;
  return `Alt+${k.shift ? 'Shift+' : ''}${key}`;
}

export type ShortcutCheck = { ok: true; warning?: string } | { ok: false; reason: string };

/** Can this key be used (and is it free)? */
export function checkShortcut(k: { code: string; shift: boolean }, others: MascotShortcut[]): ShortcutCheck {
  if (!isLetter(k.code) && !isDigit(k.code)) return { ok: false, reason: 'Use a letter or a number with Alt.' };
  if (!k.shift && BLOCKED[k.code]) return { ok: false, reason: BLOCKED[k.code] };
  if (isLetter(k.code) && k.code < 'KeyG' && !k.shift) return { ok: false, reason: 'Alt+A to Alt+F are used by the browser or Apex. Try G to Z, or a number.' };
  const taken = others.find((o) => o.code === k.code && o.shift === k.shift);
  if (taken) return { ok: false, reason: `${shortcutLabel(k)} is already one of your shortcuts.` };
  if (k.shift) return { ok: true, warning: 'If you switch keyboard languages with Alt+Shift, this may switch it too.' };
  if (MENU_KEYS.has(k.code)) return { ok: true, warning: `Some browsers (Firefox) use ${shortcutLabel(k)} for a menu; Apex will use it instead.` };
  return { ok: true };
}

/** The wheel's outer slot names, as you set them up (for choosing a shortcut). */
export function readWheelSlotLabels(userId: string): string[] {
  const defaults = AXEL_QUICK_ACTIONS.slice(0, 8).map((a) => a.label);
  try {
    const raw = JSON.parse(window.localStorage.getItem(`apex.mascot.wheel.${userId}`) ?? 'null');
    if (!raw || !Array.isArray(raw.slots)) return defaults;
    return Array.from({ length: 8 }, (_, i) => {
      const s = raw.slots[i];
      if (s === null || s === undefined) return '';
      if (typeof s === 'string') return AXEL_QUICK_ACTIONS.find((a) => a.id === s)?.label ?? '';
      return typeof s.label === 'string' ? s.label : '';
    });
  } catch {
    return defaults;
  }
}

/** One of the wheel's outer slots as you set it up (default action, own link, or empty). */
export function readWheelSlot(userId: string, index: number): { label: string; href?: string; run?: () => void } | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(`apex.mascot.wheel.${userId}`) ?? 'null');
    const s = raw && Array.isArray(raw.slots) ? raw.slots[index] : AXEL_QUICK_ACTIONS[index]?.id;
    if (s === null || s === undefined) return null;
    if (typeof s === 'string') return AXEL_QUICK_ACTIONS.find((a) => a.id === s) ?? null;
    return typeof s.href === 'string' ? { label: s.label, href: s.href } : null;
  } catch {
    return AXEL_QUICK_ACTIONS[index] ?? null;
  }
}

/** Everything a shortcut can do, with names for the settings page. */
export function shortcutActions(slotLabels: string[]): { id: string; label: string }[] {
  return [
    ...slotLabels.map((label, i) => ({ id: `slot:${i}`, label: `Wheel slot ${i + 1}: ${label || '(empty)'}` })),
    { id: 'dnd', label: 'Do not disturb (on / off)' },
    { id: 'summon', label: 'Call Axel over / send him home' },
    { id: 'wheel', label: 'Open Axel’s quick-access wheel' },
    { id: 'hide', label: 'Show / hide Axel' },
    { id: 'break', label: 'Take a break' },
    { id: 'meeting', label: 'Start a meeting' },
  ];
}

const typingIn = (el: Element | null) => {
  const h = el as HTMLElement | null;
  return !!h && (h.tagName === 'INPUT' || h.tagName === 'TEXTAREA' || h.tagName === 'SELECT' || h.isContentEditable);
};

/** Listen for your shortcuts and run their action. */
export function useMascotShortcuts(shortcuts: MascotShortcut[], run: (action: string) => void) {
  const latest = useRef({ shortcuts, run });
  latest.current = { shortcuts, run };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      if (typingIn(document.activeElement)) return;
      const hit = latest.current.shortcuts.find((k) => k.code === e.code && k.shift === e.shiftKey);
      if (!hit) return;
      e.preventDefault();
      latest.current.run(hit.action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
