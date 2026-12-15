'use client';

import React from 'react';
import styles from '../styles/Leaderboards.module.css';
import { useTranslation } from './useTranslation';
import { LeaderboardTabs } from './databaseTabs';
import { formatCategory } from '../utils/leaderboardCategory';

const PAGE_SIZE = 100;

function formatScore(score) {
    const number = Number(score);
    if (!Number.isFinite(number)) return String(score ?? '');
    return number.toLocaleString();
}

function ScoresTable({ scores, t }) {
    if (!scores.length) return null;
    return (
        <div className={styles.tableWrap}>
            <table className={styles.table}>
                <thead>
                    <tr>
                        <th className={styles.rankCol}>{t('leaderboards.rank')}</th>
                        <th>{t('leaderboards.player')}</th>
                        <th className={styles.scoreCol}>{t('leaderboards.score')}</th>
                    </tr>
                </thead>
                <tbody>
                    {scores.map((row, index) => (
                        <tr key={`${row.rank}-${row.name}-${index}`}>
                            <td className={styles.rankCol}>{row.rank}</td>
                            <td>{row.name}</td>
                            <td className={styles.scoreCol}>{formatScore(row.score)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function BoardList({ boards, loadFailed, onSelect, uniquePlayers }) {
    const t = useTranslation();
    const [query, setQuery] = React.useState('');

    const filtered = React.useMemo(() => {
        const needle = query.trim().toLowerCase();
        if (!needle) return boards;
        return boards.filter((board) =>
            `${board.displayName || ''} ${board.objective || ''}`.toLowerCase().includes(needle)
        );
    }, [boards, query]);

    // Keep the API's category order; boards without a category fall under Other.
    const groups = React.useMemo(() => {
        const map = new Map();
        for (const board of filtered) {
            const category = board.category || t('leaderboards.other');
            if (!map.has(category)) map.set(category, []);
            map.get(category).push(board);
        }
        return Array.from(map.entries());
    }, [filtered, t]);

    return (
        <main className={styles.page}>
            <h1 className={styles.title}>{t('leaderboards.title')}</h1>
            <LeaderboardTabs active="boards" />
            <p className={styles.muted}>{t('leaderboards.description')}</p>
            {uniquePlayers ? (
                <p className={styles.playerCount}>
                    {t('leaderboards.uniquePlayers').replace(
                        '{count}',
                        Number(uniquePlayers).toLocaleString()
                    )}
                </p>
            ) : null}
            <input
                type="text"
                className={`${styles.input} ${styles.boardSearch}`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('leaderboards.boardSearchPlaceholder')}
                aria-label={t('leaderboards.boardSearch')}
            />
            {loadFailed && <p className={styles.error}>{t('leaderboards.boardsError')}</p>}
            {!loadFailed && boards.length === 0 && <p className={styles.muted}>{t('leaderboards.noBoards')}</p>}
            {boards.length > 0 && filtered.length === 0 && <p className={styles.muted}>{t('leaderboards.noBoards')}</p>}
            <div className={styles.groups}>
                {groups.map(([category, categoryBoards]) => (
                    <section key={category} className={styles.group}>
                        <h2 className={styles.groupTitle}>{formatCategory(category)}</h2>
                        <div className={styles.boardGrid}>
                            {categoryBoards.map((board) => (
                                <button
                                    key={board.objective}
                                    type="button"
                                    className={styles.boardButton}
                                    onClick={() => onSelect(board)}
                                >
                                    {board.displayName || board.objective}
                                </button>
                            ))}
                        </div>
                    </section>
                ))}
            </div>
        </main>
    );
}

function BoardDetail({ board, onBack }) {
    const t = useTranslation();
    const [page, setPage] = React.useState(1);
    const [data, setData] = React.useState(null);
    const [loading, setLoading] = React.useState(true);
    const [error, setError] = React.useState(false);
    const [playerName, setPlayerName] = React.useState('');
    const [searching, setSearching] = React.useState(false);
    const [searchError, setSearchError] = React.useState(false);
    const [searchResult, setSearchResult] = React.useState(null);

    React.useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(false);
        fetch(`/api/v2/leaderboards?objective=${encodeURIComponent(board.objective)}&page=${page}&limit=${PAGE_SIZE}`, {
            cache: 'no-store',
        })
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('failed'))))
            .then((result) => {
                if (cancelled) return;
                setData(result);
                setLoading(false);
            })
            .catch(() => {
                if (cancelled) return;
                setError(true);
                setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [board.objective, page]);

    const total = data ? Number(data.total) || 0 : 0;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const scores = data && Array.isArray(data.scores) ? data.scores : [];

    async function submitSearch(event) {
        event.preventDefault();
        const name = playerName.trim();
        if (!name) return;
        setSearching(true);
        setSearchError(false);
        setSearchResult(null);
        try {
            const response = await fetch(
                `/api/v2/leaderboards/search?objective=${encodeURIComponent(
                    board.objective
                )}&name=${encodeURIComponent(name)}`,
                { cache: 'no-store' }
            );
            if (!response.ok) throw new Error('failed');
            const result = await response.json();
            setSearchResult({ ...result, query: name });
        } catch (searchFailure) {
            setSearchError(true);
        } finally {
            setSearching(false);
        }
    }

    return (
        <main className={styles.page}>
            <div className={styles.detail}>
                <button type="button" className={styles.back} onClick={onBack}>
                    ← {t('leaderboards.back')}
                </button>
                <h1 className={styles.title}>{board.displayName || board.objective}</h1>
                <LeaderboardTabs active="boards" />
                {board.category && <p className={styles.boardMeta}>{formatCategory(board.category)}</p>}
                <form className={styles.searchRow} onSubmit={submitSearch}>
                    <input
                        type="text"
                        className={styles.input}
                        value={playerName}
                        onChange={(event) => setPlayerName(event.target.value)}
                        placeholder={t('leaderboards.findPlayerPlaceholder')}
                        aria-label={t('leaderboards.findPlayer')}
                        disabled={searching}
                    />
                    <button type="submit" className={styles.button} disabled={searching || !playerName.trim()}>
                        {searching ? t('leaderboards.searching') : t('leaderboards.search')}
                    </button>
                </form>
                <p className={styles.hint}>{t('leaderboards.searchHint')}</p>
                {searchError && <p className={styles.error}>{t('leaderboards.searchError')}</p>}
                {searchResult && (
                    <div className={styles.searchResult}>
                        <p className={styles.searchSummary}>
                            {searchResult.matches.length === 0
                                ? t('leaderboards.playerNoMatch').replace('{scanned}', String(searchResult.scanned))
                                : t('leaderboards.searchedPlayers')
                                      .replace('{count}', String(searchResult.matches.length))
                                      .replace('{scanned}', String(searchResult.scanned))}
                        </p>
                        {searchResult.truncated && <p className={styles.hint}>{t('leaderboards.truncated')}</p>}
                        <ScoresTable scores={searchResult.matches} t={t} />
                        <div className={styles.searchActions}>
                            <button
                                type="button"
                                className={styles.button}
                                onClick={() => {
                                    setSearchResult(null);
                                    setPlayerName('');
                                }}
                            >
                                {t('leaderboards.clearSearch')}
                            </button>
                        </div>
                    </div>
                )}
                {!searchResult && (
                    <>
                        {loading && <p className={styles.muted}>{t('leaderboards.loading')}</p>}
                        {error && <p className={styles.error}>{t('leaderboards.loadError')}</p>}
                        {!loading && !error && scores.length === 0 && (
                            <p className={styles.muted}>{t('leaderboards.empty')}</p>
                        )}
                        {!loading && !error && scores.length > 0 && (
                            <>
                                <ScoresTable scores={scores} t={t} />
                                {totalPages > 1 && (
                                    <div className={styles.pager}>
                                        <button
                                            type="button"
                                            className={styles.button}
                                            disabled={page <= 1}
                                            onClick={() => setPage((current) => Math.max(1, current - 1))}
                                        >
                                            {t('common.previous')}
                                        </button>
                                        <span className={styles.pageLabel}>
                                            {t('leaderboards.page')} {page} / {totalPages}
                                        </span>
                                        <button
                                            type="button"
                                            className={styles.button}
                                            disabled={page >= totalPages}
                                            onClick={() => setPage((current) => current + 1)}
                                        >
                                            {t('common.next')}
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                    </>
                )}
            </div>
        </main>
    );
}

export default function LeaderboardsView({ boards, loadFailed, initialBoard, uniquePlayers }) {
    const [selected, setSelected] = React.useState(() =>
        Array.isArray(boards) ? boards.find((board) => board.objective === initialBoard) || null : null
    );
    if (selected) {
        return <BoardDetail board={selected} onBack={() => setSelected(null)} />;
    }
    return (
        <BoardList
            boards={boards}
            loadFailed={loadFailed}
            onSelect={(board) => setSelected(board)}
            uniquePlayers={uniquePlayers}
        />
    );
}
