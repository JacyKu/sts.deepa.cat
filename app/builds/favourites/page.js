import { getPageEmbedText } from '../../../lib/embed-text';
import FavouritesPage from '../../_src/components/favouritesPage';
import { getBuildFilterData } from '../../_src/utils/buildFilterData';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('builds-favourites');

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

export default async function MyFavouritesPage() {
    const { classOptions, specMap, itemGroups, skillOptions, skillMap } = await getBuildFilterData();
    return (
        <FavouritesPage
            classOptions={classOptions}
            specMap={specMap}
            itemGroups={itemGroups}
            skillOptions={skillOptions}
            skillMap={skillMap}
        />
    );
}
