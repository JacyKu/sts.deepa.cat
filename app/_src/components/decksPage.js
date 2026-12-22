'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/Builds.module.css';
import DatabaseSkeleton from './databaseSkeleton';
import { MyPagesTabs } from './databaseTabs';
import { getStsBase } from '../utils/base';
import { filterBadWords } from '../utils/badWords';
import { formatDateString } from '../utils/dateFormat';
import RedXOverlay, { useRedX } from './redXOverlay';
import { Button, ErrorText, Input, Muted, Page, Title } from './ui';

export default function DecksPage() {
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
            <div className={styles.subNav}>
                <MyPagesTabs active="decks" className={styles.subNavTabs} />
            </div>

            {notice ? <Muted>{notice}</Muted> : null}
            {error ? <ErrorText>{error}</ErrorText> : null}

            {!authChecked ? (
                <DatabaseSkeleton />
            ) : !user ? (
                <div className={styles.loginPrompt}>
                    <p>Log in with Discord to see and manage your saved decks.</p>
                    <Button as="a" href="/api/auth/discord/login?next=/decks">
                        Log in with Discord
                    </Button>
                </div>
            ) : !loaded ? (
                <DatabaseSkeleton />
            ) : error ? null : decks.length === 0 ? (
                <Muted>You have no saved decks yet. Build one on the deck builder page.</Muted>
            ) : (
                <div className={styles.list}>
                    {decks.map((deck) => {
                        const renaming = renamingId === deck.id;
                        const confirming = confirmId === deck.id;
                        const busy = busyId === deck.id;
                        return (
                            <div className={styles.row} key={deck.id}>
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
                                        <Link
                                            className={styles.name}
                                            href={`${base}/runestones/builder/${deck.id}?v=${deck.revision || 1}`}
                                        >
                                            {deck.name || 'Unnamed deck'}
                                        </Link>
                                        <span className={styles.date}>{deck.cardCount}/45 cards</span>
                                        <span className={styles.date}>
                                            {formatDateString(deck.updatedAt, {
                                                spaceToT: true,
                                                includeTime: true,
                                                utc: true,
                                            })}
                                        </span>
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
                        );
                    })}
                </div>
            )}
            <RedXOverlay show={showRedX} />
        </Page>
    );
}
