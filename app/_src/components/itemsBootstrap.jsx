import { itemsBootstrapScript } from '../utils/itemsBootstrap';

// Starts the versioned item-data fetch during server rendering. The inline
// script is emitted directly from the server component so it appears once in
// the HTML; the script itself also ignores duplicate executions in case a
// streamed chunk re-renders it.
export default function ItemsBootstrap({ itemsUrl, nonce }) {
    return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: itemsBootstrapScript(itemsUrl) }} />;
}
