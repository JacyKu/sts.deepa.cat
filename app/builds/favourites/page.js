import FavouritesPage from '../../_src/components/favouritesPage';
import { getBuildFilterData } from '../../_src/utils/buildFilterData';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Favourites',
    description: 'Your favourited Monumenta builds',
    openGraph: {
        title: 'Favourites',
        description: 'Your favourited Monumenta builds',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Favourites',
        description: 'Your favourited Monumenta builds',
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
