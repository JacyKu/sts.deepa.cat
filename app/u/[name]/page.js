import { notFound } from 'next/navigation';
import PublicProfileView from '../../_src/components/publicProfileView';
import { getDiscordUser } from '../../../lib/session';
import { getProfileByName, getPublicProfileBundle } from '../../../lib/profiles';
import { getSkillsVersion, getCzVersion } from '../../_src/utils/itemsData';
import { getRunestoneAssetVersion } from '../../../lib/runestone-assets';
import { fetchRunestoneCards } from '../../_src/utils/runestones';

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
    const profile = name ? getProfileByName(name) : null;
    const displayName = profile ? profile.display_name || profile.name : '';
    const title = profile ? `${displayName} - Spare the Sympathy` : 'Profile not found';
    const description = profile
        ? `View ${displayName}'s builds, decks and leaderboard positions on Spare the Sympathy.`
        : 'Spare the Sympathy player profile';
    return {
        title,
        description,
        openGraph: { title, description, images: [{ url: '/favicon/favicon.png' }] },
        twitter: { title, description, images: ['/favicon/favicon.png'] },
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
