import { getSiteSetting, setSiteSetting } from './sts-builds';

const VERSION_KEY = 'spritesheets.assetVersion';

// Shared across Next worker processes through the site settings table. Every
// texture upload bumps this; pages, CSS links, sheet URLs and server-side
// sprite caches include it so clients never keep an old sheet.
export function getSpritesheetVersion() {
    const raw = getSiteSetting(VERSION_KEY, '1');
    const value = String(raw ?? '').trim();
    return value || '1';
}

export function setSpritesheetVersion(version) {
    const value = String(version ?? '').trim() || '1';
    setSiteSetting(VERSION_KEY, value);
    return value;
}

export function bumpSpritesheetVersion() {
    const current = Number.parseInt(getSpritesheetVersion(), 10);
    const next = String(Number.isFinite(current) && current >= 0 ? current + 1 : Date.now());
    return setSpritesheetVersion(next);
}
