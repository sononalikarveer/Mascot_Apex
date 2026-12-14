'use client';

// Runs your own Alt shortcuts (Settings → Mascot → Keyboard shortcuts).
// Axel's own moves go to him as a request; a break or meeting opens the same
// dialog as the dashboard buttons. The wheel's Break / Meeting shortcuts come
// here too (requestAxelPause).

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { pollWhileHealthy } from '@apex/shared-auth';
import { requestMascot } from '@apex/shared-ui/components/mascot-signal';
import { BreakModal } from '@/components/workday/BreakModal';
import { MeetingStartModal } from '@/components/workday/MeetingStartModal';
import { workdayApi } from '@/lib/api';
import { readWheelSlot, useMascotShortcuts } from './mascot-shortcuts';
import type { MascotDnd, MascotShortcut } from './mascot-settings';

const PAUSE_EVENT = 'apex:axel-pause';
/** Open the Break or Meeting dialog (the same as the dashboard buttons). */
export function requestAxelPause(kind: 'break' | 'meeting') {
  window.dispatchEvent(new CustomEvent(PAUSE_EVENT, { detail: kind }));
}

export function AxelShortcuts({ userId, shortcuts, dnd, startDnd, endDnd, dndDefault, mascotOn, onJump }: {
  userId: string | undefined;
  /** Axel is on screen (Settings → Show Axel); if not, wheel-slot shortcuts run here. */
  mascotOn: boolean;
  onJump: (href: string) => void;
  shortcuts: MascotShortcut[];
  dnd: MascotDnd;
  startDnd: (minutes: number | null) => void;
  endDnd: () => void;
  dndDefault: number;
}) {
  const queryClient = useQueryClient();
  const [pause, setPause] = useState<'break' | 'meeting' | null>(null);
  const { data } = useQuery({
    queryKey: ['workday-today'],
    queryFn: () => workdayApi.getToday() as Promise<any>,
    refetchInterval: pollWhileHealthy(60_000),
    staleTime: 0,
    enabled: !!userId,
  });
  const working = (data as any)?.session?.status === 'WORKING';

  const askPause = (action: 'break' | 'meeting') => {
    if (!working) { toast(action === 'break' ? 'Start work first to take a tracked break.' : 'Start work first to begin a meeting.'); return; }
    setPause(action);
  };
  const askPauseRef = useRef(askPause);
  askPauseRef.current = askPause;
  useEffect(() => {
    const onPause = (e: Event) => { const kind = (e as CustomEvent).detail; if (kind === 'break' || kind === 'meeting') askPauseRef.current(kind); };
    window.addEventListener(PAUSE_EVENT, onPause);
    return () => window.removeEventListener(PAUSE_EVENT, onPause);
  }, []);

  useMascotShortcuts(shortcuts, (action) => {
    if (action.startsWith('slot:')) {
      const index = Number(action.slice(5));
      if (mascotOn) { requestMascot({ action: 'slot', index }); return; }
      const slot = userId ? readWheelSlot(userId, index) : null; // Axel is off: do it here
      if (slot?.href) onJump(slot.href); else slot?.run?.();
      return;
    }
    switch (action) {
      case 'dnd': if (dnd) endDnd(); else startDnd(dndDefault); return;
      case 'summon': requestMascot({ action: 'summon' }); return;
      case 'wheel': requestMascot({ action: 'wheel' }); return;
      case 'hide': requestMascot({ action: 'toggle-hide' }); return;
      case 'break':
      case 'meeting':
        askPause(action);
        return;
      default:
    }
  });

  const started = () => { setPause(null); queryClient.invalidateQueries({ queryKey: ['workday-today'] }); };
  return (
    <>
      {pause === 'break' && <BreakModal onClose={() => setPause(null)} onBreakStarted={started} />}
      {pause === 'meeting' && <MeetingStartModal onClose={() => setPause(null)} onStarted={started} />}
    </>
  );
}
