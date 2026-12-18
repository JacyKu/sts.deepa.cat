import { NextResponse } from 'next/server';
import { requireModerator } from '../../../../../../lib/moderation';
import { RunestoneAssetError, getSourceAtlas } from '../../../../../../lib/runestone-assets';

export const dynamic = 'force-dynamic';

export async function GET(request) {
    const { error } = await requireModerator();
    if (error) return error;
    try {
        const search = request.nextUrl.searchParams;
        const cardId = search.get('cardId');
        if (!cardId) throw new RunestoneAssetError('Missing card id.', 400);
        const source = await getSourceAtlas(cardId, search.get('variant'));
        return new Response(new Uint8Array(source.buffer), {
            headers: {
                'Content-Type': 'image/png',
                'Cache-Control': 'no-store',
            },
        });
    } catch (err) {
        return NextResponse.json(
            { error: err instanceof RunestoneAssetError ? err.message : 'Could not load source atlas.' },
            { status: err instanceof RunestoneAssetError ? err.status : 500 }
        );
    }
}
