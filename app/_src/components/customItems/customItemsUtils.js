import {
    isCustomItemsCacheEnabled,
    CUSTOM_ITEMS_CACHE_KEY,
    CUSTOM_ITEMS_DRAFT_KEY,
} from '../../utils/cachePrefs';

// The custom-items list is personal, so its cache is scoped to the logged-in
// user (a later login as someone else never sees the previous account's
// items). Reading the cache is best-effort; any storage error just means the
// regular network fetch is used.
export function readCustomItemsCache(userId) {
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

export function writeCustomItemsCache(userId, items) {
    if (!isCustomItemsCacheEnabled()) return;
    try {
        window.localStorage.setItem(CUSTOM_ITEMS_CACHE_KEY, JSON.stringify({ userId, items, savedAt: Date.now() }));
    } catch (e) {
        // storage full/unavailable - the fetch result still displays
    }
}

// Unsaved form draft (name/type/texture/stats mid-edit), restored when you
// come back to the create/edit page - same idea as the builder's draft
// autosave.
export function readCustomItemsDraft(userId) {
    try {
        const raw = window.localStorage.getItem(CUSTOM_ITEMS_DRAFT_KEY);
        if (!raw) return null;
        const entry = JSON.parse(raw);
        return entry && entry.userId === userId ? entry : null;
    } catch (e) {
        return null;
    }
}

export function writeCustomItemsDraft(userId, payload) {
    if (!isCustomItemsCacheEnabled()) return;
    try {
        window.localStorage.setItem(CUSTOM_ITEMS_DRAFT_KEY, JSON.stringify({ ...payload, userId }));
    } catch (e) {
        // storage unavailable; nothing to do
    }
}

export function clearCustomItemsDraft(userId) {
    try {
        window.localStorage.removeItem(CUSTOM_ITEMS_DRAFT_KEY);
    } catch (e) {
        // storage unavailable; nothing to do
    }
}

export function humanizeStat(stat) {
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
export function makeRowId() {
    return typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'row-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

export function ensureStatRowIds(rows) {
    if (!Array.isArray(rows)) return [];
    return rows.map((row) => (row && row.id ? row : { ...row, id: makeRowId() }));
}
