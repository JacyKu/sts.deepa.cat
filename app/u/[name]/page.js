import { getPageEmbedText } from '../../../lib/embed-text';
import { notFound } from 'next/navigation';
import PublicProfileView from '../../_src/components/publicProfileView';
import { getDiscordUser } from '../../../lib/session';
import { getProfileEmbedInfo, getPublicProfileBundle } from '../../../lib/profiles';
import { getSkillsVersion, getCzVersion } from '../../_src/utils/itemsData';
import { getRunestoneAssetVersion } from '../../../lib/runestone-assets';
import { fetchRunestoneCards } from '../../_src/utils/runestones';
import { formatDateString } from '../../_src/utils/dateFormat';

export const dynamic = 'force-dynamic';

function decodeName(value) {
    if (typeof value !== 'string') return '';
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

export async function generateMetadata({ params }) {
    const resolved = await params;
    const name = decodeName(resolved?.name);
    const info = name ? getProfileEmbedInfo(name) : null;
    const pageText = getPageEmbedText('profile');
    if (!info) {
        const title = 'Profile not found';
        const description = pageText.description;
        return {
            title,
            description,
            openGraph: { title, description, images: [{ url: '/favicon/favicon.png' }] },
            twitter: { card: 'summary', title, description, images: ['/favicon/favicon.png'] },
        };
    }
    const labels = pageText.labels || {};
    const details = [];
    if (info.name && info.name.toLowerCase() !== String(info.displayName || '').toLowerCase()) {
        details.push(`${labels.username || 'Username'}: ${info.name}`);
    }
    if (info.createdAt) {
        const joined = formatDateString(info.createdAt, { spaceToT: true });
        if (joined) details.push(`${labels.joined || 'Joined'}: ${joined}`);
    }
    const countLabels = [
        ['publicBuilds', labels.publicBuilds || 'Public builds'],
        ['favouriteBuilds', labels.favouriteBuilds || 'Favourite builds'],
        ['decks', labels.decks || 'Runestone decks'],
        ['customItems', labels.customItems || 'Custom items'],
    ];
    for (const [key, label] of countLabels) {
        const value = info.counts ? info.counts[key] : null;
        if (value === null || value === undefined) continue;
        details.push(`${label}: ${value}`);
    }
    const description = [pageText.description, details.length > 0 ? details.join('\n') : '']
        .filter(Boolean)
        .join('\n');
    const title = `${info.displayName} - ${pageText.title}`;
    const imageUrl = info.avatarUrl || '/favicon/favicon.png';
    return {
        title,
        description,
        openGraph: { title, description, images: [{ url: imageUrl }] },
        twitter: { card: 'summary', title, description, images: [imageUrl] },
    };
}

export default async function ProfilePage({ params }) {
    const resolved = await params;
    const name = decodeName(resolved?.name);
    let viewer = null;
    try {
        viewer = await getDiscordUser();
    } catch {
        viewer = null;
    }
    const profile = name ? await getPublicProfileBundle(name, { viewerId: viewer?.id ?? null }) : null;
    if (!profile) notFound();
    const [skillsVersion, czVersion, cardData] = await Promise.all([
        getSkillsVersion(),
        getCzVersion(),
        fetchRunestoneCards(),
    ]);
    return (
        <PublicProfileView
            profile={profile}
            skillsVersion={skillsVersion}
            czVersion={czVersion}
            cards={cardData.cards}
            assetVersion={getRunestoneAssetVersion()}
        />
    );
}
