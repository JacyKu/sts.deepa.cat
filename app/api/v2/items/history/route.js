import { compressedJsonResponse, stableWrapper } from '../../../../../lib/compressed-json';
import { getItemHistory } from '../../../../_src/utils/itemsData';

const summaryCache = new WeakMap();

// The items page only needs the change count and latest date for each tile
// until a history panel is opened; the full archive stores a complete item
// snapshot per change and is several megabytes. Keep that summary cached per
// parsed history object (the data helper already caches the parsed file per
// mtime).
function getHistorySummary(history) {
    if (!history || !history.items) return { updatedAt: null, items: {} };
    let summary = summaryCache.get(history);
    if (!summary) {
        const items = {};
        for (const [key, records] of Object.entries(history.items)) {
            if (!Array.isArray(records) || records.length === 0) continue;
            let lastAt = records[0]?.at ?? null;
            for (const record of records) {
                if (record?.at && String(record.at) > String(lastAt)) lastAt = record.at;
            }
            items[key] = { count: records.length, lastAt };
        }
        summary = { updatedAt: history.updatedAt ?? null, items };
        summaryCache.set(history, summary);
    }
    return summary;
}

// The item stat-change archive (public/items/item-history.json). Versioned +
// immutable like the other data endpoints, and compressed/cached the same way.
//   ?summary=1  - counts/latest dates only, for the items page list
//   ?item=<key> - full change records for one item, loaded on expansion
export async function GET(request) {
    const history = await getItemHistory();
    const url = new URL(request.url);
    const versioned = Boolean(url.searchParams.get('v'));
    const headers = { 'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=300' };
    const itemKey = url.searchParams.get('item');
    if (itemKey !== null) {
        const records = history && history.items ? history.items[itemKey] : null;
        return compressedJsonResponse({ records: Array.isArray(records) ? records : null }, { request, headers });
    }
    if (url.searchParams.get('summary') === '1') {
        return compressedJsonResponse(stableWrapper('history', getHistorySummary(history)), { request, headers });
    }
    return compressedJsonResponse(stableWrapper('history', history), { request, headers });
}
