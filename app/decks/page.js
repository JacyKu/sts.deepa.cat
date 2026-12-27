import DecksPage from '../_src/components/decksPage';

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

export default function MyDecksPage() {
    return <DecksPage />;
}
