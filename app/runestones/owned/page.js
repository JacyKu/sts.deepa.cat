import { getRunestoneAssetVersion } from '../../../lib/runestone-assets';
import { fetchRunestoneCards } from '../../_src/utils/runestones';
import { listOwnedCardIds } from '../../../lib/card-collection';
import { getDiscordUser } from '../../../lib/session';
import OwnedCardsView from '../../_src/components/ownedCardsView';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Owned Runestone Cards',
    description: 'Track the Monumenta Runestone cards you own.',
    openGraph: {
        title: 'Owned Runestone Cards',
        description: 'Track the Monumenta Runestone cards you own.',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Owned Runestone Cards',
        description: 'Track the Monumenta Runestone cards you own.',
        images: ['/favicon/favicon.png'],
    },
};

export default async function OwnedCardsPage() {
    const [cardData, user] = await Promise.all([fetchRunestoneCards(), getDiscordUser()]);
    return (
        <OwnedCardsView
            cards={cardData.cards}
            error={cardData.error}
            loggedIn={Boolean(user)}
            ownedCardIds={user ? listOwnedCardIds(user.id) : []}
            assetVersion={getRunestoneAssetVersion()}
        />
    );
}
