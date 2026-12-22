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

function Section({ title, children, count = null }) {
    return (
        <section className={styles.section}>
            <h2 className={styles.sectionTitle}>
                {title}
                {count !== null && <span className={styles.sectionCount}>{count}</span>}
            </h2>
            {children}
        </section>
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
                            <Link href={`${base}/account`}>{t('profile.manage')}</Link>
                        </Muted>
                    )}
                </div>
            </Page>
        );
    }

    const sections = profile.sections || {};
    const hasAny =
        (profile.featuredBuilds && profile.featuredBuilds.length > 0) ||
        (sections.publicBuilds && sections.publicBuilds.length > 0) ||
        (sections.favouriteBuilds && sections.favouriteBuilds.length > 0) ||
        (sections.customItems && sections.customItems.length > 0) ||
        (sections.decks && sections.decks.length > 0) ||
        (sections.leaderboards && sections.leaderboards.boards && sections.leaderboards.boards.length > 0);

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
                            <Link href={`${base}/account`} className={styles.manageLink}>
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
                                            width="28"
                                            height="28"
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

            {!hasAny && <Muted center>{t('profile.empty')}</Muted>}

            {profile.featuredBuilds && profile.featuredBuilds.length > 0 && (
                <Section title={t('profile.sections.featured')}>
                    <BuildGrid builds={profile.featuredBuilds} base={base} />
                </Section>
            )}

            {sections.publicBuilds !== null && sections.publicBuilds !== undefined && (
                <Section title={t('profile.sections.publicBuilds')} count={sections.publicBuilds.length}>
                    {sections.publicBuilds.length > 0 ? (
                        <BuildGrid builds={sections.publicBuilds} base={base} />
                    ) : (
                        <Muted>{t('profile.emptyBuilds')}</Muted>
                    )}
                </Section>
            )}

            {sections.favouriteBuilds !== null && sections.favouriteBuilds !== undefined && (
                <Section title={t('profile.sections.favouriteBuilds')} count={sections.favouriteBuilds.length}>
                    {sections.favouriteBuilds.length > 0 ? (
                        <BuildGrid builds={sections.favouriteBuilds} base={base} />
                    ) : (
                        <Muted>{t('profile.emptyFavouriteBuilds')}</Muted>
                    )}
                </Section>
            )}

            {sections.customItems !== null && sections.customItems !== undefined && (
                <Section title={t('profile.sections.customItems')} count={sections.customItems.length}>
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
                </Section>
            )}

            {sections.decks !== null && sections.decks !== undefined && (
                <Section title={t('profile.sections.decks')} count={sections.decks.length}>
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
                </Section>
            )}

            {sections.leaderboards !== null && sections.leaderboards !== undefined && (
                <Section title={t('profile.sections.leaderboards')}>
                    <LeaderboardSection data={sections.leaderboards} t={t} />
                </Section>
            )}
        </Page>
    );
}
