import { NextResponse } from 'next/server';
import { setProfileContributor } from '../../../../../../../lib/profiles';
import { requireModerator } from '../../../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../../../lib/request-guards';

// Moderator-only Contributor badge assignment:
//   POST { contributor: boolean } -> grant or remove the badge on the user's profile
export const dynamic = 'force-dynamic';

export async function POST(request, { params }) {
    const { error } = await requireModerator();
    if (error) return error;
    const { id } = await params;
    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);
    if (!body || typeof body.contributor !== 'boolean') {
        return NextResponse.json({ error: 'contributor (boolean) required' }, { status: 400 });
    }
    const profile = setProfileContributor(id, body.contributor);
    if (!profile) {
        return NextResponse.json({ error: 'profile not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, profile });
}
