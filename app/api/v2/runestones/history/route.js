import { compressedJsonResponse, stableWrapper } from '../../../../../lib/compressed-json';
import { getRunestoneHistory } from '../../../../_src/utils/itemsData';

// The Runestone card change archive (public/items/runestone-history.json).
// Versioned + immutable like the other data endpoints, and compressed/cached
// the same way.
export async function GET(request) {
    const history = await getRunestoneHistory();
    const versioned = Boolean(new URL(request.url).searchParams.get('v'));
    return compressedJsonResponse(stableWrapper('history', history), {
        request,
        headers: { 'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=300' },
    });
}
