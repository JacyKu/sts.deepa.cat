import { getPageEmbedText } from '../../../lib/embed-text';
import { Suspense } from 'react';
import { getItemDataVersion, getHistoryVersion } from '../../_src/utils/itemsData';
import { ApiChangesDataView } from '../../_src/components/apiChangesDataView';
import ApiChangesSkeleton from '../../_src/components/items/apiChangesSkeleton';

const embedText = getPageEmbedText('items-changes');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    keywords: 'Monumenta, Minecraft, MMORPG, Items, API, Changes, Nerfs, Buffs',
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
        <Suspense fallback={<ApiChangesSkeleton />}>
            <ChangesView />
        </Suspense>
    );
}

async function ChangesView() {
    const [itemsVersion, historyVersion] = await Promise.all([getItemDataVersion(), getHistoryVersion()]);
    return <ApiChangesDataView itemsVersion={itemsVersion} historyVersion={historyVersion} />;
}
