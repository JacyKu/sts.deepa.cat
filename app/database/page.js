import { getPageEmbedText } from '../../lib/embed-text';
import DatabasePage from '../_src/components/databasePage';
import { getBuildFilterData } from '../_src/utils/buildFilterData';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('database');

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

export default async function Database() {
    const { classOptions, specMap, itemGroups, skillOptions, skillMap } = await getBuildFilterData();
    return (
        <DatabasePage
            classOptions={classOptions}
            specMap={specMap}
            itemGroups={itemGroups}
            skillOptions={skillOptions}
            skillMap={skillMap}
        />
    );
}
