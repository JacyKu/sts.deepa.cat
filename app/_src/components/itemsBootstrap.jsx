'use client';

import React from 'react';
import { useServerInsertedHTML } from 'next/navigation';
import { itemsBootstrapScript } from '../utils/itemsBootstrap';

// Starts the versioned item-data fetch during server rendering only. Using
// useServerInsertedHTML keeps the inline script out of the client RSC payload
// (React warns about script tags rendered on the client); on client-side
// navigation siteDataClient fetches the data through its own cache instead.
export default function ItemsBootstrap({ itemsUrl, nonce }) {
    useServerInsertedHTML(() => (
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: itemsBootstrapScript(itemsUrl) }} />
    ));
    return null;
}
