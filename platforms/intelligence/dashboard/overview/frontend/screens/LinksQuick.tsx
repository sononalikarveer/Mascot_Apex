'use client';

// Quick links ("Daily essentials") as a pop-up (Axel's wheel): the same
// section as in the Quick access panel — five cards, more under "Show more",
// up to 20 links, edited with the pencil.

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dashboardApi } from '../api';
import { EssentialsSection } from './EssentialsSection';
import type { HomeWorkspace } from './home-types';

export function LinksQuick({ userId, onStatus }: { userId: string; onStatus?: (line: string) => void }) {
  const { data } = useQuery({
    queryKey: ['home-workspace', userId],
    queryFn: () => dashboardApi.getHomeWorkspace() as Promise<HomeWorkspace>,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const set = (data?.essentials ?? []).filter((l) => l.url).length;
  useEffect(() => { if (data) onStatus?.(`${set} ${set === 1 ? 'link' : 'links'} · only you see them`); }, [data, set, onStatus]);
  return <EssentialsSection userId={userId} />;
}
