// Potions/food selected in the builder's "Potion effects" panel. They are a
// stat preview (like the extra multipliers), not part of the saved build, so
// they live in this browser rather than in the build token.
const BUILDER_POTIONS_KEY = 'sts.builderPotions';

export function getBuilderPotions() {
    if (typeof window === 'undefined') return [];
    try {
        const parsed = JSON.parse(window.localStorage.getItem(BUILDER_POTIONS_KEY) || '[]');
        return Array.isArray(parsed) ? parsed.filter((name) => typeof name === 'string') : [];
    } catch (e) {
        return [];
    }
}

export function setBuilderPotions(names) {
    try {
        window.localStorage.setItem(BUILDER_POTIONS_KEY, JSON.stringify(Array.isArray(names) ? names : []));
    } catch (e) {
        // storage unavailable; the selection still works for this page
    }
}

// The hidden form field's value: the currently picked potions.
export function builderPotionsValue() {
    return JSON.stringify(getBuilderPotions());
}
