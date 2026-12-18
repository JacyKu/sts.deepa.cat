'use client';

import React from 'react';
import styles from '../styles/Builds.module.css';
import DatabaseSkeleton from './databaseSkeleton';
import { MyPagesTabs } from './databaseTabs';
import { formatDateString } from '../utils/dateFormat';
import { useTranslation } from './useTranslation';
import { Button, ErrorText, Muted, Page, Title } from './ui';

const DAY_MS = 24 * 60 * 60 * 1000;

// Days left before an item is purged. restoreUntil is a SQLite UTC timestamp
// ("YYYY-MM-DD HH:MM:SS"), so re-add the Z before parsing.
function daysLeft(restoreUntil) {
    if (!restoreUntil) return null;
    const until = new Date(String(restoreUntil).replace(' ', 'T') + 'Z');
    if (Number.isNaN(until.getTime())) return null;
    return Math.max(0, Math.ceil((until.getTime() - Date.now()) / DAY_MS));
}

function daysLabel(t, restoreUntil) {
    const days = daysLeft(restoreUntil);
    if (days == null) return '';
    if (days <= 0) return t('builds.deletedNoDays');
    return t('builds.deletedDaysLeft').replace('{days}', String(days));
}

function DeletedMeta({ deletedAt }) {
    const t = useTranslation();
    return (
        <span className={styles.date}>
            {t('builds.deletedOn')}{' '}
            {formatDateString(deletedAt, {
                spaceToT: true,
                includeTime: true,
                utc: true,
            })}
        </span>
    );
}

