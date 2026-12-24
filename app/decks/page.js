import DecksPage from '../_src/components/decksPage';
import { getRunestoneAssetVersion } from '../../lib/runestone-assets';
import { fetchRunestoneCards } from '../_src/utils/runestones';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'My Decks',
    description: 'Your saved Runestone decks',
    openGraph: {
        title: 'My Decks',
        description: 'Your saved Runestone decks',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'My Decks',
        description: 'Your saved Runestone decks',
        images: ['/favicon/favicon.png'],
    },
};

export default async function MyDecksPage() {
    const { cards } = await fetchRunestoneCards();
    return <DecksPage cards={cards} assetVersion={getRunestoneAssetVersion()} />;
}
