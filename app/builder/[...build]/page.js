import { Suspense } from 'react';
import {
    getItemData,
    getItemDataVersion,
    getSkillsData,
    getSkillsVersion,
    getCzVersion,
    trimItemDataForBuilder,
} from '../../_src/utils/itemsData';
import { getLinkPreviewTitle, getLinkPreviewDescription } from '../../_src/utils/buildPreview';
import { referencedCustomItemExtras } from '../../../lib/sts-builds';
import { getBuildItemHashes } from '../../_src/utils/builder/buildUrlCodec';
import { getDiscordUser } from '../../../lib/session';
import { BuilderDataView } from '../../_src/components/builderDataView';
import BuilderSkeleton from '../../_src/components/builderSkeleton';
import BootstrapStyles from '../../_src/components/bootstrapStyles';

const keywords = 'Monumenta, Minecraft, MMORPG, Items, Builder';

export async function generateMetadata({ params }) {
    const p = await params;
    const build = p?.build ? String(p.build).replace(/,/g, '/') : null;

    if (!build) {
        return {
            title: 'Monumenta Builder',
            description: 'Make and share Monumenta builds.',
            keywords,
            openGraph: {
                siteName: 'SPARE THE SYMPATHY',
                type: 'website',
                title: 'Monumenta Builder',
                images: [{ url: '/favicon/favicon.png' }],
            },
            twitter: {
                card: 'summary',
                title: 'Monumenta Builder',
                images: ['/favicon/favicon.png'],
            },
        };
    }

    const [itemData, skillsData] = await Promise.all([getItemData(), getSkillsData()]);
    const title = getLinkPreviewTitle(build, itemData, null, skillsData);
    const description = getLinkPreviewDescription(build, itemData, skillsData);
    const imageUrl = '/api/v2/og?build=' + encodeURIComponent(build);

    return {
        // Pinned to the configured public origin (never the request Host).
        metadataBase: new URL(process.env.STS_PUBLIC_BASE_URL || 'https://sts.deepa.cat'),
        title,
        description,
        keywords,
        openGraph: {
            siteName: 'SPARE THE SYMPATHY',
            type: 'website',
            title,
            description,
            images: [{ url: imageUrl, width: 1200, height: 630 }],
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
            images: [imageUrl],
        },
    };
}

export default async function Page({ params }) {
    const p = await params;
    const build = p?.build ? String(p.build).replace(/,/g, '/') : null;
    return (
        <>
            <BootstrapStyles />
            <Suspense fallback={<BuilderSkeleton />}>
                <BuilderView build={build} />
            </Suspense>
        </>
    );
}

async function BuilderView({ build }) {
    const user = await getDiscordUser();
    const hashes = getBuildItemHashes(build);
    const [itemData, itemsVersion, skillsVersion, czVersion, extraItems] = await Promise.all([
        getItemData(),
        getItemDataVersion(),
        getSkillsVersion(),
        getCzVersion(),
        getItemData().then((itemData) => referencedCustomItemExtras(itemData, user ? user.id : null, hashes)),
    ]);
    return (
        <BuilderDataView
            build={build}
            itemsVersion={itemsVersion}
            skillsVersion={skillsVersion}
            czVersion={czVersion}
            initialItemData={trimItemDataForBuilder(itemData)}
            extraItems={extraItems}
        />
    );
}
