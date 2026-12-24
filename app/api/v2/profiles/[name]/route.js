import { NextResponse } from 'next/server';
import { getDiscordUser } from '../../../../../lib/session';
import { getPublicProfileBundle } from '../../../../../lib/profiles';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
    const { name } = await params;
    const viewer = await getDiscordUser();
    const profile = await getPublicProfileBundle(name, { viewerId: viewer ? viewer.id : null });
    if (!profile) return NextResponse.json({ error: 'not found' }, { status: 404 });
    return NextResponse.json(profile);
}
