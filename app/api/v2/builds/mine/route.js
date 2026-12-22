import { NextResponse } from 'next/server';
import {
    listBuildsByUser,
    getFavouriteState,
    customItemsForBuilds,
    preferredAuthorAvatar,
    getCardAuthorName,
} from '../../../../../lib/sts-builds';
import { refreshLiveBuildSummaries } from '../../../../../lib/build-summaries';
import { getDiscordUser } from '../../../../../lib/session';
import { getPublicProfileNamesByUserIds } from '../../../../../lib/profiles';
import { getBuildTokenVersion } from '../../../../_src/utils/builder/buildUrlCodec';

export async function GET() {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const rows = await refreshLiveBuildSummaries(listBuildsByUser(user.id));
    const customItems = customItemsForBuilds(rows);
    const builds = rows.map((b, i) => ({
        id: b.id,
        name: b.name || null,
        notes: b.notes || null,
        customItems: customItems[i],
        token: b.token,
        createdAt: b.created_at,
        updatedAt: b.updated_at,
        state: b.parsedState,
        isPublic: b.is_public === 1,
        anonymous: b.anonymous === 1,
        class: b.class_name,
        spec: b.spec,
        region: b.region,
        power: b.power,
        hasCharms: b.has_charms === 1,
        masterworkCount: b.masterwork_count,
        charmCount: b.charm_count,
        ascension: b.ascension,
        enhancementCount: b.enhancement_count,
        skillPointCount: b.skill_point_count,
        itemCount: b.item_count,
        tree: b.cz_tree,
        skillsJson: b.skills_json,
        itemsJson: b.items_json,
        authorName: b.anonymous === 1 ? null : getCardAuthorName(user.id, user.globalName || user.username),
        authorAvatar: b.anonymous === 1 ? null : preferredAuthorAvatar(user.id, user.avatar),
        authorId: b.anonymous === 1 ? null : user.id,
        authorProfile:
            b.anonymous === 1 ? null : getPublicProfileNamesByUserIds([user.id]).get(String(user.id)) || null,
        myFavourite: false,
        favouriteCount: getFavouriteState(b.id, user.id).count,
        url: `/b/v${getBuildTokenVersion(b.token) ?? ''}/${b.id}`,
    }));
    return NextResponse.json({ builds });
}
