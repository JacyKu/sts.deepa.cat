import DeletedDecksPage from '../../_src/components/deletedDecksPage';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Recently deleted decks',
    description: 'Restore Runestone decks you deleted in the last 30 days',
    openGraph: {
        title: 'Recently deleted decks',
        description: 'Restore Runestone decks you deleted in the last 30 days',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Recently deleted decks',
        description: 'Restore Runestone decks you deleted in the last 30 days',
        images: ['/favicon/favicon.png'],
    },
};

export default function MyDeletedDecksPage() {
    return <DeletedDecksPage />;
}
