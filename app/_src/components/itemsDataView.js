'use client';

// Items view: the server passes a small preview (first visible items plus the
// search option lists) so the first screen renders immediately without
// shipping the full item database in the HTML. The full database and change
// history are fetched afterwards and update the page in place.
import dynamic from 'next/dynamic';
import React from 'react';
import ItemsSkeleton from './itemsSkeleton';
import DataLoadError from './dataLoadError';
import { loadItemData, loadItemHistory } from '../utils/siteDataClient';

const loadItemsPage = () => import('./itemsPage');
const ItemsPage = dynamic(loadItemsPage, {
    loading: () => <ItemsSkeleton />,
});

if (typeof window !== 'undefined') {
    loadItemsPage();
}

export function ItemsDataView({ itemsVersion, historyVersion, initialPreview = null }) {
    const [itemData, setItemData] = React.useState(initialPreview?.itemData || null);
    const [searchOptions] = React.useState(initialPreview?.searchOptions || null);
    const [totalCount, setTotalCount] = React.useState(initialPreview?.totalCount ?? null);
    const [error, setError] = React.useState(null);
    const [history, setHistory] = React.useState(null);

    React.useEffect(() => {
        if (!itemsVersion || itemsVersion === 'none') return undefined;
        let active = true;
        loadItemData(itemsVersion)
            .then((data) => {
                if (!active) return;
                setItemData(data);
                setTotalCount(null);
            })
            .catch((err) => {
                if (active && !initialPreview) {
                    setError(String(err && err.message ? err.message : err));
                }
            });
        return () => {
            active = false;
        };
    }, [initialPreview, itemsVersion]);

    React.useEffect(() => {
        if (!itemData || !historyVersion || historyVersion === 'none') return undefined;
        let active = true;
        const start = () => {
            loadItemHistory(historyVersion)
                .then((historyData) => {
                    if (active) setHistory(historyData);
                })
                .catch(() => {});
        };
        const idleId =
            typeof window.requestIdleCallback === 'function'
                ? window.requestIdleCallback(start, { timeout: 1500 })
                : window.setTimeout(start, 0);
        return () => {
            active = false;
            if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
            else window.clearTimeout(idleId);
        };
    }, [itemData, historyVersion]);

    if (error) return <DataLoadError message={error} />;
    if (!itemData) return <ItemsSkeleton />;
    // Removed items have no tile, so their records stay on the API changes
    // page only (keeps the already large items payload from growing).
    const itemHistory = {};
    for (const [key, records] of Object.entries((history && history.items) || {})) {
        if (itemData[key] && Array.isArray(records) && records.length > 0) itemHistory[key] = records;
    }
    return (
        <ItemsPage
            itemData={itemData}
            itemHistory={itemHistory}
            searchOptions={searchOptions}
            totalCount={totalCount}
        />
    );
}
