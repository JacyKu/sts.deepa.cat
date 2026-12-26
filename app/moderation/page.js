import { getPageEmbedText } from '../../lib/embed-text';
import { notFound } from 'next/navigation';
import { getDiscordUser } from '../../lib/session';
import { isModerator, sanctionBlockForId } from '../../lib/moderation';
import ModerationPage from '../_src/components/moderationPage';

// Moderation tools are hidden from everyone else: non-moderators get a 404,
// and every /api/v2/moderation route checks the allowlist again server-side.
export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('moderation');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    robots: { index: false, follow: false },
};

export default async function Page() {
    const user = await getDiscordUser();
    if (!user || !isModerator(user.id)) notFound();
    // Sanctioned moderators lose the tools as well (they cannot lift their own
    // sanction through the API either; see requireModerator).
    if (sanctionBlockForId(user.id)) notFound();
    return <ModerationPage moderatorId={user.id} />;
}
