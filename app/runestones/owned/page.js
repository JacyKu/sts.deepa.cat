import { getPageEmbedText } from '../../../lib/embed-text';
import { getRunestoneAssetVersion } from '../../../lib/runestone-assets';
import { fetchRunestoneCards } from '../../_src/utils/runestones';
import { listOwnedCardIds } from '../../../lib/card-collection';
import { getDiscordUser } from '../../../lib/session';
import OwnedCardsView from '../../_src/components/ownedCardsView';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('runestones-owned');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    openGraph: {
        title: embedText.title,
        description: embedText.description,
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        card: 'summary',
        title: embedText.title,
        description: embedText.description,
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
