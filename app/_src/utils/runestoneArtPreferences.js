// Per-card Runestone art choices are a personal preference: remember them
// across the card browser and deck builder in this browser, and let the
// optional cloud-settings sync carry them between devices.
export const CARD_ART_STORAGE_KEY = 'sts-cards-art';

export function normalizeCardArtSelections(value) {
    const result = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
    for (const [rawId, rawAltId] of Object.entries(value)) {
        const cardId = Number(rawId);
        if (!Number.isInteger(cardId) || cardId <= 0) continue;
        const altId = String(rawAltId || '').trim();
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(altId)) continue;
        result[cardId] = altId;
    }
    return result;
}

export function readStoredCardArt() {
    if (typeof window === 'undefined') return {};
    try {
        return normalizeCardArtSelections(
            JSON.parse(window.localStorage.getItem(CARD_ART_STORAGE_KEY) || '{}')
        );
    } catch {
        return {};
    }
}

export function writeStoredCardArt(selections) {
    if (typeof window === 'undefined') return;
    try {
        const normalized = normalizeCardArtSelections(selections);
        if (Object.keys(normalized).length === 0) {
            window.localStorage.removeItem(CARD_ART_STORAGE_KEY);
        } else {
            window.localStorage.setItem(CARD_ART_STORAGE_KEY, JSON.stringify(normalized));
        }
    } catch {
        // Storage can be unavailable in private browsing; keep the in-memory state.
    }
}
