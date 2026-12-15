'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import Select from 'react-select';
import styles from '../styles/Moderation.module.css';
import { useTranslation } from './useTranslation';
import MarkdownToolbar from './markdownToolbar';
import { formatDateString } from '../utils/dateFormat';
import { selectTheme, selectStyles } from './builds/filterRow';

const TABS = ['users', 'builds', 'data', 'leaderboards', 'polls', 'notifications', 'theme'];
const NOTIFICATION_TYPES = ['info', 'warning', 'error'];

function displayName(row) {
    return row.global_name || row.username || row.id;
}

function SanctionBadge({ sanction, t }) {
    if (!sanction) return null;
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
    const [hasMore, setHasMore] = React.useState(false);
    const [page, setPage] = React.useState(1);
    const [error, setError] = React.useState(null);
    const [activeId, setActiveId] = React.useState(null);
    const [mode, setMode] = React.useState('ban');
    const [reason, setReason] = React.useState('');
    const [until, setUntil] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [moderators, setModerators] = React.useState(null);
    const [modBusyId, setModBusyId] = React.useState(null);

    const loadModerators = React.useCallback(() => {
        fetch('/api/v2/moderation/moderators')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => setModerators(d.moderators || []))
            .catch(() => setError(t('moderation.error')));
    }, [t]);

    const load = React.useCallback(
        (q, nextPage = 1) => {
            fetch(`/api/v2/moderation/users?q=${encodeURIComponent(q)}&page=${nextPage}`)
                .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
                .then((d) => {
                    const rows = d.users || [];
                    setUsers(rows);
                    setHasMore(Boolean(d.hasMore));
                    setPage(nextPage);
                    // Deleting the last row on a page can leave it empty; step
                    // back instead of showing a blank list.
                    if (rows.length === 0 && nextPage > 1) load(q, nextPage - 1);
                })
                .catch(() => setError(t('moderation.error')));
        },
        [t]
    );

    React.useEffect(() => {
        load('');
        loadModerators();
    }, [load, loadModerators]);

    const moderatorMap = React.useMemo(
        () => new Map((moderators || []).map((row) => [row.id, row])),
        [moderators]
    );

    async function changeModerator(id, add) {
        setModBusyId(id);
        setError(null);
        try {
            const response = await fetch('/api/v2/moderation/moderators', {
                method: add ? 'POST' : 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: id }),
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            setModerators(data.moderators || []);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setModBusyId(null);
        }
    }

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
            load(query, page);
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
            load(query, page);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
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
                                <span className={styles.rowTitle}>
                                    {displayName(row)}
                                    {moderatorMap.has(row.id) ? (
                                        <span className={`${styles.badge} ${styles.badgeMod}`}>
                                            {t('moderation.users.moderator')}
                                        </span>
                                    ) : null}
                                </span>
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
                                    {moderators !== null &&
                                        (moderatorMap.has(row.id) ? (
                                            moderatorMap.get(row.id).server ? (
                                                <span className={styles.rowMeta}>
                                                    {t('moderation.users.serverModerator')}
                                                </span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className={styles.button}
                                                    onClick={() => changeModerator(row.id, false)}
                                                    disabled={busy || modBusyId === row.id}
                                                >
                                                    {t('moderation.users.removeModerator')}
                                                </button>
                                            )
                                        ) : (
                                            <button
                                                type="button"
                                                className={styles.button}
                                                onClick={() => changeModerator(row.id, true)}
                                                disabled={busy || modBusyId === row.id}
                                            >
                                                {t('moderation.users.makeModerator')}
                                            </button>
                                        ))}
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {users !== null && users.length > 0 && (
                <div className={styles.formActions}>
                    <button
                        type="button"
                        className={styles.button}
                        onClick={() => load(query, page - 1)}
                        disabled={page <= 1 || busy}
                    >
                        {t('common.previous')}
                    </button>
                    <span className={styles.rowMeta}>
                        {t('moderation.pagination.page')} {page}
                    </span>
                    <button
                        type="button"
                        className={styles.button}
                        onClick={() => load(query, page + 1)}
                        disabled={!hasMore || busy}
                    >
                        {t('common.next')}
                    </button>
                </div>
            )}
        </>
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
    const [hasMore, setHasMore] = React.useState(false);
    const [page, setPage] = React.useState(1);
    const [error, setError] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [confirmId, setConfirmId] = React.useState(null);
    const [renamingId, setRenamingId] = React.useState(null);
    const [nameDraft, setNameDraft] = React.useState('');

    const load = React.useCallback(
        (q, nextPage = 1) => {
            fetch(`/api/v2/moderation/builds?q=${encodeURIComponent(q)}&page=${nextPage}`)
                .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
                .then((d) => {
                    const rows = d.builds || [];
                    setBuilds(rows);
                    setHasMore(Boolean(d.hasMore));
                    setPage(nextPage);
                    // Deleting the last build on a page can leave it empty; step
                    // back instead of showing a blank list.
                    if (rows.length === 0 && nextPage > 1) load(q, nextPage - 1);
                })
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
            load(query, page);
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
            load(query, page);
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
            load(query, page);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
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
            {builds !== null && builds.length > 0 && (
                <div className={styles.formActions}>
                    <button
                        type="button"
                        className={styles.button}
                        onClick={() => load(query, page - 1)}
                        disabled={page <= 1 || busy}
                    >
                        {t('common.previous')}
                    </button>
                    <span className={styles.rowMeta}>
                        {t('moderation.pagination.page')} {page}
                    </span>
                    <button
                        type="button"
                        className={styles.button}
                        onClick={() => load(query, page + 1)}
                        disabled={!hasMore || busy}
                    >
                        {t('common.next')}
                    </button>
                </div>
            )}
        </>
    );
}

