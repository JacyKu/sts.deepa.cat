import { NextResponse } from 'next/server';
import { getLinkByUuid, verifyModToken } from '../../../../../lib/sts-builds';
import { isModerator, sanctionBlockForId } from '../../../../../lib/moderation';
import { readZipEntries } from '../../../../../lib/zip-reader';
import { ItemTextureUploadError, importItemTextureDump } from '../../../../../lib/item-texture-upload';
import { limitRequest } from '../../../../../lib/rate-limit';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';

// Moderator-only upload of a game-dumped item texture spritesheet.
//
// The mod authenticates with its linked Minecraft UUID + the per-install
// device token bound at link time. A UUID alone cannot upload, and only
// linked accounts that are actually STS moderators are allowed to replace
// the live spritesheets.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 32 * 1024 * 1024;
const MAX_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;

function authorizeTextureUpload(request) {
    const uuid = (request.headers.get('x-sts-uuid') || '').trim();
    const deviceToken = request.headers.get('x-sts-device-token') || '';
    const link = getLinkByUuid(uuid);
    if (!link) {
        return {
            response: NextResponse.json(
                { error: 'not linked', hint: 'Run /sts link in-game and confirm the link in your browser first.' },
                { status: 401 }
            ),
        };
    }
    if (!verifyModToken(uuid, deviceToken)) {
        return {
            response: NextResponse.json(
                { error: 'invalid device token', hint: 'Re-link in-game: run /sts link and confirm again.' },
                { status: 401 }
            ),
        };
    }
    if (!isModerator(link.discord_id)) {
        return {
            response: NextResponse.json(
                { error: 'moderator only', hint: 'Only STS moderators can upload item textures.' },
                { status: 403 }
            ),
        };
    }
    const blocked = sanctionBlockForId(link.discord_id);
    if (blocked) return { response: blocked };
    return { uuid, link };
}

// Cheap preflight used by the mod before it starts dumping textures: verifies
// link, device token, moderator role and sanctions without requiring a body.
export async function GET(request) {
    const auth = authorizeTextureUpload(request);
    if (auth.response) return auth.response;
    return NextResponse.json({ ok: true, canUploadTextures: true }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request) {
    const auth = authorizeTextureUpload(request);
    if (auth.response) return auth.response;
    const { link } = auth;

    const limited = limitRequest({
        request,
        user: { id: link.discord_id },
        bucket: 'item-texture-upload',
        limit: 6,
        windowMs: 10 * 60 * 1000,
        hint: 'Too many texture uploads, try again shortly.',
    });
    if (limited) return limited;

    if (bodyTooLarge(request, MAX_BODY_BYTES)) return tooLargeJson();
    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('application/zip') && !contentType.startsWith('application/octet-stream')) {
        return NextResponse.json({ error: 'expected application/zip body' }, { status: 415 });
    }

    let archive;
    try {
        archive = Buffer.from(await request.arrayBuffer());
    } catch {
        return NextResponse.json({ error: 'could not read upload' }, { status: 400 });
    }
    if (archive.length === 0) {
        return NextResponse.json({ error: 'empty upload' }, { status: 400 });
    }

    let entries;
    try {
        entries = readZipEntries(archive, {
            maxEntries: 10,
            maxEntrySize: MAX_ENTRY_BYTES,
            maxUncompressedSize: MAX_UNCOMPRESSED_BYTES,
        });
    } catch (error) {
        return NextResponse.json(
            { error: 'invalid archive', detail: error?.message || 'Could not read ZIP archive.' },
            { status: 400 }
        );
    }

    const manifestBuffer = entries.get('itemsheet-manifest.json');
    const sheetBuffer = entries.get('itemsheet.png');
    const animSheetBuffer = entries.get('itemsheet-anim.png');
    if (!manifestBuffer || !sheetBuffer || !animSheetBuffer) {
        return NextResponse.json(
            {
                error: 'incomplete dump',
                detail: 'The archive must contain itemsheet-manifest.json, itemsheet.png and itemsheet-anim.png.',
            },
            { status: 400 }
        );
    }

    try {
        const result = await importItemTextureDump({ manifestBuffer, sheetBuffer, animSheetBuffer });
        return NextResponse.json({ ok: true, ...result });
    } catch (error) {
        if (error instanceof ItemTextureUploadError) {
            return NextResponse.json({ error: error.message }, { status: error.status || 400 });
        }
        console.error('[item-texture-upload] Unexpected failure:', error);
        return NextResponse.json({ error: 'could not import item textures' }, { status: 500 });
    }
}
