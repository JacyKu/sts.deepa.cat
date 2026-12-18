'use client';

// Client-side loaders for the big, rarely-changing data files. Pages pass the
// content version (file mtime) and the endpoints serve immutable responses,
// so the browser downloads each file once per data update instead of on every
// page load. The module-level cache also dedupes parallel requests from
// different components on the same page.
import React from 'react';

const pending = new Map();

function loadJson(url) {
    if (!pending.has(url)) {
        // The versioned endpoints are immutable, so the normal HTTP cache
        // keeps the response for the next visit.
        const request = fetch(url, { credentials: 'include' })
            .then((res) => (res.ok ? res.json() : Promise.reject(new Error('HTTP ' + res.status))))
            .catch((error) => {
                // Don't keep the rejection cached - a later mount should be
                // able to retry instead of seeing the same error forever.
                pending.delete(url);
                throw error;
            });
        pending.set(url, request);
    }
    return pending.get(url);
}

// An absent content version must not be sent as an empty ?v=: the data routes
// treat any ?v as "immutable", so an empty one would pin stale data for a year.
function versionedUrl(path, version) {
    return version ? `${path}?v=${encodeURIComponent(version)}` : path;
}

let versions = { items: '', history: '', skills: '', cz: '' };

// The versions are known server-side; each data view passes them here during
// render so deep components (builder, search form) can version their own
// fetches before they mount.
export function setSiteDataVersions(next) {
    versions = { ...versions, ...next };
}

export function loadItemData(version) {
    const url = versionedUrl('/api/v2/items/all', version);
    // The items page starts this request with an inline bootstrap script before
    // hydration. Reuse that promise (and its already-parsed JSON) if present.
    if (typeof window !== 'undefined' && window.__stsItemsBootstrap && window.__stsItemsBootstrap.url === url) {
        const boot = window.__stsItemsBootstrap;
        delete window.__stsItemsBootstrap;
        if (!pending.has(url)) {
            const request = boot.promise.catch((error) => {
                pending.delete(url);
                throw error;
            });
            pending.set(url, request);
        }
    }
    return loadJson(url).then((data) => data.items);
}

export function loadRawItemData(version) {
    return loadJson(versionedUrl('/api/v2/items/raw', version)).then((data) => data.items);
}

export function loadItemHistory(version) {
    if (!version || version === 'none') return Promise.resolve(null);
    return loadJson(`/api/v2/items/history?v=${encodeURIComponent(version)}`).then((data) => data.history);
}

// Items page: initially load only the lightweight per-item change summary.
export function loadItemHistorySummary(version) {
    if (!version || version === 'none') return Promise.resolve(null);
    return loadJson(`/api/v2/items/history?v=${encodeURIComponent(version)}&summary=1`).then((data) => data.history);
}

// Load one item's full change records when its history panel is expanded.
export function loadItemHistoryRecords(itemKey) {
    if (!versions.history || versions.history === 'none' || !itemKey) return Promise.resolve(null);
    const url = `/api/v2/items/history?v=${encodeURIComponent(versions.history)}&item=${encodeURIComponent(itemKey)}`;
    return loadJson(url).then((data) => (Array.isArray(data.records) ? data.records : null));
}

export function loadClassHistory(version) {
    if (!version || version === 'none') return Promise.resolve(null);
    return loadJson(`/api/v2/classes/history?v=${encodeURIComponent(version)}`).then((data) => data.history);
}

export function loadRunestoneHistory(version) {
    if (!version || version === 'none') return Promise.resolve(null);
    return loadJson(`/api/v2/runestones/history?v=${encodeURIComponent(version)}`).then((data) => data.history);
}

