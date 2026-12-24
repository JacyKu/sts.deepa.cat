'use client';

// Site look state shared by the header (which renders the glass backdrop)
// and the account page's Theme section (the only place themes are chosen).
// Themes are a base/colour choice (dark, white) plus the glass styling on
// top of either; rounded corners are an independent styling toggle, and the
// glass backdrop has its own colour scheme + extras. Everything is mirrored
// onto <html> attributes (data-theme, data-round, data-glass-*) and
// localStorage so every component and CSS rule reads one source of truth.

import {
    COLORBLIND_MODES,
    CUSTOM_SCHEME,
    GLASS_SCHEMES,
    THEME_VALUES,
    colorblindMatrix,
    parseColorblind,
    parseGlassAccent,
    parseGlassBlur,
    parseRoundRadius,
    sanitizeCustomColors,
    systemTheme,
} from '../utils/themeLookData';

export * from '../utils/themeLookData';

let cbFilterSvg = null;

// Applies a colour filter to the whole page by pointing <html>'s CSS filter
// at an inline SVG feColorMatrix (CSS `matrix()` cannot express a 4x5
// colour matrix, but SVG can). Clears the filter when no mode is active.
// The layout server-renders #sts-cb-filter-svg so the boot script can apply
// the filter before hydration; reuse it and only create one if it is absent.
function applyCbFilter(mode) {
    const root = document.documentElement;
    if (!mode) {
        root.style.removeProperty('filter');
        return;
    }
    if (!cbFilterSvg || !cbFilterSvg.isConnected) {
        cbFilterSvg = document.getElementById('sts-cb-filter-svg');
    }
    if (!cbFilterSvg) {
        cbFilterSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        cbFilterSvg.setAttribute('id', 'sts-cb-filter-svg');
        cbFilterSvg.setAttribute('width', '0');
        cbFilterSvg.setAttribute('height', '0');
        cbFilterSvg.style.position = 'absolute';
        const filterEl = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
        filterEl.setAttribute('id', 'sts-cb-filter');
        const matrixEl = document.createElementNS('http://www.w3.org/2000/svg', 'feColorMatrix');
        filterEl.appendChild(matrixEl);
        cbFilterSvg.appendChild(filterEl);
        cbFilterSvg.style.display = 'none';
        (document.body || document.documentElement).appendChild(cbFilterSvg);
    }
    const values = colorblindMatrix(mode);
    cbFilterSvg.querySelector('feColorMatrix').setAttribute('values', values.join(' '));
    root.style.setProperty('filter', 'url(#sts-cb-filter)');
}

// Applies the active accessibility attributes to <html>. `changes` can be
// null to re-apply from storage/attributes.
export function applyAccessibility(root, state) {
    if (state.highContrast) root.dataset.contrast = 'high';
    else delete root.dataset.contrast;
    if (state.colorblind) root.dataset.cb = state.colorblind;
    else delete root.dataset.cb;
    if (state.reduceMotion) root.dataset.motion = 'off';
    else delete root.dataset.motion;
    applyCbFilter(parseColorblind(state.colorblind));
}

const readStored = (key) => {
    try {
        return localStorage.getItem(key);
    } catch (e) {
        return null;
    }
};

