import { getPageEmbedText } from '../../../lib/embed-text';
import LinkConfirmPage from '../../_src/components/linkConfirmPage';
import { getPendingLink } from '../../../lib/sts-builds';
import { getDiscordUser } from '../../../lib/session';
import { getMinecraftProfile, minecraftAvatarUrl } from '../../../lib/minecraft-profile';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('link');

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

export default async function Page({ params }) {
    const { code } = await params;
    const pending = code && typeof code === 'string' ? getPendingLink(code) : null;
    const user = await getDiscordUser();
    let profile = null;
    if (pending) {
        const lookup = await getMinecraftProfile(pending.uuid);
        profile = lookup
            ? { name: lookup.name, avatarUrl: minecraftAvatarUrl(pending.uuid) }
            : { name: null, avatarUrl: minecraftAvatarUrl(pending.uuid) };
    }
    // Only what the page renders: the device-token hash stays server-side.
    const safePending = pending
        ? { uuid: pending.uuid, request_ip: pending.request_ip || null, created_at: pending.created_at || null }
        : null;
    return <LinkConfirmPage code={String(code)} pending={safePending} user={user} profile={profile} />;
}
