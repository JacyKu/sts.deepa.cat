'use client';

import React from 'react';
import Select from 'react-select';
import styles from '../styles/Builds.module.css';
import dbStyles from '../styles/Database.module.css';
import sf from '../styles/SearchForm.module.css';
import DatabaseSkeleton from './databaseSkeleton';
import FloatingLabel from './items/floatingLabel';
import { FilterRow, selectTheme, selectStyles } from './builds/filterRow';
import { MyPagesTabs } from './databaseTabs';
import { getStsBase } from '../utils/base';
import { filterBadWords } from '../utils/badWords';
import RedXOverlay, { useRedX } from './redXOverlay';
import { useTranslation } from './useTranslation';
import { Button, ErrorText, Input, LoginPrompt, Muted, Page, Title } from './ui';
import { RunestoneAssetVersionProvider } from './runestoneAssetVersion';
import { DeckCard } from './decksDatabase';

export default function DecksPage({ cards = [], assetVersion }) {
    return (
        <RunestoneAssetVersionProvider value={assetVersion}>
            <DecksPageContent cards={cards} />
        </RunestoneAssetVersionProvider>
    );
}

function DecksPageContent({ cards = [] }) {
    const t = useTranslation();
    const base = getStsBase();
    const { showRedX, triggerRedX } = useRedX();
    const [authChecked, setAuthChecked] = React.useState(false);
    const [user, setUser] = React.useState(null);
    const [decks, setDecks] = React.useState([]);
    const [loaded, setLoaded] = React.useState(false);
    const [error, setError] = React.useState('');
    const [renamingId, setRenamingId] = React.useState(null);
    const [renameValue, setRenameValue] = React.useState('');
    const [confirmId, setConfirmId] = React.useState(null);
    const [busyId, setBusyId] = React.useState(null);
    const [notice, setNotice] = React.useState('');
    const cardsById = React.useMemo(
        () => new Map(cards.map((card) => [Number(card.id), card])),
        [cards]
    );
    const [rows, setRows] = React.useState([{ key: 0, category: null, value: null }]);
    const [searchName, setSearchName] = React.useState('');
    const [sort, setSort] = React.useState('updated');
    const categories = React.useMemo(
        () => [{ name: 'author', labelKey: 'database.filters.author', type: 'text' }],
        []
    );
    const sortOptions = React.useMemo(
        () => [
            { value: 'updated', label: t('database.sort.updated') },
            { value: 'new', label: t('database.sort.new') },
            { value: 'name', label: t('database.sort.name') },
        ],
        [t]
    );
    const deferredSearchName = React.useDeferredValue(searchName);
    const visibleDecks = React.useMemo(() => {
        const query = deferredSearchName.trim().toLowerCase();
        let result = query ? decks.filter((d) => (d.name || '').toLowerCase().includes(query)) : decks;
        const applied = {};
        for (const r of rows) {
            if (!r.category || !r.value || applied[r.category]) continue;
            applied[r.category] = r.value;
        }
        if (applied.author) {
            const author = applied.author.toLowerCase();
            result = result.filter((d) => ((d.authorName || '') + ' ').toLowerCase().includes(author));
        }
        const decorated = result.map((d) => ({
            d,
            updated: Date.parse(d.updatedAt || d.createdAt || 0) || 0,
            created: Date.parse(d.createdAt || d.updatedAt || 0) || 0,
        }));
        decorated.sort((a, b) => {
            if (sort === 'name') return (a.d.name || '').localeCompare(b.d.name || '');
            if (sort === 'new') return b.created - a.created;
            return b.updated - a.updated;
        });
        return decorated.map((entry) => entry.d);
    }, [decks, rows, deferredSearchName, sort]);

    React.useEffect(() => {
        let cancelled = false;
        fetch('/api/auth/session', { credentials: 'same-origin' })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (cancelled) return;
                setUser(data?.user || null);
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
        async function loadDecks() {
            setLoaded(false);
            setError('');
            try {
                const response = await fetch('/api/v2/decks/mine', { credentials: 'same-origin' });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const data = await response.json();
                if (!cancelled) setDecks(Array.isArray(data.decks) ? data.decks : []);
            } catch {
                if (!cancelled) setError('Could not load your decks.');
            } finally {
                if (!cancelled) setLoaded(true);
            }
        }
        loadDecks();
        return () => {
            cancelled = true;
        };
    }, [authChecked, user]);

    function addFilterRow() {
        setRows((prev) => [...prev, { key: Date.now(), category: null, value: null }]);
    }

    function changeCategory(key, category) {
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, category, value: null } : r)));
    }

    function changeValue(key, value) {
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, value: value || null } : r)));
    }

    function deleteRow(key) {
        setRows((prev) => prev.filter((r) => r.key !== key));
    }

    function resetFilters() {
        setRows([{ key: Date.now(), category: null, value: null }]);
        setSearchName('');
        setSort('updated');
    }

    function startRename(deck) {
        setRenamingId(deck.id);
        setRenameValue(deck.name || '');
        setConfirmId(null);
        setNotice('');
    }

    async function submitRename(deck) {
        const name = renameValue.trim();
        if (!name) {
            setNotice('Deck name cannot be empty.');
            return;
        }
        setBusyId(deck.id);
        try {
            const response = await fetch(`/api/v2/decks/${encodeURIComponent(deck.id)}`, {
                method: 'PATCH',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) {
                if (data?.error === 'profanity') triggerRedX();
                setNotice(
                    data?.error === 'profanity'
                        ? 'Deck name contains blocked words.'
                        : data?.error || 'Could not rename that deck.'
                );
                return;
            }
            setDecks((previous) =>
                previous.map((item) =>
                    item.id === deck.id
                        ? { ...item, name: data.name || name, revision: data.version ?? item.revision }
                        : item
                )
            );
            setRenamingId(null);
            setNotice('Deck renamed.');
        } catch {
            setNotice('Could not rename that deck.');
        } finally {
            setBusyId(null);
        }
    }

    async function removeDeck(deck) {
        if (confirmId !== deck.id) {
            setConfirmId(deck.id);
            setRenamingId(null);
            setNotice('');
            return;
        }
        setBusyId(deck.id);
        try {
            const response = await fetch(`/api/v2/decks/${encodeURIComponent(deck.id)}`, {
                method: 'DELETE',
                credentials: 'same-origin',
            });
            if (!response.ok) {
                setNotice('Could not delete that deck.');
                return;
            }
            setDecks((previous) => previous.filter((item) => item.id !== deck.id));
            setConfirmId(null);
            setNotice('Deck moved to Recently deleted. It can be restored for 30 days.');
        } catch {
            setNotice('Could not delete that deck.');
        } finally {
            setBusyId(null);
        }
    }

    return (
        <Page>
            <Title>My Decks</Title>
            <MyPagesTabs active="decks" />

            {notice ? <Muted>{notice}</Muted> : null}
            {error ? <ErrorText>{error}</ErrorText> : null}

            {!authChecked ? (
                <DatabaseSkeleton />
            ) : !user ? (
                <LoginPrompt href="/api/auth/discord/login?next=/decks" action="Log in with Discord">
                    Log in with Discord to see and manage your saved decks.
                </LoginPrompt>
            ) : !loaded ? (
                <DatabaseSkeleton />
            ) : error ? null : decks.length === 0 ? (
                <Muted>You have no saved decks yet. Build one on the deck builder page.</Muted>
            ) : (
                <>
                    <div className={dbStyles.sortControl}>
                        <FloatingLabel label={t('database.filters.sort')}>
                            <Select
                                classNamePrefix="sts-select"
                                instanceId="my-decks-sort"
                                options={sortOptions}
                                value={sortOptions.find((o) => o.value === sort) || null}
                                onChange={(opt) => setSort(opt ? opt.value : 'updated')}
                                isSearchable={false}
                                menuPosition="absolute"
                                menuPlacement="auto"
                                theme={selectTheme}
                                styles={selectStyles}
                            />
                        </FloatingLabel>
                    </div>
                    {rows.length > 0 && (
                        <div className={dbStyles.rows}>
                            {rows.map((row) => (
                                <div className={dbStyles.rowWrap} key={row.key}>
                                    <FilterRow
                                        categories={categories}
                                        row={row}
                                        onChangeCategory={changeCategory}
                                        onChangeSlot={() => {}}
                                        onChangeValue={changeValue}
                                        onDelete={deleteRow}
                                        t={t}
                                        itemGroups={{}}
                                        slotOptions={[]}
                                    />
                                </div>
                            ))}
                        </div>
                    )}
                    <div className={dbStyles.toolbar}>
                        <Button className={dbStyles.addBtn} aria-label={t('database.addFilter')} onClick={addFilterRow}>
                            {t('database.addFilter')}
                        </Button>
                    </div>
                    <Input
                        variant="search"
                        className={dbStyles.searchName}
                        value={searchName}
                        onChange={(e) => setSearchName(e.target.value)}
                        placeholder={t('decks.database.search')}
                        aria-label={t('decks.database.search')}
                    />
                    <div className={sf.filterActions}>
                        <input
                            type="button"
                            className={sf.submitButton}
                            value={t('common.search')}
                            onClick={() => {}}
                        />
                        <input
                            type="button"
                            className={sf.warningButton}
                            value={t('common.reset')}
                            onClick={resetFilters}
                        />
                    </div>
                    {visibleDecks.length === 0 ? (
                        <Muted>{t('decks.my.noResults')}</Muted>
                    ) : (
                        <div className={dbStyles.grid}>
                            {visibleDecks.map((deck) => {
                                const renaming = renamingId === deck.id;
                                const confirming = confirmId === deck.id;
                                const busy = busyId === deck.id;
                                return (
                                    <div className={styles.cell} key={deck.id}>
                                        <DeckCard deck={deck} cardsById={cardsById} base={base} t={t}>
                                            <div className={styles.cardActions} onClick={(event) => event.stopPropagation()}>
                                                {renaming ? (
                                                    <>
                                                        <Input
                                                            className={styles.nameInput}
                                                            value={renameValue}
                                                            onChange={(event) => {
                                                                const { cleaned, found } = filterBadWords(event.target.value);
                                                                if (found) triggerRedX();
                                                                setRenameValue((found ? cleaned : event.target.value).slice(0, 60));
                                                            }}
                                                            maxLength={60}
                                                            autoFocus
                                                            aria-label="Deck name"
                                                            onKeyDown={(event) => {
                                                                if (event.key === 'Enter') {
                                                                    event.preventDefault();
                                                                    submitRename(deck);
                                                                } else if (event.key === 'Escape') {
                                                                    event.stopPropagation();
                                                                    setRenamingId(null);
                                                                }
                                                            }}
                                                        />
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            disabled={busy}
                                                            onClick={() => submitRename(deck)}
                                                        >
                                                            Save
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="ghost"
                                                            disabled={busy}
                                                            onClick={() => setRenamingId(null)}
                                                        >
                                                            Cancel
                                                        </Button>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            disabled={busy}
                                                            onClick={() => startRename(deck)}
                                                        >
                                                            Rename
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="danger"
                                                            disabled={busy}
                                                            onClick={() => removeDeck(deck)}
                                                        >
                                                            {confirming ? 'Confirm delete' : 'Delete'}
                                                        </Button>
                                                    </>
                                                )}
                                            </div>
                                        </DeckCard>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </>
            )}
            <RedXOverlay show={showRedX} />
        </Page>
    );
}
