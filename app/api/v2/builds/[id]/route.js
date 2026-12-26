import { NextResponse } from 'next/server';
import {
    getBuild,
    updateBuild,
    updateBuildState,
    deleteBuild,
    setBuildPublic,
    uniqueBuildName,
    mergeReferencedCustomItems,
    isDuplicateNameError,
    preferredAuthorAvatar,
    getCardAuthorName,
} from '../../../../../lib/sts-builds';
import { computeBuildSummary, hasBadWords, hasProfanity } from '../../../../../lib/public-builds';
import { getDiscordUser, getAnonymousPreference, appUrl } from '../../../../../lib/session';
import { sanctionBlock } from '../../../../../lib/moderation';
import { getBuildTokenVersion, getBuildItemHashes } from '../../../../_src/utils/builder/buildUrlCodec';
import { sanitizeBuildTokenForStorage } from '../../../../_src/utils/builder/buildTokenGuard';
import { getItemData, getSkillsData } from '../../../../_src/utils/itemsData';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';
import { warmEmbedImage } from '../../../../../lib/embed-warm';

export async function GET(request, { params }) {
    const p = await params;
    const row = getBuild(p.id);
    if (!row) {
        return NextResponse.json({ error: 'build not found' }, { status: 404 });
    }

    // Redirect to the canonical short link. appUrl pins the public origin
    // (STS_PUBLIC_BASE_URL) so the redirect never leaks a proxy host
    // (e.g. localhost:6678) to the client.
    const tokenVersion = getBuildTokenVersion(row.token) ?? '';
    return NextResponse.redirect(appUrl(request.url, `/b/v${tokenVersion}/${p.id}`));
}

