import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import {
    decodeBuildParam,
    encodeBuildParam,
    getBuildItemHashes,
    getBuildTokenVersion,
} from '../../../../_src/utils/builder/buildUrlCodec';
import { sanitizeBuildTokenForStorage } from '../../../../_src/utils/builder/buildTokenGuard';
import { getItemData, getSkillsData } from '../../../../_src/utils/itemsData';
import {
    getBuild,
    saveBuild,
    uniqueBuildName,
    mergeReferencedCustomItems,
    isDuplicateNameError,
} from '../../../../../lib/sts-builds';
import { computeBuildSummary, hasBadWords } from '../../../../../lib/public-builds';
import { sanctionBlockForId } from '../../../../../lib/moderation';
import { getDiscordUser } from '../../../../../lib/session';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';

// Mirrors the client-side import parsing (app/_src/components/builder/
// buildImportBar.js): accept a bare token, an old ?build=... URL, or a full
// URL whose /builder path carries the token. The resulting string is decoded
// to the canonical legacy build query and re-encoded with the current token
// format - the exact decoder/encoder the builder import bar uses.
function parseBuildLink(raw) {
    let str = String(raw || '').trim();
    if (!str) return null;
    try {
        if (str.includes('?build=')) {
            const qIdx = str.indexOf('?');
            const paramStr = str.slice(qIdx + 1);
            const params = new URLSearchParams(paramStr);
            str = params.get('build') || '';
            if (!(str.includes('=') && str.includes('&')) && paramStr.includes('=')) {
                // legacy query was spread across raw params (build=m=A&o=B style)
                str = paramStr.replace(/^build=/, '');
            }
        } else if (/^https?:\/\//i.test(str)) {
            const idx = str.lastIndexOf('/builder');
            if (idx === -1) return null;
            str = str.slice(idx + '/builder'.length);
            str = str.replace(/^[/?]/, '');
            const qIdx = str.indexOf('?');
            if (qIdx !== -1) str = str.slice(0, qIdx);
            const fIdx = str.indexOf('#');
            if (fIdx !== -1) str = str.slice(0, fIdx);
        }
        str = decodeURIComponent(str);
    } catch (e) {
        return null;
    }
    str = str.trim();
    const valid = str.startsWith('v1_') || str.startsWith('z:') || (str.includes('=') && str.includes('&'));
    return valid ? str : null;
}

