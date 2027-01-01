import { getPageEmbedText } from '../../lib/embed-text';
import { Suspense } from 'react';
import { getItemDataVersion } from '../_src/utils/itemsData';
import { CompareDataView } from '../_src/components/compareDataView';
import CompareSkeleton from '../_src/components/compareSkeleton';

const embedText = getPageEmbedText('compare');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    openGraph: {
        siteName: 'SPARE THE SYMPATHY',
        type: 'website',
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

export default async function Page() {
    const itemsVersion = await getItemDataVersion();
    return (
        <Suspense fallback={<CompareSkeleton />}>
            <CompareDataView itemsVersion={itemsVersion} />
        </Suspense>
    );
}
