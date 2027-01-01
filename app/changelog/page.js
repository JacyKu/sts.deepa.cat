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
    let loadError = null;
    try {
        entries = (await readChangelogEntries()).slice(0, 1);
    } catch (error) {
        loadError = 'Unable to load the changelog right now.';
    }
    return <ChangelogPage entries={entries} loadError={loadError} />;
}
