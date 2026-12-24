import PollPage from '../../_src/components/pollPage';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Update Name Poll',
    description: 'Vote on a name for the next Monumenta class update, or add your own.',
    keywords: 'Monumenta, Minecraft, MMORPG, Class updates, Polls, Voting',
    openGraph: {
        title: 'Update Name Poll',
        description: 'Vote on a name for the next Monumenta class update, or add your own.',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Update Name Poll',
        description: 'Vote on a name for the next Monumenta class update, or add your own.',
        images: ['/favicon/favicon.png'],
    },
};

export default async function Page({ params }) {
    const { id } = await params;
    return <PollPage pollId={id} />;
}