export default function RecentlyDeletedPage() {
    const t = useTranslation();
    const [authChecked, setAuthChecked] = React.useState(false);
    const [user, setUser] = React.useState(null);
    const [builds, setBuilds] = React.useState([]);
    const [decks, setDecks] = React.useState([]);
    const [items, setItems] = React.useState([]);
    const [loaded, setLoaded] = React.useState(false);
    const [error, setError] = React.useState(false);
    const [restoringKey, setRestoringKey] = React.useState(null);
    const [restored, setRestored] = React.useState('');
    const [restoreError, setRestoreError] = React.useState(false);

    React.useEffect(() => {
        let cancelled = false;
        fetch('/api/auth/session', { credentials: 'same-origin' })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (!cancelled) setUser(data?.user || null);
            })
            .catch(() => {
                if (!cancelled) setUser(null);
            })
            .finally(() => {
                if (!cancelled) setAuthChecked(true);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    React.useEffect(() => {
        if (!authChecked || !user) return;
        let cancelled = false;
        async function loadAll() {
            setLoaded(false);
            setError(false);
            try {
                const responses = await Promise.all([
                    fetch('/api/v2/builds/deleted', { credentials: 'same-origin' }),
                    fetch('/api/v2/decks/deleted', { credentials: 'same-origin' }),
                    fetch('/api/v2/custom-items/deleted', { credentials: 'same-origin' }),
                ]);
                if (responses.some((response) => !response.ok)) {
                    throw new Error('HTTP ' + responses.find((response) => !response.ok).status);
                }
                const [buildsData, decksData, itemsData] = await Promise.all(
                    responses.map((response) => response.json())
                );
                if (cancelled) return;
                setBuilds(Array.isArray(buildsData.builds) ? buildsData.builds : []);
                setDecks(Array.isArray(decksData.decks) ? decksData.decks : []);
                setItems(Array.isArray(itemsData.items) ? itemsData.items : []);
            } catch {
                if (!cancelled) setError(true);
            } finally {
                if (!cancelled) setLoaded(true);
            }
        }
        loadAll();
        return () => {
            cancelled = true;
        };
    }, [authChecked, user]);

    async function restore(kind, entry) {
        const key = `${kind}:${entry.id}`;
        if (restoringKey) return;
        setRestoringKey(key);
        setRestoreError(false);
        setRestored('');
        const path =
            kind === 'build'
                ? `/api/v2/builds/${encodeURIComponent(entry.id)}/restore`
                : kind === 'deck'
                  ? `/api/v2/decks/${encodeURIComponent(entry.id)}/restore`
                  : `/api/v2/custom-items/${encodeURIComponent(entry.id)}/restore`;
        try {
            const response = await fetch(path, { method: 'POST', credentials: 'same-origin' });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) {
                setRestoreError(true);
                return;
            }
            const restoredEntry = data.build || data.deck || data.item || null;
            const fallback =
                kind === 'build'
                    ? t('builds.unnamed')
                    : kind === 'deck'
                      ? t('deleted.unnamedDeck')
                      : t('deleted.unnamedItem');
            const name = (restoredEntry && restoredEntry.name) || entry.name || fallback;
            if (kind === 'build') {
                setBuilds((previous) => previous.filter((row) => row.id !== entry.id));
            } else if (kind === 'deck') {
                setDecks((previous) => previous.filter((row) => row.id !== entry.id));
            } else {
                setItems((previous) => previous.filter((row) => row.id !== entry.id));
            }
            setRestored(name);
        } catch {
            setRestoreError(true);
        } finally {
            setRestoringKey(null);
        }
    }

    return (
        <Page>
            <Title>{t('deleted.title')}</Title>
            <div className={styles.subNav}>
                <MyPagesTabs active="deleted" className={styles.subNavTabs} />
            </div>
            <Muted className={styles.deletedDescription}>{t('deleted.description')}</Muted>

            {restored && <Muted>{t('builds.deletedRestored').replace('{name}', restored)}</Muted>}
            {restoreError && <ErrorText>{t('deleted.restoreError')}</ErrorText>}

            {!authChecked ? (
                <DatabaseSkeleton />
            ) : !user ? (
                <div className={styles.loginPrompt}>
                    <p>{t('deleted.login')}</p>
                    <Button as="a" href="/api/auth/discord/login?next=/deleted">
                        {t('auth.loginWithDiscord')}
                    </Button>
                </div>
            ) : error ? (
                <ErrorText>{t('deleted.loadError')}</ErrorText>
            ) : !loaded ? (
                <DatabaseSkeleton />
            ) : (
                <div className={styles.deletedSections}>
                    <section className={styles.deletedSection}>
                        <h2 className={styles.deletedSectionTitle}>{t('deleted.section.builds')}</h2>
                        {builds.length === 0 ? (
                            <Muted className={styles.deletedSectionEmpty}>{t('deleted.empty.builds')}</Muted>
                        ) : (
                            <div className={styles.list}>
                                {builds.map((build) => {
                                    const meta = [build.class, build.spec, build.region].filter(Boolean).join(' · ');
                                    const key = `build:${build.id}`;
                                    return (
                                        <div className={styles.row} key={build.id}>
                                            <span className={styles.name}>{build.name || t('builds.unnamed')}</span>
                                            {meta && <span className={styles.date}>{meta}</span>}
                                            <DeletedMeta deletedAt={build.deletedAt} />
                                            <span className={styles.date}>{daysLabel(t, build.restoreUntil)}</span>
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={Boolean(restoringKey)}
                                                onClick={() => restore('build', build)}
                                            >
                                                {restoringKey === key
                                                    ? t('common.loading')
                                                    : t('builds.deletedRestore')}
                                            </Button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    <section className={styles.deletedSection}>
                        <h2 className={styles.deletedSectionTitle}>{t('deleted.section.decks')}</h2>
                        {decks.length === 0 ? (
                            <Muted className={styles.deletedSectionEmpty}>{t('deleted.empty.decks')}</Muted>
                        ) : (
                            <div className={styles.list}>
                                {decks.map((deck) => {
                                    const key = `deck:${deck.id}`;
                                    return (
                                        <div className={styles.row} key={deck.id}>
                                            <span className={styles.name}>
                                                {deck.name || t('deleted.unnamedDeck')}
                                            </span>
                                            <DeletedMeta deletedAt={deck.deletedAt} />
                                            <span className={styles.date}>{daysLabel(t, deck.restoreUntil)}</span>
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={Boolean(restoringKey)}
                                                onClick={() => restore('deck', deck)}
                                            >
                                                {restoringKey === key
                                                    ? t('common.loading')
                                                    : t('builds.deletedRestore')}
                                            </Button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    <section className={styles.deletedSection}>
                        <h2 className={styles.deletedSectionTitle}>{t('deleted.section.items')}</h2>
                        {items.length === 0 ? (
                            <Muted className={styles.deletedSectionEmpty}>{t('deleted.empty.items')}</Muted>
                        ) : (
                            <div className={styles.list}>
                                {items.map((item) => {
                                    const key = `item:${item.id}`;
                                    const meta = [item.type, item.baseItem].filter(Boolean).join(' · ');
                                    return (
                                        <div className={styles.row} key={item.id}>
                                            <span className={styles.name}>
                                                {item.name || t('deleted.unnamedItem')}
                                            </span>
                                            {meta && <span className={styles.date}>{meta}</span>}
                                            <DeletedMeta deletedAt={item.deletedAt} />
                                            <span className={styles.date}>{daysLabel(t, item.restoreUntil)}</span>
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={Boolean(restoringKey)}
                                                onClick={() => restore('item', item)}
                                            >
                                                {restoringKey === key
                                                    ? t('common.loading')
                                                    : t('builds.deletedRestore')}
                                            </Button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </div>
            )}
        </Page>
    );
}
