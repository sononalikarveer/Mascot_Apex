'use client';

// Which of Axel's features someone has already used (in this browser), so he
// only suggests the ones they have not tried yet.

export type MascotFeature = 'wheel' | 'jetpack' | 'summon' | 'dnd' | 'palette';

const usageKey = (userId: string) => `apex.mascot.used.${userId}`;

export function readMascotUsage(userId: string): Set<string> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(usageKey(userId)) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function markMascotUsed(userId: string | undefined, feature: MascotFeature) {
  if (!userId) return;
  const used = readMascotUsage(userId);
  if (used.has(feature)) return;
  used.add(feature);
  try { window.localStorage.setItem(usageKey(userId), JSON.stringify([...used])); } catch { /* storage blocked */ }
}
