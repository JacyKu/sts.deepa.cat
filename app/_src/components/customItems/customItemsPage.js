'use client';

import React from 'react';
import Select from 'react-select';
import { Button, ErrorText, Input, Muted, Page, SuccessText, Title, selectStyles, selectTheme } from '../ui';
import styles from '../../styles/CustomItems.module.css';
import dbStyles from '../../styles/Database.module.css';
import sf from '../../styles/SearchForm.module.css';
import CustomItemsSkeleton, { CustomItemCardSkeleton } from './customItemsSkeleton';
import CustomItemCard from './customItemCard';
import CustomItemHeart from './customItemHeart';
import SpookyArt from '../spookyArt';
import itemsStyles from '../../styles/Items.module.css';
import { startPointerDrag } from '../../utils/pointerDrag';
import { getSpriteStyle } from '../../utils/items/spritePositions';
import { useItemSpriteMap } from '../useItemSpriteMap';
import { getStsBase } from '../../utils/base';
import { useSessionState } from '../header';
import { MyPagesTabs } from '../databaseTabs';
import { isCustomItemsCacheEnabled, CUSTOM_ITEMS_CACHE_KEY, CUSTOM_ITEMS_DRAFT_KEY } from '../../utils/cachePrefs';
import { formatDateString } from '../../utils/dateFormat';
import { ITEM_TYPE_OPTIONS } from '../../utils/customItemTypes';
import { useTranslation } from '../useTranslation';

// The custom-items list is personal, so its cache is scoped to the logged-in
// user (a later login as someone else never sees the previous account's
// items). Reading the cache is best-effort; any storage error just means the
// regular network fetch is used.
function readCustomItemsCache(userId) {
    try {
        const raw = window.localStorage.getItem(CUSTOM_ITEMS_CACHE_KEY);
        if (!raw) return null;
        const entry = JSON.parse(raw);
        if (entry && entry.userId === userId && Array.isArray(entry.items)) return entry.items;
        return null;
    } catch (e) {
        return null;
    }
}

function writeCustomItemsCache(userId, items) {
    if (!isCustomItemsCacheEnabled()) return;
    try {
        window.localStorage.setItem(CUSTOM_ITEMS_CACHE_KEY, JSON.stringify({ userId, items, savedAt: Date.now() }));
    } catch (e) {
        // storage full/unavailable - the fetch result still displays
    }
}

// Unsaved form draft (name/type/texture/stats mid-edit), restored when you
// come back to the page - same idea as the builder's draft autosave.
function readCustomItemsDraft(userId) {
    try {
        const raw = window.localStorage.getItem(CUSTOM_ITEMS_DRAFT_KEY);
        if (!raw) return null;
        const entry = JSON.parse(raw);
        return entry && entry.userId === userId ? entry : null;
    } catch (e) {
        return null;
    }
}

function writeCustomItemsDraft(userId, payload) {
    if (!isCustomItemsCacheEnabled()) return;
    try {
        window.localStorage.setItem(CUSTOM_ITEMS_DRAFT_KEY, JSON.stringify({ ...payload, userId }));
    } catch (e) {
        // storage unavailable; nothing to do
    }
}

function clearCustomItemsDraft(userId) {
    try {
        window.localStorage.removeItem(CUSTOM_ITEMS_DRAFT_KEY);
    } catch (e) {
        // storage unavailable; nothing to do
    }
}

function humanizeStat(stat) {
    return stat
        .split('_')
        .filter((part) => part !== 'm' && part !== 'p' && part !== 'bow' && part !== 'tool')
        .map((part) => part.charAt(0).toUpperCase() + part.substring(1))
        .join(' ')
        .replace(' Percent', ' %')
        .replace(' Flat', '')
        .replace(' Base', '');
}

