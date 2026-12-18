'use client';

// Shared item-sprite-map store. loadItemSpriteMap() already fetches the map
// once and caches the promise; this exposes the resolved map to every tile/card
// through a single subscription (useSyncExternalStore) instead of each instance
// holding its own state + load effect.
import { useSyncExternalStore } from 'react';
import { loadItemSpriteMap } from '../utils/items/spritesheetMap';

let cachedMap = null;
let started = false;
const listeners = new Set();

function startLoading() {
    if (started) return;
    started = true;
    loadItemSpriteMap().then((map) => {
        cachedMap = map || {};
        for (const notify of listeners) notify();
    });
}

// Lets pages that will show item tiles later (the builder) warm the map while
// it is idle, so the first item selection already has the right sprite.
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
