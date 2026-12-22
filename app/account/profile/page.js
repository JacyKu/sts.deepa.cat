import AccountProfilePage from '../../_src/components/accountProfilePage';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'My Profile',
    description: 'Manage your public profile',
    openGraph: {
        title: 'My Profile',
        description: 'Manage your public profile',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'My Profile',
        description: 'Manage your public profile',
        images: ['/favicon/favicon.png'],
    },
};

export default function MyProfilePage() {
    return <AccountProfilePage />;
}
