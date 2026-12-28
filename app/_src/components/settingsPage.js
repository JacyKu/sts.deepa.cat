'use client';

import React from 'react';
import Link from 'next/link';
import Select from 'react-select';
import styles from '../styles/Account.module.css';
import { FONT_ORDER, FONT_STACKS, useSessionState } from './header';
import { useLowResource } from './lowResourceContext';
import { useCloudSettings } from './cloudSettingsContext';
import { useTranslation } from './useTranslation';
import { Page, Title, Muted, ErrorText, Button, Input, Card, Tabs, Badge } from './ui';
import CardItemsFirstToggle from './cardItemsFirstToggle';
import {
    CacheSearchToggle,
    CacheBuildsToggle,
    CacheCustomItemsToggle,
    CacheLeaderboardPlayersToggle,
} from './cachingToggles';
import AnimationsToggle from './items/animationsToggle';
import LoreToggle from './items/loreToggle';
import ObtainmentToggle from './items/obtainmentToggle';
import HideSkinsToggle from './items/hideSkinsToggle';
import HideUnobtainableToggle from './items/hideUnobtainableToggle';
import HideNonGearToggle from './items/hideNonGearToggle';
import HideQuestItemsToggle from './items/hideQuestItemsToggle';
import MaxMasterworkToggle from './items/maxMasterworkToggle';
import ItemHistoryToggle from './items/itemHistoryToggle';
import FavouritesToggle from './items/favouritesToggle';
import LocationIdsToggle from './locationIdsToggle';
import CharmTradersToggle from './charmTradersToggle';
import DateFormatToggle from './dateFormatToggle';
import { SnowEffectsToggle, SpookyDecorationsToggle } from './seasonalToggles';
import { HEADER_TITLE_MAX, HEADER_TITLE_KEY, saveHeaderTitle } from './headerTitle';
import { getInfusionInputMode, setInfusionInputMode, DEFAULT_INFUSION_INPUT_MODE } from '../utils/infusionPrefs';
import { getDateFormat, setDateFormat } from '../utils/dateFormat';
import {
    DEFAULT_ITEM_CARD_COLORS,
    applyItemCardStyle,
    readItemCardStyle,
    saveItemCardStyle,
} from '../utils/itemCardStyle';
import {
    applyThemeState,
    readThemeState,
    THEME_VALUES,
    THEME_LABELS,
    GLASS_PRIDE_SCHEMES,
    GLASS_BASIC_SCHEMES,
    GLASS_EXTRA_SCHEMES,
    GLASS_CHIPS,
    WAWA_IMAGE_URL,
    MAX_GLASS_BLUR,
    MAX_ROUND_RADIUS,
    DEFAULT_ROUND_RADIUS,
    CUSTOM_SCHEME,
    MAX_GLASS_CUSTOM_COLORS,
    DEFAULT_GLASS_CUSTOM_COLORS,
    glassSchemeLabel,
    systemTheme,
    isGlassTheme,
    parseGlassAccent,
    COLORBLIND_MODES,
    COLORBLIND_LABELS,
} from './themeSettings';

// The font picker is a small pill select, deliberately different from the
// rectangular selects used elsewhere on the site.
const fontSelectTheme = (theme) => ({
    ...theme,
    borderRadius: 999,
    colors: {
        ...theme.colors,
        primary: 'var(--text-1)',
        primary25: 'var(--surface-2)',
        neutral0: 'var(--glass-menu)',
        neutral5: 'var(--glass-2)',
        neutral10: 'var(--glass-2)',
        neutral20: 'var(--glass-border)',
        neutral30: 'var(--glass-border)',
        neutral60: 'var(--text-2)',
        neutral80: 'var(--text-1)',
    },
});

// Builds the pill-select styles. The pill only fits the rounded look, so it
// turns square when "Round corners" is off and the rest of the site is.
const makeFontSelectStyles = (round) => ({
    control: (base) => ({
        ...base,
        minHeight: 28,
        height: 28,
        // Square when "Round corners" is off; the rounded-mode global rule
        // overrides this with its own radius when it is on.
        borderRadius: round ? 999 : 0,
        background: 'var(--surface-2)',
        border: '1px solid var(--glass-border)',
        boxShadow: 'none',
        cursor: 'pointer',
        fontSize: '0.8rem',
    }),
    valueContainer: (base) => ({ ...base, height: 28, padding: '0 6px 0 12px' }),
    singleValue: (base) => ({ ...base, color: 'var(--text-1)' }),
    indicatorsContainer: (base) => ({ ...base, height: 28 }),
    dropdownIndicator: (base) => ({ ...base, padding: '0 8px 0 4px' }),
    indicatorSeparator: () => ({ display: 'none' }),
    menu: (base) => ({ ...base, zIndex: 9999, borderRadius: round ? 10 : 0, overflow: 'hidden' }),
    menuPortal: (base) => ({ ...base, zIndex: 9999 }),
    option: (base) => ({
        ...base,
        fontSize: '0.85rem',
        padding: '5px 12px',
        cursor: 'pointer',
    }),
    menuList: (base) => ({ ...base, padding: '4px' }),
});

