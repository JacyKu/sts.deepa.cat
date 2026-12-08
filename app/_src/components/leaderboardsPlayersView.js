'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/Leaderboards.module.css';
import { LeaderboardTabs } from './databaseTabs';
import { useTranslation } from './useTranslation';
import { formatDateString } from '../utils/dateFormat';
import { formatCategory } from '../utils/leaderboardCategory';

function formatNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number.toLocaleString() : String(value ?? '');
}

function groupByCategory(boards, t) {
    const groups = new Map();
    for (const board of boards) {
        const category = board.category || t('leaderboards.other');
        if (!groups.has(category)) groups.set(category, []);
        groups.get(category).push(board);
    }
    return [...groups.entries()];
}

export default function LeaderboardsPlayersView({ initialStatus }) {
    const t = useTranslation();
    const [status, setStatus] = React.useState(initialStatus);
    const [name, setName] = React.useState('');
    const [searching, setSearching] = React.useState(false);
    const [result, setResult] = React.useState(null);
    const [error, setError] = React.useState('');
    // The date format preference lives in the browser, so only render the
    // timestamp after hydration to keep the server and client markup equal.
    const [mounted, setMounted] = React.useState(false);

    React.useEffect(() => setMounted(true), []);

    // While the first snapshot is being built, poll the status endpoint.
    React.useEffect(() => {
        if (status.ready) return undefined;
        let cancelled = false;
        const load = async () => {
            try {
                const response = await fetch('/api/v2/leaderboards/cache', { cache: 'no-store' });
                if (!response.ok) return;
                const data = await response.json();
                if (!cancelled) setStatus(data);
            } catch (e) {
                // Keep polling; the next tick may succeed.
            }
        };
        load();
        const timer = setInterval(load, 5000);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [status.ready]);

    const updatedAt =
        mounted && status.lastCompletedAt
            ? formatDateString(status.lastCompletedAt, { includeTime: true, utc: true })
            : null;

    const retry = async () => {
        try {
            const response = await fetch('/api/v2/leaderboards/cache', { method: 'POST' });
            const data = await response.json();
            setStatus(data);
        } catch (e) {
            setStatus((current) => ({ ...current, error: String(e) }));
        }
    };

    const submit = async (event) => {
        event.preventDefault();
        const query = name.trim();
        if (!query || searching) return;
        setSearching(true);
        setError('');
        setResult(null);
        try {
            const response = await fetch(`/api/v2/leaderboards/player?name=${encodeURIComponent(query)}`, {
                cache: 'no-store',
            });
            const data = await response.json();
            if (!response.ok) {
                setError(t('leaderboards.players.error'));
                return;
            }
            if (!data.ready) {
                setStatus(data);
                return;
            }
            setResult({ name: data.name, boards: data.boards || [] });
            setStatus((current) => ({ ...current, lastCompletedAt: data.lastCompletedAt }));
        } catch (e) {
            setError(t('leaderboards.players.error'));
        } finally {
            setSearching(false);
        }
    };

    const groups = result ? groupByCategory(result.boards, t) : [];

    return (
        <main className={styles.page}>
            <h1 className={styles.title}>{t('leaderboards.players.title')}</h1>
            <LeaderboardTabs active="players" />
            <p className={styles.muted}>{t('leaderboards.players.description')}</p>

            {!status.ready ? (
                <div className={styles.playerStatus}>
                    <p className={styles.muted}>{t('leaderboards.players.notReady')}</p>
                    {status.refreshing ? <p className={styles.hint}>{t('leaderboards.players.preparing')}</p> : null}
                    {status.error ? <p className={styles.error}>{t('leaderboards.players.loadError')}</p> : null}
                    {!status.refreshing ? (
                        <button type="button" className={styles.button} onClick={retry}>
                            {t('leaderboards.players.retry')}
                        </button>
                    ) : null}
                </div>
            ) : (
                <>
                    <form className={styles.searchRow} onSubmit={submit}>
                        <input
                            type="text"
                            className={styles.input}
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            placeholder={t('leaderboards.players.placeholder')}
                            aria-label={t('leaderboards.players.placeholder')}
                            disabled={searching}
                        />
                        <button type="submit" className={styles.button} disabled={searching || !name.trim()}>
                            {searching ? t('leaderboards.players.searching') : t('leaderboards.players.search')}
                        </button>
                    </form>
                    {updatedAt ? (
                        <p className={styles.hint}>{t('leaderboards.players.updated').replace('{date}', updatedAt)}</p>
                    ) : null}
                    {error ? <p className={styles.error}>{error}</p> : null}
                    {result ? (
                        groups.length ? (
                            <>
                                <p className={styles.playerSummary}>
                                    {t('leaderboards.players.summary')
                                        .replace('{count}', String(result.boards.length))
                                        .replace('{name}', result.name)}
                                </p>
                                <div className={styles.groups}>
                                    {groups.map(([category, boards]) => (
                                        <section className={styles.group} key={category}>
                                            <h2 className={styles.groupTitle}>{formatCategory(category)}</h2>
                                            <div className={styles.tableWrap}>
                                                <table className={styles.table}>
                                                    <thead>
                                                        <tr>
                                                            <th>{t('leaderboards.players.board')}</th>
                                                            <th className={styles.rankCol}>{t('leaderboards.rank')}</th>
                                                            <th className={styles.scoreCol}>
                                                                {t('leaderboards.score')}
                                                            </th>
                                                            <th className={styles.scoreCol}>
                                                                {t('leaderboards.players.totalPlayers')}
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {boards.map((board) => (
                                                            <tr key={board.objective}>
                                                                <td className={styles.boardCol}>
                                                                    <Link
                                                                        href={`/leaderboards?board=${encodeURIComponent(board.objective)}`}
                                                                    >
                                                                        {board.displayName || board.objective}
                                                                    </Link>
                                                                </td>
                                                                <td className={styles.rankCol}>
                                                                    {formatNumber(board.rank)}
                                                                </td>
                                                                <td className={styles.scoreCol}>
                                                                    {formatNumber(board.score)}
                                                                </td>
                                                                <td className={styles.scoreCol}>
                                                                    {formatNumber(board.total)}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </section>
                                    ))}
                                </div>
                            </>
                        ) : (
                            <p className={styles.muted}>{t('leaderboards.players.noBoards')}</p>
                        )
                    ) : null}
                </>
            )}
        </main>
    );
}
