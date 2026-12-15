import { getItemData, getItemDataVersion, getHistoryVersion } from '../_src/utils/itemsData';
import { groupMasterworkItems } from '../_src/utils/itemList';
import { buildSearchOptionLists } from '../_src/utils/items/searchOptionLists';
import { ItemsDataView } from '../_src/components/itemsDataView';

export const metadata = {
    title: 'Monumenta Items',
    description: 'Search Monumenta items, including their stats and lore',
    keywords: 'Monumenta, Minecraft, MMORPG, Items, Item Guide',
    openGraph: {
        title: 'Monumenta Items',
        description: 'Search Monumenta items, including their stats and lore',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Monumenta Items',
        description: 'Search Monumenta items, including their stats and lore',
        images: ['/favicon/favicon.png'],
    },
};

let previewCacheData = null;
let previewCache = null;

function getInitialPreview(itemData) {
    if (previewCacheData === itemData) return previewCache;
    const items = Object.keys(itemData).filter((name) => itemData[name].base_item != 'Written Book');
    groupMasterworkItems(items, itemData);
    const keyByItem = new Map(Object.entries(itemData).map(([key, value]) => [value, key]));
    const chosenKeys = new Set();
    for (const entry of items.slice(0, 20)) {
        if (Array.isArray(entry)) {
            for (const value of entry) {
                const key = keyByItem.get(value);
                if (key) chosenKeys.add(key);
            }
        } else {
            chosenKeys.add(entry);
        }
    }
    const previewItemData = {};
    for (const key of Object.keys(itemData)) {
        if (chosenKeys.has(key)) previewItemData[key] = itemData[key];
    }
    previewCacheData = itemData;
    previewCache = {
        itemData: previewItemData,
        totalCount: items.length,
        searchOptions: buildSearchOptionLists(itemData),
    };
    return previewCache;
}

export default async function Page() {
    const [itemData, itemsVersion, historyVersion] = await Promise.all([
        getItemData(),
        getItemDataVersion(),
        getHistoryVersion(),
    ]);
    const initialPreview = getInitialPreview(itemData);
    return (
        <ItemsDataView
            initialPreview={initialPreview}
            itemsVersion={itemsVersion}
            historyVersion={historyVersion}
        />
    );
}
