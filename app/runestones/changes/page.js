import { getPageEmbedText } from '../../../lib/embed-text';
import { Suspense } from 'react';
import { getRunestoneHistoryVersion } from '../../_src/utils/itemsData';
import { RunestoneChangesDataView } from '../../_src/components/runestoneChangesDataView';
import RunestoneChangesSkeleton from '../../_src/components/runestones/runestoneChangesSkeleton';

const embedText = getPageEmbedText('runestones-changes');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    keywords: 'Monumenta, Minecraft, MMORPG, Runestones, Cards, API, Changes, Nerfs, Buffs',
    openGraph: {
        title: embedText.title,
        description: embedText.description,
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        card: 'summary',
        title: embedText.title,
        description: embedText.description,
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