// Runestone changes page data: the recorded history archive includes the
// complete before/after cards for each run, so no live card fetch is needed.
export function useRunestoneChangesData({ runestoneHistoryVersion }) {
    const [state, setState] = React.useState({ history: null, error: null, loaded: false });
    React.useEffect(() => {
        let active = true;
        loadRunestoneHistory(runestoneHistoryVersion)
            .then((history) => {
                if (active) setState({ history, error: null, loaded: true });
            })
            .catch((error) => {
                if (active) {
                    setState({
                        history: null,
                        error: String(error && error.message ? error.message : error),
                        loaded: true,
                    });
                }
            });
        return () => {
            active = false;
        };
    }, [runestoneHistoryVersion]);
    return state;
}

export function loadSkills() {
    return loadJson(versionedUrl('/api/v2/skills', versions.skills));
}

export function loadCz() {
    return loadJson(versionedUrl('/api/v2/cz', versions.cz));
}

// Items page: render the item grid as soon as the item database is ready,
// then load the much larger change history on the next frame. The history
// only feeds the collapsible history panels, so it should never delay the
// first items from showing up. A history failure leaves the panels hidden
// instead of replacing the whole page with an error.
export function useItemsPageData({ itemDataVersion, historyVersion = null } = {}) {
    const [state, setState] = React.useState({ itemData: null, history: null, error: null });
    React.useEffect(() => {
        let active = true;
        let frame = null;
        let timer = null;
        loadItemData(itemDataVersion)
            .then((itemData) => {
                if (!active) return;
                setState({ itemData, history: null, error: null });
                if (!historyVersion || historyVersion === 'none') return;
                const startHistory = () => {
                    timer = setTimeout(() => {
                        loadItemHistorySummary(historyVersion)
                            .then((historyData) => {
                                if (active) {
                                    setState((current) =>
                                        current.itemData === itemData ? { ...current, history: historyData } : current
                                    );
                                }
                            })
                            .catch(() => {});
                    }, 0);
                };
                if (typeof requestAnimationFrame === 'function') {
                    frame = requestAnimationFrame(startHistory);
                } else {
                    startHistory();
                }
            })
            .catch((error) => {
                if (active) {
                    setState({
                        itemData: null,
                        history: null,
                        error: String(error && error.message ? error.message : error),
                    });
                }
            });
        return () => {
            active = false;
            if (frame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
            if (timer !== null) clearTimeout(timer);
        };
    }, [itemDataVersion, historyVersion]);
    return state;
}

// Loads the data a page needs and keeps the result (or the error) for the
// caller to render the page or a retry state.
export function useSiteData({ itemDataVersion, historyVersion = null, raw = false } = {}) {
    const [state, setState] = React.useState({ itemData: null, history: null, error: null });
    React.useEffect(() => {
        if (!itemDataVersion) return undefined;
        let active = true;
        const items = raw ? loadRawItemData(itemDataVersion) : loadItemData(itemDataVersion);
        const history = historyVersion ? loadItemHistory(historyVersion) : Promise.resolve(null);
        Promise.all([items, history])
            .then(([itemData, historyData]) => {
                if (active) setState({ itemData, history: historyData, error: null });
            })
            .catch((error) => {
                if (active) {
                    setState({
                        itemData: null,
                        history: null,
                        error: String(error && error.message ? error.message : error),
                    });
                }
            });
        return () => {
            active = false;
        };
    }, [itemDataVersion, historyVersion, raw]);
    return state;
}

// Class changes page data: the live class/skill data (the "after" state of
// the newest run and the names of added entries) plus the recorded archive.
// The skills version must already be set through setSiteDataVersions, like
// the builder data view does.
export function useClassChangesData({ skillsVersion, classHistoryVersion }) {
    const [state, setState] = React.useState({ classData: null, history: null, error: null });
    React.useEffect(() => {
        let active = true;
        Promise.all([loadSkills(), loadClassHistory(classHistoryVersion)])
            .then(([classData, history]) => {
                if (active) setState({ classData, history, error: null });
            })
            .catch((error) => {
                if (active) {
                    setState({
                        classData: null,
                        history: null,
                        error: String(error && error.message ? error.message : error),
                    });
                }
            });
        return () => {
            active = false;
        };
    }, [skillsVersion, classHistoryVersion]);
    return state;
}
