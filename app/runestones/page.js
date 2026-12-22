import { getRunestoneAssetVersion } from '../../lib/runestone-assets';
import CardsView from '../_src/components/cardsView';
import { fetchRunestoneCards } from '../_src/utils/runestones';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Runestone Cards',
    description: 'Browse Monumenta Runestone cards',
    openGraph: {
        title: 'Runestone Cards',
        description: 'Browse Monumenta Runestone cards',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Runestone Cards',
        description: 'Browse Monumenta Runestone cards',
        images: ['/favicon/favicon.png'],
    },
};

export default async function Cards() {
    const { cards, error } = await fetchRunestoneCards();
    return <CardsView cards={cards} error={error} assetVersion={getRunestoneAssetVersion()} />;
}
