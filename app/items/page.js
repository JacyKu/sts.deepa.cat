import { headers } from 'next/headers';
import { getItemDataVersion, getHistoryVersion } from '../_src/utils/itemsData';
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

export default async function Page() {
    // Only the data versions travel in the HTML; the item database itself is
    // fetched client-side and cached until the data changes. Start that fetch
    // and JSON parse right away with an inline bootstrap script, before React
    // hydrates the page, and hand the promise to siteDataClient. Otherwise the
    // download would only start from a client effect after hydration.
    const [itemsVersion, historyVersion] = await Promise.all([getItemDataVersion(), getHistoryVersion()]);
    const itemsUrl = `/api/v2/items/all?v=${encodeURIComponent(itemsVersion)}`;
    const nonce = (await headers()).get('x-nonce') || undefined;
    const bootstrap = `(function(){try{var u=${JSON.stringify(itemsUrl)};var p=fetch(u,{credentials:'include'}).then(function(r){return r.ok?r.json():Promise.reject(new Error('HTTP '+r.status));});window.__stsItemsBootstrap={url:u,promise:p};p.catch(function(){});}catch(e){}})();`;
    return (
        <>
            <script nonce={nonce} dangerouslySetInnerHTML={{ __html: bootstrap }} />
            <ItemsDataView itemsVersion={itemsVersion} historyVersion={historyVersion} />
        </>
    );
}
