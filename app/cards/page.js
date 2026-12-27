import CardsView from '../_src/components/cardsView';
import { fetchRunestoneCards } from '../_src/utils/runestones';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Runestone Cards',
    description: 'Browse every Runestone card in Monumenta',
    openGraph: {
        title: 'Runestone Cards',
        description: 'Browse every Runestone card in Monumenta',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Runestone Cards',
        description: 'Browse every Runestone card in Monumenta',
        images: ['/favicon/favicon.png'],
    },
};

export default async function Cards() {
    const { cards, error } = await fetchRunestoneCards();
    return <CardsView cards={cards} error={error} />;
}
