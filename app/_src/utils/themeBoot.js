// Generates the tiny inline scripts that apply the stored look before the
// page first paints. The browser UI in themeSettings.js / header.js repeats
// the same logic after hydration so later changes still apply live.

import {
    COLORBLIND_MODES,
    CUSTOM_SCHEME,
    DEFAULT_GLASS_CUSTOM_COLORS,
    DEFAULT_ROUND_RADIUS,
    GLASS_ACCENT_DARK,
    GLASS_ACCENT_LIGHT,
    GLASS_COLORS,
    GLASS_COLORS_LIGHT,
    GLASS_EXTRA_SCHEMES,
    GLASS_FLAG_CSS_SCHEMES,
    GLASS_SCHEMES,
    MAX_GLASS_BLUR,
    MAX_GLASS_CUSTOM_COLORS,
    MAX_ROUND_RADIUS,
    THEME_VALUES,
    colorblindMatrix,
    customBackdropColors,
    isGlassTheme,
    sanitizeCustomColors,
} from './themeLookData';

export const GLASS_BLOB_COUNT = 6;

const CB_MATRICES = Object.fromEntries(
    COLORBLIND_MODES.map((mode) => {
        const values = colorblindMatrix(mode);
        return [mode, values ? values.join(' ') : null];
    })
);

const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

