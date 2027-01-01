import { getPageEmbedText } from '../../lib/embed-text';
import { headers } from 'next/headers';
import { getItemDataVersion, getHistoryVersion } from '../_src/utils/itemsData';
import { ItemsDataView } from '../_src/components/itemsDataView';
import ItemsBootstrap from '../_src/components/itemsBootstrap';

const embedText = getPageEmbedText('items');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    keywords: 'Monumenta, Minecraft, MMORPG, Items, Item Guide',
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

export default async function Page() {
    // Only the data versions travel in the HTML; the item database itself is
    // fetched client-side and cached until the data changes. Start that fetch
    // and JSON parse right away with an inline bootstrap script, before React
    // hydrates the page, and hand the promise to siteDataClient. Otherwise the
    // download would only start from a client effect after hydration.
    const [itemsVersion, historyVersion] = await Promise.all([getItemDataVersion(), getHistoryVersion()]);
    const itemsUrl = `/api/v2/items/all?v=${encodeURIComponent(itemsVersion)}`;
    const nonce = (await headers()).get('x-nonce') || undefined;
    return (
        <>
            <ItemsBootstrap itemsUrl={itemsUrl} nonce={nonce} />
            <ItemsDataView itemsVersion={itemsVersion} historyVersion={historyVersion} />
        </>
    );
}
