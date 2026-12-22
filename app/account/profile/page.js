import AccountProfilePage from '../../_src/components/accountProfilePage';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Profile settings',
    description: 'Manage your public profile',
    openGraph: {
        title: 'Profile settings',
        description: 'Manage your public profile',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Profile settings',
        description: 'Manage your public profile',
        images: ['/favicon/favicon.png'],
    },
};

export default function MyProfilePage() {
    return <AccountProfilePage />;
}
