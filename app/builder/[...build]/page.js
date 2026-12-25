import { getPageEmbedText } from '../../../lib/embed-text';
import { Suspense } from 'react';
import { headers } from 'next/headers';
import {
    getItemData,
    getItemDataVersion,
    getSkillsData,
    getSkillsVersion,
    getCzVersion,
} from '../../_src/utils/itemsData';
import { itemsDataUrl } from '../../_src/utils/itemsBootstrap';
import { getLinkPreviewTitle, getLinkPreviewDescription } from '../../_src/utils/buildPreview';
import { referencedCustomItemExtras } from '../../../lib/sts-builds';
import { getBuildItemHashes } from '../../_src/utils/builder/buildUrlCodec';
import { getDiscordUser } from '../../../lib/session';
import { BuilderDataView } from '../../_src/components/builderDataView';
import BuilderSkeleton from '../../_src/components/builderSkeleton';
import BootstrapStyles from '../../_src/components/bootstrapStyles';
import ItemsBootstrap from '../../_src/components/itemsBootstrap';

const keywords = 'Monumenta, Minecraft, MMORPG, Items, Builder';
const embedText = getPageEmbedText('builder');

export async function generateMetadata({ params }) {
    const p = await params;
    const build = p?.build ? String(p.build).replace(/,/g, '/') : null;

    if (!build) {
        return {
            title: embedText.title,
            description: embedText.description,
            keywords,
            openGraph: {
                siteName: 'SPARE THE SYMPATHY',
                type: 'website',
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
    const [itemsVersion, headersList] = await Promise.all([getItemDataVersion(), headers()]);
    const itemsUrl = itemsDataUrl(itemsVersion);
    const nonce = headersList.get('x-nonce') || undefined;
    return (
        <>
            <link rel="preload" as="fetch" href={itemsUrl} crossOrigin="use-credentials" />
            <ItemsBootstrap itemsUrl={itemsUrl} nonce={nonce} />
            <BootstrapStyles />
            <Suspense fallback={<BuilderSkeleton />}>
                <BuilderView build={build} itemsVersion={itemsVersion} />
            </Suspense>
        </>
    );
}

async function BuilderView({ build, itemsVersion }) {
    const user = await getDiscordUser();
    const hashes = getBuildItemHashes(build);
    const [itemData, skillsVersion, czVersion] = await Promise.all([
        getItemData(),
        getSkillsVersion(),
        getCzVersion(),
    ]);
    const extraItems = referencedCustomItemExtras(itemData, user ? user.id : null, hashes);
    return (
        <BuilderDataView
            build={build}
            itemsVersion={itemsVersion}
            skillsVersion={skillsVersion}
            czVersion={czVersion}
            extraItems={extraItems}
        />
    );
}
