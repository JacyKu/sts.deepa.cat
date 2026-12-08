'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import Select from 'react-select';
import styles from '../styles/Moderation.module.css';
import { useTranslation } from './useTranslation';
import { formatDateString } from '../utils/dateFormat';
import { selectTheme, selectStyles } from './builds/filterRow';

const TABS = ['users', 'builds', 'items', 'classes', 'updates', 'polls', 'notifications', 'theme'];
const NOTIFICATION_TYPES = ['info', 'warning', 'error'];

function displayName(row) {
    return row.global_name || row.username || row.id;
}

function SanctionBadge({ sanction, t }) {
    if (!sanction) return <span className={`${styles.badge} ${styles.badgeOk}`}>{t('moderation.sanction.none')}</span>;
    const banned = sanction.kind === 'ban';
    const until = sanction.expires_at
        ? formatDateString(sanction.expires_at, { spaceToT: true, includeTime: true })
        : null;
    return (
        <span className={`${styles.badge} ${banned ? styles.badgeBan : styles.badgeSuspend}`}>
            {banned ? t('moderation.sanction.banned') : t('moderation.sanction.suspended')}
            {until ? ` ${t('moderation.banner.until')} ${until} UTC` : ''}
            {sanction.reason ? ` - ${sanction.reason}` : ''}
        </span>
    );
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

function UsersPanel({ t, moderatorId }) {
    const [query, setQuery] = React.useState('');
    const [users, setUsers] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [activeId, setActiveId] = React.useState(null);
    const [mode, setMode] = React.useState('ban');
    const [reason, setReason] = React.useState('');
    const [until, setUntil] = React.useState('');
    const [busy, setBusy] = React.useState(false);

    const load = React.useCallback(
        (q) => {
            fetch(`/api/v2/moderation/users?q=${encodeURIComponent(q)}`)
                .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
                .then((d) => setUsers(d.users || []))
                .catch(() => setError(t('moderation.error')));
        },
        [t]
    );

    React.useEffect(() => {
        load('');
    }, [load]);

    function openActions(row, nextMode) {
        setActiveId(row.id);
        setMode(nextMode);
        setReason(row.sanction_reason || '');
        setUntil('');
        setError(null);
    }

    async function applySanction(id) {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch(`/api/v2/moderation/users/${encodeURIComponent(id)}/sanction`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind: mode, reason: reason.trim() || null, expiresAt: until || null }),
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            setActiveId(null);
            load(query);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    async function lift(id) {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch(`/api/v2/moderation/users/${encodeURIComponent(id)}/sanction`, {
                method: 'DELETE',
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            setActiveId(null);
            load(query);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className={styles.panel}>
            <form
                className={styles.searchRow}
                onSubmit={(e) => {
                    e.preventDefault();
                    load(query.trim());
                }}
            >
                <input
                    className={styles.input}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('moderation.searchPlaceholder')}
                    aria-label={t('moderation.searchPlaceholder')}
                />
                <button type="submit" className={styles.button}>
                    {t('moderation.search')}
                </button>
            </form>
            {error && <p className={styles.error}>{error}</p>}
            {users === null ? (
                <p className={styles.muted}>{t('moderation.loading')}</p>
            ) : users.length === 0 ? (
                <p className={styles.muted}>{t('moderation.users.none')}</p>
            ) : (
                <ul className={styles.list}>
                    {users.map((row) => (
                        <li key={row.id} className={styles.row}>
                            <div className={styles.rowMain}>
                                <span className={styles.rowTitle}>{displayName(row)}</span>
                                <span className={styles.rowMeta}>
                                    {row.id}
                                    {row.username ? ` · @${row.username}` : ''} · {row.build_count}{' '}
                                    {t('moderation.counts.builds')} · {row.item_count} {t('moderation.counts.items')} ·{' '}
                                    {t('moderation.joined')} {formatDateString(row.created_at, { spaceToT: true })}
                                </span>
                                <SanctionBadge
                                    sanction={
                                        row.sanction_kind
                                            ? {
                                                  kind: row.sanction_kind,
                                                  reason: row.sanction_reason,
                                                  expires_at: row.sanction_expires,
                                              }
                                            : null
                                    }
                                    t={t}
                                />
                            </div>
                            {activeId === row.id ? (
                                <div className={styles.actionPanel}>
                                    <div className={styles.actionTabs}>
                                        <button
                                            type="button"
                                            className={`${styles.chip} ${mode === 'suspend' ? styles.chipActive : ''}`}
                                            onClick={() => setMode('suspend')}
                                        >
                                            {t('moderation.actions.suspend')}
                                        </button>
                                        <button
                                            type="button"
                                            className={`${styles.chip} ${mode === 'ban' ? styles.chipActive : ''}`}
                                            onClick={() => setMode('ban')}
                                        >
                                            {t('moderation.actions.ban')}
                                        </button>
                                    </div>
                                    {mode === 'suspend' && (
                                        <label className={styles.field}>
                                            <span>{t('moderation.sanction.until')}</span>
                                            <input
                                                type="datetime-local"
                                                className={styles.input}
                                                value={until}
                                                onChange={(e) => setUntil(e.target.value)}
                                            />
                                        </label>
                                    )}
                                    <label className={styles.field}>
                                        <span>{t('moderation.sanction.reason')}</span>
                                        <input
                                            className={styles.input}
                                            value={reason}
                                            maxLength={300}
                                            onChange={(e) => setReason(e.target.value)}
                                        />
                                    </label>
                                    <div className={styles.formActions}>
                                        <button
                                            type="button"
                                            className={`${styles.button} ${styles.buttonDanger}`}
                                            disabled={busy}
                                            onClick={() => applySanction(row.id)}
                                        >
                                            {mode === 'ban'
                                                ? t('moderation.actions.ban')
                                                : t('moderation.actions.suspend')}
                                        </button>
                                        <button
                                            type="button"
                                            className={styles.button}
                                            onClick={() => setActiveId(null)}
                                            disabled={busy}
                                        >
                                            {t('common.cancel')}
                                        </button>
                                    </div>
                                </div>
                            ) : row.id === moderatorId ? (
                                <span className={styles.rowMeta}>{t('moderation.users.you')}</span>
                            ) : (
                                <div className={styles.rowActions}>
                                    <button
                                        type="button"
                                        className={styles.button}
                                        onClick={() => openActions(row, 'suspend')}
                                        disabled={busy}
                                    >
                                        {t('moderation.actions.suspend')}
                                    </button>
                                    <button
                                        type="button"
                                        className={`${styles.button} ${styles.buttonDanger}`}
                                        onClick={() => openActions(row, 'ban')}
                                        disabled={busy}
                                    >
                                        {t('moderation.actions.ban')}
                                    </button>
                                    {row.sanction_kind && (
                                        <button
                                            type="button"
                                            className={styles.button}
                                            onClick={() => lift(row.id)}
                                            disabled={busy}
                                        >
                                            {t('moderation.actions.lift')}
                                        </button>
                                    )}
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

// ---------------------------------------------------------------------------
// Builds
// ---------------------------------------------------------------------------

function BuildsPanel({ t }) {
    // Mirrors MOD_BUILD_NAME_MAX on the server: moderators can exceed the
    // normal 50-character build-name limit.
    const MOD_NAME_LIMIT = 1000;
    const [query, setQuery] = React.useState('');
    const [builds, setBuilds] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [confirmId, setConfirmId] = React.useState(null);
    const [renamingId, setRenamingId] = React.useState(null);
    const [nameDraft, setNameDraft] = React.useState('');

    const load = React.useCallback(
        (q) => {
            fetch(`/api/v2/moderation/builds?q=${encodeURIComponent(q)}`)
                .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
                .then((d) => setBuilds(d.builds || []))
                .catch(() => setError(t('moderation.error')));
        },
        [t]
    );

    React.useEffect(() => {
        load('');
    }, [load]);

    async function togglePublic(row) {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch(`/api/v2/moderation/builds/${encodeURIComponent(row.id)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ isPublic: row.is_public !== 1 }),
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            load(query);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    async function remove(id) {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch(`/api/v2/moderation/builds/${encodeURIComponent(id)}`, {
                method: 'DELETE',
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            setConfirmId(null);
            load(query);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    function startRename(row) {
        setRenamingId(row.id);
        setNameDraft(row.name || '');
        setError(null);
    }

    function cancelRename() {
        if (busy) return;
        setRenamingId(null);
        setNameDraft('');
    }

    async function rename(row) {
        const name = nameDraft.trim();
        if (!name) {
            setError(t('moderation.builds.nameRequired'));
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const response = await fetch(`/api/v2/moderation/builds/${encodeURIComponent(row.id)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            setRenamingId(null);
            setNameDraft('');
            load(query);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className={styles.panel}>
            <form
                className={styles.searchRow}
                onSubmit={(e) => {
                    e.preventDefault();
                    load(query.trim());
                }}
            >
                <input
                    className={styles.input}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('moderation.builds.searchPlaceholder')}
                    aria-label={t('moderation.builds.searchPlaceholder')}
                />
                <button type="submit" className={styles.button}>
                    {t('moderation.search')}
                </button>
            </form>
            {error && <p className={styles.error}>{error}</p>}
            {builds === null ? (
                <p className={styles.muted}>{t('moderation.loading')}</p>
            ) : builds.length === 0 ? (
                <p className={styles.muted}>{t('moderation.builds.none')}</p>
            ) : (
                <ul className={styles.list}>
                    {builds.map((row) => (
                        <li key={row.id} className={styles.row}>
                            <div className={styles.rowMain}>
                                <span className={styles.rowTitle}>
                                    {row.name || t('moderation.builds.unnamed')}{' '}
                                    <span
                                        className={`${styles.badge} ${row.is_public === 1 ? styles.badgePublic : ''}`}
                                    >
                                        {row.is_public === 1
                                            ? t('moderation.builds.public')
                                            : t('moderation.builds.private')}
                                    </span>
                                </span>
                                <span className={styles.rowMeta}>
                                    {row.id} · {row.author_name || row.user_id || t('moderation.builds.anonymous')} ·{' '}
                                    {formatDateString(row.updated_at, { spaceToT: true })}
                                </span>
                            </div>
                            <div className={styles.rowActions}>
                                <button
                                    type="button"
                                    className={styles.button}
                                    onClick={() => (renamingId === row.id ? cancelRename() : startRename(row))}
                                    disabled={busy}
                                >
                                    {renamingId === row.id ? t('common.cancel') : t('moderation.builds.rename')}
                                </button>
                                <button
                                    type="button"
                                    className={styles.button}
                                    onClick={() => togglePublic(row)}
                                    disabled={busy}
                                >
                                    {row.is_public === 1
                                        ? t('moderation.builds.unpublish')
                                        : t('moderation.builds.publish')}
                                </button>
                                {confirmId === row.id ? (
                                    <button
                                        type="button"
                                        className={`${styles.button} ${styles.buttonDanger}`}
                                        onClick={() => remove(row.id)}
                                        disabled={busy}
                                    >
                                        {t('moderation.builds.confirmDelete')}
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        className={`${styles.button} ${styles.buttonDanger}`}
                                        onClick={() => setConfirmId(row.id)}
                                        disabled={busy}
                                    >
                                        {t('moderation.builds.delete')}
                                    </button>
                                )}
                            </div>
                            {renamingId === row.id && (
                                <div className={styles.renameBox}>
                                    <textarea
                                        className={`${styles.input} ${styles.textarea}`}
                                        value={nameDraft}
                                        onChange={(e) => setNameDraft(e.target.value)}
                                        placeholder={t('moderation.builds.namePlaceholder')}
                                        aria-label={t('moderation.builds.namePlaceholder')}
                                        maxLength={MOD_NAME_LIMIT}
                                        rows={3}
                                        spellCheck={false}
                                        autoFocus
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                                e.preventDefault();
                                                rename(row);
                                            }
                                        }}
                                    />
                                    <div className={styles.renameActions}>
                                        <span className={styles.renameCount}>
                                            {nameDraft.length}/{MOD_NAME_LIMIT}
                                        </span>
                                        <button
                                            type="button"
                                            className={styles.button}
                                            onClick={() => rename(row)}
                                            disabled={busy || !nameDraft.trim()}
                                        >
                                            {t('moderation.builds.saveName')}
                                        </button>
                                        <button
                                            type="button"
                                            className={styles.button}
                                            onClick={cancelRename}
                                            disabled={busy}
                                        >
                                            {t('common.cancel')}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

// ---------------------------------------------------------------------------
// Data updates (items, classes)
// ---------------------------------------------------------------------------

// Shared panel for the on-demand data refresh runs: the endpoint returns the
// same status shape (running / ok / output / finishedAt) for items and
// classes, only the copy differs.
function UpdatePanel({ t, endpoint, descriptionKey, updateKey }) {
    const [status, setStatus] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [busy, setBusy] = React.useState(false);

    const load = React.useCallback(() => {
        fetch(endpoint)
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => setStatus(d.status))
            .catch(() => setError(t('moderation.error')));
    }, [t, endpoint]);

    React.useEffect(() => {
        load();
    }, [load]);

    const running = Boolean(status?.running);
    React.useEffect(() => {
        if (!running) return undefined;
        const timer = setInterval(load, 3000);
        return () => clearInterval(timer);
    }, [running, load]);

    async function update() {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch(endpoint, { method: 'POST' });
            const data = await response.json().catch(() => null);
            if (data?.status) setStatus(data.status);
            else if (!response.ok) throw new Error('HTTP ' + response.status);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    const result =
        status?.ok === true
            ? t('moderation.items.result.ok')
            : status?.ok === false
              ? t('moderation.items.result.failed')
              : null;
    const finishedAt = status?.finishedAt
        ? formatDateString(status.finishedAt, { includeTime: true, utc: true })
        : null;

    return (
        <section className={styles.panel}>
            <p className={styles.muted}>{t(descriptionKey)}</p>
            <div className={styles.formActions}>
                <button type="button" className={styles.button} onClick={update} disabled={busy || running}>
                    {running || busy ? t('moderation.items.running') : t(updateKey)}
                </button>
                {result && (
                    <span className={`${styles.badge} ${status.ok ? styles.badgeOk : styles.badgeBan}`}>{result}</span>
                )}
                {finishedAt && !running && (
                    <span className={styles.rowMeta}>
                        {t('moderation.items.finished')} {finishedAt} UTC
                    </span>
                )}
            </div>
            {error && <p className={styles.error}>{error}</p>}
            {status === null ? (
                <p className={styles.muted}>{t('moderation.loading')}</p>
            ) : running || status.output?.length ? (
                <div className={styles.field}>
                    <span>{running ? t('moderation.items.running') : t('moderation.items.output')}</span>
                    {status.output?.length ? <pre className={styles.output}>{status.output.join('\n')}</pre> : null}
                </div>
            ) : (
                <p className={styles.muted}>{t('moderation.items.idle')}</p>
            )}
        </section>
    );
}

function ItemsPanel({ t }) {
    return (
        <UpdatePanel
            t={t}
            endpoint="/api/v2/moderation/items"
            descriptionKey="moderation.items.description"
            updateKey="moderation.items.update"
        />
    );
}

function ClassesPanel({ t }) {
    return (
        <UpdatePanel
            t={t}
            endpoint="/api/v2/moderation/classes"
            descriptionKey="moderation.classes.description"
            updateKey="moderation.classes.update"
        />
    );
}

// ---------------------------------------------------------------------------
// Update dates
// ---------------------------------------------------------------------------

// Corrects the recorded date of an API update entry. The run's timestamp keys
// every archived item diff (and any attached name poll) to its update, so the
// correction rewrites those records with it.
function UpdateDatesPanel({ t }) {
    const [runs, setRuns] = React.useState(null);
    const [drafts, setDrafts] = React.useState({});
    const [error, setError] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [savedAt, setSavedAt] = React.useState(null);

    const load = React.useCallback(() => {
        fetch('/api/v2/moderation/update-runs')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => {
                setRuns(d.runs || []);
                setDrafts({});
            })
            .catch(() => setError(t('moderation.error')));
    }, [t]);

    React.useEffect(() => {
        load();
    }, [load]);

    const valueFor = (run) => drafts[run.at] ?? String(run.at).slice(0, 19);

    async function save(run) {
        const value = valueFor(run);
        setBusy(true);
        setError(null);
        setSavedAt(null);
        try {
            const response = await fetch('/api/v2/moderation/update-runs', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ at: run.at, newAt: `${value}Z` }),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok) throw new Error((data && data.error) || 'HTTP ' + response.status);
            setSavedAt(data && data.run ? data.run.newAt : null);
            load();
        } catch (e) {
            setError(e.message || t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className={styles.panel}>
            <p className={styles.muted}>{t('moderation.updates.description')}</p>
            {error && <p className={styles.error}>{error}</p>}
            {runs === null ? (
                <p className={styles.muted}>{t('moderation.loading')}</p>
            ) : runs.length === 0 ? (
                <p className={styles.muted}>{t('moderation.updates.none')}</p>
            ) : (
                <ul className={styles.list}>
                    {runs.map((run) => (
                        <li key={run.at} className={styles.row}>
                            <div className={styles.rowMain}>
                                <span className={styles.rowTitle}>
                                    {formatDateString(run.at, { includeTime: true, utc: true })}{' '}
                                    <span className={styles.rowMeta}>UTC</span>
                                </span>
                                <span className={styles.rowMeta}>
                                    {run.added} {t('items.changes.added')} · {run.changed} {t('items.changes.changed')}{' '}
                                    · {run.removed} {t('items.changes.removed')}
                                    {savedAt === run.at ? ` · ${t('moderation.updates.saved')}` : ''}
                                </span>
                            </div>
                            <div className={styles.rowActions}>
                                <input
                                    type="datetime-local"
                                    step="1"
                                    className={styles.input}
                                    value={valueFor(run)}
                                    aria-label={t('moderation.updates.dateLabel')}
                                    onChange={(e) => setDrafts({ ...drafts, [run.at]: e.target.value })}
                                />
                                <button
                                    type="button"
                                    className={styles.button}
                                    disabled={busy || valueFor(run) === String(run.at).slice(0, 19)}
                                    onClick={() => save(run)}
                                >
                                    {t('moderation.updates.save')}
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

// ---------------------------------------------------------------------------
// Update name polls
// ---------------------------------------------------------------------------

// Creates and manages the community name polls for class/API updates. Users
// vote or add name ideas on /polls; when a poll is closed here, the winning
// option (or the top-voted one) becomes the update run's title on the changes
// pages.
function PollsPanel({ t }) {
    const [data, setData] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [form, setForm] = React.useState({ title: '', runAt: '', options: '' });
    const [winners, setWinners] = React.useState({});

    const load = React.useCallback(() => {
        fetch('/api/v2/moderation/polls')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => setData({ polls: d.polls || [], runs: d.runs || { class: [] } }))
            .catch(() => setError(t('moderation.error')));
    }, [t]);

    React.useEffect(() => {
        load();
    }, [load]);

    async function create(event) {
        event.preventDefault();
        if (!form.title.trim()) return;
        setBusy(true);
        setError(null);
        try {
            const response = await fetch('/api/v2/moderation/polls', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: form.title.trim(),
                    kind: 'class',
                    runAt: form.runAt || null,
                    options: form.options
                        .split('\n')
                        .map((line) => line.trim())
                        .filter(Boolean),
                }),
            });
            if (!response.ok) {
                const data = await response.json().catch(() => null);
                throw new Error((data && data.error) || 'HTTP ' + response.status);
            }
            setForm({ title: '', runAt: form.runAt, options: '' });
            load();
        } catch (e) {
            setError(e.message || t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    async function act(poll, action, extra = {}) {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch(`/api/v2/moderation/polls/${poll.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, ...extra }),
            });
            if (!response.ok) {
                const data = await response.json().catch(() => null);
                throw new Error((data && data.error) || 'HTTP ' + response.status);
            }
            load();
        } catch (e) {
            setError(e.message || t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    const runs = data ? data.runs.class || [] : [];
    const runOptions = [
        { value: '', label: t('moderation.polls.noRun') },
        ...runs.map((run) => ({
            value: run.at,
            label: `${formatDateString(run.at, { spaceToT: true })} · ${run.total} ${t('moderation.polls.changes')}`,
        })),
    ];
    const runValue = runOptions.find((o) => o.value === form.runAt) || null;

    return (
        <section className={styles.panel}>
            <p className={styles.muted}>{t('moderation.polls.description')}</p>
            <form className={styles.notificationForm} onSubmit={create}>
                <input
                    className={styles.input}
                    value={form.title}
                    maxLength={50}
                    placeholder={t('moderation.polls.titlePlaceholder')}
                    aria-label={t('moderation.polls.titlePlaceholder')}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
                <div className={styles.formActions}>
                    <Select
                        instanceId="mod-run"
                        options={runOptions}
                        value={runValue}
                        onChange={(opt) => setForm({ ...form, runAt: opt ? opt.value : '' })}
                        isSearchable={false}
                        aria-label={t('moderation.polls.runLabel')}
                        menuPosition="absolute"
                        theme={selectTheme}
                        styles={selectStyles}
                    />
                </div>
                <textarea
                    className={`${styles.input} ${styles.textarea}`}
                    value={form.options}
                    maxLength={600}
                    placeholder={t('moderation.polls.optionsPlaceholder')}
                    aria-label={t('moderation.polls.optionsPlaceholder')}
                    onChange={(e) => setForm({ ...form, options: e.target.value })}
                />
                <div className={`${styles.formActions} ${styles.formActionsRight}`}>
                    <button type="submit" className={styles.button} disabled={busy || !form.title.trim()}>
                        {t('moderation.polls.create')}
                    </button>
                </div>
            </form>
            {error && <p className={styles.error}>{error}</p>}
            {data === null ? (
                <p className={styles.muted}>{t('moderation.loading')}</p>
            ) : data.polls.length === 0 ? (
                <p className={styles.muted}>{t('moderation.polls.none')}</p>
            ) : (
                <ul className={styles.list}>
                    {data.polls.map((poll) => {
                        const winnerOptions = poll.options.map((option) => ({
                            value: String(option.id),
                            label: option.name,
                        }));
                        const currentWinner = winnerOptions.find((o) => o.value === winners[poll.id]) || null;
                        return (
                            <li key={poll.id} className={styles.row}>
                                <div className={styles.rowMain}>
                                    <span className={styles.rowTitle}>
                                        {poll.title}
                                        {poll.winnerName ? (
                                            <span className={styles.badge}>
                                                {t('polls.winner')}: {poll.winnerName}
                                            </span>
                                        ) : null}
                                    </span>
                                    <span className={styles.rowMeta}>
                                        {poll.status === 'open' ? t('polls.open') : t('polls.closed')} ·{' '}
                                        {poll.totalVotes} {t('polls.votes')}
                                        {poll.runAt
                                            ? ` · ${t('polls.attachedRun')} ${formatDateString(poll.runAt, { spaceToT: true })}`
                                            : ''}
                                    </span>
                                    <span className={styles.rowMeta}>
                                        {poll.options.map((option) => (
                                            <span key={option.id} className={styles.optionLine}>
                                                {option.name} ({option.votes})
                                                {option.voters && option.voters.length > 0 ? (
                                                    <span
                                                        className={styles.optionVoters}
                                                        title={option.voters
                                                            .map((voter) => voter.name || voter.id)
                                                            .join(', ')}
                                                    >
                                                        {' — '}
                                                        {option.voters
                                                            .slice(0, 12)
                                                            .map((voter) => voter.name || voter.id)
                                                            .join(', ')}
                                                        {option.voters.length > 12
                                                            ? ` +${option.voters.length - 12}`
                                                            : ''}
                                                    </span>
                                                ) : null}
                                                <button
                                                    type="button"
                                                    className={styles.optionRemove}
                                                    disabled={busy}
                                                    title={t('moderation.polls.removeOption')}
                                                    aria-label={`${t('moderation.polls.removeOption')}: ${option.name}`}
                                                    onClick={() => act(poll, 'removeOption', { optionId: option.id })}
                                                >
                                                    ×
                                                </button>
                                            </span>
                                        ))}
                                    </span>
                                </div>
                                <div className={styles.rowActions}>
                                    {poll.status === 'open' ? (
                                        <>
                                            <div className={styles.rowSelect}>
                                                <Select
                                                    instanceId={`mod-winner-${poll.id}`}
                                                    options={winnerOptions}
                                                    value={currentWinner}
                                                    onChange={(opt) =>
                                                        setWinners({ ...winners, [poll.id]: opt ? opt.value : '' })
                                                    }
                                                    placeholder={t('moderation.polls.topVoted')}
                                                    isSearchable={false}
                                                    aria-label={t('moderation.polls.winnerLabel')}
                                                    menuPosition="absolute"
                                                    theme={selectTheme}
                                                    styles={selectStyles}
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                className={styles.button}
                                                disabled={busy}
                                                onClick={() =>
                                                    act(poll, 'close', {
                                                        winnerOptionId: winners[poll.id]
                                                            ? Number(winners[poll.id])
                                                            : null,
                                                    })
                                                }
                                            >
                                                {t('moderation.polls.close')}
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            type="button"
                                            className={styles.button}
                                            disabled={busy}
                                            onClick={() => act(poll, 'reopen')}
                                        >
                                            {t('moderation.polls.reopen')}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className={`${styles.button} ${styles.buttonDanger}`}
                                        disabled={busy}
                                        onClick={() => act(poll, 'delete')}
                                    >
                                        {t('common.delete')}
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

function NotificationsPanel({ t }) {
    const [message, setMessage] = React.useState('');
    const [type, setType] = React.useState('info');
    const [items, setItems] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [busy, setBusy] = React.useState(false);

    const load = React.useCallback(() => {
        fetch('/api/v2/moderation/notifications')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => setItems(d.notifications || []))
            .catch(() => setError(t('moderation.error')));
    }, [t]);

    React.useEffect(() => {
        load();
    }, [load]);

    async function post(event) {
        event.preventDefault();
        if (!message.trim()) return;
        setBusy(true);
        setError(null);
        try {
            const response = await fetch('/api/v2/moderation/notifications', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: message.trim(), type }),
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            setMessage('');
            load();
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    async function remove(id) {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch(`/api/v2/moderation/notifications/${id}`, { method: 'DELETE' });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            load();
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className={styles.panel}>
            <form className={styles.notificationForm} onSubmit={post}>
                <textarea
                    className={`${styles.input} ${styles.textarea}`}
                    value={message}
                    maxLength={500}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={t('moderation.notifications.placeholder')}
                    aria-label={t('moderation.notifications.placeholder')}
                />
                <div className={styles.formActions}>
                    <div className={styles.rowSelect}>
                        <Select
                            instanceId="mod-type"
                            options={NOTIFICATION_TYPES.map((value) => ({
                                value,
                                label: t(`moderation.notifications.type.${value}`),
                            }))}
                            value={{ value: type, label: t(`moderation.notifications.type.${type}`) }}
                            onChange={(opt) => setType(opt ? opt.value : 'info')}
                            isSearchable={false}
                            aria-label={t('moderation.notifications.typeLabel')}
                            menuPosition="absolute"
                            theme={selectTheme}
                            styles={selectStyles}
                        />
                    </div>
                    <button type="submit" className={styles.button} disabled={busy || !message.trim()}>
                        {t('moderation.notifications.post')}
                    </button>
                </div>
            </form>
            {error && <p className={styles.error}>{error}</p>}
            {items === null ? (
                <p className={styles.muted}>{t('moderation.loading')}</p>
            ) : items.length === 0 ? (
                <p className={styles.muted}>{t('moderation.notifications.none')}</p>
            ) : (
                <ul className={styles.list}>
                    {items.map((item) => (
                        <li key={item.id} className={styles.row}>
                            <div className={styles.rowMain}>
                                <span className={styles.rowTitle}>{item.message}</span>
                                <span className={styles.rowMeta}>
                                    {item.author || t('moderation.builds.anonymous')} ·{' '}
                                    {formatDateString(item.created_at, { spaceToT: true })} · {item.type}
                                </span>
                            </div>
                            <div className={styles.rowActions}>
                                <button
                                    type="button"
                                    className={`${styles.button} ${styles.buttonDanger}`}
                                    onClick={() => remove(item.id)}
                                    disabled={busy}
                                >
                                    {t('common.delete')}
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

// ---------------------------------------------------------------------------
// Theme: the site-wide Spooky Month decoration toggle. With it off every
// server-rendered page hides the artwork (corners, footer piece, empty-state
// and error-page images). router.refresh() re-renders the server tree so the
// whole site flips immediately for the moderator.
// ---------------------------------------------------------------------------
function ThemePanel({ t }) {
    const router = useRouter();
    const [spooky, setSpooky] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(null);

    React.useEffect(() => {
        let cancelled = false;
        fetch('/api/v2/moderation/theme')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => !cancelled && setSpooky(Boolean(d.spooky)))
            .catch(() => !cancelled && setError(t('moderation.theme.loadError')));
        return () => {
            cancelled = true;
        };
    }, [t]);

    async function toggle(enabled) {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch('/api/v2/moderation/theme', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ spooky: enabled }),
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            setSpooky(Boolean(data.spooky));
            router.refresh();
        } catch (e) {
            setError(t('moderation.theme.saveError'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className={styles.panel}>
            <label className={styles.toggle}>
                <input
                    type="checkbox"
                    checked={Boolean(spooky)}
                    disabled={busy || spooky === null}
                    onChange={(e) => toggle(e.target.checked)}
                    aria-label={t('moderation.theme.enable')}
                />
                {t('moderation.theme.enable')}
            </label>
            {error && <p className={styles.error}>{error}</p>}
        </section>
    );
}

export default function ModerationPage({ moderatorId }) {
    const t = useTranslation();
    const [tab, setTab] = React.useState('users');
    return (
        <main className={styles.page}>
            <h1 className={styles.title}>
                {t('moderation.title')} <span className={styles.experimentalBadge}>{t('moderation.experimental')}</span>
            </h1>
            <nav className={styles.tabs} aria-label={t('moderation.title')}>
                {TABS.map((key) => (
                    <button
                        key={key}
                        type="button"
                        className={`${styles.tab} ${tab === key ? styles.tabActive : ''}`}
                        aria-current={tab === key ? 'page' : undefined}
                        onClick={() => setTab(key)}
                    >
                        {t(`moderation.tabs.${key}`)}
                    </button>
                ))}
            </nav>
            {tab === 'users' && <UsersPanel t={t} moderatorId={moderatorId} />}
            {tab === 'builds' && <BuildsPanel t={t} />}
            {tab === 'items' && <ItemsPanel t={t} />}
            {tab === 'classes' && <ClassesPanel t={t} />}
            {tab === 'updates' && <UpdateDatesPanel t={t} />}
            {tab === 'polls' && <PollsPanel t={t} />}
            {tab === 'notifications' && <NotificationsPanel t={t} />}
            {tab === 'theme' && <ThemePanel t={t} />}
        </main>
    );
}