// ---------------------------------------------------------------------------
// Data updates (items + classes)
// ---------------------------------------------------------------------------

// Merged panel for the on-demand data refresh: update-items.mjs always
// fetches and archives the class data after the item data (a separate
// classes-only trigger exists, but this one update covers both). So the
// panel drives the items endpoint alone and shows that single run.
const DATA_ENDPOINT = '/api/v2/moderation/items';

function DataPanel({ t }) {
    const [status, setStatus] = React.useState(null);
    const [latest, setLatest] = React.useState(null);
    const [schedule, setSchedule] = React.useState(null);
    const [nextRunAt, setNextRunAt] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [scheduleBusy, setScheduleBusy] = React.useState(false);
    const [scheduleSaved, setScheduleSaved] = React.useState(false);

    const load = React.useCallback(() => {
        fetch(DATA_ENDPOINT)
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => {
                setStatus(d.status);
                setLatest(d.latest || null);
                setSchedule(d.schedule || null);
                setNextRunAt(d.nextRunAt || null);
            })
            .catch(() => setError(t('moderation.error')));
    }, [t]);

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
            const response = await fetch(DATA_ENDPOINT, { method: 'POST' });
            const data = await response.json().catch(() => null);
            if (data?.status) setStatus(data.status);
            else if (!response.ok) throw new Error('HTTP ' + response.status);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setBusy(false);
        }
    }

    async function saveSchedule() {
        if (!schedule) return;
        setScheduleBusy(true);
        setError(null);
        setScheduleSaved(false);
        try {
            const response = await fetch(DATA_ENDPOINT, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ day: schedule.day, hour: schedule.hour }),
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            if (data?.schedule) setSchedule(data.schedule);
            if (data?.nextRunAt) setNextRunAt(data.nextRunAt);
            setScheduleSaved(true);
        } catch (e) {
            setError(t('moderation.error'));
        } finally {
            setScheduleBusy(false);
        }
    }

    const result =
        status?.ok === true
            ? t('moderation.data.result.ok')
            : status?.ok === false
              ? t('moderation.data.result.failed')
              : null;
    const finishedAt = status?.finishedAt
        ? formatDateString(status.finishedAt, { includeTime: true, utc: true })
        : null;

    // Latest recorded run summary: "1 added · 129 changed · 11 removed".
    const runCounts = (run) =>
        [
            run?.added ? `${run.added} ${t('items.changes.added')}` : null,
            run?.changed ? `${run.changed} ${t('items.changes.changed')}` : null,
            run?.removed ? `${run.removed} ${t('items.changes.removed')}` : null,
        ]
            .filter(Boolean)
            .join(' · ');

    // Weekly auto-update schedule pickers.
    const dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const dayOptions = dayKeys.map((key, value) => ({ value, label: t(`moderation.data.day.${key}`) }));
    const hourOptions = Array.from({ length: 24 }, (_, hour) => ({
        value: hour,
        label: `${String(hour).padStart(2, '0')}:00`,
    }));

    return (
        <>
            <p className={styles.muted}>{t('moderation.data.description')}</p>
            <div className={styles.formActions}>
                <button type="button" className={styles.button} onClick={update} disabled={busy || running}>
                    {running || busy ? t('moderation.data.running') : t('moderation.data.update')}
                </button>
            </div>
            {error && <p className={styles.error}>{error}</p>}
            {schedule && (
                <div className={styles.field}>
                    <span>{t('moderation.data.scheduleLabel')}</span>
                    <div className={styles.formActions}>
                        <div className={styles.rowSelect}>
                            <Select
                                instanceId="mod-schedule-day"
                                options={dayOptions}
                                value={dayOptions.find((option) => option.value === schedule.day) || dayOptions[0]}
                                onChange={(option) =>
                                    setSchedule((current) => ({ ...current, day: option ? option.value : 0 }))
                                }
                                isSearchable={false}
                                menuPosition="absolute"
                                aria-label={t('moderation.data.dayLabel')}
                                theme={selectTheme}
                                styles={selectStyles}
                            />
                        </div>
                        <div className={styles.rowSelect}>
                            <Select
                                instanceId="mod-schedule-hour"
                                options={hourOptions}
                                value={hourOptions.find((option) => option.value === schedule.hour) || hourOptions[0]}
                                onChange={(option) =>
                                    setSchedule((current) => ({ ...current, hour: option ? option.value : 0 }))
                                }
                                isSearchable={false}
                                menuPosition="absolute"
                                aria-label={t('moderation.data.hourLabel')}
                                theme={selectTheme}
                                styles={selectStyles}
                            />
                        </div>
                        <button type="button" className={styles.button} onClick={saveSchedule} disabled={scheduleBusy}>
                            {t('moderation.data.saveSchedule')}
                        </button>
                        {scheduleSaved && (
                            <span className={`${styles.badge} ${styles.badgeOk}`}>
                                {t('moderation.data.scheduleSaved')}
                            </span>
                        )}
                    </div>
                    {nextRunAt && (
                        <p className={styles.rowMeta}>
                            {t('moderation.data.nextRun')}:{' '}
                            {formatDateString(nextRunAt, { includeTime: true, utc: true })} UTC
                        </p>
                    )}
                </div>
            )}
            <div className={styles.field}>
                <span>{t('moderation.data.latestLabel')}</span>
                {latest?.items || latest?.classes ? (
                    <div className={styles.latestRuns}>
                        {latest.items && (
                            <p className={styles.rowMeta}>
                                <strong>{t('moderation.data.itemsLabel')}</strong> ·{' '}
                                {formatDateString(latest.items.at, { includeTime: true, utc: true })} UTC ·{' '}
                                {runCounts(latest.items) || t('items.changes.empty')}
                            </p>
                        )}
                        {latest.classes && (
                            <p className={styles.rowMeta}>
                                <strong>{t('moderation.data.classesLabel')}</strong> ·{' '}
                                {formatDateString(latest.classes.at, { includeTime: true, utc: true })} UTC ·{' '}
                                {runCounts(latest.classes) || t('items.changes.empty')}
                            </p>
                        )}
                    </div>
                ) : (
                    <p className={styles.muted}>{t('moderation.data.noRun')}</p>
                )}
            </div>
            {status === null ? (
                <p className={styles.muted}>{t('moderation.loading')}</p>
            ) : (
                <div className={styles.field}>
                    <span>{t('moderation.data.runLabel')}</span>
                    <div className={styles.formActions}>
                        {result && (
                            <span className={`${styles.badge} ${status.ok ? styles.badgeOk : styles.badgeBan}`}>
                                {result}
                            </span>
                        )}
                        {finishedAt && !status.running && (
                            <span className={styles.rowMeta}>
                                {t('moderation.data.finished')} {finishedAt} UTC
                            </span>
                        )}
                    </div>
                    {status.running || status.output?.length ? (
                        <>
                            {status.running ? <p className={styles.muted}>{t('moderation.data.running')}</p> : null}
                            {status.output?.length ? (
                                <pre className={styles.output}>{status.output.join('\n')}</pre>
                            ) : null}
                        </>
                    ) : (
                        <p className={styles.muted}>{t('moderation.data.idle')}</p>
                    )}
                </div>
            )}
        </>
    );
}

