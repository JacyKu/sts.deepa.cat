import { getRunestoneAssetVersion } from '../../../lib/runestone-assets';
import DeckBuilder from '../../_src/components/deckBuilder';
import { fetchRunestoneCards } from '../../_src/utils/runestones';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Runestone Deck Builder',
    description: 'Build and analyse Runestone decks, runestones, casting costs and synergies',
    openGraph: {
        title: 'Runestone Deck Builder',
        description: 'Build and analyse Runestone decks, runestones, casting costs and synergies',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        card: 'summary',
        title: 'Runestone Deck Builder',
        description: 'Build and analyse Runestone decks, runestones, casting costs and synergies',
        images: ['/favicon/favicon.png'],
    },
};

export default async function DeckBuilderPage() {
    const { cards, error } = await fetchRunestoneCards();
    return <DeckBuilder cards={cards} error={error} assetVersion={getRunestoneAssetVersion()} />;
}
