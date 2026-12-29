import { NextResponse } from 'next/server';
import { createNotification, listNotifications, NOTIFICATION_TYPES } from '../../../../../lib/sts-builds';
import { requireModerator } from '../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';

// Moderator-only announcements - same storage as the bot's /notify command,
// so they appear in the site's notification bar on the next page load.
export const dynamic = 'force-dynamic';

export async function GET() {
    const { error } = await requireModerator();
    if (error) return error;
    return NextResponse.json({ notifications: listNotifications(50) });
}

export async function POST(request) {
    const { user, error } = await requireModerator();
    if (error) return error;
    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);
    const message = body && typeof body.message === 'string' ? body.message.trim().slice(0, 500) : '';
    if (!message) {
        return NextResponse.json({ error: 'message is required' }, { status: 400 });
    }
    const type = body && NOTIFICATION_TYPES.includes(body.type) ? body.type : 'info';
    const author = user.globalName || user.username || 'Moderator';
    const notification = createNotification(message, author, type);
    return NextResponse.json({ notification }, { status: 201 });
}
