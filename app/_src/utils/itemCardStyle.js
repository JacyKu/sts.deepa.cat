// Browser-local colour customisation for Monumenta item cards. Only item cards
// read these CSS variables; Runestone cards use a separate stylesheet and are
// intentionally unaffected.

export const ITEM_CARD_COLOR_KEYS = {
    background: 'itemCardBackground',
    border: 'itemCardBorder',
};

export const ITEM_CARD_CSS_VARS = {
    background: '--item-card-background',
    border: '--item-card-border',
};

export const DEFAULT_ITEM_CARD_COLORS = {
    background: '#110110',
    border: '#2c0860',
};

const HEX_RE = /^#[0-9a-f]{6}$/i;

export function parseItemCardColor(value) {
    const text = String(value || '').trim();
    return HEX_RE.test(text) ? text.toLowerCase() : '';
}

export function readItemCardStyle() {
    const style = { background: '', border: '' };
    if (typeof window === 'undefined') return style;
    for (const part of ['background', 'border']) {
        try {
            style[part] = parseItemCardColor(localStorage.getItem(ITEM_CARD_COLOR_KEYS[part]));
        } catch {
            style[part] = '';
        }
    }
    return style;
}

export function applyItemCardStyle(style) {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    for (const part of ['background', 'border']) {
        const color = parseItemCardColor(style && style[part]);
        if (color) root.style.setProperty(ITEM_CARD_CSS_VARS[part], color);
        else root.style.removeProperty(ITEM_CARD_CSS_VARS[part]);
    }
}

export function saveItemCardStyle(style) {
    const clean = {
        background: parseItemCardColor(style && style.background),
        border: parseItemCardColor(style && style.border),
    };
    applyItemCardStyle(clean);
    if (typeof window !== 'undefined') {
        try {
            for (const part of ['background', 'border']) {
                if (clean[part]) localStorage.setItem(ITEM_CARD_COLOR_KEYS[part], clean[part]);
                else localStorage.removeItem(ITEM_CARD_COLOR_KEYS[part]);
            }
        } catch {
            // Storage unavailable; the current page still uses the CSS vars.
        }
    }
    return clean;
}