// Stable per-row id so drag/drop can reorder rows without React losing which
// select/value belongs to which row (index-based keys would shuffle the DOM
// children under the inputs' feet). Drafts saved before ids existed get them
// lazily on restore.
function makeRowId() {
    return typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'row-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function ensureStatRowIds(rows) {
    if (!Array.isArray(rows)) return [];
    return rows.map((row) => (row && row.id ? row : { ...row, id: makeRowId() }));
}

// Same pencil as the builder header's build-name edit button.
function EditIcon({ className, onClick }) {
    return (
        <svg
            className={className}
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="currentColor"
            aria-hidden="true"
            onClick={onClick}
        >
            <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
        </svg>
    );
}

export default function CustomItemsPage({ statCategories, baseItemOptions = [] }) {
    const t = useTranslation();
    const session = useSessionState();
    const user = session.user;
    const authChecked = session.checked;
    const base = getStsBase();

    const [items, setItems] = React.useState(null);
    const [searchName, setSearchName] = React.useState('');
    const [saving, setSaving] = React.useState(false);
    const [error, setError] = React.useState(null);
    const [copiedId, setCopiedId] = React.useState(null);
    const [addedId, setAddedId] = React.useState(null);
    const [confirmDeleteId, setConfirmDeleteId] = React.useState(null); // item id awaiting 2nd click
    const [publicBusyId, setPublicBusyId] = React.useState(null); // item id whose visibility is saving
    // "Stat sets" dialog - same system as the builder's skill sets modal:
    // copy the stat rows of any of your custom items into the form, or save
    // the form's current stats as a named set to apply later.
    const [statSetsOpen, setStatSetsOpen] = React.useState(false);
    // While the dialog is open: lock the page behind it (touch scroll would
    // otherwise chain to the form) and let Escape close it.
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
    const [statSets, setStatSets] = React.useState(null); // null = not loaded yet
    const [busy, setBusy] = React.useState(false);
    const [statSetName, setStatSetName] = React.useState('');
    const [confirmDelSet, setConfirmDelSet] = React.useState(null); // set id awaiting 2nd click
    const confirmDelTimerRef = React.useRef(null);
    // Database item picker in the stat sets dialog: search the Monumenta item
    // dump and copy an existing item's stats into the form.
    const [lookupQuery, setLookupQuery] = React.useState('');
    const [lookupResults, setLookupResults] = React.useState(null); // null = nothing searched yet
    const [lookupBusy, setLookupBusy] = React.useState(false);
    const spriteMap = useItemSpriteMap();

    const [name, setName] = React.useState('');
    const [type, setType] = React.useState('Offhand');
    const [baseItem, setBaseItem] = React.useState('');
    const [textureQuery, setTextureQuery] = React.useState('');
    const [textureToken, setTextureToken] = React.useState(null);
    const [textureName, setTextureName] = React.useState('');
    const [textureOpen, setTextureOpen] = React.useState(false);
    const [statRows, setStatRows] = React.useState([]);
    const [editingId, setEditingId] = React.useState(null);
    // Drag-to-reorder stats: pointer events work with mouse, pen and touch.
    // A ref keeps the dragged row id readable while the list reorders live.
    const statDragRef = React.useRef(null);
    const [statDragging, setStatDragging] = React.useState(null);
    // Reset works like the builder's: first click arms it ("Confirm"),
    // second click clears the form.
    const [resetConfirm, setResetConfirm] = React.useState(false);
    const resetTimerRef = React.useRef(null);

    const draftRestoredRef = React.useRef(false);
    const draftReadyRef = React.useRef(false);

    // Fills the form from a stored draft (same account only). Used once on
    // mount when the cache setting is on and a draft exists.
    function applyDraft(draft) {
        setEditingId(draft.editingId || null);
        setName(draft.name || '');
        setType(draft.type || 'Offhand');
        setBaseItem(draft.baseItem || '');
        setTextureQuery(draft.textureQuery || '');
        setTextureToken(draft.textureToken || null);
        setTextureName(draft.textureName || '');
        setStatRows(ensureStatRowIds(draft.statRows));
        setError(null);
    }

    function draftHasContent() {
        return Boolean(editingId) || Boolean(name.trim()) || Boolean(textureToken) || statRows.length > 0;
    }

    // Restore the unsaved form draft when returning to the page.
    React.useEffect(() => {
        if (!authChecked || !user || draftRestoredRef.current) return;
        draftRestoredRef.current = true;
        if (!isCustomItemsCacheEnabled()) return;
        const draft = readCustomItemsDraft(user.id);
        if (draft) applyDraft(draft);
    }, [authChecked, user]);

    // Autosave the draft while typing; clearing every field (or saving or
    // cancelling) clears the stored draft. The first pass only marks the
    // restore step as done - it must not clear a draft that the restore
    // effect above just applied (effects run in order in the same flush, but
    // the restored state only lands on the next render).
    React.useEffect(() => {
        if (!authChecked || !user || !isCustomItemsCacheEnabled()) return;
        if (!draftReadyRef.current) {
            draftReadyRef.current = true;
            return;
        }
        const userId = user.id;
        if (draftHasContent()) {
            writeCustomItemsDraft(userId, {
                editingId,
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
    }, [authChecked, user, editingId, name, type, baseItem, textureQuery, textureToken, textureName, statRows]);

    React.useEffect(() => {
        if (!authChecked || !user) return;
        let active = true;
        const userId = user.id;
        // Cache-first: show the stored list immediately (when the "Cache
        // custom items" setting is on), then refresh from the server.
        if (isCustomItemsCacheEnabled()) {
            const cached = readCustomItemsCache(userId);
            if (cached && active) setItems(cached);
        }
        fetch(`${base}/api/v2/custom-items`)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                if (!active) return;
                const list = Array.isArray(data.items) ? data.items : [];
                setItems(list);
                writeCustomItemsCache(userId, list);
            })
            .catch(() => {
                if (active) {
                    // Only surface an error when there was no cached list to
                    // fall back on.
                    if (!readCustomItemsCache(userId)) {
                        setItems([]);
                        setError('load');
                    }
                }
            });
        return () => {
            active = false;
        };
    }, [authChecked, user, base]);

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

    // The grip starts a pointer drag; hovering another row swaps the two
    // live. Functional state updates keep this correct across re-renders.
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

    function refreshItems() {
        const userId = user ? user.id : null;
        return fetch(`${base}/api/v2/custom-items`)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                const list = Array.isArray(data.items) ? data.items : [];
                setItems(list);
                // Mutations refresh through here, so the cache always tracks
                // saves/edits/deletes.
                if (userId) writeCustomItemsCache(userId, list);
            });
    }

    function startEdit(item) {
        setName(item.name);
        setType(item.type);
        setBaseItem(item.baseItem || '');
        setTextureQuery(item.textureName || item.name);
        setTextureToken(item.textureToken);
        setTextureName(item.textureName || '');
        setStatRows(
            ensureStatRowIds(Object.entries(item.stats || {}).map(([key, value]) => ({ key, value: String(value) })))
        );
        setEditingId(item.id);
        setError(null);
        statDragRef.current = null;
        setStatDragging(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function cancelEdit() {
        setEditingId(null);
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
        cancelEdit();
    }

    // Clear the pending confirm if the form is unmounted mid-arming.
    React.useEffect(() => {
        return () => {
            if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
        };
    }, []);

    function saveItem(event) {
        event.preventDefault();
        if (!name.trim() || !textureToken || saving) return;
        // Warn immediately for a name the user already has (duplicates would
        // silently overwrite each other in the builder). The item being
        // edited keeps its own name.
        if (
            items &&
            items.some((item) => item.id !== editingId && item.name.toLowerCase() === name.trim().toLowerCase())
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
        fetch(`${base}/api/v2/custom-items${editingId ? '/' + editingId : ''}`, {
            method: editingId ? 'PATCH' : 'POST',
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
                // 409 = the user already has an item with this name.
                return response.json().then(() => {
                    const err = new Error('duplicate');
                    err.code = 'duplicate';
                    throw err;
                });
            })
            .then(() => refreshItems())
            .then(() => cancelEdit())
            .catch((err) => setError(err.code || 'save'))
            .finally(() => setSaving(false));
    }

    // The management buttons live inside the card, which is a link - stop the
    // click from navigating to the item's page (same pattern as the builds
    // page's card actions).
    const stop = (fn) => (event) => {
        event.preventDefault();
        event.stopPropagation();
        fn();
    };

    function deleteItem(id) {
        fetch(`${base}/api/v2/custom-items/${id}`, { method: 'DELETE' })
            .then((response) => (response.ok ? refreshItems() : Promise.reject(new Error('HTTP ' + response.status))))
            .catch(() => setError('delete'));
    }

    function requestDeleteItem(item) {
        if (confirmDeleteId === item.id) {
            setConfirmDeleteId(null);
            deleteItem(item.id);
            return;
        }
        setConfirmDeleteId(item.id);
        setTimeout(() => setConfirmDeleteId((cur) => (cur === item.id ? null : cur)), 2500);
    }

    // Public/private switch: public items appear in the custom items database
    // and their share link works for everyone; private items are only visible
    // to their owner.
    function togglePublic(item) {
        if (publicBusyId) return;
        setPublicBusyId(item.id);
        setError(null);
        fetch(`${base}/api/v2/custom-items/${item.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isPublic: !item.isPublic }),
        })
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                const updated = data && data.item ? data.item : { ...item, isPublic: !item.isPublic };
                // Update the list in place (and the cache) so the card's
                // badge/button flip without refetching the whole list.
                setItems((prev) => {
                    if (!prev) return prev;
                    const list = prev.map((cur) => (cur.id === item.id ? { ...cur, ...updated } : cur));
                    if (user) writeCustomItemsCache(user.id, list);
                    return list;
                });
            })
            .catch(() => setError('visibility'))
            .finally(() => setPublicBusyId(null));
    }

    function copyShareLink(item) {
        const url = `${window.location.origin}${base}/custom-items/${item.id}`;
        navigator.clipboard
            .writeText(url)
            .then(() => {
                setCopiedId(item.id);
                setTimeout(() => setCopiedId((current) => (current === item.id ? null : current)), 1500);
            })
            .catch(() => {});
    }

    // Drops a stat payload (an array of { key, value } rows, the shape saved
    // in stat sets and mirrored by copyStatsFromItem below) into the form.
    // Interrupting an edit starts a fresh form so a later save can never
    // silently overwrite the item that was being edited - the result is
    // always a new item to name and tweak.
    function applyStatRows(rows) {
        if (editingId) cancelEdit();
        setStatRows(ensureStatRowIds((rows || []).map((row) => ({ key: row.key, value: String(row.value) }))));
        setError(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    // "Copy stats" from one of the caller's items (mirrors the builder's
    // "copy skills from your builds").
    function copyStatsFromItem(item) {
        const rows = Object.entries(item.stats || {}).map(([key, value]) => ({ key, value: String(value) }));
        applyStatRows(rows);
        say(true, `${t('customItems.feedback.statsFrom')} "${item.name}" ${t('customItems.feedback.statsIntoForm')}.`);
    }

    // Copies a picked database item's stats into the form (the stat sets
    // dialog's "copy from an existing item" picker). Like the own-item copy
    // above, the dialog stays open so its feedback line stays visible.
    function copyStatsFromLookup(item) {
        const rows = Object.entries(item.stats || {}).map(([key, value]) => ({ key, value: String(value) }));
        if (rows.length === 0) {
            say(false, `"${item.name}" ${t('customItems.itemLookup.hasNoStats')}`);
            return;
        }
        applyStatRows(rows);
        say(true, `${t('customItems.feedback.statsFrom')} "${item.name}" ${t('customItems.feedback.statsIntoForm')}.`);
    }

    function say(ok, text) {
        setFeedback({ ok, text });
        window.clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = window.setTimeout(() => setFeedback(null), 4000);
    }

    // Clear the timers if the page unmounts mid-display.
    React.useEffect(() => {
        return () => {
            if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
            if (confirmDelTimerRef.current) clearTimeout(confirmDelTimerRef.current);
        };
    }, []);

    // --- Saved stat sets (same system as the builder's skill sets) ---

    function refreshStatSets() {
        fetch(`${base}/api/v2/skill-sets`)
            .then((response) => (response.ok ? response.json() : { sets: [] }))
            .then((data) => setStatSets((data.sets || []).filter((set) => set.kind === 'stats')))
            .catch(() => setStatSets([]));
    }

    // Load the sets when the dialog opens (and keep the cached list between
    // visits); stat sets only exist for logged-in users, so this dialog only
    // renders after the auth gate below.
    React.useEffect(() => {
        if (!statSetsOpen) return;
        refreshStatSets();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statSetsOpen]);

    // Debounced search of the Monumenta item database for the stat sets
    // dialog's item picker (stats included, so picking one can copy them).
    React.useEffect(() => {
        if (!statSetsOpen) return undefined;
        const query = lookupQuery.trim();
        if (!query) {
            setLookupResults(null);
            setLookupBusy(false);
            return undefined;
        }
        let active = true;
        setLookupBusy(true);
        const timer = window.setTimeout(() => {
            fetch(`${base}/api/v2/items/search?stats=1&limit=25&q=${encodeURIComponent(query)}`)
                .then((response) =>
                    response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))
                )
                .then((data) => {
                    if (active) setLookupResults(data.results || []);
                })
                .catch(() => {
                    if (active) setLookupResults([]);
                })
                .finally(() => {
                    if (active) setLookupBusy(false);
                });
        }, 300);
        return () => {
            active = false;
            window.clearTimeout(timer);
        };
    }, [lookupQuery, statSetsOpen, base]);

    // The current form's stats, as rows without ids - the shape that gets
    // stored in a set and re-applied later.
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

    // Adds the custom item to the builder's build list (localStorage) so it
    // can be equipped on /builder. Only the owner's browser has the item, so
    // the build list import works exactly like it does for regular items.
    function addToBuild(item) {
        try {
            const raw = window.localStorage.getItem('sts.buildList.v1');
            const list = raw ? JSON.parse(raw) : [];
            if (!Array.isArray(list)) return;
            if (!list.some((entry) => (typeof entry === 'string' ? entry : entry.name) === item.name)) {
                list.push({ name: item.name, type: item.type });
                window.localStorage.setItem('sts.buildList.v1', JSON.stringify(list));
            }
            setAddedId(item.id);
            setTimeout(() => setAddedId((current) => (current === item.id ? null : current)), 1500);
        } catch (e) {}
    }

    // Name search over the user's own items. The list is fully loaded, so the
    // filter is client-side; the field matches the database pages' search.
    const visibleItems = React.useMemo(() => {
        if (!items) return null;
        const query = searchName.trim().toLowerCase();
        return query ? items.filter((item) => item.name.toLowerCase().includes(query)) : items;
    }, [items, searchName]);

    if (!authChecked) {
        return <CustomItemsSkeleton />;
    }

    if (!user) {
        return (
            <Page as="div" className={styles.page}>
                <Title center>{t('customItems.title')}</Title>
                <div className={styles.loginPrompt}>
                    <p>{t('customItems.loginRequired')}</p>
                    <Button as="a" className={styles.loginBtn} href="/api/auth/discord/login?next=/custom-items">
                        {t('auth.loginWithDiscord')}
                    </Button>
                </div>
            </Page>
        );
    }

    return (
        <Page as="div" className={styles.page}>
            <main className={styles.main}>
                <Title center>{t('customItems.title')}</Title>
                <MyPagesTabs active="custom-items" className={styles.myTabs} />

                <form className={styles.form} onSubmit={saveItem}>
                    <Title as="h2" className={styles.formTitle}>
                        {editingId ? t('customItems.form.editTitle') : t('customItems.form.newTitle')}
                    </Title>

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
                            <Select classNamePrefix="sts-select"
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
                            <Select classNamePrefix="sts-select"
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
                                <Select classNamePrefix="sts-select"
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
                                    : editingId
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

                {error === 'load' && <ErrorText>{t('customItems.loadError')}</ErrorText>}
                {error === 'delete' && <ErrorText>{t('customItems.deleteError')}</ErrorText>}
                {error === 'visibility' && <ErrorText>{t('customItems.visibilityError')}</ErrorText>}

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
                            <section className={`${itemsStyles.setsGroup} ${styles.itemLookupGroup}`}>
                                <h3 className={itemsStyles.setsGroupTitle}>{t('customItems.itemLookup.title')}</h3>
                                <Input
                                    type="text"
                                    className={`${itemsStyles.setsInput} ${styles.itemLookupInput}`}
                                    placeholder={t('customItems.itemLookup.placeholder')}
                                    value={lookupQuery}
                                    onChange={(e) => setLookupQuery(e.target.value)}
                                    aria-label={t('customItems.itemLookup.title')}
                                />
                                {lookupBusy ? (
                                    <Muted className={itemsStyles.setsEmpty}>{t('common.loading')}</Muted>
                                ) : lookupResults === null ? (
                                    <Muted className={itemsStyles.setsEmpty}>{t('customItems.itemLookup.hint')}</Muted>
                                ) : lookupResults.length === 0 ? (
                                    <Muted className={itemsStyles.setsEmpty}>
                                        {t('customItems.itemLookup.noResults')}
                                    </Muted>
                                ) : (
                                    <ul className={`${itemsStyles.setsList} ${styles.itemLookupList}`}>
                                        {lookupResults.map((entry) => {
                                            const statCount = Object.keys(entry.stats || {}).length;
                                            return (
                                                <li key={entry.name} className={itemsStyles.setsRow}>
                                                    <span className={itemsStyles.setsRowName}>
                                                        {entry.name}
                                                        <span className={itemsStyles.setsMeta}>
                                                            {[entry.type, entry.tier].filter(Boolean).join(' · ')}
                                                            {statCount > 0
                                                                ? ` · ${statCount} ${t('customItems.statSets.stats')}`
                                                                : ` · ${t('customItems.statSets.noStats')}`}
                                                        </span>
                                                    </span>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className={itemsStyles.setsBtn}
                                                        disabled={statCount === 0}
                                                        onClick={() => copyStatsFromLookup(entry)}
                                                    >
                                                        {t('customItems.statSets.copyStats')}
                                                    </Button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </section>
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

                <div className={styles.listHeader}>
                    <Title as="h2" className={styles.formTitle}>
                        {t('customItems.myItems.title')} ({visibleItems ? visibleItems.length : 0}
                        {searchName.trim() && items ? ` ${t('customItems.myItems.of')} ${items.length}` : ''})
                    </Title>
                </div>

                {items === null ? (
                    <div className={styles.itemGrid}>
                        {Array.from({ length: 6 }).map((_, i) => (
                            <CustomItemCardSkeleton key={i} />
                        ))}
                    </div>
                ) : items.length === 0 ? (
                    <Muted>
                        <SpookyArt
                            name="spooky_assets_0006"
                            width={128}
                            style={{ display: 'block', margin: '0 auto 10px' }}
                        />
                        {t('customItems.myItems.empty')}
                    </Muted>
                ) : (
                    <>
                        <Input
                            variant="search"
                            type="text"
                            className={dbStyles.searchName}
                            value={searchName}
                            onChange={(e) => setSearchName(e.target.value)}
                            placeholder={t('customItems.search.placeholder')}
                            aria-label={t('customItems.myItems.searchAria')}
                        />
                        <div className={sf.filterActions}>
                            <Button className={sf.submitButton} onClick={() => {}}>
                                {t('common.search')}
                            </Button>
                            <Button
                                className={sf.warningButton}
                                onClick={() => setSearchName('')}
                                aria-label={t('customItems.search.resetAria')}
                            >
                                {t('common.reset')}
                            </Button>
                        </div>
                        {visibleItems.length === 0 ? (
                            <Muted>
                                <SpookyArt
                                    name="spooky_assets_0011"
                                    width={128}
                                    style={{ display: 'block', margin: '0 auto 10px' }}
                                />
                                {t('customItems.myItems.noResults')}
                            </Muted>
                        ) : (
                            <div className={`${styles.itemGrid} ${styles.searchResults}`}>
                                {visibleItems.map((item) => (
                                    <CustomItemCard
                                        key={item.id}
                                        item={item}
                                        href={`${base}/custom-items/${item.id}`}
                                        heart={
                                            <CustomItemHeart
                                                itemId={item.id}
                                                favourite={item.myFavourite}
                                                count={item.favouriteCount}
                                                user={user}
                                            />
                                        }
                                        topRight={
                                            <>
                                                <button
                                                    type="button"
                                                    className={`${styles.copyLinkIconBtn}${
                                                        copiedId === item.id ? ` ${styles.copyLinkIconBtnDone}` : ''
                                                    }`}
                                                    onClick={stop(() => copyShareLink(item))}
                                                    aria-label={
                                                        copiedId === item.id ? t('common.copied') : t('common.copyLink')
                                                    }
                                                    title={copiedId === item.id ? t('common.copied') : t('common.copyLink')}
                                                >
                                                    <svg
                                                        viewBox="0 0 24 24"
                                                        width="15"
                                                        height="15"
                                                        fill="none"
                                                        stroke="currentColor"
                                                        strokeWidth="2"
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                        aria-hidden="true"
                                                    >
                                                        {copiedId === item.id ? (
                                                            <path d="M4 12.5l5 5L20 6.5" />
                                                        ) : (
                                                            <>
                                                                <rect x="9" y="9" width="11" height="11" rx="1.5" />
                                                                <path d="M5 15V5.5A1.5 1.5 0 0 1 6.5 4H16" />
                                                            </>
                                                        )}
                                                    </svg>
                                                </button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className={styles.editIconBtn}
                                                    onClick={stop(() => startEdit(item))}
                                                    aria-label={`${t('common.edit')} ${item.name}`}
                                                    title={t('common.edit')}
                                                >
                                                    <EditIcon />
                                                </Button>
                                            </>
                                        }
                                        actions={
                                            <div className={styles.cardActions}>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className={`${styles.rowBtn}${
                                                        item.isPublic ? ` ${styles.rowBtnPublic}` : ''
                                                    }`}
                                                    onClick={stop(() => togglePublic(item))}
                                                    disabled={publicBusyId === item.id}
                                                    title={
                                                        item.isPublic
                                                            ? t('database.unpublish')
                                                            : t('database.publicise')
                                                    }
                                                >
                                                    {item.isPublic
                                                        ? t('database.publicBadge')
                                                        : t('database.publicise')}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className={styles.rowBtn}
                                                    onClick={stop(() => addToBuild(item))}
                                                >
                                                    {addedId === item.id
                                                        ? t('customItems.myItems.added')
                                                        : t('customItems.myItems.addToBuild')}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className={`${styles.rowBtn} ${styles.rowBtnDanger}`}
                                                    onClick={stop(() => requestDeleteItem(item))}
                                                >
                                                    {confirmDeleteId === item.id
                                                        ? t('customItems.confirm')
                                                        : t('common.delete')}
                                                </Button>
                                            </div>
                                        }
                                    />
                                ))}
                            </div>
                        )}
                    </>
                )}
            </main>
        </Page>
    );
}
