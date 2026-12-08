import { NextResponse } from 'next/server';
import { getSpookyThemeState, isSnowThemeEnabled } from '../../../../lib/sts-builds';

// Public, tiny: lets pages that are already open notice the seasonal effects
// being switched (and the end of the one-day Spooky Month farewell) without a
// reload. The client polls it only while a decoration is on or the farewell
// prompt is still waiting, so the request stops once the events are over.
export const dynamic = 'force-dynamic';

export async function GET() {
    return NextResponse.json(
        {
            ...getSpookyThemeState(),
            snow: isSnowThemeEnabled(),
        },
        {
            headers: { 'Cache-Control': 'no-store' },
        }
    );
}