export function buildLookBootScript() {
    const data = {
        themes: THEME_VALUES,
        schemes: GLASS_SCHEMES,
        extraSchemes: GLASS_EXTRA_SCHEMES,
        flagCssSchemes: GLASS_FLAG_CSS_SCHEMES,
        custom: CUSTOM_SCHEME,
        defaultColors: DEFAULT_GLASS_CUSTOM_COLORS,
        maxColors: MAX_GLASS_CUSTOM_COLORS,
        defaultRadius: DEFAULT_ROUND_RADIUS,
        maxRadius: MAX_ROUND_RADIUS,
        maxBlur: MAX_GLASS_BLUR,
        darkAccent: GLASS_ACCENT_DARK,
        lightAccent: GLASS_ACCENT_LIGHT,
        colors: GLASS_COLORS,
        colorsLight: GLASS_COLORS_LIGHT,
        colorblind: COLORBLIND_MODES,
        blobCount: GLASS_BLOB_COUNT,
        fonts: ['ubuntu', 'dyslexia', 'minecraft', 'default', 'mono'],
    };

    return `(function () {
    try {
        var D = ${json(data)};
        var root = document.documentElement;
        var get = function (key) {
            try {
                return localStorage.getItem(key);
            } catch (e) {
                return null;
            }
        };
        var has = function (list, value) {
            return list.indexOf(value) !== -1;
        };
        var storedTheme = get('theme');
        var theme = storedTheme;
        var round = get('roundStyle');
        if (storedTheme === 'round') {
            theme = 'dark';
            round = '1';
        }
        // One-time migration: rounded corners are now on by default. Force them
        // on for existing visitors once, then respect later opt-outs.
        if (get('roundDefaultOn') !== '1') {
            try {
                localStorage.setItem('roundStyle', '1');
                localStorage.setItem('roundDefaultOn', '1');
            } catch (e) {}
            round = '1';
        }
        if (!has(D.themes, theme)) {
            theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        }
        root.setAttribute('data-theme', theme);
        if (round === '1') root.setAttribute('data-round', 'true');
        var radius = parseInt(get('roundRadius'), 10);
        if (!isFinite(radius)) radius = D.defaultRadius;
        radius = Math.max(0, Math.min(D.maxRadius, radius));
        root.style.setProperty('--round-radius', radius + 'px');
        if (get('contrast') === '1') root.setAttribute('data-contrast', 'high');
        if (get('reduceMotion') === '1') root.setAttribute('data-motion', 'off');
        var font = get('font');
        if (font && has(D.fonts, font)) root.setAttribute('data-font', font);

        var schemeRaw = get('glassScheme');
        var scheme = schemeRaw === D.custom || has(D.schemes, schemeRaw) ? schemeRaw : 'enby';
        root.setAttribute('data-glass-scheme', scheme);
        var glass = theme === 'glass' || theme === 'glass-light';
        if (get('glassAnim') === 'true') root.setAttribute('data-glass-anim', 'true');
        var flag = get('glassFlag') === 'true';
        if (flag) root.setAttribute('data-glass-flag', 'true');
        var blur = parseInt(get('glassBlur'), 10);
        if (!isFinite(blur)) blur = 0;
        blur = Math.max(0, Math.min(D.maxBlur, blur));
        root.setAttribute('data-glass-blur', String(blur));
        root.style.setProperty('--glass-frost-blur', blur + 'px');

        var HEX = /^#[0-9a-f]{6}$/i;
        var colors = null;
        try {
            colors = JSON.parse(get('glassCustom'));
        } catch (e) {
            colors = null;
        }
        if (!Array.isArray(colors) || colors.length === 0) {
            var c1 = get('glassCustom1');
            var c2 = get('glassCustom2');
            if (c1 || c2) colors = [c1, c2];
        }
        if (Array.isArray(colors)) {
            colors = colors.map(String).filter(function (c) {
                return HEX.test(c);
            });
        } else if (typeof colors === 'string' && colors) {
            colors = colors.split(',').map(String).filter(function (c) {
                return HEX.test(c);
            });
        } else {
            colors = [];
        }
        colors = colors.slice(0, D.maxColors);
        if (!colors.length) colors = D.defaultColors.slice();
        var accentRaw = (get('glassAccent') || '').trim();
        var accentOverride = HEX.test(accentRaw) ? accentRaw.toLowerCase() : '';
        if (accentOverride) root.setAttribute('data-glass-accent', accentOverride);
        var accent = accentOverride;
        if (!accent && glass) {
            if (scheme === D.custom) {
                var usable = colors.filter(function (c) {
                    return !/^#f{6}$/i.test(c) && !/^#0{6}$/i.test(c);
                });
                accent = usable[0] || '#9c59d1';
            } else {
                accent = (theme === 'glass-light' ? D.lightAccent : D.darkAccent)[scheme] || null;
            }
        }
        if (accent) root.style.setProperty('--accent', accent);
        var itemCardBg = (get('itemCardBackground') || '').trim();
        if (HEX.test(itemCardBg)) root.style.setProperty('--item-card-background', itemCardBg.toLowerCase());
        var itemCardBorder = (get('itemCardBorder') || '').trim();
        if (HEX.test(itemCardBorder)) root.style.setProperty('--item-card-border', itemCardBorder.toLowerCase());
        if (glass) root.style.setProperty('--glass-angle', Math.round(115 + Math.random() * 40) + 'deg');

        var i;
        for (i = 0; i < D.blobCount; i++) {
            var size = Math.round(700 + Math.random() * 1000);
            root.style.setProperty('--glass-blob-' + i + '-x', Math.round(Math.random() * 100) + '%');
            root.style.setProperty('--glass-blob-' + i + '-y', Math.round(Math.random() * 100) + '%');
            root.style.setProperty('--glass-blob-' + i + '-size', size + 'px');
            root.style.setProperty('--glass-blob-' + i + '-dur', (24 + Math.random() * 18).toFixed(1) + 's');
            root.style.setProperty('--glass-blob-' + i + '-delay', (-Math.random() * 30).toFixed(1) + 's');
        }

        var hexToRgba = function (hex, alpha) {
            var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
            if (!m) return 'transparent';
            return 'rgba(' + parseInt(m[1], 16) + ', ' + parseInt(m[2], 16) + ', ' + parseInt(m[3], 16) + ', ' + alpha + ')';
        };

        if (glass && !flag && !has(D.extraSchemes, scheme)) {
            var palette;
            if (scheme === D.custom) {
                var hexLerp = function (a, b, t) {
                    var pa = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(a);
                    var pb = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(b);
                    if (!pa || !pb) return a;
                    var mix = function (x, y) {
                        return Math.round(x + (y - x) * t);
                    };
                    var c = [0, 1, 2].map(function (idx) {
                        return mix(parseInt(pa[idx + 1], 16), parseInt(pb[idx + 1], 16)).toString(16).padStart(2, '0');
                    });
                    return '#' + c.join('');
                };
                var sample = function (t) {
                    if (colors.length === 1 || t <= 0) return colors[0];
                    if (t >= 1) return colors[colors.length - 1];
                    var scaled = t * (colors.length - 1);
                    var idx = Math.floor(scaled);
                    return hexLerp(colors[idx], colors[idx + 1], scaled - idx);
                };
                var alphas = theme === 'glass' ? [0.4, 0.3, 0.45, 0.26] : [0.68, 0.56, 0.75, 0.5];
                var ts = [0, 0.4, 0.6, 1];
                palette = alphas.map(function (a, idx) {
                    return hexToRgba(sample(ts[idx]), a);
                });
            } else {
                palette = (theme === 'glass-light' ? D.colorsLight : D.colors)[scheme];
            }
            if (palette) {
                for (i = 0; i < D.blobCount; i++) {
                    root.style.setProperty('--glass-blob-' + i + '-color', palette[i % palette.length]);
                }
            }
        }

        if (glass && flag && !has(D.extraSchemes, scheme) && (scheme === D.custom || !has(D.flagCssSchemes, scheme))) {
            var stops = '';
            if (scheme === D.custom) {
                var alpha = theme === 'glass' ? 0.6 : 0.72;
                if (colors.length === 1) {
                    var only = hexToRgba(colors[0], alpha);
                    stops = only + ' 0%, ' + only + ' 100%';
                } else {
                    stops = colors
                        .map(function (c, idx) {
                            return hexToRgba(c, alpha) + ' ' + (idx / (colors.length - 1)) * 100 + '%';
                        })
                        .join(', ');
                }
            } else {
                var flagColors = (theme === 'glass-light' ? D.colorsLight : D.colors)[scheme];
                if (flagColors) {
                    stops = flagColors
                        .map(function (c, idx) {
                            return c + ' ' + (idx / (flagColors.length - 1)) * 100 + '%';
                        })
                        .join(', ');
                }
            }
            if (stops) {
                var styleEl = document.createElement('style');
                styleEl.id = 'sts-look-boot-style';
                // Match globals.css's html body background shorthand
                // specificity, otherwise this loses to it until hydration.
                styleEl.textContent =
                    "html[data-glass-flag='true'] body{background-image:linear-gradient(var(--glass-angle, 135deg), " +
                    stops +
                    ')}';
                (document.head || document.documentElement).appendChild(styleEl);
            }
        }

        var cb = get('colorblind');
        if (has(D.colorblind, cb)) root.setAttribute('data-cb', cb);
    } catch (e) {}
})();`;
}

