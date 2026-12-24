'use client';

import React from 'react';
import styles from '../styles/Leaderboards.module.css';
import { useTranslation } from './useTranslation';
import { LeaderboardTabs } from './databaseTabs';
import { formatCategory } from '../utils/leaderboardCategory';
import { Button, ErrorText, Input, Muted, Page, Pagination, Table, TableWrap, Td, Th, Title } from './ui';
import RankChange from './rankChange';

const PAGE_SIZE = 100;

function formatScore(score) {
    const number = Number(score);
    if (!Number.isFinite(number)) return String(score ?? '');
    return number.toLocaleString();
}

function ScoresTable({ scores, t, historyDay }) {
    if (!scores.length) return null;
    return (
        <TableWrap className={styles.scoresTable}>
            <Table>
                <thead>
                    <tr>
                        <Th align="right" className={styles.rankCol}>
                            {t('leaderboards.rank')}
                        </Th>
                        <Th>{t('leaderboards.player')}</Th>
                        <Th align="right" className={styles.scoreCol}>
                            {t('leaderboards.score')}
                        </Th>
                    </tr>
                </thead>
                <tbody>
                    {scores.map((row, index) => (
                        <tr key={`${row.rank}-${row.name}-${index}`}>
                            <Td align="right" className={styles.rankCol}>
                                <span className={styles.rankCell}>
                                    <span>{row.rank}</span>
                                    <RankChange rankChange={row.rankChange} historyDay={historyDay} />
                                </span>
                            </Td>
                            <Td>{row.name}</Td>
                            <Td align="right" className={styles.scoreCol}>
                                {formatScore(row.score)}
                            </Td>
                        </tr>
                    ))}
                </tbody>
            </Table>
        </TableWrap>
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
        <Page>
            <Title>{t('leaderboards.title')}</Title>
            <LeaderboardTabs active="boards" />
            <Muted className={styles.pageDescription}>{t('leaderboards.description')}</Muted>
            {uniquePlayers ? (
                <p className={styles.playerCount}>
                    {t('leaderboards.uniquePlayers').replace('{count}', Number(uniquePlayers).toLocaleString())}
                </p>
            ) : null}
            <Input
                variant="search"
                className={styles.boardSearch}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('leaderboards.boardSearchPlaceholder')}
                aria-label={t('leaderboards.boardSearch')}
            />
            {loadFailed && <ErrorText className={styles.errorText}>{t('leaderboards.boardsError')}</ErrorText>}
            {!loadFailed && boards.length === 0 && (
                <Muted className={styles.pageDescription}>{t('leaderboards.noBoards')}</Muted>
            )}
            {boards.length > 0 && filtered.length === 0 && (
                <Muted className={styles.pageDescription}>{t('leaderboards.noBoards')}</Muted>
            )}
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
        </Page>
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
            const result = await response.json().catch(() => null);
            if (!response.ok) {
                setSearchError(result && result.error === 'uuid-not-found' ? 'uuid-not-found' : 'failed');
                return;
            }
            if (!result) {
                setSearchError('failed');
                return;
            }
            setSearchResult({ ...result, query: result.resolvedName || name });
        } catch (searchFailure) {
            setSearchError('failed');
        } finally {
            setSearching(false);
        }
    }

    return (
        <Page>
            <div className={styles.detail}>
                <button type="button" className={styles.back} onClick={onBack}>
                    ← {t('leaderboards.back')}
                </button>
                <Title>{board.displayName || board.objective}</Title>
                <LeaderboardTabs active="boards" />
                {board.category && <p className={styles.boardMeta}>{formatCategory(board.category)}</p>}
                <form className={styles.searchRow} onSubmit={submitSearch}>
                    <Input
                        value={playerName}
                        onChange={(event) => setPlayerName(event.target.value)}
                        placeholder={t('leaderboards.findPlayerPlaceholder')}
                        aria-label={t('leaderboards.findPlayer')}
                        disabled={searching}
                    />
                    <Button type="submit" disabled={searching || !playerName.trim()}>
                        {searching ? t('leaderboards.searching') : t('leaderboards.search')}
                    </Button>
                </form>
                <p className={styles.hint}>{t('leaderboards.searchHint')}</p>
                {searchError && (
                    <ErrorText className={styles.errorText}>
                        {t(searchError === 'uuid-not-found' ? 'leaderboards.uuidNotFound' : 'leaderboards.searchError')}
                    </ErrorText>
                )}
                {searchResult && (
                    <div className={styles.searchResult}>
                        <p className={styles.searchSummary}>
                            {searchResult.matches.length === 0
                                ? t('leaderboards.playerNoMatch').replace('{scanned}', String(searchResult.scanned))
                                : t('leaderboards.searchedPlayers')
                                      .replace('{count}', String(searchResult.matches.length))
                                      .replace('{scanned}', String(searchResult.scanned))}
                        </p>
                        {searchResult.resolvedName ? (
                            <p className={styles.hint}>
                                {t('leaderboards.resolvedUuid').replace('{name}', searchResult.resolvedName)}
                            </p>
                        ) : null}
                        {searchResult.truncated && <p className={styles.hint}>{t('leaderboards.truncated')}</p>}
                        <ScoresTable scores={searchResult.matches} t={t} historyDay={searchResult.historyDay} />
                        <div className={styles.searchActions}>
                            <Button
                                onClick={() => {
                                    setSearchResult(null);
                                    setPlayerName('');
                                }}
                            >
                                {t('leaderboards.clearSearch')}
                            </Button>
                        </div>
                    </div>
                )}
                {!searchResult && (
                    <>
                        {loading && <Muted className={styles.statusText}>{t('leaderboards.loading')}</Muted>}
                        {error && <ErrorText className={styles.errorText}>{t('leaderboards.loadError')}</ErrorText>}
                        {!loading && !error && scores.length === 0 && (
                            <Muted className={styles.statusText}>{t('leaderboards.empty')}</Muted>
                        )}
                        {!loading && !error && scores.length > 0 && (
                            <>
                                <ScoresTable scores={scores} t={t} historyDay={data?.historyDay} />
                                {totalPages > 1 && (
                                    <Pagination
                                        page={page}
                                        totalPages={totalPages}
                                        previousLabel={t('common.previous')}
                                        nextLabel={t('common.next')}
                                        pageLabel={t('leaderboards.page')}
                                        onPrevious={() => setPage((current) => Math.max(1, current - 1))}
                                        onNext={() => setPage((current) => current + 1)}
                                    />
                                )}
                            </>
                        )}
                    </>
                )}
            </div>
        </Page>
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
