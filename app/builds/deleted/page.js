import DeletedBuildsPage from '../../_src/components/deletedBuildsPage';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Recently deleted builds',
    description: 'Restore builds you deleted in the last 30 days',
    openGraph: {
        title: 'Recently deleted builds',
        description: 'Restore builds you deleted in the last 30 days',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Recently deleted builds',
        description: 'Restore builds you deleted in the last 30 days',
        images: ['/favicon/favicon.png'],
    },
};

export default function MyDeletedBuildsPage() {
    return <DeletedBuildsPage />;
}
