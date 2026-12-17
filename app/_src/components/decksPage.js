'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/Builds.module.css';
import DatabaseSkeleton from './databaseSkeleton';
import { getStsBase } from '../utils/base';
import { formatDateString } from '../utils/dateFormat';

export default function DecksPage() {
    const base = getStsBase();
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
        fetch('/api/auth/session')
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                setUser(data && data.user ? data.user : null);
                setAuthChecked(true);
            })
            .catch(() => setAuthChecked(true));
    }, []);

    function loadDecks() {
        setLoaded(false);
        setError('');
        fetch('/api/v2/decks/mine', { credentials: 'same-origin' })
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => setDecks(Array.isArray(data.decks) ? data.decks : []))
            .catch(() => setError('Could not load your decks.'))
            .finally(() => setLoaded(true));
    }

    React.useEffect(() => {
        if (!authChecked || !user) return;
        loadDecks();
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
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ name }),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) {
                setNotice(data?.error || 'Could not rename that deck.');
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
        <main className={styles.page}>
            <h1 className={styles.title}>My Decks</h1>
            <div className={styles.subNav}>
                <Link className={styles.subNavBtn} href={`${base}/decks`}>
                    My Decks
                </Link>
                <Link className={styles.subNavBtn} href={`${base}/decks/deleted`}>
                    Recently deleted
                </Link>
            </div>

            {notice ? <p className={styles.muted}>{notice}</p> : null}
            {error ? <p className={styles.error}>{error}</p> : null}

            {!authChecked ? (
                <DatabaseSkeleton />
            ) : !user ? (
                <div className={styles.loginPrompt}>
                    <p>Log in with Discord to see and manage your saved decks.</p>
                    <a className={styles.loginBtn} href="/api/auth/discord/login?next=/decks">
                        Log in with Discord
                    </a>
                </div>
            ) : !loaded ? (
                <DatabaseSkeleton />
            ) : error ? null : decks.length === 0 ? (
                <p className={styles.muted}>You have no saved decks yet. Build one on the deck builder page.</p>
            ) : (
                <div className={styles.list}>
                    {decks.map((deck) => {
                        const naming = renamingId === deck.id;
                        const confirming = confirmId === deck.id;
                        const busy = busyId === deck.id;
                        return (
                            <div className={styles.row} key={deck.id}>
                                {naming ? (
                                    <>
                                        <input
                                            className={styles.nameInput}
                                            value={renameValue}
                                            onChange={(event) => setRenameValue(event.target.value.slice(0, 60))}
                                            maxLength={60}
                                            autoFocus
                                            aria-label="Deck name"
                                            onKeyDown={(event) => {
                                                if (event.key === 'Enter') submitRename(deck);
                                                if (event.key === 'Escape') setRenamingId(null);
                                            }}
                                        />
                                        <button
                                            type="button"
                                            className={styles.rowBtn}
                                            disabled={busy}
                                            onClick={() => submitRename(deck)}
                                        >
                                            Save
                                        </button>
                                        <button
                                            type="button"
                                            className={styles.rowBtn}
                                            disabled={busy}
                                            onClick={() => setRenamingId(null)}
                                        >
                                            Cancel
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <Link
                                            className={styles.name}
                                            href={`${base}/cards/deck/${deck.id}?v=${deck.revision || 1}`}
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
                                        <button
                                            type="button"
                                            className={styles.rowBtn}
                                            disabled={busy}
                                            onClick={() => startRename(deck)}
                                        >
                                            Rename
                                        </button>
                                        <button
                                            type="button"
                                            className={`${styles.rowBtn} ${styles.rowBtnDanger}`}
                                            disabled={busy}
                                            onClick={() => removeDeck(deck)}
                                        >
                                            {confirming ? 'Confirm delete' : 'Delete'}
                                        </button>
                                    </>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </main>
    );
}
