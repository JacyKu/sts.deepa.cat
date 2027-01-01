import { getPageEmbedText } from '../../../lib/embed-text';
import { Suspense } from 'react';
import { getSkillsVersion, getClassHistoryVersion } from '../../_src/utils/itemsData';
import { ClassChangesDataView } from '../../_src/components/classChangesDataView';
import ClassChangesSkeleton from '../../_src/components/classes/classChangesSkeleton';

const embedText = getPageEmbedText('classes-changes');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    keywords: 'Monumenta, Minecraft, MMORPG, Classes, Skills, API, Changes, Nerfs, Buffs',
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

export default function Page() {
    return (
        <Suspense fallback={<ClassChangesSkeleton />}>
            <ChangesView />
        </Suspense>
    );
}

async function ChangesView() {
    const [skillsVersion, classHistoryVersion] = await Promise.all([getSkillsVersion(), getClassHistoryVersion()]);
    return <ClassChangesDataView skillsVersion={skillsVersion} classHistoryVersion={classHistoryVersion} />;
}
