import { NextResponse } from 'next/server';
import { requireModerator } from '../../../../../../lib/moderation';
import { limitRequest } from '../../../../../../lib/rate-limit';
import { bodyTooLarge, tooLargeJson } from '../../../../../../lib/request-guards';
import {
    ALT_FILE_MAX_BYTES,
    RunestoneAssetError,
    createRunestoneAlt,
    deleteRunestoneAlt,
    getRunestoneStatus,
} from '../../../../../../lib/runestone-assets';

export const dynamic = 'force-dynamic';

export async function POST(request) {
    const { user, error } = await requireModerator();
    if (error) return error;
    const limited = limitRequest({
        request,
        user,
        bucket: 'runestones-alts',
        limit: 60,
        windowMs: 10 * 60 * 1000,
        hint: 'Too many Runestone alt art changes. Try again shortly.',
    });
    if (limited) return limited;
    if (bodyTooLarge(request, ALT_FILE_MAX_BYTES + 1024 * 1024)) return tooLargeJson();
    try {
        const form = await request.formData();
        const file = form.get('file');
        if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
            throw new RunestoneAssetError('Choose an image to upload.', 400);
        }
        if (file.size > ALT_FILE_MAX_BYTES) {
            throw new RunestoneAssetError('That image is too large.', 413);
        }
        const cardId = Number(form.get('cardId'));
        const label = form.get('label') || '';
        const fullCard = form.get('fullCard') === '1' || form.get('fullCard') === 'true';
        const buffer = Buffer.from(await file.arrayBuffer());
        const { alt, version } = await createRunestoneAlt({
            cardId,
            label,
            fullCard,
            buffer,
            createdBy: user?.id || null,
        });
        return NextResponse.json({ ok: true, alt, version, status: await getRunestoneStatus() });
    } catch (err) {
        console.error('[runestones] alt upload failed', err);
        return NextResponse.json(
            { error: err instanceof RunestoneAssetError ? err.message : 'Could not upload the alt art.' },
            { status: err instanceof RunestoneAssetError ? err.status : 500 }
        );
    }
}

export async function DELETE(request) {
    const { user, error } = await requireModerator();
    if (error) return error;
    const limited = limitRequest({
        request,
        user,
        bucket: 'runestones-alts',
        limit: 60,
        windowMs: 10 * 60 * 1000,
        hint: 'Too many Runestone alt art changes. Try again shortly.',
    });
    if (limited) return limited;
    try {
        const id = new URL(request.url).searchParams.get('id');
        const result = await deleteRunestoneAlt(id);
        return NextResponse.json({ ...result, status: await getRunestoneStatus() });
    } catch (err) {
        console.error('[runestones] alt delete failed', err);
        return NextResponse.json(
            { error: err instanceof RunestoneAssetError ? err.message : 'Could not delete the alt art.' },
            { status: err instanceof RunestoneAssetError ? err.status : 500 }
        );
    }
}