// A saved-build short link (/b/<id> or /b/v<version>/<id>, bare or as a full
// URL) resolves to the row's token instead of a raw token payload.
function parseShortLinkId(raw) {
    let str = String(raw || '').trim();
    try {
        str = decodeURIComponent(str);
    } catch (e) {
        return null;
    }
    const m = str.match(/(?:\/|^)b(?:\/v\d+)?\/([A-Za-z0-9_-]+)(?:[?#].*)?$/);
    return m ? m[1] : null;
}

// The STS site and its dev deployment have separate databases, so a saved
// link (/b/<id>) only resolves on the site that minted it. Full links to the
// other site are proxied to its convert endpoint (with just the path, so the
// other instance treats it as local and never bounces it back).
const KNOWN_STS_HOSTS = new Set(['sts.deepa.cat', 'www.sts.deepa.cat', 'dev.deepa.cat']);

function remoteConvertUrl(link, currentHostname) {
    let url;
    try {
        url = new URL(link);
    } catch (e) {
        return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const hostname = url.hostname.toLowerCase();
    if (!KNOWN_STS_HOSTS.has(hostname)) return null;
    if (hostname === String(currentHostname || '').toLowerCase()) return null;
    // Always https on the default port: `url.host` would preserve an arbitrary
    // port on the allowlisted host.
    return `https://${hostname}/api/v2/builds/convert?link=${encodeURIComponent(url.pathname + url.search)}`;
}

export async function GET(request) {
    let link = request.nextUrl.searchParams.get('link') || '';
    if (!link.trim()) {
        return NextResponse.json({ error: 'no build link given' }, { status: 400 });
    }

    // A link that points at the other STS deployment (sts.deepa.cat vs
    // dev.deepa.cat) is resolved by that site, so saved links can be imported
    // from one another.
    const remote = remoteConvertUrl(link, request.nextUrl.hostname);
    if (remote) {
        try {
            const res = await fetch(remote, {
                headers: { accept: 'application/json' },
                redirect: 'manual',
                signal: AbortSignal.timeout(8000),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok || !data || !data.token) {
                return NextResponse.json(
                    { error: (data && data.error) || 'could not read that build link' },
                    { status: res.status === 200 ? 502 : res.status }
                );
            }
            return NextResponse.json(data);
        } catch (e) {
            return NextResponse.json({ error: 'could not reach the other site' }, { status: 502 });
        }
    }

    // A lone build id is treated as its /b/<id> short link (the import bar
    // accepts a bare id the same way the database search does).
    if (
        !link.includes('/') &&
        !link.includes('=') &&
        !link.startsWith('v1_') &&
        !link.startsWith('z:') &&
        /^[A-Za-z0-9_-]{4,40}$/.test(link.trim())
    ) {
        link = '/b/' + link.trim();
    }

    // Saved-build short links resolve straight to the stored token (no
    // re-encoding needed - the builder keeps working on the DB row).
    const shortId = parseShortLinkId(link);
    if (shortId) {
        const row = getBuild(shortId);
        if (!row) {
            return NextResponse.json({ error: 'build not found' }, { status: 404 });
        }
        // Private builds are only convertible by their owner (or the browser
        // that created an anonymous one), matching the card/skills routes.
        if (row.is_public !== 1) {
            const user = await getDiscordUser();
            const creatorToken = request.cookies.get(`sts-build-owner-${shortId}`)?.value || null;
            const isOwner = Boolean(user && row.user_id && user.id === row.user_id);
            const isCreator = Boolean(!row.user_id && creatorToken && creatorToken === row.creator_token);
            if (!isOwner && !isCreator) {
                return NextResponse.json({ error: 'build not found' }, { status: 404 });
            }
        }
        const tokenVersion = getBuildTokenVersion(row.token);
        const url = tokenVersion ? `/b/v${tokenVersion}/${row.id}` : `/b/${row.id}`;
        // The token cannot carry the delve infusions / Revelation / basic
        // infusions, so hand the caller the row's saved state too. The import
        // bar stashes it for the builder, which lets a build be imported from
        // the other STS site with everything intact.
        const saved = row.parsedState || {};
        const state = {
            infusions: saved.infusions && typeof saved.infusions === 'object' ? saved.infusions : {},
            revelation: Boolean(saved.revelation),
        };
        if (saved.points && typeof saved.points === 'object') {
            state.points = saved.points;
        }
        if (saved.basicInfusions && typeof saved.basicInfusions === 'object') {
            state.basicInfusions = saved.basicInfusions;
        }
        if (saved.globalInfusions && typeof saved.globalInfusions === 'object') {
            state.globalInfusions = saved.globalInfusions;
        }
        return NextResponse.json({ token: row.token, url, state });
    }

    const token = parseBuildLink(link);
    if (!token) {
        return NextResponse.json({ error: 'could not read that build link' }, { status: 400 });
    }

    // Decode to the canonical legacy build string, then re-encode as a
    // current token. Binary tokens hash item names, so the item data is
    // needed to recover them (same lookup the builder page performs).
    const itemData = await getItemData();
    const legacy = decodeBuildParam(token, itemData);
    if (!legacy) {
        return NextResponse.json({ error: 'invalid build' }, { status: 400 });
    }
    const converted = encodeBuildParam(legacy);
    if (!converted) {
        return NextResponse.json({ error: 'could not convert that build' }, { status: 400 });
    }
    return NextResponse.json({ token: converted, url: '/builder/' + converted });
}

// Bot-only: convert/import a build link on behalf of a Discord user, copying
// the result into a newly owned private build. Used by the Discord bot's
// /convert command so old links (and short /b/<id> links) can be claimed.
export async function POST(request) {
    const expected = process.env.STS_BOT_API_KEY;
    if (!expected) {
        return NextResponse.json({ error: 'not configured' }, { status: 503 });
    }
    const auth = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!auth || !timingSafeEqualStr(auth, expected)) {
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'invalid request' }, { status: 400 });
    }
    let link = typeof body.link === 'string' ? body.link.trim() : '';
    if (!link) {
        return NextResponse.json({ error: 'no build link given' }, { status: 400 });
    }
    const discordId = body.discord_id == null ? '' : String(body.discord_id);
    if (!/^[0-9]+$/.test(discordId)) {
        return NextResponse.json({ error: 'invalid discord_id' }, { status: 400 });
    }
    const blocked = sanctionBlockForId(discordId);
    if (blocked) return blocked;

    const requestedName = typeof body.name === 'string' ? body.name.trim() : '';
    if (requestedName && hasBadWords(requestedName)) {
        return NextResponse.json({ error: 'profanity' }, { status: 400 });
    }
    const notes = typeof body.notes === 'string' ? body.notes : null;

    let token = null;
    let rawToken = null;
    let stateSource = null;

    // A link pointing at the other STS deployment is resolved there first (GET
    // only, so the two sites never bounce a request back and forth), then the
    // returned token/state is saved locally.
    const remote = remoteConvertUrl(link, request.nextUrl.hostname);
    if (remote) {
        try {
            const res = await fetch(remote, {
                headers: { accept: 'application/json' },
                redirect: 'manual',
                signal: AbortSignal.timeout(8000),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok || !data || !data.token) {
                return NextResponse.json(
                    { error: (data && data.error) || 'could not read that build link' },
                    { status: res.status === 200 ? 502 : res.status }
                );
            }
            token = data.token;
            stateSource = data.state && typeof data.state === 'object' ? data.state : null;
        } catch (e) {
            return NextResponse.json({ error: 'could not reach the other site' }, { status: 502 });
        }
    } else {
        // A lone build id is treated as its /b/<id> short link, matching GET.
        if (
            !link.includes('/') &&
            !link.includes('=') &&
            !link.startsWith('v1_') &&
            !link.startsWith('z:') &&
            /^[A-Za-z0-9_-]{4,40}$/.test(link)
        ) {
            link = '/b/' + link;
        }

        const shortId = parseShortLinkId(link);
        if (shortId) {
            const row = getBuild(shortId);
            if (!row) {
                return NextResponse.json({ error: 'build not found' }, { status: 404 });
            }
            // Public builds may be copied; a private build only by its owner,
            // with the bot acting for that Discord user.
            if (row.is_public !== 1) {
                const isOwner = Boolean(row.user_id && String(row.user_id) === discordId);
                if (!isOwner) {
                    return NextResponse.json({ error: 'build not found' }, { status: 404 });
                }
            }
            token = row.token;
            stateSource = row.parsedState || {};
        } else {
            const parsed = parseBuildLink(link);
            if (!parsed) {
                return NextResponse.json({ error: 'could not read that build link' }, { status: 400 });
            }
            rawToken = parsed;
        }
    }

    if (rawToken && rawToken.length > 8192) {
        return NextResponse.json({ error: 'invalid build' }, { status: 400 });
    }
    if (!rawToken && (typeof token !== 'string' || !token || token.length > 2048)) {
        return NextResponse.json({ error: 'invalid build' }, { status: 400 });
    }

    const [itemData, skillsData] = await Promise.all([getItemData(), getSkillsData()]);

    if (rawToken) {
        // Decode/encode with the same codec as GET, resolving the Discord
        // owner's referenced custom items so binary tokens keep them.
        const decodeData = mergeReferencedCustomItems(itemData, discordId, getBuildItemHashes(rawToken));
        const legacy = decodeBuildParam(rawToken, decodeData);
        if (!legacy) {
            return NextResponse.json({ error: 'invalid build' }, { status: 400 });
        }
        const converted = encodeBuildParam(legacy);
        if (!converted) {
            return NextResponse.json({ error: 'could not convert that build' }, { status: 400 });
        }
        token = converted;
    }

    // Same storage validation / summary pipeline as POST /api/v2/builds.
    const summaryData = mergeReferencedCustomItems(itemData, discordId, getBuildItemHashes(token));
    const sanitized = sanitizeBuildTokenForStorage(token, summaryData, skillsData);
    if (!sanitized.ok) {
        return NextResponse.json({ error: 'invalid build' }, { status: 400 });
    }
    const storedToken = sanitized.token;

    const saved = stateSource && typeof stateSource === 'object' ? stateSource : {};
    const state = {
        token: storedToken,
        infusions: saved.infusions && typeof saved.infusions === 'object' ? saved.infusions : {},
        points: saved.points && typeof saved.points === 'object' ? saved.points : {},
        revelation: Boolean(saved.revelation),
        basicInfusions: saved.basicInfusions && typeof saved.basicInfusions === 'object' ? saved.basicInfusions : {},
        globalInfusions:
            saved.globalInfusions && typeof saved.globalInfusions === 'object' ? saved.globalInfusions : {},
    };

    const buildName = requestedName ? uniqueBuildName(discordId, requestedName) : null;
    const summary = computeBuildSummary(storedToken, summaryData, skillsData);
    let result;
    try {
        result = saveBuild({
            state,
            userId: discordId,
            name: buildName,
            notes,
            summary,
            forceNew: true,
        });
    } catch (error) {
        if (isDuplicateNameError(error)) {
            return NextResponse.json({ error: 'duplicate' }, { status: 409 });
        }
        throw error;
    }
    if (!result) {
        return NextResponse.json({ error: 'invalid build' }, { status: 400 });
    }

    const tokenVersion = getBuildTokenVersion(storedToken);
    const savedRow = getBuild(result.id);
    return NextResponse.json({
        id: result.id,
        url: tokenVersion ? `/b/v${tokenVersion}/${result.id}` : `/b/${result.id}`,
        version: savedRow ? savedRow.revision || 1 : null,
        name: buildName,
        owned: true,
    });
}

function timingSafeEqualStr(a, b) {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}