// Visual swatch for each theme card. Inline layered backgrounds keep the
// previews self-contained; text-on-accent/borders come from real vars so
// the swatch echoes the theme's actual colours.
const THEME_SWATCHES = {
    dark: 'linear-gradient(160deg, #2a2a30 0%, #101014 45%, #000 100%)',
    light: 'linear-gradient(160deg, #ffffff 0%, #e2e2e6 55%, #c2c3ca 100%)',
    glass: 'radial-gradient(circle at 25% 30%, rgba(252, 244, 49, 0.55) 0%, transparent 55%), radial-gradient(circle at 75% 70%, rgba(156, 89, 209, 0.6) 0%, transparent 55%), linear-gradient(160deg, #1b2540 0%, #0d1226 60%, #070a12 100%)',
    'glass-light':
        'radial-gradient(circle at 25% 30%, rgba(252, 244, 49, 0.5) 0%, transparent 55%), radial-gradient(circle at 75% 70%, rgba(156, 89, 209, 0.5) 0%, transparent 55%), linear-gradient(160deg, #ffffff 0%, #e7ecf7 60%, #cdd6ec 100%)',
};

// Translation keys for the font picker options (values live in header.js).
const FONT_LABEL_KEYS = {
    ubuntu: 'settings.fonts.default',
    dyslexia: 'settings.fonts.dyslexia',
    minecraft: 'settings.fonts.minecraft',
    default: 'settings.fonts.legacy',
    mono: 'settings.fonts.mono',
};

// Reads a picked file into a data URL.
const readFileAsDataURL = (file) =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('settings.errors.imageRead'));
        reader.readAsDataURL(file);
    });

// Data URLs are stored in localStorage, which is capped around 5MB per
// origin. The browser quota for our origin has to also fit everything else
// stored, so images stay well under that.
const MAX_STORED_IMAGE = 3600000;

// GIFs and WebPs can be animated; re-encoding them through a canvas would
// freeze them on their first frame, so those are kept exactly as uploaded
// (still within the local storage limit). Static images (PNG/JPEG/...) are
// downscaled on a canvas when they are large so they fit comfortably.
async function optimizeImage(file) {
    const dataUrl = await readFileAsDataURL(file);
    const animated = file.type === 'image/gif' || file.type === 'image/webp';
    if (animated) {
        if (dataUrl.length > MAX_STORED_IMAGE) {
            throw new Error('settings.errors.imageTooLarge');
        }
        return dataUrl;
    }
    if (dataUrl.length < 400000) return dataUrl;
    const img = new Image();
    await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('settings.errors.imageRead'));
        img.src = dataUrl;
    });
    const maxSide = 1400;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    if (scale === 1) return dataUrl;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL('image/jpeg', 0.82);
    return out.length < dataUrl.length ? out : dataUrl;
}

