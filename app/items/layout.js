import { getItemDataVersion } from '../_src/utils/itemsData';

export default async function ItemsLayout({ children }) {
    const itemsVersion = await getItemDataVersion();
    const itemsUrl = itemsVersion
        ? `/api/v2/items/all?v=${encodeURIComponent(itemsVersion)}`
        : '/api/v2/items/all';
    return (
        <>
            <link rel="preload" as="fetch" href={itemsUrl} crossOrigin="use-credentials" />
            {children}
        </>
    );
}
