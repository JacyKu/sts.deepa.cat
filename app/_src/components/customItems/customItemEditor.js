'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import Select from 'react-select';
import { Button, ErrorText, Input, Muted, Page, SuccessText, Title, selectStyles, selectTheme } from '../ui';
import styles from '../../styles/CustomItems.module.css';
import itemsStyles from '../../styles/Items.module.css';
import { CustomItemEditorSkeleton } from './customItemsSkeleton';
import { startPointerDrag } from '../../utils/pointerDrag';
import { getSpriteStyle } from '../../utils/items/spritePositions';
import { useItemSpriteMap } from '../useItemSpriteMap';
import { getStsBase } from '../../utils/base';
import { useSessionState } from '../header';
import { MyPagesTabs } from '../databaseTabs';
import { isCustomItemsCacheEnabled } from '../../utils/cachePrefs';
import { formatDateString } from '../../utils/dateFormat';
import { ITEM_TYPE_OPTIONS } from '../../utils/customItemTypes';
import { useTranslation } from '../useTranslation';
import {
    clearCustomItemsDraft,
    ensureStatRowIds,
    humanizeStat,
    makeRowId,
    readCustomItemsDraft,
    writeCustomItemsCache,
    writeCustomItemsDraft,
} from './customItemsUtils';

// Separate create/edit page for custom items. The My Items page keeps only
// the saved-item grid; clicking a card (or its pencil) opens this editor with
// the item's id, while the "New item" button opens the create mode.
export default function CustomItemEditor({ statCategories, baseItemOptions = [], itemId = null }) {
    const t = useTranslation();
    const router = useRouter();
    const session = useSessionState();
    const user = session.user;
    const authChecked = session.checked;
    const base = getStsBase();

    const [items, setItems] = React.useState(null);
    const [loadError, setLoadError] = React.useState(false);
    const [notFound, setNotFound] = React.useState(false);
    const [ready, setReady] = React.useState(false);
    const [saving, setSaving] = React.useState(false);
    const [error, setError] = React.useState(null);
    const spriteMap = useItemSpriteMap();

    const [name, setName] = React.useState('');
    const [type, setType] = React.useState('Offhand');
    const [baseItem, setBaseItem] = React.useState('');
    const [textureQuery, setTextureQuery] = React.useState('');
    const [textureToken, setTextureToken] = React.useState(null);
    const [textureName, setTextureName] = React.useState('');
    const [textureOpen, setTextureOpen] = React.useState(false);
    const [statRows, setStatRows] = React.useState([]);
    const statDragRef = React.useRef(null);
    const [statDragging, setStatDragging] = React.useState(null);
    const [resetConfirm, setResetConfirm] = React.useState(false);
    const resetTimerRef = React.useRef(null);

    // "Stat sets" dialog - copy the stat rows of any of your items into the
    // editor, or save the editor's current stats as a named set to apply later.
    const [statSetsOpen, setStatSetsOpen] = React.useState(false);
    React.useEffect(() => {
        if (!statSetsOpen) return undefined;
        const onKey = (event) => {
            if (event.key === 'Escape') setStatSetsOpen(false);
        };
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKey);
        };
    }, [statSetsOpen]);
    const [feedback, setFeedback] = React.useState(null);
    const feedbackTimerRef = React.useRef(null);
    const [statSets, setStatSets] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [statSetName, setStatSetName] = React.useState('');
    const [confirmDelSet, setConfirmDelSet] = React.useState(null);
    const confirmDelTimerRef = React.useRef(null);

    const originalItemRef = React.useRef(null);
    const initializedKeyRef = React.useRef(null);

    const nextPath = itemId ? `/custom-items/${encodeURIComponent(itemId)}/edit` : '/custom-items/new';

    function applyDraft(draft) {
        setName(draft.name || '');
        setType(draft.type || 'Offhand');
        setBaseItem(draft.baseItem || '');
        setTextureQuery(draft.textureQuery || '');
        setTextureToken(draft.textureToken || null);
        setTextureName(draft.textureName || '');
        setStatRows(ensureStatRowIds(draft.statRows));
        setError(null);
    }

    function applyItem(item) {
        setName(item.name || '');
        setType(item.type || 'Offhand');
        setBaseItem(item.baseItem || '');
        setTextureQuery(item.textureName || item.name || '');
        setTextureToken(item.textureToken || null);
        setTextureName(item.textureName || '');
        setStatRows(
            ensureStatRowIds(Object.entries(item.stats || {}).map(([key, value]) => ({ key, value: String(value) })))
        );
        setError(null);
        statDragRef.current = null;
        setStatDragging(null);
        setResetConfirm(false);
    }

    function resetBlank() {
        setName('');
        setType('Offhand');
        setBaseItem('');
        setTextureQuery('');
        setTextureToken(null);
        setTextureName('');
        setStatRows([]);
        setError(null);
        statDragRef.current = null;
        setStatDragging(null);
        setResetConfirm(false);
    }

    function draftHasContent() {
        return (
            Boolean(name.trim()) ||
            Boolean(textureToken) ||
            statRows.length > 0 ||
            Boolean(baseItem) ||
            type !== 'Offhand'
        );
    }

    // Load the owner's item list once. It supplies the item being edited, the
    // duplicate-name check and the "copy stats from your items" dialog.
    React.useEffect(() => {
        if (!authChecked || !user) return undefined;
        let active = true;
        setItems(null);
        setLoadError(false);
        fetch(`${base}/api/v2/custom-items`)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                if (!active) return;
                const list = Array.isArray(data.items) ? data.items : [];
                setItems(list);
                writeCustomItemsCache(user.id, list);
            })
            .catch(() => {
                if (active) setLoadError(true);
            });
        return () => {
            active = false;
        };
    }, [authChecked, user, base]);

    // Initialise the form from the saved item (edit mode) or a matching draft,
    // once per user + route. Effects below only start autosaving after this.
    React.useEffect(() => {
        if (!authChecked || !user || items === null) return;
        const key = `${user.id}:${itemId || 'new'}`;
        if (initializedKeyRef.current === key) return;
        initializedKeyRef.current = key;

        if (itemId) {
            const item = items.find((entry) => entry.id === itemId);
            if (!item) {
                originalItemRef.current = null;
                setNotFound(true);
                setReady(true);
                return;
            }
            originalItemRef.current = item;
            let draft = null;
            if (isCustomItemsCacheEnabled()) {
                const stored = readCustomItemsDraft(user.id);
                if (stored && String(stored.editingId || '') === String(itemId)) draft = stored;
            }
            if (draft) applyDraft(draft);
            else applyItem(item);
        } else {
            originalItemRef.current = null;
            let draft = null;
            if (isCustomItemsCacheEnabled()) {
                const stored = readCustomItemsDraft(user.id);
                if (stored && !stored.editingId) draft = stored;
            }
            if (draft) applyDraft(draft);
            else resetBlank();
        }
        setReady(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authChecked, user, items, itemId]);

    // Autosave the draft while typing. Cancelling/saving clears it explicitly.
    React.useEffect(() => {
        if (!ready || !authChecked || !user || !isCustomItemsCacheEnabled()) return;
        const userId = user.id;
        if (draftHasContent()) {
            writeCustomItemsDraft(userId, {
                editingId: itemId || null,
                name,
                type,
                baseItem,
                textureQuery,
                textureToken,
                textureName,
                statRows,
            });
        } else {
            clearCustomItemsDraft(userId);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready, authChecked, user, itemId, name, type, baseItem, textureQuery, textureToken, textureName, statRows]);

    React.useEffect(() => {
        return () => {
            if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
            if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
            if (confirmDelTimerRef.current) clearTimeout(confirmDelTimerRef.current);
        };
    }, []);

    // Type = the item family, mirroring the items page's "Item Type" filter
    // options exactly. The stored value is the real item type string, so the
    // builder treats the custom item like the real item of that type.
    const typeOptions = React.useMemo(() => ITEM_TYPE_OPTIONS, []);
    const statOptions = React.useMemo(
        () =>
            statCategories.map((category) => ({
                label: category.label,
                options: category.stats.map((stat) => ({ value: stat, label: humanizeStat(stat) })),
            })),
        [statCategories]
    );

    const textureChoices = React.useMemo(() => {
        if (!spriteMap) return [];
        const query = textureQuery.trim().toLowerCase();
        const keys = Object.keys(spriteMap);
        if (!query) return keys.slice(0, 30);
        return keys.filter((key) => key.toLowerCase().includes(query)).slice(0, 50);
    }, [spriteMap, textureQuery]);

    function pickTexture(key) {
        setTextureToken(spriteMap[key]);
        setTextureName(key);
        setTextureQuery(key);
        setTextureOpen(false);
    }

    function updateStatRow(index, field, value) {
        setStatRows((rows) => rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
    }

    function moveStatRow(fromIndex, toIndex) {
        if (toIndex === fromIndex) return;
        setStatRows((rows) => {
            const next = rows.slice();
            const [moved] = next.splice(fromIndex, 1);
            next.splice(toIndex, 0, moved);
            return next;
        });
    }

    function startStatDrag(row, event) {
        const rowEl = event.currentTarget.closest('[data-stat-row]');
        startPointerDrag(event, {
            source: rowEl || event.currentTarget,
            onStart: () => {
                statDragRef.current = row.id;
                setStatDragging(row.id);
            },
            onMove: ({ clientX, clientY }) => statPointerMove(row.id, clientX, clientY),
            onEnd: endStatDrag,
        });
    }

    function endStatDrag() {
        statDragRef.current = null;
        setStatDragging(null);
    }

    function statPointerMove(draggedId, clientX, clientY) {
        if (!draggedId) return;
        const element = document.elementFromPoint(clientX, clientY);
        const rowEl = element && element.closest('[data-stat-row]');
        const targetId = rowEl && rowEl.dataset.statRow;
        if (!targetId || String(targetId) === String(draggedId)) return;
        setStatRows((rows) => {
            const from = rows.findIndex((row) => row.id === draggedId);
            const to = rows.findIndex((row) => row.id === targetId);
            if (from === -1 || to === -1 || from === to) return rows;
            const next = rows.slice();
            const [moved] = next.splice(from, 1);
            next.splice(to, 0, moved);
            return next;
        });
    }

    function handleResetClick() {
        if (!resetConfirm) {
            setResetConfirm(true);
            if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
            resetTimerRef.current = setTimeout(() => setResetConfirm(false), 2500);
            return;
        }
        if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
        setResetConfirm(false);
        if (itemId && originalItemRef.current) applyItem(originalItemRef.current);
        else resetBlank();
    }

    function handleCancel() {
        if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
        if (user) clearCustomItemsDraft(user.id);
        router.push(`${base}/custom-items`);
    }

    function saveItem(event) {
        event.preventDefault();
        if (!name.trim() || !textureToken || saving) return;
        if (
            items &&
            items.some(
                (item) => item.id !== itemId && item.name.toLowerCase() === name.trim().toLowerCase()
            )
        ) {
            setError('duplicate');
            return;
        }
        const stats = {};
        for (const row of statRows) {
            if (!row.key) continue;
            const value = Number(row.value);
            if (Number.isFinite(value) && value !== 0) {
                stats[row.key] = value;
            }
        }
        setSaving(true);
        setError(null);
        fetch(`${base}/api/v2/custom-items${itemId ? '/' + encodeURIComponent(itemId) : ''}`, {
            method: itemId ? 'PATCH' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: name.trim(),
                type,
                textureToken,
                textureName,
                stats,
                baseItem: baseItem || null,
            }),
        })
            .then((response) => {
                if (response.ok) return response.json();
                return response
                    .json()
                    .catch(() => null)
                    .then(() => {
                        const err = new Error(response.status === 409 ? 'duplicate' : 'save');
                        err.code = response.status === 409 ? 'duplicate' : 'save';
                        throw err;
                    });
            })
            .then(() => {
                if (user) clearCustomItemsDraft(user.id);
                router.push(`${base}/custom-items`);
            })
            .catch((err) => setError(err.code || 'save'))
            .finally(() => setSaving(false));
    }

    // --- Saved stat sets (same system as the builder's skill sets) ---

    function applyStatRows(rows) {
        setStatRows(ensureStatRowIds((rows || []).map((row) => ({ key: row.key, value: String(row.value) }))));
        setError(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function copyStatsFromItem(item) {
        const rows = Object.entries(item.stats || {}).map(([key, value]) => ({ key, value: String(value) }));
        applyStatRows(rows);
        say(true, `${t('customItems.feedback.statsFrom')} "${item.name}" ${t('customItems.feedback.statsIntoForm')}.`);
    }

    function say(ok, text) {
        setFeedback({ ok, text });
        window.clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = window.setTimeout(() => setFeedback(null), 4000);
    }

    function refreshStatSets() {
        fetch(`${base}/api/v2/skill-sets`)
            .then((response) => (response.ok ? response.json() : { sets: [] }))
            .then((data) => setStatSets((data.sets || []).filter((set) => set.kind === 'stats')))
            .catch(() => setStatSets([]));
    }

    React.useEffect(() => {
        if (!statSetsOpen) return;
        refreshStatSets();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statSetsOpen]);

    function currentStatPayload() {
        return statRows
            .filter((row) => row.key && String(row.value).trim() !== '')
            .map((row) => ({ key: row.key, value: String(row.value) }));
    }

    async function saveStatSet(event) {
        event.preventDefault();
        const setName = String(statSetName || '').trim();
        if (!setName) {
            say(false, t('customItems.statSets.pickName'));
            return;
        }
        const rows = currentStatPayload();
        if (rows.length === 0) {
            say(false, t('customItems.statSets.nothingToSave'));
            return;
        }
        setBusy(true);
        try {
            const response = await fetch(`${base}/api/v2/skill-sets`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind: 'stats', name: setName, payload: { rows } }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                say(false, t('customItems.statSets.saveError'));
            } else {
                setStatSetName('');
                say(
                    true,
                    data.isNew
                        ? `"${setName}" ${t('customItems.statSets.saved')}`
                        : `"${setName}" ${t('customItems.statSets.updated')}`
                );
                refreshStatSets();
            }
        } catch (e) {
            say(false, t('customItems.statSets.saveError'));
        } finally {
            setBusy(false);
        }
    }

    function applyStatSet(entry) {
        const rows = entry.payload && Array.isArray(entry.payload.rows) ? entry.payload.rows : null;
        if (!rows || rows.length === 0) {
            say(false, t('customItems.statSets.setEmpty'));
            return;
        }
        applyStatRows(rows);
        say(true, `"${entry.name}" ${t('customItems.statSets.applied')}`);
    }

    function requestDeleteStatSet(id) {
        if (confirmDelSet === id) {
            clearDelConfirm();
            setBusy(true);
            fetch(`${base}/api/v2/skill-sets/${encodeURIComponent(id)}`, { method: 'DELETE' })
                .then((response) => {
                    say(
                        response.ok,
                        response.ok ? t('customItems.statSets.deleted') : t('customItems.statSets.deleteError')
                    );
                    if (response.ok) refreshStatSets();
                })
                .catch(() => say(false, t('customItems.statSets.deleteError')))
                .finally(() => setBusy(false));
            return;
        }
        setConfirmDelSet(id);
        if (confirmDelTimerRef.current) clearTimeout(confirmDelTimerRef.current);
        confirmDelTimerRef.current = setTimeout(() => setConfirmDelSet(null), 3000);
    }

    function clearDelConfirm() {
        if (confirmDelTimerRef.current) clearTimeout(confirmDelTimerRef.current);
        setConfirmDelSet(null);
    }

    if (!authChecked) {
        return <CustomItemEditorSkeleton />;
    }

    if (!user) {
        return (
            <Page as="div" className={styles.page}>
                <Title center>{t('customItems.title')}</Title>
                <div className={styles.loginPrompt}>
                    <p>{t('customItems.loginRequired')}</p>
                    <Button
                        as="a"
                        className={styles.loginBtn}
                        href={`/api/auth/discord/login?next=${encodeURIComponent(nextPath)}`}
                    >
                        {t('auth.loginWithDiscord')}
                    </Button>
                </div>
            </Page>
        );
    }

    if (loadError) {
        return (
            <Page as="div" className={styles.page}>
                <main className={styles.main}>
                    <Title center>{t('customItems.title')}</Title>
                    <MyPagesTabs active="custom-items" className={styles.myTabs} />
                    <ErrorText>{t('customItems.loadError')}</ErrorText>
                    <Button as="a" className={styles.addBtn} href={`${base}/custom-items`}>
                        {t('customItems.view.backToItems')}
                    </Button>
                </main>
            </Page>
        );
    }

    if (items === null || !ready) {
        return <CustomItemEditorSkeleton />;
    }

    if (itemId && notFound) {
        return (
            <Page as="div" className={styles.page}>
                <main className={styles.main}>
                    <Title center>{t('customItems.title')}</Title>
                    <MyPagesTabs active="custom-items" className={styles.myTabs} />
                    <Muted>{t('customItems.view.notFound')}</Muted>
                    <Button as="a" className={styles.addBtn} href={`${base}/custom-items`}>
                        {t('customItems.view.backToItems')}
                    </Button>
                </main>
            </Page>
        );
    }

    return (
        <Page as="div" className={styles.page}>
            <main className={styles.main}>
                <Title center>{t('customItems.title')}</Title>
                <MyPagesTabs active="custom-items" className={styles.myTabs} />

                <form className={styles.form} onSubmit={saveItem}>
                    <div className={styles.editorHeader}>
                        <Title as="h2" className={styles.formTitle}>
                            {itemId ? t('customItems.form.editTitle') : t('customItems.form.newTitle')}
                        </Title>
                        <Button
                            type="button"
                            size="sm"
                            className={styles.addBtn}
                            onClick={handleCancel}
                            disabled={saving}
                        >
                            {t('common.cancel')}
                        </Button>
                    </div>

                    <div className={styles.fieldRow}>
                        <label className={styles.field}>
                            <span className={styles.fieldLabel}>{t('common.name')}</span>
                            <Input
                                type="text"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                placeholder={t('customItems.form.namePlaceholder')}
                                maxLength={50}
                                required
                            />
                        </label>

                        <div className={styles.field}>
                            <span className={styles.fieldLabel}>{t('customItems.form.texture')}</span>
                            <div className={styles.texturePicker}>
                                <div className={styles.textureRow}>
                                    <Input
                                        type="text"
                                        value={textureQuery}
                                        onChange={(event) => {
                                            setTextureQuery(event.target.value);
                                            setTextureOpen(true);
                                            if (spriteMap[event.target.value] !== textureToken) {
                                                setTextureToken(null);
                                                setTextureName('');
                                            }
                                        }}
                                        onFocus={() => setTextureOpen(true)}
                                        onBlur={() => setTimeout(() => setTextureOpen(false), 150)}
                                        placeholder={t('customItems.form.texturePlaceholder')}
                                    />
                                    <div
                                        className={`monumenta-items monumenta-${textureToken || ''} ${styles.texturePreview}`}
                                        style={getSpriteStyle(`monumenta-${textureToken || ''}`)}
                                    ></div>
                                </div>
                                {textureOpen && (
                                    <div className={styles.textureList}>
                                        {textureChoices.length === 0 ? (
                                            <div className={styles.textureEmpty}>
                                                {t('customItems.form.noTextures')}
                                            </div>
                                        ) : (
                                            textureChoices.map((key) => (
                                                <button
                                                    type="button"
                                                    key={key}
                                                    className={`${styles.textureOption}${key === textureName ? ' ' + styles.textureOptionActive : ''}`}
                                                    onMouseDown={(event) => {
                                                        event.preventDefault();
                                                        pickTexture(key);
                                                    }}
                                                >
                                                    <span
                                                        className={`monumenta-items monumenta-${spriteMap[key]} ${styles.textureMini}`}
                                                        style={getSpriteStyle(`monumenta-${spriteMap[key]}`)}
                                                    ></span>
                                                    <span className={styles.textureName}>{key}</span>
                                                </button>
                                            ))
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className={styles.fieldRow}>
                        <label className={styles.field}>
                            <span className={styles.fieldLabel}>{t('common.type')}</span>
                            <Select
                                classNamePrefix="sts-select"
                                instanceId="custom-item-type"
                                name="custom-item-type"
                                options={typeOptions}
                                value={
                                    type
                                        ? typeOptions
                                              .flatMap((group) => group.options)
                                              .find((option) => option.value === type) || { value: type, label: type }
                                        : null
                                }
                                onChange={(option) => setType(option ? option.value : 'Offhand')}
                                isOptionDisabled={(option) => Boolean(option && option.isDisabled)}
                                menuPosition="absolute"
                                menuPlacement="auto"
                                theme={selectTheme}
                                styles={selectStyles}
                            />
                        </label>

                        <label className={styles.field}>
                            <span className={styles.fieldLabel}>{t('customItems.form.baseItem')}</span>
                            <Select
                                classNamePrefix="sts-select"
                                instanceId="custom-item-base-item"
                                name="custom-item-base-item"
                                options={baseItemOptions}
                                value={
                                    baseItem
                                        ? baseItemOptions.find((option) => option.value === baseItem) || null
                                        : null
                                }
                                onChange={(option) => setBaseItem(option ? option.value : '')}
                                isClearable
                                placeholder={t('customItems.form.baseItemPlaceholder')}
                                menuPosition="absolute"
                                menuPlacement="auto"
                                theme={selectTheme}
                                styles={selectStyles}
                            />
                        </label>
                    </div>

                    <div className={styles.field}>
                        <span className={styles.fieldLabel}>{t('customItems.form.stats')}</span>
                        {statRows.length === 0 && <Muted>{t('customItems.form.noStats')}</Muted>}
                        {statRows.map((row, index) => (
                            <div
                                key={row.id || index}
                                data-stat-row={row.id}
                                className={`${styles.statRow}${
                                    statDragging === row.id ? ' ' + styles.statRowDragging : ''
                                }`}
                            >
                                <button
                                    type="button"
                                    className={styles.statHandle}
                                    onPointerDown={(e) => startStatDrag(row, e)}
                                    aria-label={t('customItems.form.dragStat')}
                                    title={t('customItems.form.dragToReorder')}
                                >
                                    <svg
                                        width="12"
                                        height="14"
                                        viewBox="0 0 16 16"
                                        fill="currentColor"
                                        aria-hidden="true"
                                    >
                                        <circle cx="5" cy="3.5" r="1.4" />
                                        <circle cx="11" cy="3.5" r="1.4" />
                                        <circle cx="5" cy="8" r="1.4" />
                                        <circle cx="11" cy="8" r="1.4" />
                                        <circle cx="5" cy="12.5" r="1.4" />
                                        <circle cx="11" cy="12.5" r="1.4" />
                                    </svg>
                                </button>
                                <Select
                                    classNamePrefix="sts-select"
                                    instanceId={`custom-item-stat-${index}`}
                                    name={`custom-item-stat-${index}`}
                                    options={statOptions}
                                    value={
                                        row.key
                                            ? statOptions
                                                  .flatMap((group) => group.options)
                                                  .find((option) => option.value === row.key)
                                            : null
                                    }
                                    onChange={(option) => updateStatRow(index, 'key', option ? option.value : '')}
                                    placeholder={t('customItems.form.chooseStat')}
                                    menuPosition="absolute"
                                    menuPlacement="auto"
                                    theme={selectTheme}
                                    styles={selectStyles}
                                />
                                <Input
                                    type="number"
                                    step="any"
                                    value={row.value ?? ''}
                                    onChange={(event) => updateStatRow(index, 'value', event.target.value)}
                                    placeholder={t('customItems.form.value')}
                                />
                                <span className={styles.statMoveControls}>
                                    <button
                                        type="button"
                                        className={styles.statMoveBtn}
                                        disabled={index === 0}
                                        onClick={() => moveStatRow(index, index - 1)}
                                        aria-label={t('customItems.form.moveStatUp')}
                                        title={t('customItems.form.moveStatUp')}
                                    >
                                        ↑
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.statMoveBtn}
                                        disabled={index === statRows.length - 1}
                                        onClick={() => moveStatRow(index, index + 1)}
                                        aria-label={t('customItems.form.moveStatDown')}
                                        title={t('customItems.form.moveStatDown')}
                                    >
                                        ↓
                                    </button>
                                </span>
                                <button
                                    type="button"
                                    className={styles.iconBtn}
                                    onClick={() => setStatRows((rows) => rows.filter((_, i) => i !== index))}
                                    aria-label={t('customItems.form.removeStat')}
                                >
                                    X
                                </button>
                            </div>
                        ))}
                        <Button
                            type="button"
                            className={styles.addBtn}
                            onClick={() => setStatRows((rows) => [...rows, { id: makeRowId(), key: '', value: '' }])}
                        >
                            {'+ ' + t('customItems.form.addStat')}
                        </Button>
                    </div>

                    {error === 'duplicate' && (
                        <ErrorText>
                            {t('customItems.form.duplicateName')} "{name.trim()}". {t('customItems.form.duplicateHint')}
                        </ErrorText>
                    )}
                    {error === 'save' && <ErrorText>{t('customItems.form.saveError')}</ErrorText>}
                    <div className={styles.formActions}>
                        <span className={styles.formActionWrap}>
                            <Button
                                type="submit"
                                className={itemsStyles.shareButton}
                                disabled={!name.trim() || !textureToken || saving}
                            >
                                {saving
                                    ? t('customItems.form.saving')
                                    : itemId
                                      ? t('customItems.form.saveChanges')
                                      : t('customItems.form.saveItem')}
                            </Button>
                        </span>
                        <span className={styles.formActionWrap}>
                            <Button
                                type="button"
                                className={itemsStyles.resetButton}
                                onClick={handleResetClick}
                                disabled={saving}
                                aria-label={t('customItems.form.resetAria')}
                            >
                                {resetConfirm ? t('common.confirm') : t('common.reset')}
                            </Button>
                        </span>
                        <span className={styles.formActionWrap}>
                            <Button
                                type="button"
                                className={styles.statSetsButton}
                                onClick={() => setStatSetsOpen(true)}
                                aria-haspopup="dialog"
                            >
                                {t('customItems.statSets.title')}
                            </Button>
                        </span>
                    </div>
                </form>

                {statSetsOpen && (
                    <div className={itemsStyles.setsModalBackdrop} onClick={() => setStatSetsOpen(false)}>
                        <div
                            className={`${itemsStyles.setsModalDialog} ${styles.statSetsDialog}`}
                            role="dialog"
                            aria-modal="true"
                            aria-label={t('customItems.statSets.title')}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className={itemsStyles.setsModalHead}>
                                <span className={itemsStyles.setsModalTitle}>{t('customItems.statSets.title')}</span>
                                <Button
                                    type="button"
                                    size="sm"
                                    className={itemsStyles.setsModalClose}
                                    onClick={() => setStatSetsOpen(false)}
                                    aria-label={t('common.close')}
                                >
                                    ✕
                                </Button>
                            </div>
                            <div className={`${itemsStyles.setsColumns} ${styles.statSetsColumns}`}>
                                <section className={itemsStyles.setsGroup}>
                                    <h3 className={itemsStyles.setsGroupTitle}>
                                        {t('customItems.statSets.copyFromItems')}
                                    </h3>
                                    {items === null ? (
                                        <Muted className={itemsStyles.setsEmpty}>{t('common.loading')}</Muted>
                                    ) : items.length === 0 ? (
                                        <Muted className={itemsStyles.setsEmpty}>
                                            {t('customItems.statSets.noItems')}
                                        </Muted>
                                    ) : (
                                        <ul className={itemsStyles.setsList}>
                                            {items.map((item) => (
                                                <li key={item.id} className={itemsStyles.setsRow}>
                                                    <span className={itemsStyles.setsRowName}>
                                                        {item.name}
                                                        <span className={itemsStyles.setsMeta}>
                                                            {item.type}
                                                            {Object.keys(item.stats || {}).length > 0
                                                                ? ` · ${Object.keys(item.stats || {}).length} ${t(
                                                                      'customItems.statSets.stats'
                                                                  )}`
                                                                : ` · ${t('customItems.statSets.noStats')}`}
                                                            {item.createdAt
                                                                ? ` · ${formatDateString(item.createdAt)}`
                                                                : ''}
                                                        </span>
                                                    </span>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className={itemsStyles.setsBtn}
                                                        disabled={busy}
                                                        onClick={() => copyStatsFromItem(item)}
                                                    >
                                                        {t('customItems.statSets.copyStats')}
                                                    </Button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </section>

                                <section className={itemsStyles.setsGroup}>
                                    <h3 className={itemsStyles.setsGroupTitle}>{t('customItems.statSets.title')}</h3>
                                    <form className={itemsStyles.setsSaveRow} onSubmit={saveStatSet}>
                                        <Input
                                            className={`${itemsStyles.setsInput} ${styles.statSetsInput}`}
                                            placeholder={t('customItems.statSets.namePlaceholder')}
                                            maxLength={40}
                                            value={statSetName}
                                            onChange={(e) => setStatSetName(e.target.value)}
                                        />
                                        <Button
                                            type="submit"
                                            size="sm"
                                            className={itemsStyles.setsBtn}
                                            disabled={busy}
                                            title={t('customItems.statSets.saveTitle')}
                                        >
                                            {t('customItems.statSets.saveCurrent')}
                                        </Button>
                                    </form>
                                    {statSets === null ? (
                                        <Muted className={itemsStyles.setsEmpty}>{t('common.loading')}</Muted>
                                    ) : statSets.length === 0 ? (
                                        <Muted className={itemsStyles.setsEmpty}>
                                            {t('customItems.statSets.empty')}
                                        </Muted>
                                    ) : (
                                        <ul className={itemsStyles.setsList}>
                                            {statSets.map((entry) => (
                                                <li key={entry.id} className={itemsStyles.setsRow}>
                                                    <span className={itemsStyles.setsRowName}>
                                                        {entry.name}
                                                        {entry.updatedAt ? (
                                                            <span className={itemsStyles.setsMeta}>
                                                                {formatDateString(entry.updatedAt, { spaceToT: true })}
                                                            </span>
                                                        ) : (
                                                            ''
                                                        )}
                                                    </span>
                                                    <span className={itemsStyles.setsRowActions}>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            className={itemsStyles.setsBtn}
                                                            disabled={busy}
                                                            onClick={() => applyStatSet(entry)}
                                                        >
                                                            {t('common.apply')}
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            className={`${itemsStyles.setsBtn} ${itemsStyles.setsBtnDanger}`}
                                                            disabled={busy}
                                                            onClick={() => requestDeleteStatSet(entry.id)}
                                                        >
                                                            {confirmDelSet === entry.id
                                                                ? t('customItems.confirm')
                                                                : '✕'}
                                                        </Button>
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </section>
                            </div>
                            {feedback &&
                                (feedback.ok ? (
                                    <SuccessText className={itemsStyles.setsFeedbackOk}>{feedback.text}</SuccessText>
                                ) : (
                                    <ErrorText className={itemsStyles.setsFeedbackErr}>{feedback.text}</ErrorText>
                                ))}
                        </div>
                    </div>
                )}
            </main>
        </Page>
    );
}
