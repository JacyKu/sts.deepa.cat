import RecentlyDeletedPage from '../_src/components/recentlyDeletedPage';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Recently deleted',
    description: 'Restore builds, decks, and custom items you deleted in the last 30 days',
    openGraph: {
        title: 'Recently deleted',
        description: 'Restore builds, decks, and custom items you deleted in the last 30 days',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Recently deleted',
        description: 'Restore builds, decks, and custom items you deleted in the last 30 days',
        images: ['/favicon/favicon.png'],
    },
};

export default function MyRecentlyDeletedPage() {
    return <RecentlyDeletedPage />;
}
