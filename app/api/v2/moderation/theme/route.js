import { NextResponse } from 'next/server';
import { requireModerator } from '../../../../../lib/moderation';
import {
    isSnowThemeEnabled,
    isSpookyThemeEnabled,
    setSiteSetting,
    SNOW_THEME_SETTING,
    SPOOKY_ENDED_AT_SETTING,
    SPOOKY_THEME_SETTING,
} from '../../../../../lib/sts-builds';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';

// Site-wide seasonal decoration toggles (moderator only).
//   GET  /api/v2/moderation/theme -> { spooky, snow }
//   POST /api/v2/moderation/theme { spooky?: boolean, snow?: boolean }
//                                  -> { spooky, snow }
// With the Spooky Month theme off every server-rendered page hides the
// artwork and the site looks exactly like it did before the event. Switching
// it off starts a one-day farewell (see getSpookyThemeState) during which
// pages still show the art and visitors get the "End Halloween?" prompt.
// Snow is a plain on/off effect; visitors can hide either one for themselves
// in Settings -> Seasonal effects.
export const dynamic = 'force-dynamic';

export async function GET() {
    const { error } = await requireModerator();
    if (error) return error;
    return NextResponse.json({ spooky: isSpookyThemeEnabled(), snow: isSnowThemeEnabled() });
}

export async function POST(request) {
    const { error } = await requireModerator();
    if (error) return error;
    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);
    const hasSpooky = body && typeof body.spooky === 'boolean';
    const hasSnow = body && typeof body.snow === 'boolean';
    if (!hasSpooky && !hasSnow) {
        return NextResponse.json({ error: 'spooky or snow (boolean) required' }, { status: 400 });
    }
    if (hasSpooky) {
        if (body.spooky) {
            setSiteSetting(SPOOKY_THEME_SETTING, '1');
            // A fresh event: the next switch-off should prompt again.
            setSiteSetting(SPOOKY_ENDED_AT_SETTING, '');
        } else {
            // Only the first switch-off starts the farewell day; saving "off"
            // again while it is already off must not extend the window.
            if (isSpookyThemeEnabled()) setSiteSetting(SPOOKY_ENDED_AT_SETTING, String(Date.now()));
            setSiteSetting(SPOOKY_THEME_SETTING, '0');
        }
    }
    if (hasSnow) {
        setSiteSetting(SNOW_THEME_SETTING, body.snow ? '1' : '0');
    }
    return NextResponse.json({ spooky: isSpookyThemeEnabled(), snow: isSnowThemeEnabled() });
}
