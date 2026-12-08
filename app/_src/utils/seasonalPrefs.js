// User-level toggles for the seasonal decorations (Settings -> Seasonal
// effects). They only gate what the site-wide moderation switches allow:
// turning one off hides the effect in this browser even while it is live
// globally. Halloween decorations start off (visitors opt in); snow starts on.
const SPOOKY_KEY = 'sts.spookyDecorations';
const SNOW_KEY = 'sts.snowEffects';

export const SEASONAL_PREF_EVENT = 'sts.seasonalPref';

function readFlag(key, fallback) {
    if (typeof window === 'undefined') return fallback;
    try {
        const value = window.localStorage.getItem(key);
        if (value === null) return fallback;
        return value === 'true';
    } catch (e) {
        return fallback;
    }
}

export const isSpookyEnabledByUser = () => readFlag(SPOOKY_KEY, false);
export const isSnowEnabledByUser = () => readFlag(SNOW_KEY, true);

function writeFlag(key, enabled, detail) {
    try {
        window.localStorage.setItem(key, String(enabled));
    } catch (e) {
        // storage unavailable; the in-memory state still updates
    }
    try {
        window.dispatchEvent(new CustomEvent(SEASONAL_PREF_EVENT, { detail }));
    } catch (e) {
        // CustomEvent unavailable; the setting still applies on next load
    }
}

export function setSpookyEnabledByUser(enabled) {
    writeFlag(SPOOKY_KEY, enabled, { spooky: enabled });
}

export function setSnowEnabledByUser(enabled) {
    writeFlag(SNOW_KEY, enabled, { snow: enabled });
}

// Notifies the seasonal decoration components when a toggle changes in this
// tab (custom event) or another one (storage event).
export function subscribeSeasonalPrefs(listener) {
    if (typeof window === 'undefined') return () => {};
    const onChange = () => listener();
    window.addEventListener(SEASONAL_PREF_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
        window.removeEventListener(SEASONAL_PREF_EVENT, onChange);
        window.removeEventListener('storage', onChange);
    };
}
