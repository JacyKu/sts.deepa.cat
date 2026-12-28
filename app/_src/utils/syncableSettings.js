// Site preferences that can optionally be synced with a Discord account.
// Only user-facing settings belong here: draft/content caches, search results,
// notification dismissals, and internal migration markers stay device-local.

export const CLOUD_SETTINGS_EVENT = 'sts-cloud-settings-change';

const SYNCABLE_SETTING_KEYS = [
    // Theme, appearance and accessibility
    'theme',
    'roundStyle',
    'roundRadius',
    'glassScheme',
    'glassAnim',
    'glassFlag',
    'glassCustom',
    'glassCustom1',
    'glassCustom2',
    'glassBlur',
    'glassAccent',
    'contrast',
    'colorblind',
    'reduceMotion',
    'font',
    'headerTitle',
    'itemCardBackground',
    'itemCardBorder',
    // Seasonal effects, date format and infusion input mode
    'sts.spookyDecorations',
    'sts.snowEffects',
    'sts.dateFormat',
    'sts.americanDate',
    'sts.infusionInputs',
    // Cache toggles (not the cached data itself)
    'sts.cacheSearch',
    'sts.cacheBuilds',
    'sts.cacheCustomItems',
    'sts.cacheLeaderboardPlayers',
    // Quick settings and hidden item preferences
    'animations',
    'lowResource',
    'performanceAuto',
    'hideLore',
    'hideObtainment',
    'hideSkins',
    'hideNonGear',
    'hideQuestItems',
    'hideUnobtainable',
    'showItemHistory',
    'maxMasterworkDefault',
    'favouritesEnabled',
    'cardItemsFirst',
    'sts.locationIds',
    'sts.showCharmTraders',
    // Builder and item page preferences
    'sts.enabledSkillCalcs',
    'sts.hiddenStatCards',
    'sts.builderPotions',
    'sts.apiChangesShowData',
    'sts-cards-unspoiler',
    'sts-cards-art',
];

const SYNCABLE_SETTING_PREFIXES = ['sts.order.'];

const SYNCABLE_KEY_SET = new Set(SYNCABLE_SETTING_KEYS);
const MAX_PREFIXED_KEY_LENGTH = 160;

export function isSyncableSettingKey(key) {
    if (typeof key !== 'string' || !key) return false;
    if (SYNCABLE_KEY_SET.has(key)) return true;
    if (key.length > MAX_PREFIXED_KEY_LENGTH) return false;
    return SYNCABLE_SETTING_PREFIXES.some((prefix) => key.startsWith(prefix));
}

export function collectSyncableSettings(storage) {
    if (typeof window === 'undefined' && !storage) return {};
    const target = storage || window.localStorage;
    const settings = {};
    try {
        for (let i = 0; i < target.length; i += 1) {
            const key = target.key(i);
            if (!isSyncableSettingKey(key)) continue;
            const value = target.getItem(key);
            if (typeof value === 'string') settings[key] = value;
        }
    } catch (e) {
        // Storage unavailable; return what we gathered.
    }
    return settings;
}

const sameSettings = (a, b) => {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key) => a[key] === b[key]);
};

export function applySyncableSettings(settings) {
    if (typeof window === 'undefined') return false;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return false;
    const next = {};
    for (const [key, value] of Object.entries(settings)) {
        if (isSyncableSettingKey(key) && typeof value === 'string') next[key] = value;
    }
    let storage;
    try {
        storage = window.localStorage;
    } catch (e) {
        return false;
    }
    const current = collectSyncableSettings(storage);
    if (sameSettings(current, next)) return false;
    try {
        for (const key of Object.keys(current)) {
            if (!Object.prototype.hasOwnProperty.call(next, key)) storage.removeItem(key);
        }
        for (const [key, value] of Object.entries(next)) {
            if (storage.getItem(key) !== value) storage.setItem(key, value);
        }
        return true;
    } catch (e) {
        return false;
    }
}
