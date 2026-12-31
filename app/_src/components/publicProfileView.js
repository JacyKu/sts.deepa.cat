'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/Profile.module.css';
import { Badge, Input, Muted, Page, Table, TableWrap, Td, Th, Title } from './ui';
import BuildCard, { preloadBuildDetails } from './buildCard';
import CustomItemCard from './customItems/customItemCard';
import { DeckCard } from './decksDatabase';
import { RunestoneAssetVersionProvider } from './runestoneAssetVersion';
import { useTranslation } from './useTranslation';
import { getStsBase } from '../utils/base';
import { formatCategory } from '../utils/leaderboardCategory';
import { preloadItemSpriteMap } from './useItemSpriteMap';
import { setSiteDataVersions } from '../utils/siteDataClient';
import { resolveAvatarUrl } from '../utils/avatarUrl';
import { formatDateString } from '../utils/dateFormat';

// The itemsheet sheets are loaded by the versioned stylesheet itself, so
// preloading unversioned URLs would download the same images twice. These two
// use unversioned URLs in their CSS and can be warmed safely.
const SPRITE_SHEETS = ['minecraft.webp', 'charmsheet.webp'];
const preloadedImages = new Map();

function preloadImage(url) {
    if (!url || preloadedImages.has(url)) return;
    const image = new Image();
    preloadedImages.set(url, image);
    image.src = url;
    if (typeof image.decode === 'function') image.decode().catch(() => {});
}

function preloadSpriteSheets(base) {
    for (const sheet of SPRITE_SHEETS) preloadImage(`${base}/spritesheets/${sheet}`);
}

function spriteName(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/ /g, '_')
        .replace(/'/g, '');
}

// Build cards only mount when a dropdown opens, so warm the images and shared
// skill/class data they need during the initial page load instead.
function preloadBuildCardAssets(builds, base) {
    if (builds.length === 0) return;
    preloadBuildDetails();
    preloadSpriteSheets(base);
    for (const build of builds) {
        preloadImage(resolveAvatarUrl(build.authorId, build.authorAvatar));
        if (typeof build.name === 'string' && /:seahorse:/i.test(build.name)) {
            preloadImage(`${base}/images/emojis/seahorse.webp`);
        }
        if (build.class) preloadImage(`${base}/images/classes/${build.class.toLowerCase()}.png`);
        if (build.spec) preloadImage(`${base}/images/classes/${build.spec.toLowerCase()}.png`);
        if (build.tree) preloadImage(`${base}/images/cz/${spriteName(build.tree)}.png`);
        let skills = [];
        try {
            const parsed = JSON.parse(build.skillsJson || build.skills_json || '[]');
            if (Array.isArray(parsed)) skills = parsed;
        } catch (e) {
            skills = [];
        }
        for (const entry of skills) {
            if (typeof entry === 'string') {
                preloadImage(`${base}/images/skills/${spriteName(entry)}.png`);
                continue;
            }
            if (!entry || typeof entry !== 'object') continue;
            const name = entry.f || entry.n;
            if (!name) continue;
            const folder = entry.g === 'c' ? 'cz' : 'skills';
            preloadImage(`${base}/images/${folder}/${spriteName(name)}.png`);
        }
    }
}

function BuildGrid({ builds, base, eager = false }) {
    return (
        <div className={styles.buildGrid}>
            {builds.map((build) => (
                <BuildCard key={build.id} build={build} user={null} base={base} eager={eager} />
            ))}
        </div>
    );
}

function leaderboardPlayers(data) {
    if (!data) return [];
    if (Array.isArray(data.players) && data.players.length > 0) return data.players;
    if (data.playerName) return [{ playerName: data.playerName, boards: data.boards || [] }];
    return [];
}

function leaderboardBoardCount(data) {
    return leaderboardPlayers(data).reduce(
        (sum, player) => sum + (Array.isArray(player.boards) ? player.boards.length : 0),
        0
    );
}

