import { getPageEmbedText } from '../../lib/embed-text';
import { readChangelogEntries } from '../../lib/changelog';
import ChangelogPage from '../_src/components/changelogPage';

const embedText = getPageEmbedText('changelog');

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

export const dynamic = 'force-dynamic';

export default async function Page() {
    let entries = [];
    let modEntries = [];
    let botEntries = [];
    let loadError = null;
    try {
        const [main, mod, bot] = await Promise.all([
            readChangelogEntries(),
            readChangelogEntries('mod'),
            readChangelogEntries('bot'),
        ]);
        entries = main.slice(0, 1);
        modEntries = mod.slice(0, 1);
        botEntries = bot.slice(0, 1);
    } catch (error) {
        loadError = 'Unable to load the changelog right now.';
    }
    return (
        <ChangelogPage
            entries={entries}
            modEntries={modEntries}
            botEntries={botEntries}
            loadError={loadError}
        />
    );
}
