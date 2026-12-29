import { NextResponse } from 'next/server';
import { requireModerator } from '../../../../../../lib/moderation';
import { limitRequest } from '../../../../../../lib/rate-limit';
import { RunestoneAssetError, resetCardPosition, saveCardPosition } from '../../../../../../lib/runestone-assets';
import { bodyTooLarge, tooLargeJson } from '../../../../../../lib/request-guards';

export const dynamic = 'force-dynamic';

export async function POST(request) {
    const { user, error } = await requireModerator();
    if (error) return error;
    const limited = limitRequest({
        request,
        user,
        bucket: 'runestones-position',
        limit: 120,
        windowMs: 10 * 60 * 1000,
        hint: 'Too many Runestone card position updates. Try again shortly.',
    });
    if (limited) return limited;
    try {
        if (bodyTooLarge(request)) return tooLargeJson();
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== 'object') throw new RunestoneAssetError('Invalid request body.', 400);
        const result = body.reset ? await resetCardPosition(body.cardId) : await saveCardPosition(body);
        return NextResponse.json({ ok: true, ...result });
    } catch (err) {
        return NextResponse.json(
            { error: err instanceof RunestoneAssetError ? err.message : 'Could not update card image position.' },
            { status: err instanceof RunestoneAssetError ? err.status : 500 }
        );
    }
}
