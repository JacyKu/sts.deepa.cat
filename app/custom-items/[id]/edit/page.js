import { Suspense } from 'react';
import { getItemData } from '../../../_src/utils/itemsData';
import { buildStatCategories } from '../../../_src/utils/items/statCategories';
import { baseItemOptionsFrom } from '../../../_src/utils/items/baseItems';
import CustomItemEditor from '../../../_src/components/customItems/customItemEditor';
import { CustomItemEditorSkeleton } from '../../../_src/components/customItems/customItemsSkeleton';

export const metadata = {
    title: 'Edit Custom Item',
    description: 'Edit a custom Monumenta item',
    keywords: 'Monumenta, Minecraft, MMORPG, Items, Custom Item',
    openGraph: {
        title: 'Edit Custom Item',
        description: 'Edit a custom Monumenta item',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Edit Custom Item',
        description: 'Edit a custom Monumenta item',
        images: ['/favicon/favicon.png'],
    },
};

export default function Page({ params }) {
    return (
        <Suspense fallback={<CustomItemEditorSkeleton />}>
            <CustomItemEditorView params={params} />
        </Suspense>
    );
}

async function CustomItemEditorView({ params }) {
    const { id } = await params;
    const itemData = await getItemData();
    return (
        <CustomItemEditor
            itemId={id}
            statCategories={buildStatCategories(itemData)}
            baseItemOptions={baseItemOptionsFrom(itemData)}
        />
    );
}
