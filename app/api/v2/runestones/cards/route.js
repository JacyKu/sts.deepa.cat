import { NextResponse } from 'next/server';
import { fetchRunestoneCards } from '../../../../_src/utils/runestones';

export const dynamic = 'force-dynamic';

export async function GET() {
    const { cards, error } = await fetchRunestoneCards();
    if (error) {
        return NextResponse.json({ error: 'Could not load Runestone cards.' }, { status: 502 });
    }
    return NextResponse.json({ cards });
}
