'use client';

// Client-side data view: the page renders a small shell server-side and the
// big data files (item database, history) are fetched from the versioned,
// immutably cached API endpoints instead of being inlined into every page's
// HTML. Importing the page view directly keeps its chunk in this route's
// initial scripts, so it is already parsed by the time the item data arrives
// instead of adding a second network round trip after the data resolves.
import ItemsSkeleton from './itemsSkeleton';
import DataLoadError from './dataLoadError';
import ItemsPage from './itemsPage';
import { setSiteDataVersions, useItemsPageData } from '../utils/siteDataClient';

export function ItemsDataView({ itemsVersion, historyVersion }) {
    setSiteDataVersions({ history: historyVersion });
    const { itemData, history, error } = useItemsPageData({
        itemDataVersion: itemsVersion,
        historyVersion,
    });
    if (error) return <DataLoadError message={error} />;
    if (!itemData) return <ItemsSkeleton />;
    // Removed items have no tile, so their records stay on the API changes
    // page only. The summary only carries each item's change count and latest
    // date; full records are fetched per item when its panel is expanded.
    const itemHistory = {};
    for (const [key, summary] of Object.entries((history && history.items) || {})) {
        if (itemData[key] && summary && summary.count > 0) itemHistory[key] = summary;
    }
    return <ItemsPage itemData={itemData} itemHistory={itemHistory} />;
}
