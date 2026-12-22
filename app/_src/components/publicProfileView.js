'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/Profile.module.css';
import { Badge, Muted, Page, Table, TableWrap, Td, Th, Title } from './ui';
import BuildCard from './buildCard';
import CustomItemCard from './customItems/customItemCard';
import { useTranslation } from './useTranslation';
import { getStsBase } from '../utils/base';
import { formatCategory } from '../utils/leaderboardCategory';

function shortDate(value) {
    return typeof value === 'string' ? value.slice(0, 10) : '';
}

function BuildGrid({ builds, base }) {
    return (
        <div className={styles.buildGrid}>
            {builds.map((build) => (
                <BuildCard key={build.id} build={build} user={null} base={base} />
            ))}
        </div>
    );
}

function LeaderboardSection({ data, t }) {
    const groups = new Map();
    for (const board of data.boards || []) {
        const category = formatCategory(board.category || t('leaderboards.other'));
        if (!groups.has(category)) groups.set(category, []);
        groups.get(category).push(board);
    }
    if (!data.playerName) {
        return <Muted>{t('profile.noLeaderboards')}</Muted>;
    }
    if (groups.size === 0) {
        return <Muted>{t('profile.noLeaderboards')}</Muted>;
    }
    return (
        <div className={styles.leaderGroups}>
            {[...groups.entries()].map(([category, boards]) => (
                <section key={category} className={styles.leaderGroup}>
                    <h3 className={styles.leaderTitle}>{category}</h3>
                    <TableWrap>
                        <Table>
                            <thead>
                                <tr>
                                    <Th>{t('leaderboards.players.board')}</Th>
                                    <Th align="right">{t('leaderboards.rank')}</Th>
                                    <Th align="right">{t('leaderboards.score')}</Th>
                                    <Th align="right">{t('leaderboards.players.totalPlayers')}</Th>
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
                                        <Td align="right">{Number(board.rank).toLocaleString()}</Td>
                                        <Td align="right">{Number(board.score).toLocaleString()}</Td>
                                        <Td align="right">{Number(board.total).toLocaleString()}</Td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    </TableWrap>
                </section>
            ))}
        </div>
    );
}

function SectionLabel({ title, count = null }) {
    return (
        <span className={styles.sectionLabel}>
            <span className={styles.sectionTitle}>{title}</span>
            {count !== null && <Badge>{count}</Badge>}
        </span>
    );
}

function DisclosureSection({ title, count = null, children }) {
    return (
        <details className={styles.section}>
            <summary className={styles.sectionSummary}>
                <SectionLabel title={title} count={count} />
                <svg className={styles.chevron} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                        d="M6 9l6 6 6-6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </summary>
            <div className={styles.sectionBody}>{children}</div>
        </details>
    );
}

