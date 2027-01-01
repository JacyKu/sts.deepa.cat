import { getPageEmbedText } from '../../../lib/embed-text';
import { Suspense } from 'react';
import { getItemData } from '../../_src/utils/itemsData';
import { buildStatCategories } from '../../_src/utils/items/statCategories';
import { baseItemOptionsFrom } from '../../_src/utils/items/baseItems';
import CustomItemEditor from '../../_src/components/customItems/customItemEditor';
import { CustomItemEditorSkeleton } from '../../_src/components/customItems/customItemsSkeleton';

const embedText = getPageEmbedText('custom-items-new');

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
        <Suspense fallback={<CustomItemEditorSkeleton />}>
            <CustomItemEditorView />
        </Suspense>
    );
}

async function CustomItemEditorView() {
    const itemData = await getItemData();
    return (
        <CustomItemEditor
            statCategories={buildStatCategories(itemData)}
            baseItemOptions={baseItemOptionsFrom(itemData)}
        />
    );
}
