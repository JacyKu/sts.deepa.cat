import { NextResponse } from 'next/server';
import { getSpritesheetVersion } from '../../../../lib/spritesheet-version';

export const dynamic = 'force-dynamic';

// Lightweight version probe used by open browser sessions so a spritesheet
// upload immediately refreshes their CSS/map/positions without a hard reload.
export async function GET() {
    return NextResponse.json(
        { version: getSpritesheetVersion() },
        { headers: { 'Cache-Control': 'no-store' } }
    );
}
