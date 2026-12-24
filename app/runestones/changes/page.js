import { Suspense } from 'react';
import { getRunestoneHistoryVersion } from '../../_src/utils/itemsData';
import { RunestoneChangesDataView } from '../../_src/components/runestoneChangesDataView';
import RunestoneChangesSkeleton from '../../_src/components/runestones/runestoneChangesSkeleton';

export const metadata = {
    title: 'Monumenta Runestone Changes (Experimental)',
    description: 'New, removed and changed Monumenta Runestone cards recorded from the API.',
    keywords: 'Monumenta, Minecraft, MMORPG, Runestones, Cards, API, Changes, Nerfs, Buffs',
    openGraph: {
        title: 'Monumenta Runestone Changes (Experimental)',
        description: 'New, removed and changed Monumenta Runestone cards recorded from the API.',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Monumenta Runestone Changes (Experimental)',
        description: 'New, removed and changed Monumenta Runestone cards recorded from the API.',
        images: ['/favicon/favicon.png'],
    },
};

export default function Page() {
    return (
        <Suspense fallback={<RunestoneChangesSkeleton />}>
            <ChangesView />
        </Suspense>
    );
}

async function ChangesView() {
    const runestoneHistoryVersion = await getRunestoneHistoryVersion();
    return <RunestoneChangesDataView runestoneHistoryVersion={runestoneHistoryVersion} />;
}
