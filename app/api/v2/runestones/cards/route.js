import { NextResponse } from 'next/server';
import { fetchRunestoneCards } from '../../../../_src/utils/runestones';
import { publicCacheHeaders } from '../../../../../lib/http-cache';

export const dynamic = 'force-dynamic';

export async function GET() {
    const { cards, error } = await fetchRunestoneCards();
    if (error) {
        return NextResponse.json(
            { error: 'Could not load Runestone cards.' },
            { status: 502, headers: { 'Cache-Control': 'no-store' } }
        );
    }
    return NextResponse.json(
        { cards },
        {
            headers: publicCacheHeaders(
                'public, max-age=60, stale-while-revalidate=300',
                'public, max-age=300, stale-while-revalidate=600'
            ),
        }
    );
}
