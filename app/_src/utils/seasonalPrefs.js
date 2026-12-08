// User-level toggles for the seasonal decorations (Settings -> Seasonal
// effects). Halloween decorations start off (visitors opt in) and gate the
// site-wide theme. Snow follows the site-wide switch by default, but changing
// that switch resets every browser, so a visitor can still enable or disable
// snow for themselves whether it is on or off globally.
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

// Remembers which site-wide snow value this browser has already applied. The
// boot script only resets the visitor's choice once per switch change, so a
// live switch flip has to mark the new value too or a later reload would
// overwrite the choice the visitor made after it.
export function markSnowSwitch(globalEnabled) {
    try {
        window.localStorage.setItem('sts.snowGlobal', globalEnabled ? '1' : '0');
    } catch (e) {
        // storage unavailable
    }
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
