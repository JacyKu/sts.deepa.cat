import { getPageEmbedText } from '../../lib/embed-text';
import { headers } from 'next/headers';
import {
    getItemData,
    getItemDataVersion,
    getSkillsData,
    getSkillsVersion,
    getCzVersion,
} from '../_src/utils/itemsData';
import { itemsDataUrl } from '../_src/utils/itemsBootstrap';
import { getLinkPreviewTitle, getLinkPreviewDescription, getSetPreviewDescription } from '../_src/utils/buildPreview';
import { referencedCustomItemExtras, getPublicSkillSet } from '../../lib/sts-builds';
import { getBuildItemHashes } from '../_src/utils/builder/buildUrlCodec';
import { getDiscordUser } from '../../lib/session';
import { BuilderDataView } from '../_src/components/builderDataView';
import BootstrapStyles from '../_src/components/bootstrapStyles';
import ItemsBootstrap from '../_src/components/itemsBootstrap';

const keywords = 'Monumenta, Minecraft, MMORPG, Items, Builder';
const embedText = getPageEmbedText('builder');

export async function generateMetadata({ searchParams }) {
    const sp = await searchParams;
    const build = sp?.build ? String(sp.build) : null;

    // ?set=<id> imports a shared skill/infusion set into the builder; the
    // embed shows the set's skills through the build-card OG renderer.
    if (!build && sp?.set) {
        const set = getPublicSkillSet(String(sp.set));
        if (set) {
            const title = `${set.name} - ${embedText.title}`;
            const description = getSetPreviewDescription(set, await getSkillsData());
            const imageUrl = '/api/v2/og?set=' + encodeURIComponent(set.id);
            return {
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
    }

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

export default async function Page({ searchParams }) {
    const sp = await searchParams;
    const build = sp?.build ? String(sp.build) : null;
    const setId = sp?.set ? String(sp.set) : null;
    const [itemsVersion, headersList] = await Promise.all([getItemDataVersion(), headers()]);
    const itemsUrl = itemsDataUrl(itemsVersion);
    const nonce = headersList.get('x-nonce') || undefined;
    return (
        <>
            <link rel="preload" as="fetch" href={itemsUrl} crossOrigin="use-credentials" />
            <ItemsBootstrap itemsUrl={itemsUrl} nonce={nonce} />
            <BootstrapStyles />
            <BuilderView build={build} setId={setId} itemsVersion={itemsVersion} />
        </>
    );
}

async function BuilderView({ build, setId, itemsVersion }) {
    const user = await getDiscordUser();
    const hashes = getBuildItemHashes(build);
    // Only the data versions and the (small) referenced custom items travel in
    // the HTML; the item database is fetched client-side and cached.
    const [itemData, skillsVersion, czVersion] = await Promise.all([
        getItemData(),
        getSkillsVersion(),
        getCzVersion(),
    ]);
    const extraItems = referencedCustomItemExtras(itemData, user ? user.id : null, hashes);
    const sharedSet = setId ? getPublicSkillSet(setId) : null;
    return (
        <BuilderDataView
            build={build}
            sharedSet={sharedSet}
            itemsVersion={itemsVersion}
            skillsVersion={skillsVersion}
            czVersion={czVersion}
            extraItems={extraItems}
        />
    );
}