// ---------------------------------------------------------------------------
// Leaderboard cache
// ---------------------------------------------------------------------------

const LEADERBOARD_CACHE_ENDPOINT = '/api/v2/leaderboards/cache';

// The cache refresh runs in the background on the server, so the panel polls
// the public status endpoint until the snapshot reports it is done.
function LeaderboardsPanel({ t }) {
    const [status, setStatus] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [busy, setBusy] = React.useState(false);

    const load = React.useCallback(() => {
        fetch(LEADERBOARD_CACHE_ENDPOINT, { cache: 'no-store' })
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                setStatus(data);
                setError(null);
            })
            .catch(() => setError(t('moderation.leaderboards.error')));
    }, [t]);

    React.useEffect(() => {
        load();
    }, [load]);

    const refreshing = Boolean(status?.refreshing);
    React.useEffect(() => {
        if (!refreshing) return undefined;
        const timer = setInterval(load, 3000);
        return () => clearInterval(timer);
    }, [refreshing, load]);

    async function refresh() {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch(LEADERBOARD_CACHE_ENDPOINT, { method: 'POST' });
            const data = await response.json().catch(() => null);
            if (!response.ok) throw new Error('HTTP ' + response.status);
            if (data) setStatus(data);
        } catch (e) {
            setError(t('moderation.leaderboards.error'));
        } finally {
            setBusy(false);
        }
    }

    const lastCompleted = status?.lastCompletedAt
        ? formatDateString(status.lastCompletedAt, { includeTime: true, utc: true })
        : null;
    const counts = status
        ? t('moderation.leaderboards.counts')
              .replace('{boards}', Number(status.boards || 0).toLocaleString())
              .replace('{scores}', Number(status.scores || 0).toLocaleString())
        : null;
    const badgeClass = refreshing ? styles.badgeSuspend : status?.ready ? styles.badgeOk : styles.badge;

    return (
        <>
            <p className={styles.muted}>{t('moderation.leaderboards.description')}</p>
            <div className={styles.formActions}>
                <button type="button" className={styles.button} onClick={refresh} disabled={busy || refreshing}>
                    {busy || refreshing
                        ? t('moderation.leaderboards.refreshing')
                        : t('moderation.leaderboards.refresh')}
                </button>
                {status ? (
                    <span className={`${styles.badge} ${badgeClass}`}>
                        {refreshing
                            ? t('moderation.leaderboards.status.refreshing')
                            : status.ready
                              ? t('moderation.leaderboards.status.ready')
                              : t('moderation.leaderboards.status.notReady')}
                    </span>
                ) : null}
            </div>
            {error && <p className={styles.error}>{error}</p>}
            <div className={styles.field}>
                <span>{t('moderation.leaderboards.statusLabel')}</span>
                {status ? (
                    <>
                        {lastCompleted && (
                            <p className={styles.rowMeta}>
                                {t('moderation.leaderboards.lastCompleted')}: {lastCompleted} UTC
                            </p>
                        )}
                        {counts && <p className={styles.rowMeta}>{counts}</p>}
                        {status.error && (
                            <p className={styles.error}>
                                {t('moderation.leaderboards.lastError')}: {status.error}
                            </p>
                        )}
                    </>
                ) : (
                    <p className={styles.muted}>{t('moderation.loading')}</p>
                )}
            </div>
        </>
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
        <>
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
        </>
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
    const messageRef = React.useRef(null);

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
        <>
            <form className={styles.notificationForm} onSubmit={post}>
                <MarkdownToolbar textareaRef={messageRef} value={message} onChange={setMessage} />
                <textarea
                    ref={messageRef}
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
        </>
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
    const [snow, setSnow] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(null);

    React.useEffect(() => {
        let cancelled = false;
        fetch('/api/v2/moderation/theme')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => {
                if (cancelled) return;
                setSpooky(Boolean(d.spooky));
                setSnow(Boolean(d.snow));
            })
            .catch(() => !cancelled && setError(t('moderation.theme.loadError')));
        return () => {
            cancelled = true;
        };
    }, [t]);

    async function toggle(key, enabled) {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch('/api/v2/moderation/theme', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ [key]: enabled }),
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            setSpooky(Boolean(data.spooky));
            setSnow(Boolean(data.snow));
            router.refresh();
        } catch (e) {
            setError(t('moderation.theme.saveError'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            <label className={styles.toggle}>
                <input
                    type="checkbox"
                    checked={Boolean(spooky)}
                    disabled={busy || spooky === null}
                    onChange={(e) => toggle('spooky', e.target.checked)}
                    aria-label={t('moderation.theme.enable')}
                />
                {t('moderation.theme.enable')}
            </label>
            <label className={styles.toggle}>
                <input
                    type="checkbox"
                    checked={Boolean(snow)}
                    disabled={busy || snow === null}
                    onChange={(e) => toggle('snow', e.target.checked)}
                    aria-label={t('moderation.theme.snow')}
                />
                {t('moderation.theme.snow')}
            </label>
            {error && <p className={styles.error}>{error}</p>}
        </>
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
            {tab === 'data' && <DataPanel t={t} />}
            {tab === 'leaderboards' && <LeaderboardsPanel t={t} />}
            {tab === 'polls' && <PollsPanel t={t} />}
            {tab === 'notifications' && <NotificationsPanel t={t} />}
            {tab === 'theme' && <ThemePanel t={t} />}
        </main>
    );
}
