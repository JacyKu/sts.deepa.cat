import { NextResponse } from 'next/server';
import { getDiscordUser } from '../../../../../lib/session';
import { sanctionBlock } from '../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';
import { CLOUD_SETTINGS_BODY_LIMIT, getCloudSettings, saveCloudSettings } from '../../../../../lib/cloud-settings';

export const dynamic = 'force-dynamic';

// GET /api/v2/account/settings -> { enabled, settings, updatedAt }
// PUT /api/v2/account/settings { enabled, settings } -> same shape
//
// Optional cloud-synced site settings. Requires Discord login; off by default.
// Turning sync off clears the stored cloud copy.
export async function GET() {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    return NextResponse.json(getCloudSettings(user.id));
}

export async function PUT(request) {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    if (bodyTooLarge(request, CLOUD_SETTINGS_BODY_LIMIT)) return tooLargeJson();

    const body = await request.json().catch(() => null);
    if (!body || typeof body.enabled !== 'boolean') {
        return NextResponse.json({ error: 'enabled must be a boolean' }, { status: 400 });
    }
    if (!body.enabled) {
        const result = saveCloudSettings(user.id, { enabled: false });
        if (result.error) return NextResponse.json({ error: result.error }, { status: 500 });
        return NextResponse.json(result);
    }

    const result = saveCloudSettings(user.id, { enabled: true, settings: body.settings });
    if (result.error) {
        const status = /too large/.test(result.error) ? 413 : result.error === 'save failed' ? 500 : 400;
        return NextResponse.json({ error: result.error }, { status });
    }
    return NextResponse.json(result);
}
