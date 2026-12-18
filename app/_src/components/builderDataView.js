'use client';

// Data view for the builder and the saved-build links (/b/<id>). Importing the
// builder statically keeps its code in the route bundle so it downloads in
// parallel with the item data instead of waiting for a post-hydration dynamic
// import; the shell is still server-rendered as a skeleton until data arrives.
import BuilderPage from './builderPage';
import BuilderSkeleton from './builderSkeleton';
import DataLoadError from './dataLoadError';
import { setSiteDataVersions, useSiteData } from '../utils/siteDataClient';

function mergeExtras(itemData, extraItems) {
    if (!extraItems || Object.keys(extraItems).length === 0) return itemData;
    return { ...itemData, ...extraItems };
}

export function BuilderDataView({ initialItemData, itemsVersion, skillsVersion, czVersion, extraItems, ...props }) {
    setSiteDataVersions({ items: itemsVersion, skills: skillsVersion, cz: czVersion });
    if (initialItemData) {
        return <BuilderPage {...props} itemData={mergeExtras(initialItemData, extraItems)} />;
    }
    return (
        <BuilderDataLoader
            itemsVersion={itemsVersion}
            skillsVersion={skillsVersion}
            czVersion={czVersion}
            extraItems={extraItems}
            {...props}
        />
    );
}

function BuilderDataLoader({ itemsVersion, extraItems, ...props }) {
    const { itemData, error } = useSiteData({ itemDataVersion: itemsVersion });
    if (error) return <DataLoadError message={error} />;
    if (!itemData) return <BuilderSkeleton />;
    return <BuilderPage {...props} itemData={mergeExtras(itemData, extraItems)} />;
}