export default function PublicProfileView({ profile }) {
    const t = useTranslation();
    const base = getStsBase();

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
    const hasAny =
        featuredBuilds.length > 0 ||
        (sections.publicBuilds && sections.publicBuilds.length > 0) ||
        (sections.favouriteBuilds && sections.favouriteBuilds.length > 0) ||
        (sections.customItems && sections.customItems.length > 0) ||
        (sections.decks && sections.decks.length > 0) ||
        (sections.leaderboards && sections.leaderboards.boards && sections.leaderboards.boards.length > 0);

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
    if (sections.customItems !== null && sections.customItems !== undefined) {
        overview.push({
            key: 'customItems',
            label: t('profile.sections.customItems'),
            value: sections.customItems.length,
        });
    }
    if (sections.decks !== null && sections.decks !== undefined) {
        overview.push({
            key: 'decks',
            label: t('profile.sections.decks'),
            value: sections.decks.length,
        });
    }
    if (sections.leaderboards !== null && sections.leaderboards !== undefined) {
        overview.push({
            key: 'leaderboards',
            label: t('profile.sections.leaderboards'),
            value: (sections.leaderboards.boards || []).length,
        });
    }

    return (
        <Page variant="medium" className={styles.profilePage}>
            <header className={styles.profileHeader}>
                {profile.avatarUrl ? (
                    <img className={styles.avatar} src={profile.avatarUrl} alt="" width="96" height="96" />
                ) : (
                    <div className={styles.avatarFallback} aria-hidden="true">
                        {(profile.name || '?').slice(0, 1).toUpperCase()}
                    </div>
                )}
                <div className={styles.headerMain}>
                    <Title className={styles.profileName}>{profile.name}</Title>
                    {profile.isOwner && (
                        <div className={styles.ownerRow}>
                            <Badge variant="accent">{t('profile.isYou')}</Badge>
                            <Link href={`${base}/account/profile`} className={styles.manageLink}>
                                {t('profile.manage')}
                            </Link>
                        </div>
                    )}
                    {profile.minecraft && profile.minecraft.length > 0 ? (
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
                    ) : (
                        <Muted>{t('profile.noMinecraft')}</Muted>
                    )}
                </div>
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
                <section className={styles.featuredSection}>
                    <div className={styles.featuredHeading}>
                        <SectionLabel title={t('profile.sections.featured')} count={featuredBuilds.length} />
                    </div>
                    <BuildGrid builds={featuredBuilds} base={base} />
                </section>
            )}

            {sections.publicBuilds !== null && sections.publicBuilds !== undefined && (
                <DisclosureSection title={t('profile.sections.publicBuilds')} count={sections.publicBuilds.length}>
                    {sections.publicBuilds.length > 0 ? (
                        <BuildGrid builds={sections.publicBuilds} base={base} />
                    ) : (
                        <Muted>{t('profile.emptyBuilds')}</Muted>
                    )}
                </DisclosureSection>
            )}

            {sections.favouriteBuilds !== null && sections.favouriteBuilds !== undefined && (
                <DisclosureSection
                    title={t('profile.sections.favouriteBuilds')}
                    count={sections.favouriteBuilds.length}
                >
                    {sections.favouriteBuilds.length > 0 ? (
                        <BuildGrid builds={sections.favouriteBuilds} base={base} />
                    ) : (
                        <Muted>{t('profile.emptyFavouriteBuilds')}</Muted>
                    )}
                </DisclosureSection>
            )}

            {sections.customItems !== null && sections.customItems !== undefined && (
                <DisclosureSection title={t('profile.sections.customItems')} count={sections.customItems.length}>
                    {sections.customItems.length > 0 ? (
                        <div className={styles.customItemGrid}>
                            {sections.customItems.map((item) => (
                                <CustomItemCard
                                    key={item.id}
                                    item={item}
                                    href={`${base}/custom-items/${item.id}`}
                                    authorFallback={profile.name}
                                />
                            ))}
                        </div>
                    ) : (
                        <Muted>{t('profile.emptyCustomItems')}</Muted>
                    )}
                </DisclosureSection>
            )}

            {sections.decks !== null && sections.decks !== undefined && (
                <DisclosureSection title={t('profile.sections.decks')} count={sections.decks.length}>
                    {sections.decks.length > 0 ? (
                        <ul className={styles.deckList}>
                            {sections.decks.map((deck) => (
                                <li key={deck.id} className={styles.deckRow}>
                                    <Link href={`${base}${deck.url}`} className={styles.deckName}>
                                        {deck.name || t('profile.unnamedDeck')}
                                    </Link>
                                    <span className={styles.deckMeta}>
                                        {t('profile.deckCards').replace('{count}', String(deck.cardCount))}
                                        {deck.updatedAt ? ` · ${shortDate(deck.updatedAt)}` : ''}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <Muted>{t('profile.emptyDecks')}</Muted>
                    )}
                </DisclosureSection>
            )}

            {sections.leaderboards !== null && sections.leaderboards !== undefined && (
                <DisclosureSection
                    title={t('profile.sections.leaderboards')}
                    count={(sections.leaderboards.boards || []).length}
                >
                    <LeaderboardSection data={sections.leaderboards} t={t} />
                </DisclosureSection>
            )}
        </Page>
    );
}