// Read the full look state from localStorage, falling back to the <html>
// attributes (already applied by another component this session).
export function readThemeState() {
    let theme = null;
    let round = null;
    let roundRadius = null;
    let glassScheme = null;
    let glassAnim = null;
    let glassFlag = null;
    let glassCustom = null;
    let glassBlur = null;
    let glassCustomImage = null;
    let glassAccent = '';
    let highContrast = false;
    let colorblind = '';
    let reduceMotion = false;
    if (typeof window !== 'undefined') {
        theme = readStored('theme');
        round = readStored('roundStyle');
        roundRadius = readStored('roundRadius');
        glassScheme = readStored('glassScheme');
        glassAnim = readStored('glassAnim');
        glassFlag = readStored('glassFlag');
        glassCustom = readStored('glassCustom');
        glassBlur = readStored('glassBlur');
        glassCustomImage = readStored('glassCustomImage');
        glassAccent = parseGlassAccent(readStored('glassAccent'));
        highContrast = readStored('contrast') === '1';
        colorblind = parseColorblind(readStored('colorblind'));
        reduceMotion = readStored('reduceMotion') === '1';
    }
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    const attrTheme = root ? root.dataset.theme : null;
    if (attrTheme === 'round' || theme === 'round') {
        // Legacy 'round' theme (pre-toggle): dark base + rounded corners.
        theme = 'dark';
        round = '1';
    }
    if (!THEME_VALUES.includes(theme)) theme = THEME_VALUES.includes(attrTheme) ? attrTheme : systemTheme();
    const roundOn = round === '1' || (root && root.dataset.round === 'true');
    const validScheme = (s) => s === CUSTOM_SCHEME || GLASS_SCHEMES.includes(s);
    const attrScheme = root && validScheme(root.dataset.glassScheme) ? root.dataset.glassScheme : null;
    const scheme = validScheme(glassScheme) ? glassScheme : attrScheme || 'enby';
    let customColors = null;
    try {
        if (glassCustom) customColors = JSON.parse(glassCustom);
    } catch (e) {
        customColors = null;
    }
    if (!Array.isArray(customColors) || customColors.length === 0) {
        // Legacy pair of keys (glassCustom1/glassCustom2) from before
        // arbitrary-length custom gradients.
        const c1 = readStored('glassCustom1');
        const c2 = readStored('glassCustom2');
        if (c1 || c2) customColors = [c1, c2];
    }
    customColors = sanitizeCustomColors(customColors);
    return {
        theme,
        round: roundOn,
        // Corner radius for the rounded look (px).
        roundRadius: parseRoundRadius(roundRadius),
        glassScheme: scheme,
        glassAnim: glassAnim === 'true' || (root && root.dataset.glassAnim === 'true'),
        glassFlag: glassFlag === 'true' || (root && root.dataset.glassFlag === 'true'),
        glassCustom: customColors,
        glassBlur: parseGlassBlur(glassBlur ?? (root ? root.dataset.glassBlur : null)),
        // Visitor-uploaded backdrop image, kept purely in the browser.
        glassCustomImage:
            typeof glassCustomImage === 'string' && glassCustomImage.startsWith('data:image/')
                ? glassCustomImage
                : null,
        // Custom accent colour override ('' = follow the scheme's accent).
        glassAccent: glassAccent || (root ? parseGlassAccent(root.dataset.glassAccent) : ''),
        // Accessibility: attribute fallbacks for pages that render before the
        // storage read runs (the header mirrors these back in applyState).
        highContrast: highContrast || Boolean(root && root.dataset.contrast === 'high'),
        colorblind: colorblind || (root ? parseColorblind(root.dataset.cb) : ''),
        reduceMotion: reduceMotion || Boolean(root && root.dataset.motion === 'off'),
    };
}

// Persist part of the look state and mirror it onto <html>. Only the
// provided fields change; the rest keep their current attribute values.
export function applyThemeState(changes) {
    const root = document.documentElement;
    const current = readThemeState();
    const next = { ...current, ...changes };
    root.dataset.theme = next.theme;
    if (next.round) root.dataset.round = 'true';
    else delete root.dataset.round;
    const roundRadius = parseRoundRadius(next.roundRadius);
    root.style.setProperty('--round-radius', roundRadius + 'px');
    if (next.glassScheme) root.dataset.glassScheme = next.glassScheme;
    if (next.glassAnim) root.dataset.glassAnim = 'true';
    else delete root.dataset.glassAnim;
    if (next.glassFlag) root.dataset.glassFlag = 'true';
    else delete root.dataset.glassFlag;
    const blur = parseGlassBlur(next.glassBlur);
    root.dataset.glassBlur = String(blur);
    root.style.setProperty('--glass-frost-blur', blur + 'px');
    const accent = parseGlassAccent(next.glassAccent);
    if (accent) root.dataset.glassAccent = accent;
    else delete root.dataset.glassAccent;
    const colorblind = parseColorblind(next.colorblind);
    applyAccessibility(root, {
        highContrast: Boolean(next.highContrast),
        colorblind,
        reduceMotion: Boolean(next.reduceMotion),
    });
    try {
        localStorage.setItem('theme', next.theme);
        localStorage.setItem('roundStyle', next.round ? '1' : '0');
        localStorage.setItem('roundRadius', String(roundRadius));
        localStorage.setItem('glassScheme', next.glassScheme);
        localStorage.setItem('glassAnim', String(next.glassAnim));
        localStorage.setItem('glassFlag', String(next.glassFlag));
        localStorage.setItem('glassCustom', JSON.stringify(sanitizeCustomColors(next.glassCustom)));
        localStorage.setItem('glassBlur', String(blur));
        if (accent) localStorage.setItem('glassAccent', accent);
        else localStorage.removeItem('glassAccent');
        localStorage.setItem('contrast', next.highContrast ? '1' : '0');
        if (colorblind) localStorage.setItem('colorblind', colorblind);
        else localStorage.removeItem('colorblind');
        localStorage.setItem('reduceMotion', next.reduceMotion ? '1' : '0');
        const img = next.glassCustomImage;
        if (typeof img === 'string' && img.startsWith('data:image/')) {
            localStorage.setItem('glassCustomImage', img);
        } else {
            localStorage.removeItem('glassCustomImage');
        }
    } catch (e) {
        // ignore
    }
    // Components (the header's glass backdrop) that cached the old state
    // re-sync from the attributes.
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('sts-theme-change'));
}
