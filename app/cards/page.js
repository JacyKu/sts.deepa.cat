import CardsView from '../_src/components/cardsView';
import cardsData from '../_src/data/runestoneCards.json';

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

export default function Cards() {
    return <CardsView cards={cardsData.cards} />;
}
