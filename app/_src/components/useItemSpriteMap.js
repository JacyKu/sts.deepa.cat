'use client';

import { useSyncExternalStore } from 'react';
import { loadItemSpriteMap, refreshItemSpriteMapIfChanged } from '../utils/items/spritesheetMap';

let cachedMap = null;
let started = false;
let watching = false;
const listeners = new Set();

function notifyListeners() {
    for (const notify of listeners) notify();
}

function updateMetaVersion(version) {
    if (typeof document === 'undefined' || !version) return;
    const meta = document.querySelector('meta[name="sts-spritesheet-version"]');
    if (meta) meta.setAttribute('content', String(version));
}

function announce(version, map) {
    updateMetaVersion(version);
    cachedMap = map || {};
    notifyListeners();
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sts-spritesheet-version-change', { detail: version }));
    }
}

async function checkForUpdate() {
    const changed = await refreshItemSpriteMapIfChanged();
    if (changed) announce(changed.version, changed.map);
}

function beginWatching() {
    if (watching || typeof window === 'undefined') return;
    watching = true;
    // Poll on a short interval and immediately when the tab regains focus so
    // an upload made from the Minecraft mod updates open pages right away.
    setInterval(checkForUpdate, 5000);
    window.addEventListener('focus', checkForUpdate);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkForUpdate();
    });
}

function startLoading() {
    if (started) return;
    started = true;
    loadItemSpriteMap().then((map) => {
        cachedMap = map || {};
        notifyListeners();
    });
    beginWatching();
}

export function preloadItemSpriteMap() {
    startLoading();
}

function subscribe(listener) {
    listeners.add(listener);
    startLoading();
    return () => listeners.delete(listener);
}

function getSnapshot() {
    return cachedMap;
}

function getServerSnapshot() {
    return null;
}

export function useItemSpriteMap() {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