function LeaderboardSection({ data, t }) {
    const [query, setQuery] = React.useState('');
    const players = leaderboardPlayers(data).filter((player) => (player.boards || []).length > 0);
    if (players.length === 0) {
        return <Muted>{t('profile.noLeaderboards')}</Muted>;
    }
    const search = query.trim().toLowerCase();
    const filteredPlayers = players
        .map((player) => ({
            ...player,
            boards: (player.boards || []).filter((board) => {
                if (!search) return true;
                const haystack = [
                    player.playerName,
                    board.displayName || board.objective,
                    board.objective,
                    formatCategory(board.category || ''),
                ]
                    .join(' ')
                    .toLowerCase();
                return haystack.includes(search);
            }),
        }))
        .filter((player) => player.boards.length > 0);
    const primaryPlayer = players[0];
    return (
        <div className={styles.leaderSection}>
            <div className={styles.leaderPlayerHeader}>
                <Muted className={styles.leaderPlayerName}>
                    {t('profile.leaderboardPlayer')}: <strong>{primaryPlayer.playerName}</strong>
                </Muted>
                <Input
                    variant="search"
                    className={styles.leaderSearch}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t('leaderboards.boardSearchPlaceholder')}
                    aria-label={t('leaderboards.boardSearch')}
                />
            </div>
            <div className={styles.leaderGroups}>
                {filteredPlayers.length === 0 ? <Muted>{t('profile.noLeaderboardResults')}</Muted> : null}
                {filteredPlayers.map((player) => {
                    const groups = new Map();
                    for (const board of player.boards || []) {
                        const category = formatCategory(board.category || t('leaderboards.other'));
                        if (!groups.has(category)) groups.set(category, []);
                        groups.get(category).push(board);
                    }
                    return (
                        <div key={player.playerName} className={styles.leaderPlayer}>
                            {player.playerName !== primaryPlayer.playerName ? (
                                <Muted className={styles.leaderPlayerName}>
                                    {t('profile.leaderboardPlayer')}: <strong>{player.playerName}</strong>
                                </Muted>
                            ) : null}
                            {[...groups.entries()].map(([category, boards]) => (
                                <section key={category} className={styles.leaderGroup}>
                                    <h3 className={styles.leaderTitle}>{category}</h3>
                                    <TableWrap>
                                        <Table className={styles.leaderTable}>
                                            <thead>
                                                <tr>
                                                    <Th>{t('leaderboards.players.board')}</Th>
                                                    <Th align="right" className={styles.leaderRankCol}>
                                                        {t('leaderboards.rank')}
                                                    </Th>
                                                    <Th align="right" className={styles.leaderScoreCol}>
                                                        {t('leaderboards.score')}
                                                    </Th>
                                                    <Th align="right" className={styles.leaderPlayersCol}>
                                                        {t('leaderboards.players.totalPlayers')}
                                                    </Th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {boards.map((board) => (
                                                    <tr key={board.objective}>
                                                        <Td>
                                                            <Link
                                                                href={`${getStsBase()}/leaderboards?board=${encodeURIComponent(board.objective)}`}
                                                            >
                                                                {board.displayName || board.objective}
                                                            </Link>
                                                        </Td>
                                                        <Td align="right" className={styles.leaderRankCol}>
                                                            {Number(board.rank).toLocaleString()}
                                                        </Td>
                                                        <Td align="right" className={styles.leaderScoreCol}>
                                                            {Number(board.score).toLocaleString()}
                                                        </Td>
                                                        <Td align="right" className={styles.leaderPlayersCol}>
                                                            {Number(board.total).toLocaleString()}
                                                        </Td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </Table>
                                    </TableWrap>
                                </section>
                            ))}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function SectionLabel({ title, count = null }) {
    return (
        <>
            <span className={styles.sectionTitle}>{title}</span>
            {count !== null && <span className={styles.sectionCount}>{count}</span>}
        </>
    );
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

// Same dropdown header pattern as the changes pages and builder panels:
// borderless row, chevron turns right -> down, body renders only while open.
function ProfileDropdown({ id, title, count = null, children, keepMounted = false }) {
    const [open, setOpen] = React.useState(false);

    // Opening a pre-rendered dropdown only toggles its class, so the mutation
    // observer never sees the layout shift. Recapture PageMotion's baseline
    // here so the next hover doesn't replay the shift as a FLIP. Dropdowns
    // that mount their content on open are handled by the observer as usual,
    // which keeps their reveal animation.
    useIsomorphicLayoutEffect(() => {
        if (!keepMounted) return;
        window.dispatchEvent(new Event('sts-layout-settled'));
    }, [open, keepMounted]);

    return (
        <section className={styles.section}>
            <button
                type="button"
                className={styles.sectionHeader}
                aria-expanded={open}
                aria-controls={`profile-section-${id}`}
                onClick={() => setOpen((value) => !value)}
            >
                <SectionLabel title={title} count={count} />
                <span className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`} aria-hidden="true">
                    ▸
                </span>
            </button>
            {keepMounted ? (
                <div
                    id={`profile-section-${id}`}
                    className={`${styles.sectionBody} ${open ? styles.sectionBodyOpen : styles.sectionBodyCollapsed}`}
                    data-profile-collapsed={open ? undefined : 'true'}
                    data-page-motion="skip"
                    aria-hidden={!open}
                >
                    {children}
                </div>
            ) : (
                open && (
                    <div
                        id={`profile-section-${id}`}
                        className={`${styles.sectionBody} ${styles.sectionBodyOpen}`}
                        data-page-motion="skip"
                    >
                        {children}
                    </div>
                )
            )}
        </section>
    );
}

export default function PublicProfileView({ profile, skillsVersion, czVersion, cards = [], assetVersion = '' }) {
    const t = useTranslation();
    const base = getStsBase();
    const cardsById = React.useMemo(
        () => new Map(cards.map((card) => [Number(card.id), card])),
        [cards]
    );
    const [warmBuilds, setWarmBuilds] = React.useState(false);
    setSiteDataVersions({ skills: skillsVersion || '', cz: czVersion || '' });

    // Build/item cards inside the collapsed sections mount only when opened;
    // warm their sprite map, shared details and images while the page loads,
    // then pre-render the build dropdowns hidden so the first click is instant.
    React.useEffect(() => {
        if (profile.private) return;
        preloadItemSpriteMap();
        const sections = profile.sections || {};
        const builds = [
            ...(profile.featuredBuilds || []),
            ...(sections.publicBuilds || []),
            ...(sections.favouriteBuilds || []),
        ];
        const uniqueBuilds = [];
        const seenBuilds = new Set();
        for (const build of builds) {
            if (!build || seenBuilds.has(build.id)) continue;
            seenBuilds.add(build.id);
            uniqueBuilds.push(build);
        }
        preloadBuildCardAssets(uniqueBuilds, base);
        const customItems = Array.isArray(sections.customItems) ? sections.customItems : [];
        for (const item of customItems) {
            preloadImage(resolveAvatarUrl(item.userId, item.authorAvatar));
        }
        if (uniqueBuilds.length === 0 && customItems.length > 0) {
            preloadSpriteSheets(base);
        }
        const timer = window.setTimeout(() => setWarmBuilds(true), 0);
        return () => window.clearTimeout(timer);
    }, [profile, base]);

    if (profile.private) {
        return (
            <Page variant="medium">
                <div className={styles.privateState}>
                    <Title center>{profile.name}</Title>
                    <Muted center>{t('profile.private')}</Muted>
                    {profile.isOwner && (
                        <Muted center>
                            <Link href={`${base}/account/profile`}>{t('profile.manage')}</Link>
                        </Muted>
                    )}
                </div>
            </Page>
        );
    }

    const sections = profile.sections || {};
    const featuredBuilds = profile.featuredBuilds || [];
    const displayName = profile.displayName || profile.name;
    const displayedKey = String(displayName || '').toLowerCase();
    const otherNames = [];
    const seenNames = new Set([displayedKey]);
    for (const raw of [profile.name, ...(profile.nicknames || [])]) {
        const name = typeof raw === 'string' ? raw.trim() : '';
        if (!name) continue;
        const key = name.toLowerCase();
        if (seenNames.has(key)) continue;
        seenNames.add(key);
        otherNames.push(name);
    }
    const hasAny =
        featuredBuilds.length > 0 ||
        (sections.publicBuilds && sections.publicBuilds.length > 0) ||
        (sections.favouriteBuilds && sections.favouriteBuilds.length > 0) ||
        (sections.customItems && sections.customItems.length > 0) ||
        (sections.decks && sections.decks.length > 0) ||
        leaderboardBoardCount(sections.leaderboards) > 0;

    const overview = [];
    if (sections.publicBuilds !== null && sections.publicBuilds !== undefined) {
        overview.push({
            key: 'publicBuilds',
            label: t('profile.sections.publicBuilds'),
            value: sections.publicBuilds.length,
        });
    }
    if (sections.favouriteBuilds !== null && sections.favouriteBuilds !== undefined) {
        overview.push({
            key: 'favouriteBuilds',
            label: t('profile.sections.favouriteBuilds'),
            value: sections.favouriteBuilds.length,
        });
    }
    if (sections.decks !== null && sections.decks !== undefined) {
        overview.push({
            key: 'decks',
            label: t('profile.sections.decks'),
            value: sections.decks.length,
        });
    }
    if (sections.customItems !== null && sections.customItems !== undefined) {
        overview.push({
            key: 'customItems',
            label: t('profile.sections.customItems'),
            value: sections.customItems.length,
        });
    }
    if (sections.leaderboards !== null && sections.leaderboards !== undefined) {
        overview.push({
            key: 'leaderboards',
            label: t('profile.sections.leaderboards'),
            value: leaderboardBoardCount(sections.leaderboards),
        });
    }

    return (
        <RunestoneAssetVersionProvider value={assetVersion}>
            <Page variant="medium" className={styles.profilePage}>
            <header className={styles.profileHeader}>
                {profile.avatarUrl ? (
                    <img className={styles.avatar} src={profile.avatarUrl} alt="" width="96" height="96" />
                ) : (
                    <div className={styles.avatarFallback} aria-hidden="true">
                        {(displayName || '?').slice(0, 1).toUpperCase()}
                    </div>
                )}
                <div className={styles.headerMain}>
                    <div className={styles.nameRow}>
                        <Title className={styles.profileName}>{displayName}</Title>
                        {profile.isSiteOwner && <Badge variant="owner">{t('profile.badgeOwner')}</Badge>}
                        {profile.isModerator && !profile.isSiteOwner && (
                            <Badge variant="success">{t('profile.badgeModerator')}</Badge>
                        )}
                        {profile.isSpecial && <Badge variant="special">{t('profile.badgeSpecial')}</Badge>}
                        {profile.isContributor && <Badge variant="contributor">{t('profile.badgeContributor')}</Badge>}
                        {profile.isOwner && (
                            <div className={styles.ownerRow}>
                                <Badge variant="accent">{t('profile.isYou')}</Badge>
                                <Link href={`${base}/account/profile`} className={styles.manageLink}>
                                    {t('profile.manage')}
                                </Link>
                            </div>
                        )}
                    </div>
                    {profile.pronouns && <Muted className={styles.pronouns}>{profile.pronouns}</Muted>}
                    {Array.isArray(profile.minecraft) && profile.minecraft.length > 0 && (
                        <ul className={styles.minecraftList}>
                            {profile.minecraft.map((account) => (
                                <li key={account.uuid} className={styles.minecraftItem}>
                                    {account.avatar && (
                                        <img
                                            className={styles.minecraftAvatar}
                                            src={account.avatar}
                                            alt=""
                                            width="24"
                                            height="24"
                                        />
                                    )}
                                    <span>{account.name || account.uuid}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                {(otherNames.length > 0 || profile.createdAt) && (
                    <div className={styles.headerSide}>
                        {otherNames.length > 0 && (
                            <Muted className={styles.nicknames}>
                                {t('profile.nicknames').replace('{names}', otherNames.join(', '))}
                            </Muted>
                        )}
                        {profile.createdAt && (
                            <Muted className={styles.profileCreated}>
                                {t('profile.created').replace(
                                    '{date}',
                                    formatDateString(profile.createdAt, { spaceToT: true })
                                )}
                            </Muted>
                        )}
                    </div>
                )}
            </header>

            {overview.length > 0 && (
                <div className={styles.overview}>
                    {overview.map((item) => (
                        <div key={item.key} className={styles.overviewItem}>
                            <span className={styles.overviewValue}>{Number(item.value).toLocaleString()}</span>
                            <span className={styles.overviewLabel}>{item.label}</span>
                        </div>
                    ))}
                </div>
            )}

            {!hasAny && <Muted center>{t('profile.empty')}</Muted>}

            {featuredBuilds.length > 0 && (
                <section className={styles.section}>
                    <div className={styles.sectionHeading}>
                        <SectionLabel title={t('profile.sections.featured')} count={featuredBuilds.length} />
                    </div>
                    <div className={styles.sectionBody}>
                        <BuildGrid builds={featuredBuilds} base={base} />
                    </div>
                </section>
            )}

            {sections.publicBuilds !== null && sections.publicBuilds !== undefined && (
                <ProfileDropdown
                    id="public-builds"
                    title={t('profile.sections.publicBuilds')}
                    count={sections.publicBuilds.length}
                    keepMounted={warmBuilds}
                >
                    {sections.publicBuilds.length > 0 ? (
                        <BuildGrid builds={sections.publicBuilds} base={base} eager />
                    ) : (
                        <Muted>{t('profile.emptyBuilds')}</Muted>
                    )}
                </ProfileDropdown>
            )}

            {sections.favouriteBuilds !== null && sections.favouriteBuilds !== undefined && (
                <ProfileDropdown
                    id="favourite-builds"
                    title={t('profile.sections.favouriteBuilds')}
                    count={sections.favouriteBuilds.length}
                    keepMounted={warmBuilds}
                >
                    {sections.favouriteBuilds.length > 0 ? (
                        <BuildGrid builds={sections.favouriteBuilds} base={base} eager />
                    ) : (
                        <Muted>{t('profile.emptyFavouriteBuilds')}</Muted>
                    )}
                </ProfileDropdown>
            )}

            {sections.decks !== null && sections.decks !== undefined && (
                <ProfileDropdown id="decks" title={t('profile.sections.decks')} count={sections.decks.length}>
                    {sections.decks.length > 0 ? (
                        <div className={styles.deckGrid}>
                            {sections.decks.map((deck) => (
                                <DeckCard
                                    key={deck.id}
                                    deck={deck}
                                    cardsById={cardsById}
                                    base={base}
                                    t={t}
                                />
                            ))}
                        </div>
                    ) : (
                        <Muted>{t('profile.emptyDecks')}</Muted>
                    )}
                </ProfileDropdown>
            )}

            {sections.customItems !== null && sections.customItems !== undefined && (
                <ProfileDropdown
                    id="custom-items"
                    title={t('profile.sections.customItems')}
                    count={sections.customItems.length}
                >
                    {sections.customItems.length > 0 ? (
                        <div className={styles.customItemGrid}>
                            {sections.customItems.map((item) => (
                                <CustomItemCard
                                    key={item.id}
                                    item={item}
                                    href={`${base}/custom-items/${item.id}`}
                                    authorFallback={displayName}
                                />
                            ))}
                        </div>
                    ) : (
                        <Muted>{t('profile.emptyCustomItems')}</Muted>
                    )}
                </ProfileDropdown>
            )}

            {sections.leaderboards !== null && sections.leaderboards !== undefined && (
                <ProfileDropdown
                    id="leaderboards"
                    title={t('profile.sections.leaderboards')}
                    count={leaderboardBoardCount(sections.leaderboards)}
                >
                    <LeaderboardSection data={sections.leaderboards} t={t} />
                </ProfileDropdown>
            )}
            </Page>
        </RunestoneAssetVersionProvider>
    );
}
