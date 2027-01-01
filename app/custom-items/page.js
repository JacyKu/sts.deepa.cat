import { getPageEmbedText } from '../../lib/embed-text';
import { Suspense } from 'react';
import { getItemData } from '../_src/utils/itemsData';
import { buildStatCategories } from '../_src/utils/items/statCategories';
import { baseItemOptionsFrom } from '../_src/utils/items/baseItems';
import CustomItemsPage from '../_src/components/customItems/customItemsPage';
import CustomItemsSkeleton from '../_src/components/customItems/customItemsSkeleton';

const embedText = getPageEmbedText('custom-items');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    keywords: 'Monumenta, Minecraft, MMORPG, Items, Custom Item',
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
        <Suspense fallback={<CustomItemsSkeleton />}>
            <CustomItemsView />
        </Suspense>
    );
}

async function CustomItemsView() {
    const itemData = await getItemData();
    return (
        <CustomItemsPage
            statCategories={buildStatCategories(itemData)}
            baseItemOptions={baseItemOptionsFrom(itemData)}
        />
    );
}
