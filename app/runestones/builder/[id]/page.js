import { getPageEmbedText } from '../../../../lib/embed-text';
import { getRunestoneAssetVersion } from '../../../../lib/runestone-assets';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import DeckBuilder from '../../../_src/components/deckBuilder';
import { fetchRunestoneCards } from '../../../_src/utils/runestones';
import { getDeck, getDeckRevision } from '../../../../lib/sts-decks';
import { getDiscordUser } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

function parseRevision(value) {
    const raw = Array.isArray(value) ? value[0] : value;
    if (raw === undefined || raw === null) return null;
    return /^\d+$/.test(String(raw)) ? Number(raw) : null;
}

function deckMetadata(name, deckId, revision) {
    const pageText = getPageEmbedText('runestones-builder');
    const title = name ? `${name} - ${pageText.title}` : pageText.title;
    const description = pageText.description;
    const image = {
        url: `/api/v2/og?deck=${encodeURIComponent(deckId)}&v=${revision}`,
        width: 1200,
        height: 630,
    };
    return {
        metadataBase: new URL(process.env.STS_PUBLIC_BASE_URL || 'https://sts.deepa.cat'),
        title,
        description,
        openGraph: {
            title,
            description,
            siteName: 'Spare the Sympathy',
            type: 'website',
            images: [image],
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
            images: [image.url],
        },
    };
}

export async function generateMetadata({ params, searchParams }) {
    const p = await params;
    const sp = (await searchParams) || {};
    const row = getDeck(p.id, { includeDeleted: true });
    if (!row) return { title: getPageEmbedText('runestones-builder').title };
    const requested = parseRevision(sp.v);
    const currentRevision = Number(row.revision) || 1;
    let name = row.name || '';
    let shownRevision = currentRevision;
    if (requested && requested !== currentRevision) {
        const snapshot = getDeckRevision(row.id, requested);
        if (snapshot) {
            name = snapshot.name || name;
            shownRevision = requested;
        }
    }
    return deckMetadata(name, row.id, shownRevision);
}

export default async function SavedDeckPage({ params, searchParams }) {
    const p = await params;
    const sp = (await searchParams) || {};
    const row = getDeck(p.id, { includeDeleted: true });
    if (!row) redirect('/runestones/builder');

    const currentRevision = Number(row.revision) || 1;
    const requested = parseRevision(sp.v);
    if (row.id !== p.id || requested === null) {
        redirect(`/runestones/builder/${row.id}?v=${currentRevision}`);
    }
    if (requested > currentRevision) {
        redirect(`/runestones/builder/${row.id}?v=${currentRevision}`);
    }

    let revision = currentRevision;
    let state = row.parsedState;
    let name = row.name || '';
    let isSnapshot = false;
    if (requested !== currentRevision) {
        const snapshot = getDeckRevision(row.id, requested);
        if (!snapshot) redirect(`/runestones/builder/${row.id}?v=${currentRevision}`);
        revision = snapshot.revision;
        state = snapshot.parsedState;
        name = snapshot.name || row.name || '';
        isSnapshot = true;
    }

    const [user, cookieStore, cardData] = await Promise.all([
        getDiscordUser(),
        cookies(),
        fetchRunestoneCards(),
    ]);
    const creatorToken = cookieStore.get(`sts-deck-owner-${row.id}`)?.value || null;
    const isOwner = Boolean(user && row.user_id && user.id === row.user_id);
    const isCreator = Boolean(
        !row.user_id && creatorToken && row.creator_token && creatorToken === row.creator_token
    );
    const canEdit = !row.deleted_at && !isSnapshot && (isOwner || isCreator);
    const canManageRevisions = !row.deleted_at && (isOwner || isCreator);

    return (
        <DeckBuilder
            cards={cardData.cards}
            error={cardData.error}
            assetVersion={getRunestoneAssetVersion()}
        savedDeck={{
                id: row.id,
                name,
                state,
                revision,
                currentRevision,
                canEdit,
                isSnapshot,
                deleted: Boolean(row.deleted_at),
                savedToAccount: Boolean(row.user_id),
                isPublic: row.is_public === 1,
                anonymous: row.anonymous === 1,
                canManageRevisions,
                revisionHistoryPublic: row.revision_history_public === 1,
            }}
        />
    );
}
