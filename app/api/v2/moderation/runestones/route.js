import { NextResponse } from 'next/server';
import { requireModerator } from '../../../../../lib/moderation';
import { limitRequest } from '../../../../../lib/rate-limit';
import {
    RunestoneAssetError,
    getRunestoneStatus,
    importRunestonePack,
    importRunestonePackFromMonuFiles,
} from '../../../../../lib/runestone-assets';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';

export const dynamic = 'force-dynamic';

export async function GET() {
    const { error } = await requireModerator();
    if (error) return error;
    try {
        return NextResponse.json(await getRunestoneStatus());
    } catch (err) {
        return NextResponse.json(
            {
                error:
                    err instanceof RunestoneAssetError ? err.message : 'Could not load Runestone texturepack status.',
            },
            { status: err instanceof RunestoneAssetError ? err.status : 500 }
        );
    }
}

export async function POST(request) {
    const { user, error } = await requireModerator();
    if (error) return error;
    const limited = limitRequest({
        request,
        user,
        bucket: 'runestones-import',
        limit: 6,
        windowMs: 10 * 60 * 1000,
        hint: 'Too many Runestone texturepack imports. Try again shortly.',
    });
    if (limited) return limited;
    try {
        const contentType = request.headers.get('content-type') || '';
        let status;
        if (contentType.includes('multipart/form-data')) {
            if (bodyTooLarge(request, 82 * 1024 * 1024)) return tooLargeJson();
            const form = await request.formData();
            const file = form.get('file');
            if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
                throw new RunestoneAssetError('Choose a Runestone texturepack zip to upload.', 400);
            }
            if (file.size > 80 * 1024 * 1024) {
                throw new RunestoneAssetError('That Runestone texturepack is too large.', 413);
            }
            const buffer = Buffer.from(await file.arrayBuffer());
            status = await importRunestonePack(buffer, { sourceName: file.name || 'upload.zip' });
        } else {
            if (bodyTooLarge(request)) return tooLargeJson();
            const body = await request.json().catch(() => null);
            if (!body || body.source !== 'monu') {
                throw new RunestoneAssetError('Choose a texturepack zip or use the Monu files source.', 400);
            }
            status = await importRunestonePackFromMonuFiles();
        }
        return NextResponse.json({ ok: true, status });
    } catch (err) {
        console.error('[runestones] import failed', err);
        return NextResponse.json(
            { error: err instanceof RunestoneAssetError ? err.message : 'Could not import the Runestone texturepack.' },
            { status: err instanceof RunestoneAssetError ? err.status : 500 }
        );
    }
}