export async function PATCH(request, { params }) {
    const p = await params;
    const user = await getDiscordUser();
    // Banned/suspended accounts may browse but not edit or (de)publicise.
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);

    // Editing a saved build keeps the same link: the state (token + infusions
    // + levels + revelation) is written in place. Only the owner of an owned row, or
    // the creator (cookie) of an anonymous row, may do this - anyone else
    // gets a 403 so the client forks into a new build instead of overwriting
    // someone else's.
    if (body?.state) {
        const token = typeof body.state.token === 'string' ? body.state.token : '';
        if (!token || token.length > 2048) {
            return NextResponse.json({ error: 'invalid token' }, { status: 400 });
        }
        const [itemData, skillsData] = await Promise.all([getItemData(), getSkillsData()]);
        // Referenced custom items only resolve for signed-in savers (see the
        // create route): signed-out edits cannot keep them.
        const summaryData = mergeReferencedCustomItems(
            itemData,
            user ? user.id : null,
            user ? getBuildItemHashes(token) : null
        );
        const sanitized = sanitizeBuildTokenForStorage(token, summaryData, skillsData);
        if (!sanitized.ok) {
            return NextResponse.json({ error: 'invalid build' }, { status: 400 });
        }
        const storedToken = sanitized.token;
        const update = {
            state: {
                token: storedToken,
                infusions: body.state.infusions && typeof body.state.infusions === 'object' ? body.state.infusions : {},
                points: body.state.points && typeof body.state.points === 'object' ? body.state.points : {},
                revelation: Boolean(body.state.revelation),
                basicInfusions:
                    body.state.basicInfusions && typeof body.state.basicInfusions === 'object'
                        ? body.state.basicInfusions
                        : {},
                globalInfusions:
                    body.state.globalInfusions && typeof body.state.globalInfusions === 'object'
                        ? body.state.globalInfusions
                        : {},
            },
        };
        if (body.name !== undefined) {
            // null is the builder's default (unnamed) build: clear the stored
            // display name instead of treating it as "name not supplied".
            if (body.name === null) {
                update.name = null;
            } else {
                const name = typeof body.name === 'string' ? body.name.trim() : '';
                if (!name) return NextResponse.json({ error: 'invalid name' }, { status: 400 });
                if (hasBadWords(name)) return NextResponse.json({ error: 'profanity' }, { status: 400 });
                update.name = name;
            }
        }
        if (body.notes !== undefined && body.notes !== null) {
            update.notes = typeof body.notes === 'string' ? body.notes : '';
        }
        const summary = computeBuildSummary(storedToken, summaryData, skillsData);
        const row = getBuild(p.id);
        const wantsPublic = body.publicise !== undefined ? Boolean(body.publicise) : row && row.is_public === 1;
        // Check the name/notes the build will actually carry: request fields
        // when supplied, otherwise the stored ones. A private build saved with
        // a blocked name must not become public through a state-only save.
        if (
            wantsPublic &&
            hasProfanity({
                name: update.name !== undefined ? update.name : row?.name,
                notes: update.notes !== undefined ? update.notes : row?.notes,
                token: storedToken,
                itemData: summaryData,
            })
        ) {
            return NextResponse.json({ error: 'profanity' }, { status: 400 });
        }
        // Build names are unique per account: a name the account already uses
        // on another build gets " (2)", " (3)", ... appended automatically.
        // This also covers claiming an anonymous row whose name collides with
        // one of the account's builds. Other accounts may share the name.
        if (row && user) {
            const wanted = update.name !== undefined ? update.name : row.name;
            if (wanted) update.name = uniqueBuildName(user.id, wanted, p.id);
        }
        // Refresh the denormalized card/filter columns on every save. Private
        // builds are not listed publicly, but "My Builds" still renders their
        // class/spec/skills from these columns; leaving them stale made a
        // renamed class/skill layout disagree with the token until reopening.
        if (row) {
            update.summary = summary;
        }
        const creatorToken = request.cookies.get(`sts-build-owner-${p.id}`)?.value || null;
        let saved;
        try {
            saved = updateBuildState(p.id, user ? user.id : null, creatorToken, update);
        } catch (error) {
            if (isDuplicateNameError(error)) {
                return NextResponse.json({ error: 'duplicate' }, { status: 409 });
            }
            throw error;
        }
        if (!saved) {
            return NextResponse.json({ error: 'build not found or not yours' }, { status: 403 });
        }
        // Publicise / adjust anonymity as part of the same save when asked.
        if (body.publicise !== undefined && user) {
            // Account-wide anonymity preference is the default unless the
            // request explicitly overrides it per build.
            const anonymous = body.anonymous !== undefined ? Boolean(body.anonymous) : await getAnonymousPreference();
            setBuildPublic(p.id, user.id, creatorToken, {
                isPublic: Boolean(body.publicise),
                anonymous,
                authorName: getCardAuthorName(user.id, user.globalName || user.username),
                authorAvatar: preferredAuthorAvatar(user.id, user.avatar),
                summary,
            });
        }
        // savedToAccount tells the client the build is (now) attached to the
        // signed-in account - an anonymous row edited with its creator token
        // gets claimed onto the account by the update above. `name` is the
        // final name (may carry a " (2)" suffix) when one was sent, and
        // `version` the build's revision (?v= for the copied link).
        const savedRow = getBuild(p.id);
        // Pre-render the embed card for the new revision so Discord's first
        // crawl is a cache hit.
        warmEmbedImage(p.id, savedRow ? savedRow.revision || 1 : null);
        return NextResponse.json({
            ok: true,
            savedToAccount: Boolean(user),
            name: update.name,
            version: savedRow ? savedRow.revision || 1 : null,
        });
    }

    // Publicise / de-publicise a build. Requires a signed-in Discord user who
    // owns the build (or holds the creator token of an anonymous row).
    if (body?.publicise !== undefined) {
        const sessionUser = await getDiscordUser();
        if (!sessionUser) {
            return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
        }
        const row = getBuild(p.id);
        if (!row) {
            return NextResponse.json({ error: 'build not found' }, { status: 404 });
        }
        const isPublic = Boolean(body.publicise);
        // Account-wide anonymity preference is the default unless the request
        // explicitly overrides it per build.
        const anonymous = body.anonymous !== undefined ? Boolean(body.anonymous) : await getAnonymousPreference();
        // Start both reads early; the profanity gate only needs the item data.
        const itemDataPromise = getItemData();
        const skillsPromise = getSkillsData();
        if (isPublic) {
            // Never surface builds whose name/notes carry blocked words.
            if (hasProfanity({ name: row.name, notes: row.notes, token: row.token, itemData: await itemDataPromise })) {
                return NextResponse.json({ error: 'profanity' }, { status: 400 });
            }
        }
        const [itemData, skillsData] = await Promise.all([itemDataPromise, skillsPromise]);
        const summary = computeBuildSummary(row.token, itemData, skillsData);
        const creatorToken = request.cookies.get(`sts-build-owner-${p.id}`)?.value || null;
        const ok = setBuildPublic(p.id, sessionUser.id, creatorToken, {
            isPublic,
            anonymous,
            authorName: getCardAuthorName(sessionUser.id, sessionUser.globalName || sessionUser.username),
            authorAvatar: preferredAuthorAvatar(sessionUser.id, sessionUser.avatar),
            summary,
        });
        if (!ok) {
            return NextResponse.json({ error: 'build not found or not yours' }, { status: 403 });
        }
        // The publicise angle changes the card (public badge/author bar), so
        // pre-render the new revision too.
        const warmRow = getBuild(p.id);
        warmEmbedImage(p.id, warmRow ? warmRow.revision || 1 : null);
        return NextResponse.json({ ok: true, isPublic, anonymous });
    }

    // Metadata-only update (name / notes) stays owner-only.
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const update = {};
    if (body?.name !== undefined) {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name) {
            return NextResponse.json({ error: 'invalid name' }, { status: 400 });
        }
        if (hasBadWords(name)) {
            return NextResponse.json({ error: 'profanity' }, { status: 400 });
        }
        update.name = name;
    }
    if (body?.notes !== undefined) {
        update.notes = typeof body.notes === 'string' ? body.notes : '';
    }
    if (Object.keys(update).length === 0) {
        return NextResponse.json({ error: 'nothing to update' }, { status: 400 });
    }

    // Renaming/annotating a public build must pass the same profanity gate as
    // publicising it: otherwise a blocked name could be applied after the
    // build is already listed in the public database.
    const current = getBuild(p.id);
    if (current && current.is_public === 1) {
        const itemData = await getItemData();
        if (
            hasProfanity({
                name: update.name !== undefined ? update.name : current.name,
                notes: update.notes !== undefined ? update.notes : current.notes,
                token: current.token,
                itemData,
            })
        ) {
            return NextResponse.json({ error: 'profanity' }, { status: 400 });
        }
    }

    // Renaming: names are unique per account, so a name the account already
    // uses on another build gets " (2)", " (3)", ... appended (unchanged
    // names pass through). Other accounts may share the name.
    if (update.name !== undefined) {
        update.name = uniqueBuildName(user.id, update.name, p.id);
    }

    let saved;
    try {
        saved = updateBuild(p.id, user.id, update);
    } catch (error) {
        if (isDuplicateNameError(error)) {
            return NextResponse.json({ error: 'duplicate' }, { status: 409 });
        }
        throw error;
    }
    if (!saved) {
        return NextResponse.json({ error: 'build not found or not yours' }, { status: 404 });
    }
    // Return the final name (may carry a " (2)" suffix) and the revision the
    // client uses to refresh its share link / address bar.
    const savedRow = getBuild(p.id);
    // A notes/name edit bumps the revision: pre-render the card for it.
    warmEmbedImage(p.id, savedRow ? savedRow.revision || 1 : null);
    return NextResponse.json({
        ok: true,
        name: update.name,
        version: savedRow ? savedRow.revision || 1 : null,
    });
}

export async function DELETE(request, { params }) {
    const p = await params;
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    // Banned/suspended accounts may browse but not delete content either.
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    if (!deleteBuild(p.id, user.id)) {
        return NextResponse.json({ error: 'build not found or not yours' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
}
