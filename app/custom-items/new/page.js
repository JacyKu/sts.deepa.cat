import { Suspense } from 'react';
import { getItemData } from '../../_src/utils/itemsData';
import { buildStatCategories } from '../../_src/utils/items/statCategories';
import { baseItemOptionsFrom } from '../../_src/utils/items/baseItems';
import CustomItemEditor from '../../_src/components/customItems/customItemEditor';
import { CustomItemEditorSkeleton } from '../../_src/components/customItems/customItemsSkeleton';

export const metadata = {
    title: 'New Custom Item',
    description: 'Create a custom Monumenta item with your own stats and textures',
    keywords: 'Monumenta, Minecraft, MMORPG, Items, Custom Item',
    openGraph: {
        title: 'New Custom Item',
        description: 'Create a custom Monumenta item with your own stats and textures',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'New Custom Item',
        description: 'Create a custom Monumenta item with your own stats and textures',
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