export function buildColorblindBootScript() {
    return `(function () {
    function apply() {
        try {
            var root = document.documentElement;
            var mode = root.getAttribute('data-cb');
            if (!mode) return;
            var matrices = ${json(CB_MATRICES)};
            var values = matrices[mode];
            var filter = document.getElementById('sts-cb-filter');
            var matrix = filter && filter.querySelector('feColorMatrix');
            if (values && matrix) {
                matrix.setAttribute('values', values);
                root.style.setProperty('filter', 'url(#sts-cb-filter)');
            }
        } catch (e) {}
    }
    if (document.getElementById('sts-cb-filter')) apply();
    else document.addEventListener('DOMContentLoaded', apply);
})();`;
}

function ensureBlobLayout(root) {
    for (let i = 0; i < GLASS_BLOB_COUNT; i += 1) {
        const prefix = `--glass-blob-${i}-`;
        if (root.style.getPropertyValue(prefix + 'x')) continue;
        const size = Math.round(700 + Math.random() * 1000);
        root.style.setProperty(prefix + 'x', Math.round(Math.random() * 100) + '%');
        root.style.setProperty(prefix + 'y', Math.round(Math.random() * 100) + '%');
        root.style.setProperty(prefix + 'size', size + 'px');
        root.style.setProperty(prefix + 'dur', (24 + Math.random() * 18).toFixed(1) + 's');
        root.style.setProperty(prefix + 'delay', (-Math.random() * 30).toFixed(1) + 's');
    }
}

// Applies the current scheme's blob colours (and fills in the random blob
// layout if a page somehow loaded without the boot script). Called by the
// header after hydration and whenever the theme/scheme changes.
export function applyGlassBackdropVars(root, { theme, glassScheme, glassCustom, glassFlag }) {
    ensureBlobLayout(root);
    if (!isGlassTheme(theme) || glassFlag || GLASS_EXTRA_SCHEMES.includes(glassScheme)) return;
    const light = theme === 'glass-light';
    const colors =
        glassScheme === CUSTOM_SCHEME
            ? customBackdropColors(light, sanitizeCustomColors(glassCustom))
            : (light ? GLASS_COLORS_LIGHT : GLASS_COLORS)[glassScheme];
    if (!colors) return;
    for (let i = 0; i < GLASS_BLOB_COUNT; i += 1) {
        root.style.setProperty(`--glass-blob-${i}-color`, colors[i % colors.length]);
    }
}
