import DecksDatabase from '../../_src/components/decksDatabase';
import { getRunestoneAssetVersion } from '../../../lib/runestone-assets';
import { fetchRunestoneCards } from '../../_src/utils/runestones';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Public Deck Database',
    description: 'Browse public Runestone decks',
    openGraph: {
        title: 'Public Deck Database',
        description: 'Browse public Runestone decks',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Public Deck Database',
        description: 'Browse public Runestone decks',
        images: ['/favicon/favicon.png'],
    },
};

export default async function DecksDatabasePage() {
    const { cards } = await fetchRunestoneCards();
    return <DecksDatabase cards={cards} assetVersion={getRunestoneAssetVersion()} />;
}
