import { getPageEmbedText } from '../../../lib/embed-text';
import { redirect } from 'next/navigation';
import AccountRestoreView from '../../_src/components/accountRestoreView';
import { getAccountRecoveryUser } from '../../../lib/session';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('account-restore');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    openGraph: {
        title: embedText.title,
        description: embedText.description,
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        card: 'summary',
        title: embedText.title,
        description: embedText.description,
        images: ['/favicon/favicon.png'],
    },
};

export default async function RestoreAccountPage() {
    const recovery = await getAccountRecoveryUser();
    if (!recovery) redirect('/account');
    return <AccountRestoreView recovery={recovery} />;
}
