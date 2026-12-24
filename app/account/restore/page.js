import { redirect } from 'next/navigation';
import AccountRestoreView from '../../_src/components/accountRestoreView';
import { getAccountRecoveryUser } from '../../../lib/session';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Restore your account',
    description: 'Restore your deleted Spare the Sympathy account',
    openGraph: {
        title: 'Restore your account',
        description: 'Restore your deleted Spare the Sympathy account',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Restore your account',
        description: 'Restore your deleted Spare the Sympathy account',
        images: ['/favicon/favicon.png'],
    },
};

export default async function RestoreAccountPage() {
    const recovery = await getAccountRecoveryUser();
    if (!recovery) redirect('/account');
    return <AccountRestoreView recovery={recovery} />;
}