// Site-wide look and behaviour settings. Available to everyone, logged in or
// not; everything is stored in the browser.
export default function SettingsPage() {
    const t = useTranslation();
    const [themeState, setThemeState] = React.useState(null);
    const [font, setFont] = React.useState('ubuntu');
    const [headerTitle, setHeaderTitle] = React.useState('');
    const [infusionInput, setInfusionInput] = React.useState(DEFAULT_INFUSION_INPUT_MODE);
    const [dateFormat, setDateFormatState] = React.useState('');
    const [itemCardStyle, setItemCardStyle] = React.useState({ background: '', border: '' });
    const {
        lowRes,
        toggle: toggleLowRes,
        auto: autoPerformance,
        setAuto: setAutoPerformance,
    } = useLowResource();
    const session = useSessionState();
    const cloud = useCloudSettings();

    function toggleAnonymize(event) {
        const next = Boolean(event.target.checked);
        const prev = session.anonymous;
        session.setAnonymous(next);
        fetch('/api/auth/anonymity', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ anonymous: next }),
        })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => session.setAnonymous(Boolean(d.anonymous)))
            .catch(() => session.setAnonymous(prev));
    }

    React.useEffect(() => {
        setThemeState(readThemeState());
        // Persist nothing here; that happens on first explicit choice.
    }, []);

    React.useEffect(() => {
        try {
            setHeaderTitle(window.localStorage.getItem(HEADER_TITLE_KEY) || '');
        } catch (e) {
            // ignore
        }
    }, []);

    React.useEffect(() => {
        setInfusionInput(getInfusionInputMode());
    }, []);

    React.useEffect(() => {
        setDateFormatState(getDateFormat());
    }, []);

    React.useEffect(() => {
        const style = readItemCardStyle();
        applyItemCardStyle(style);
        setItemCardStyle(style);
    }, []);

    React.useEffect(() => {
        const current = document.documentElement.dataset.font;
        if (FONT_ORDER.includes(current)) {
            setFont(current);
            return;
        }
        try {
            const stored = localStorage.getItem('font');
            if (FONT_ORDER.includes(stored)) {
                document.documentElement.dataset.font = stored;
                setFont(stored);
            }
        } catch (e) {
            // ignore
        }
    }, []);

    const fontOptions = FONT_ORDER.map((value) => ({
        value,
        label: t(FONT_LABEL_KEYS[value]),
        fontFamily: FONT_STACKS[value],
    }));

    // The font pill sizes itself to the widest option label (each entry renders
    // in its own font, and names differ per language) plus the control's
    // paddings, dropdown arrow and borders. The menu follows the control width.
    const FONT_SELECT_CHROME = 56;
    const fontWidthKey = fontOptions.map((option) => `${option.label}|${option.fontFamily}`).join('~');
    const [fontSelectWidth, setFontSelectWidth] = React.useState(null);
    React.useEffect(() => {
        let cancelled = false;
        const rootSize = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
        // Menu entries render at 0.85rem; the dyslexia entry is scaled down
        // (0.8em) so its long name fits the picker.
        const fontSize = (option) => 0.85 * (option.value === 'dyslexia' ? 0.8 : 1) * rootSize;
        const measure = () => {
            if (cancelled) return;
            const ctx = document.createElement('canvas').getContext('2d');
            let widest = 0;
            for (const option of fontOptions) {
                ctx.font = `400 ${fontSize(option)}px ${option.fontFamily}`;
                widest = Math.max(widest, ctx.measureText(option.label).width);
            }
            setFontSelectWidth(Math.ceil(widest) + FONT_SELECT_CHROME);
        };
        // Wait for the option fonts, or the measurement falls back to a system
        // font and the widest entry gets clipped.
        const loads = document.fonts
            ? fontOptions.map((option) =>
                  document.fonts.load(`400 ${fontSize(option)}px ${option.fontFamily.split(',')[0].trim()}`)
              )
            : [];
        Promise.all(loads).then(measure).catch(measure);
        return () => {
            cancelled = true;
        };
    }, [fontWidthKey]);

    function updateState(changes) {
        if (!themeState) return;
        const next = { ...themeState, ...changes };
        setThemeState(next);
        applyThemeState(next);
    }

    function selectTheme(value) {
        if (value === themeState.theme) return;
        updateState({ theme: value });
    }

    function setRound(next) {
        updateState({ round: next });
    }

    function setRoundRadius(next) {
        updateState({ roundRadius: next });
    }

    function setGlassScheme(next) {
        if (next === themeState.glassScheme) return;
        updateState({ glassScheme: next });
    }

    function setCustomColor(index, value) {
        const colors = [...themeState.glassCustom];
        if (colors[index] === value) return;
        colors[index] = value;
        updateState({ glassCustom: colors });
    }

    function addCustomColor() {
        if (themeState.glassCustom.length >= MAX_GLASS_CUSTOM_COLORS) return;
        updateState({ glassCustom: [...themeState.glassCustom, '#4a78fc'] });
    }

    function setAccent(value) {
        const parsed = parseGlassAccent(value);
        if (parsed === themeState.glassAccent) return;
        updateState({ glassAccent: parsed });
    }

    function resetAccent() {
        if (!themeState.glassAccent) return;
        updateState({ glassAccent: '' });
    }

    function setItemCardColor(part, value) {
        setItemCardStyle(saveItemCardStyle({ ...itemCardStyle, [part]: value }));
    }

    function resetItemCardColor(part) {
        setItemCardStyle(saveItemCardStyle({ ...itemCardStyle, [part]: '' }));
    }

    function removeCustomColor(index) {
        if (themeState.glassCustom.length <= 1) return;
        const colors = [...themeState.glassCustom];
        colors.splice(index, 1);
        updateState({ glassCustom: colors });
    }

    function setGlassAnim(next) {
        updateState({ glassAnim: next });
    }

    function setGlassFlag(next) {
        updateState({ glassFlag: next });
    }

    function setGlassBlurValue(next) {
        updateState({ glassBlur: next });
    }

    // Uploaded backdrops stay in the browser: the file is read as a data
    // URL and stored in localStorage. Big images are downscaled on a canvas
    // first so they fit comfortably in the ~5MB storage limit.
    const [imgNote, setImgNote] = React.useState(null);

    function setCustomImage(dataUrl) {
        updateState({ glassCustomImage: dataUrl });
    }

    function removeCustomImage() {
        setCustomImage(null);
        setImgNote(null);
    }

    function handleImageFile(event) {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            setImgNote(t('settings.errors.notAnImage'));
            return;
        }
        optimizeImage(file)
            .then((dataUrl) => {
                setCustomImage(dataUrl);
                setImgNote(null);
            })
            .catch((err) => setImgNote(err && err.message ? t(err.message) : t('settings.errors.imageRead')));
    }

    function setFontValue(nextFont) {
        document.documentElement.dataset.font = nextFont;
        setFont(nextFont);
        try {
            localStorage.setItem('font', nextFont);
        } catch (e) {
            // ignore
        }
    }

    function updateHeaderTitle(value) {
        const clean = value.slice(0, HEADER_TITLE_MAX);
        setHeaderTitle(clean);
        saveHeaderTitle(clean);
    }

    // Accessibility state.
    const highContrast = themeState ? Boolean(themeState.highContrast) : false;
    const colorblind = themeState ? themeState.colorblind || '' : '';
    const reduceMotion = themeState ? Boolean(themeState.reduceMotion) : false;
    const fontBeforeDyslexia = React.useRef('ubuntu');

    function setHighContrast(next) {
        updateState({ highContrast: next });
    }

    function setColorblind(next) {
        updateState({ colorblind: COLORBLIND_MODES.includes(next) ? next : '' });
    }

    function setReduceMotion(next) {
        updateState({ reduceMotion: next });
    }

    function setDyslexia(next) {
        if (next) {
            if (font !== 'dyslexia') fontBeforeDyslexia.current = font;
            setFontValue('dyslexia');
        } else {
            setFontValue(FONT_ORDER.includes(fontBeforeDyslexia.current) ? fontBeforeDyslexia.current : 'ubuntu');
        }
    }

    const cbOptions = [
        { value: '', label: t('settings.colorblind.off') },
        ...COLORBLIND_MODES.map((mode) => ({ value: mode, label: t(COLORBLIND_LABELS[mode]) })),
    ];
    const currentCb = cbOptions.find((option) => option.value === colorblind) || cbOptions[0];

    // Infusion input style: per item, number totals, or both.
    const infusionOptions = [
        { value: 'item', label: t('settings.infusionInputs.item') },
        { value: 'total', label: t('settings.infusionInputs.total') },
        { value: 'both', label: t('settings.infusionInputs.both') },
    ];
    const currentInfusionOption =
        infusionOptions.find((option) => option.value === infusionInput) || infusionOptions[2];

    function setInfusionInputValue(mode) {
        setInfusionInput(mode);
        setInfusionInputMode(mode);
    }

    // Date display: both toggles write the same setting, so they can never be
    // on at the same time (both off = the browser's locale format).
    function changeDateFormat(value) {
        setDateFormatState(value);
        setDateFormat(value);
    }

    // Derived look state. Computed before any guard so the font pill's
    // styles can be memoized from the round setting.
    const round = themeState ? themeState.round : false;
    const fontSelectStyles = React.useMemo(() => makeFontSelectStyles(round), [round]);

    const theme = themeState ? themeState.theme : systemTheme();
    const glassActive = isGlassTheme(theme);
    const glassScheme = themeState ? themeState.glassScheme : 'enby';
    const glassCustom = themeState ? themeState.glassCustom : [...DEFAULT_GLASS_CUSTOM_COLORS];
    const glassAnim = themeState ? themeState.glassAnim : false;
    const glassFlag = themeState ? themeState.glassFlag : false;
    const glassBlur = themeState ? themeState.glassBlur : 0;
    const glassCustomImage = themeState ? themeState.glassCustomImage : null;
    const customActive = glassScheme === CUSTOM_SCHEME;
    const extraActive = GLASS_EXTRA_SCHEMES.includes(glassScheme);

    return (
        <Page variant="narrow" className={styles.settingsPage}>
            <Title>{t('settings.siteSettings')}</Title>
            <Tabs
                align="start"
                compact
                active="settings"
                label={t('account.navigation')}
                linkComponent={Link}
                tabs={[
                    { key: 'account', label: t('auth.myAccount'), href: '/account' },
                    { key: 'profile', label: t('profile.tab'), href: '/account/profile' },
                    { key: 'settings', label: t('settings.siteSettings') },
                ]}
            />

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('settings.appearance')}</h2>
                <div className={styles.themeGrid}>
                    {THEME_VALUES.map((value) => (
                        <button
                            key={value}
                            type="button"
                            className={`${styles.themeCard}${theme === value ? ` ${styles.themeCardActive}` : ''}`}
                            aria-pressed={theme === value}
                            onClick={() => selectTheme(value)}
                        >
                            <span
                                className={styles.themeSwatch}
                                style={{ '--swatch-bg': THEME_SWATCHES[value] }}
                                aria-hidden="true"
                            />
                            {t(THEME_LABELS[value])}
                        </button>
                    ))}
                </div>
                <label className={styles.themeToggleRow}>
                    <input
                        type="checkbox"
                        checked={round}
                        onChange={(e) => setRound(e.target.checked)}
                        aria-label={t('settings.roundCorners')}
                    />
                    {t('settings.roundCorners')}
                </label>
                {round && (
                    <label className={styles.radiusRow}>
                        <span className={styles.radiusLabel}>{t('settings.roundRadius')}</span>
                        <input
                            type="range"
                            min="0"
                            max={MAX_ROUND_RADIUS}
                            step="1"
                            value={themeState?.roundRadius ?? DEFAULT_ROUND_RADIUS}
                            onChange={(e) => setRoundRadius(Number(e.target.value))}
                            aria-label={t('settings.roundRadius')}
                        />
                        <span className={styles.radiusValue}>{themeState?.roundRadius ?? DEFAULT_ROUND_RADIUS}px</span>
                    </label>
                )}
                <div className={styles.accentRow}>
                    <label className={styles.colourPicker}>
                        {t('settings.accentColour')}
                        <input
                            type="color"
                            value={themeState?.glassAccent || '#9c59d1'}
                            onChange={(e) => setAccent(e.target.value)}
                            aria-label={t('settings.accentColour')}
                        />
                    </label>
                    {themeState?.glassAccent && (
                        <Button
                            size="sm"
                            className={styles.colourRemove}
                            onClick={resetAccent}
                            aria-label={t('settings.resetAccentColour')}
                        >
                            {t('settings.followScheme')}
                        </Button>
                    )}
                </div>
                <div className={styles.itemCardOptions}>
                    <h4 className={styles.colourGroup}>{t('settings.itemCards.title')}</h4>
                    <div className={styles.itemCardRow}>
                        <label className={styles.colourPicker}>
                            {t('settings.itemCards.background')}
                            <input
                                type="color"
                                value={itemCardStyle.background || DEFAULT_ITEM_CARD_COLORS.background}
                                onChange={(e) => setItemCardColor('background', e.target.value)}
                                aria-label={t('settings.itemCards.background')}
                            />
                        </label>
                        {itemCardStyle.background && (
                            <Button
                                size="sm"
                                className={styles.colourRemove}
                                onClick={() => resetItemCardColor('background')}
                                aria-label={t('settings.itemCards.resetBackground')}
                            >
                                {t('common.reset')}
                            </Button>
                        )}
                        <label className={styles.colourPicker}>
                            {t('settings.itemCards.border')}
                            <input
                                type="color"
                                value={itemCardStyle.border || DEFAULT_ITEM_CARD_COLORS.border}
                                onChange={(e) => setItemCardColor('border', e.target.value)}
                                aria-label={t('settings.itemCards.border')}
                            />
                        </label>
                        {itemCardStyle.border && (
                            <Button
                                size="sm"
                                className={styles.colourRemove}
                                onClick={() => resetItemCardColor('border')}
                                aria-label={t('settings.itemCards.resetBorder')}
                            >
                                {t('common.reset')}
                            </Button>
                        )}
                    </div>
                </div>
                {glassActive && (
                    <div className={styles.glassColours}>
                        <h4 className={styles.colourGroup}>{t('settings.colours.pride')}</h4>
                        <div className={styles.colourList}>
                            {GLASS_PRIDE_SCHEMES.map((scheme) => (
                                <button
                                    key={scheme}
                                    type="button"
                                    className={`${styles.colourChip}${glassScheme === scheme ? ` ${styles.colourChipActive}` : ''}`}
                                    aria-pressed={glassScheme === scheme}
                                    aria-label={t(glassSchemeLabel(scheme))}
                                    title={t(glassSchemeLabel(scheme))}
                                    onClick={() => setGlassScheme(scheme)}
                                >
                                    <span
                                        className={styles.colourSwatch}
                                        style={{
                                            '--chip-bg': `linear-gradient(to right, ${GLASS_CHIPS[scheme].join(', ')})`,
                                        }}
                                        aria-hidden="true"
                                    />
                                    {t(glassSchemeLabel(scheme))}
                                </button>
                            ))}
                        </div>
                        <h4 className={styles.colourGroup}>{t('settings.colours.colours')}</h4>
                        <div className={styles.colourList}>
                            {GLASS_BASIC_SCHEMES.map((scheme) => (
                                <button
                                    key={scheme}
                                    type="button"
                                    className={`${styles.colourChip}${glassScheme === scheme ? ` ${styles.colourChipActive}` : ''}`}
                                    aria-pressed={glassScheme === scheme}
                                    aria-label={t(glassSchemeLabel(scheme))}
                                    title={t(glassSchemeLabel(scheme))}
                                    onClick={() => setGlassScheme(scheme)}
                                >
                                    <span
                                        className={styles.colourSwatch}
                                        style={{
                                            '--chip-bg': `linear-gradient(to right, ${GLASS_CHIPS[scheme].join(', ')})`,
                                        }}
                                        aria-hidden="true"
                                    />
                                    {t(glassSchemeLabel(scheme))}
                                </button>
                            ))}
                            <button
                                type="button"
                                className={`${styles.colourChip}${customActive ? ` ${styles.colourChipActive}` : ''}`}
                                aria-pressed={customActive}
                                aria-label={t('settings.glassScheme.custom')}
                                title={t('settings.pickColours')}
                                onClick={() => setGlassScheme(CUSTOM_SCHEME)}
                            >
                                <span
                                    className={styles.colourSwatch}
                                    style={{
                                        '--chip-bg':
                                            glassCustom.length === 1
                                                ? glassCustom[0]
                                                : `linear-gradient(to right, ${glassCustom.join(', ')})`,
                                    }}
                                    aria-hidden="true"
                                />
                                {t('settings.glassScheme.custom')}
                            </button>
                        </div>
                        <h4 className={styles.colourGroup}>{t('settings.colours.backdrops')}</h4>
                        <div className={styles.colourList}>
                            {GLASS_EXTRA_SCHEMES.map((scheme) => {
                                const isMyImage = scheme === 'customimg';
                                return (
                                    <button
                                        key={scheme}
                                        type="button"
                                        className={`${styles.colourChip}${
                                            glassScheme === scheme ? ` ${styles.colourChipActive}` : ''
                                        }`}
                                        aria-pressed={glassScheme === scheme}
                                        aria-label={isMyImage ? t('settings.myImage') : t(glassSchemeLabel(scheme))}
                                        title={isMyImage ? t('settings.yourOwnPicture') : t(glassSchemeLabel(scheme))}
                                        onClick={() => setGlassScheme(scheme)}
                                    >
                                        <span
                                            className={styles.colourSwatch}
                                            style={{
                                                '--chip-bg':
                                                    scheme === 'wawa'
                                                        ? `url(${WAWA_IMAGE_URL}) center / cover no-repeat`
                                                        : isMyImage
                                                          ? glassCustomImage
                                                              ? `url(${glassCustomImage}) center / cover no-repeat`
                                                              : 'linear-gradient(135deg, #6a6a72 0%, #2a2a30 60%, #1a1a20 100%)'
                                                          : `linear-gradient(to right, ${GLASS_CHIPS[scheme].join(', ')})`,
                                            }}
                                            aria-hidden="true"
                                        />
                                        {isMyImage ? t('settings.myImage') : t(glassSchemeLabel(scheme))}
                                    </button>
                                );
                            })}
                        </div>
                        {glassScheme === 'customimg' && (
                            <div className={styles.uploadRow}>
                                <Button as="label" size="sm" className={styles.uploadButton}>
                                    {glassCustomImage ? t('settings.replaceImage') : t('settings.chooseImage')}
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={handleImageFile}
                                        aria-label={t('settings.chooseBackdropImage')}
                                    />
                                </Button>
                                {glassCustomImage && (
                                    <Button
                                        size="sm"
                                        onClick={removeCustomImage}
                                        aria-label={t('settings.removeBackdropImage')}
                                    >
                                        {t('common.remove')}
                                    </Button>
                                )}
                                {imgNote ? (
                                    <Muted as="span" className={styles.uploadNote}>
                                        {imgNote}
                                    </Muted>
                                ) : (
                                    <Muted as="span" className={styles.uploadNote}>
                                        {t('settings.imageStoredLocally')}
                                    </Muted>
                                )}
                            </div>
                        )}
                        {customActive && (
                            <div className={styles.customEditor}>
                                <div className={styles.colourPickers}>
                                    {glassCustom.map((color, i) => (
                                        <div key={i} className={styles.colourPickerRow}>
                                            <label className={styles.colourPicker}>
                                                {t('settings.colourNumber')} {i + 1}
                                                <input
                                                    type="color"
                                                    value={color}
                                                    onChange={(e) => setCustomColor(i, e.target.value)}
                                                    aria-label={`${t('settings.backdropColour')} ${i + 1}`}
                                                />
                                            </label>
                                            {glassCustom.length > 1 && (
                                                <Button
                                                    size="sm"
                                                    onClick={() => removeCustomColor(i)}
                                                    aria-label={`${t('settings.removeColour')} ${i + 1}`}
                                                >
                                                    {t('common.remove')}
                                                </Button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                                {glassCustom.length < MAX_GLASS_CUSTOM_COLORS && (
                                    <Button size="sm" onClick={addCustomColor}>
                                        {t('settings.addColour')}
                                    </Button>
                                )}
                            </div>
                        )}
                        {!extraActive && (
                            <div className={styles.glassToggles}>
                                <label className={styles.themeToggleRow}>
                                    <input
                                        type="checkbox"
                                        checked={glassAnim}
                                        onChange={(e) => setGlassAnim(e.target.checked)}
                                        aria-label={t('settings.animateGlassBackdrop')}
                                    />
                                    {t('settings.animateBackdrop')}
                                </label>
                                <label className={styles.themeToggleRow}>
                                    <input
                                        type="checkbox"
                                        checked={glassFlag}
                                        onChange={(e) => setGlassFlag(e.target.checked)}
                                        aria-label={t('settings.flagGradientBackdrop')}
                                    />
                                    {t('settings.flagGradient')}
                                </label>
                            </div>
                        )}
                        <div className={styles.blurRow}>
                            <label className={styles.blurLabel} htmlFor="glass-blur">
                                {t('settings.backdropBlur')}
                            </label>
                            <input
                                id="glass-blur"
                                type="range"
                                min="0"
                                max={MAX_GLASS_BLUR}
                                step="1"
                                value={glassBlur}
                                onChange={(e) => setGlassBlurValue(Number(e.target.value))}
                            />
                            <span className={styles.blurValue}>{glassBlur}px</span>
                        </div>
                    </div>
                )}
                <div className={styles.siteOptions}>
                    <label className={styles.fontRow}>
                        <span className={styles.fontLabel}>{t('settings.headerTitle')}</span>
                        <span className={styles.headerTitleControls}>
                            <Input
                                variant="compact"
                                className={styles.headerTitleInput}
                                value={headerTitle}
                                maxLength={HEADER_TITLE_MAX}
                                placeholder="Spare the Sympathy"
                                onChange={(e) => updateHeaderTitle(e.target.value)}
                                aria-label={t('settings.headerTitle')}
                            />
                            {headerTitle.trim() && (
                                <Button
                                    size="sm"
                                    onClick={() => updateHeaderTitle('')}
                                    aria-label={t('settings.resetHeaderTitle')}
                                >
                                    {t('common.reset')}
                                </Button>
                            )}
                        </span>
                    </label>
                    <label className={styles.fontRow}>
                        <span className={styles.fontLabel}>{t('settings.font')}</span>
                        <div
                            className={styles.fontSelect}
                            style={fontSelectWidth ? { width: `${fontSelectWidth}px` } : undefined}
                        >
                            <Select
                                classNamePrefix="sts-select"
                                instanceId="font"
                                name="font"
                                options={fontOptions}
                                value={fontOptions.find(
                                    (opt) => opt.value === (FONT_ORDER.includes(font) ? font : 'ubuntu')
                                )}
                                onChange={(option) => setFontValue(option.value)}
                                formatOptionLabel={({ label, fontFamily, value }, { context }) =>
                                    context === 'value' || context === 'menu' ? (
                                        <span
                                            style={{
                                                fontFamily,
                                                // OpenDyslexic glyphs run large; keep the entry in
                                                // the picker smaller so it lines up with the rest.
                                                ...(value === 'dyslexia' ? { fontSize: '0.8em' } : {}),
                                            }}
                                        >
                                            {label}
                                        </span>
                                    ) : (
                                        label
                                    )
                                }
                                isSearchable={false}
                                menuPosition="absolute"
                                menuPlacement="auto"
                                theme={fontSelectTheme}
                                styles={fontSelectStyles}
                            />
                        </div>
                    </label>
                </div>
            </Card>

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('settings.display')}</h2>
                <div className={styles.siteToggleRow}>
                    <label className={styles.themeToggleRow} title={t('settings.autoPerformanceTooltip')}>
                        <input
                            type="checkbox"
                            checked={autoPerformance}
                            onChange={(event) => setAutoPerformance(event.target.checked)}
                            aria-label={t('settings.autoPerformance')}
                        />
                        {t('settings.autoPerformance')}
                    </label>
                    <label className={styles.themeToggleRow} title={t('header.hideTexturesTooltip')}>
                        <input
                            type="checkbox"
                            checked={lowRes}
                            onChange={toggleLowRes}
                            aria-label={t('header.hideTextures')}
                        />
                        {t('header.hideTextures')}
                    </label>
                    <AnimationsToggle className={styles.themeToggleRow} />
                    <LoreToggle className={styles.themeToggleRow} />
                    <ObtainmentToggle className={styles.themeToggleRow} />
                    <HideUnobtainableToggle className={styles.themeToggleRow} />
                    <HideNonGearToggle className={styles.themeToggleRow} />
                    <HideQuestItemsToggle className={styles.themeToggleRow} />
                    <HideSkinsToggle className={styles.themeToggleRow} />
                    <MaxMasterworkToggle className={styles.themeToggleRow} />
                    <ItemHistoryToggle className={styles.themeToggleRow} />
                    <LocationIdsToggle className={styles.themeToggleRow} />
                    <CharmTradersToggle className={styles.themeToggleRow} />
                </div>
            </Card>

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('settings.features')}</h2>
                <div className={styles.siteToggleRow}>
                    <FavouritesToggle className={styles.themeToggleRow} />
                    <CardItemsFirstToggle className={styles.themeToggleRow} />
                </div>
            </Card>

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('settings.seasonal')}</h2>
                <div className={styles.siteOptions}>
                    <SpookyDecorationsToggle className={styles.themeToggleRow} />
                    <SnowEffectsToggle className={styles.themeToggleRow} />
                </div>
            </Card>

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('settings.accessibility')}</h2>
                <div className={styles.siteOptions}>
                    <label className={styles.themeToggleRow}>
                        <input
                            type="checkbox"
                            checked={highContrast}
                            onChange={(e) => setHighContrast(e.target.checked)}
                            aria-label={t('settings.highContrast')}
                        />
                        {t('settings.highContrast')}
                    </label>
                    <label className={styles.themeToggleRow}>
                        <input
                            type="checkbox"
                            checked={font === 'dyslexia'}
                            onChange={(e) => setDyslexia(e.target.checked)}
                            aria-label={t('settings.dyslexiaFont')}
                        />
                        {t('settings.dyslexiaFont')}
                    </label>
                    <label className={styles.fontRow}>
                        <span className={styles.fontLabel}>{t('settings.colourBlindMode')}</span>
                        <div className={styles.fontSelect}>
                            <Select
                                classNamePrefix="sts-select"
                                instanceId="colorblind"
                                name="colorblind"
                                options={cbOptions}
                                value={currentCb}
                                onChange={(option) => setColorblind(option ? option.value : '')}
                                isSearchable={false}
                                menuPosition="absolute"
                                menuPlacement="auto"
                                theme={fontSelectTheme}
                                styles={fontSelectStyles}
                            />
                        </div>
                    </label>
                    <label className={styles.themeToggleRow}>
                        <input
                            type="checkbox"
                            checked={reduceMotion}
                            onChange={(e) => setReduceMotion(e.target.checked)}
                            aria-label={t('settings.turnOffAnimations')}
                        />
                        {t('settings.turnOffAnimations')}
                    </label>
                    <DateFormatToggle
                        className={styles.themeToggleRow}
                        checked={dateFormat === 'us'}
                        onChange={(on) => changeDateFormat(on ? 'us' : '')}
                        labelKey="settings.dateFormat.american"
                        hintKey="settings.dateFormat.americanHint"
                    />
                </div>
            </Card>

            {session.user && (
                <Card as="section" className={styles.settingsCard}>
                    <h2 className={styles.cardTitle}>{t('settings.account')}</h2>
                    <div className={styles.siteToggleRow}>
                        <label className={styles.themeToggleRow} title={t('header.anonymizeTooltip')}>
                            <input
                                type="checkbox"
                                checked={session.anonymous}
                                onChange={toggleAnonymize}
                                aria-label={t('auth.anonymizeMe')}
                            />
                            {t('auth.anonymizeMe')}
                        </label>
                    </div>
                </Card>
            )}

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>
                    {t('settings.cloudSync.title')}{' '}
                    <Badge variant="accent" className={styles.experimentalBadge}>
                        {t('compare.experimental')}
                    </Badge>
                </h2>
                {!session.checked ? (
                    <Muted>{t('common.loading')}</Muted>
                ) : !session.user ? (
                    <div className={styles.siteToggleRow}>
                        <Muted>{t('settings.cloudSync.loginRequired')}</Muted>
                        <Button as="a" href="/api/auth/discord/login?next=/settings">
                            {t('auth.loginWithDiscord')}
                        </Button>
                    </div>
                ) : (
                    <div className={styles.siteToggleRow}>
                        <label className={styles.themeToggleRow} title={t('settings.cloudSync.hint')}>
                            <input
                                type="checkbox"
                                checked={cloud.enabled}
                                disabled={!cloud.ready || cloud.saving}
                                onChange={(e) => cloud.setEnabled(e.target.checked)}
                                aria-label={t('settings.cloudSync.label')}
                            />
                            {t('settings.cloudSync.label')}
                        </label>
                        <Muted>{t('settings.cloudSync.hint')}</Muted>
                        <Muted>
                            {cloud.saving
                                ? t('settings.cloudSync.syncing')
                                : cloud.enabled
                                  ? t('settings.cloudSync.synced')
                                  : t('settings.cloudSync.disabled')}
                        </Muted>
                        {cloud.error ? <ErrorText>{t('settings.cloudSync.error')}</ErrorText> : null}
                    </div>
                )}
            </Card>

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('settings.site')}</h2>
                <div className={styles.siteOptions}>
                    <label className={styles.fontRow}>
                        <span className={styles.fontLabel} title={t('settings.infusionInputs.hint')}>
                            {t('settings.infusionInputs.label')}
                        </span>
                        <div className={styles.fontSelect}>
                            <Select
                                classNamePrefix="sts-select"
                                instanceId="infusionInputs"
                                name="infusionInputs"
                                options={infusionOptions}
                                value={currentInfusionOption}
                                onChange={(option) => setInfusionInputValue(option.value)}
                                isSearchable={false}
                                menuPosition="absolute"
                                menuPlacement="auto"
                                theme={fontSelectTheme}
                                styles={fontSelectStyles}
                            />
                        </div>
                    </label>
                    <div className={styles.siteToggleRow}>
                        <CacheSearchToggle className={styles.themeToggleRow} />
                        <CacheBuildsToggle className={styles.themeToggleRow} />
                        <CacheCustomItemsToggle className={styles.themeToggleRow} />
                        <CacheLeaderboardPlayersToggle className={styles.themeToggleRow} />
                        <DateFormatToggle
                            className={styles.themeToggleRow}
                            checked={dateFormat === 'iso'}
                            onChange={(on) => changeDateFormat(on ? 'iso' : '')}
                            labelKey="settings.dateFormat.iso"
                            hintKey="settings.dateFormat.isoHint"
                        />
                    </div>
                </div>
            </Card>
        </Page>
    );
}
