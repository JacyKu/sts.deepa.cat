import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { getDiscordUser, resolveProfileAvatar } from '../../../../../../lib/session';
import { sanctionBlock } from '../../../../../../lib/moderation';
import { getUserAvatar, deleteUserAvatar } from '../../../../../../lib/sts-builds';
import { publicCacheHeaders } from '../../../../../../lib/http-cache';

// Serves an uploaded profile picture. Public: the picture appears on public
// build cards, so anyone with the URL may fetch it. The stored mime is always
// one of the sniffed image types, and ids are random, so responses are
// immutable-cacheable.
const RESIZE_SIZES = new Set([64, 128, 256, 512]);

export async function GET(request, { params }) {
    const { id } = await params;
    const row = getUserAvatar(id);
    if (!row) {
        return new NextResponse(null, { status: 404 });
    }
    let data = row.data;
    let contentType = row.mime;
    const rawSize = Number(new URL(request.url).searchParams.get('size'));
    if (RESIZE_SIZES.has(rawSize)) {
        try {
            data = await sharp(Buffer.from(row.data))
                .resize(rawSize, rawSize, { fit: 'cover' })
                .png()
                .toBuffer();
            contentType = 'image/png';
        } catch {
            // Fall back to the original image if resizing fails.
        }
    }
    return new NextResponse(new Uint8Array(data), {
        headers: {
            'Content-Type': contentType,
            ...publicCacheHeaders('public, max-age=31536000, immutable'),
            'X-Content-Type-Options': 'nosniff',
        },
    });
}

// Remove one of the account's uploaded pictures. If it was the active one,
// the account falls back to its Discord avatar.
export async function DELETE(_request, { params }) {
    const { id } = await params;
    const user = await getDiscordUser();
    // Banned/suspended accounts may browse but not change their pictures.
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    if (!deleteUserAvatar(id, user.id)) {
        return NextResponse.json({ error: 'not found' }, { status: 404 });
    }
    const avatar = resolveProfileAvatar(user);
    return NextResponse.json({
        ok: true,
        avatarSource: avatar.avatarSource,
        avatarUrl: avatar.avatarUrl,
        uploadedAvatars: avatar.uploadedAvatars,
    });
}
