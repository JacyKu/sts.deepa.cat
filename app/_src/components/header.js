'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import TranslatableText from './translatableText';
import { useTranslation } from './useTranslation';
import LoreToggle from './items/loreToggle';
import ObtainmentToggle from './items/obtainmentToggle';
import HideSkinsToggle from './items/hideSkinsToggle';
import HideUnobtainableToggle from './items/hideUnobtainableToggle';
import HideNonGearToggle from './items/hideNonGearToggle';
import HideQuestItemsToggle from './items/hideQuestItemsToggle';
import FavouritesToggle from './items/favouritesToggle';
import MaxMasterworkToggle from './items/maxMasterworkToggle';
import ItemHistoryToggle from './items/itemHistoryToggle';
import AnimationsToggle from './items/animationsToggle';
import CardItemsFirstToggle from './cardItemsFirstToggle';
import LocationIdsToggle from './locationIdsToggle';
import CharmTradersToggle from './charmTradersToggle';
import styles from '../styles/Header.module.css';
import itemsStyles from '../styles/Items.module.css';
import searchStyles from '../styles/SearchForm.module.css';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getStsBase } from '../utils/base';
import { useLowResource } from './lowResourceContext';
import {
    CUSTOM_SCHEME,
    DEFAULT_GLASS_CUSTOM_COLORS,
    readThemeState,
    parseRoundRadius,
    isGlassTheme,
    GLASS_COLORS,
    GLASS_COLORS_LIGHT,
    GLASS_FLAG_CSS_SCHEMES,
    GLASS_EXTRA_SCHEMES,
    parseGlassBlur,
    hexToRgba,
    sanitizeCustomColors,
    getGlassAccent,
    parseGlassAccent,
    applyAccessibility,
} from './themeSettings';
import { applyGlassBackdropVars } from '../utils/themeBoot';

// Discord login state chip: "Log in" when logged out, avatar + "My Builds"
// + logout when logged in. Session state lives in the shared useSessionState
// hook so the settings menu (Header) can show the same user.
const tooltipStyle = { display: 'inline-flex', alignItems: 'center', gap: 5 };

// Dropdown menus are rendered in a portal to <body>. Their natural parent
// (the site nav) carries a backdrop-filter, which makes it a "backdrop
// root": a panel nested inside it could never blur the page below the bar,
// only the nav's own contents. Portaled out, the panel blurs whatever is
// actually behind it. The anchor tracks the trigger button so the fixed
// panel stays aligned on scroll/resize.
// Anchors a portal menu to its trigger button. On phones the nav menu can
// opt into a full-width sheet under the top bar: the hamburger sits in the
// middle of the bar, so right-anchoring the panel to it pushed the panel off
// the left edge of the screen.
function useMenuPortal(open, { fullWidthOnMobile = false, align = 'right' } = {}) {
    const [anchor, setAnchor] = React.useState(null);
    const ref = React.useRef(null);
    const panelRef = React.useRef(null);
    React.useLayoutEffect(() => {
        if (!open) return undefined;
        const measure = () => {
            const rect = ref.current ? ref.current.getBoundingClientRect() : null;
            if (!rect) return;
            const top = rect.bottom + 10;
            const available = Math.max(0, window.innerHeight - top - 12);
            // Use the layout viewport width (excluding a classic vertical
            // scrollbar) so clamped edge-aligned panels don't sit under it.
            const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
            // Only make the panel a scroll container when its content actually
            // does not fit: the toggles' tooltips are absolutely positioned and
            // widen the scrollable area, which would let the menu itself be
            // dragged sideways on a normal window.
            const panel = panelRef.current;
            const scroll = Boolean(panel && panel.scrollHeight > available);
            let placement;
            if (fullWidthOnMobile && window.innerWidth <= 700) {
                placement = { left: 12, right: 12 };
            } else if (align === 'center') {
                // Centre the panel under its trigger, keeping it on screen.
                const maxWidth = Math.max(0, viewportWidth - 16);
                const width = Math.min(panel ? panel.offsetWidth : 220, maxWidth);
                const half = width / 2;
                const center = rect.left + rect.width / 2;
                const left = Math.min(Math.max(center, half + 8), viewportWidth - half - 8);
                placement = { left, transform: 'translateX(-50%)' };
                if (panel && panel.offsetWidth > maxWidth) placement.maxWidth = maxWidth;
            } else {
                placement = { right: Math.max(8, viewportWidth - rect.right) };
            }
            setAnchor(
                scroll
                    ? { top, ...placement, maxHeight: available, scroll: true }
                    : { top, ...placement, scroll: false }
            );
        };
        measure();
        window.addEventListener('resize', measure);
        window.addEventListener('scroll', measure, true);
        return () => {
            window.removeEventListener('resize', measure);
            window.removeEventListener('scroll', measure, true);
        };
    }, [open, fullWidthOnMobile, align]);
    return {
        ref,
        panelRef,
        scroll: Boolean(anchor && anchor.scroll),
        style: anchor
            ? {
                  position: 'fixed',
                  top: anchor.top,
                  ...(anchor.left !== undefined ? { left: anchor.left } : {}),
                  right: anchor.right !== undefined ? anchor.right : 'auto',
                  ...(anchor.transform ? { transform: anchor.transform } : {}),
                  ...(anchor.scroll ? { maxHeight: anchor.maxHeight } : {}),
                  zIndex: 61,
              }
            : undefined,
    };
}

// Keeps a portaled menu mounted through its open/close transition, matching
// the main nav dropdown animation.
function useMenuTransition(open) {
    const [mounted, setMounted] = React.useState(open);
    const [visible, setVisible] = React.useState(open);
    React.useEffect(() => {
        let frame = 0;
        let timer = 0;
        if (open) {
            setMounted(true);
            frame = window.requestAnimationFrame(() => setVisible(true));
        } else {
            setVisible(false);
            timer = window.setTimeout(() => setMounted(false), 180);
        }
        return () => {
            if (frame) window.cancelAnimationFrame(frame);
            if (timer) window.clearTimeout(timer);
        };
    }, [open]);
    return { mounted, visible };
}

// One shared session request/state for every component that needs it (header,
// sanction banner, account/custom-item pages). Previously each caller fetched
// /api/auth/session separately on every page.
const initialSessionState = { user: null, anonymous: false, checked: false };
let sessionState = initialSessionState;
let sessionRequested = false;
const sessionListeners = new Set();

function updateSession(patch) {
    sessionState = { ...sessionState, ...patch };
    sessionListeners.forEach((listener) => listener(sessionState));
}

function loadSession() {
    if (sessionRequested) return;
    sessionRequested = true;
    fetch('/api/auth/session')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
            if (d && d.user) {
                updateSession({ user: d.user, anonymous: Boolean(d.user.anonymous), checked: true });
            } else {
                updateSession({ checked: true });
            }
        })
        .catch(() => updateSession({ checked: true }));
}

export function useSessionState() {
    const [state, setState] = React.useState(sessionState);

    React.useEffect(() => {
        const listener = (next) => setState(next);
        sessionListeners.add(listener);
        setState(sessionState);
        loadSession();
        return () => {
            sessionListeners.delete(listener);
        };
    }, []);

    // The account page announces profile-picture changes so the header chip
    // updates without a reload.
    React.useEffect(() => {
        function onAvatarUpdated(event) {
            const avatarUrl = event.detail && event.detail.avatarUrl;
            if (avatarUrl === undefined) return;
            updateSession({
                user: sessionState.user ? { ...sessionState.user, avatarUrl } : sessionState.user,
            });
        }
        window.addEventListener('sts-avatar-updated', onAvatarUpdated);
        return () => window.removeEventListener('sts-avatar-updated', onAvatarUpdated);
    }, []);

    const setUser = React.useCallback((next) => {
        updateSession({ user: typeof next === 'function' ? next(sessionState.user) : next });
    }, []);
    const setAnonymous = React.useCallback((next) => {
        updateSession({ anonymous: Boolean(next) });
    }, []);

    return {
        user: state.user,
        setUser,
        anonymous: state.anonymous,
        setAnonymous,
        checked: state.checked,
    };
}

export function AccountChip({ session }) {
    const t = useTranslation();
    const user = session?.user ?? null;
    const checked = session?.checked ?? false;
    const setUser = session?.setUser;
    const base = getStsBase();
    const pathname = usePathname();
    const profileLinks = [base + '/builds', base + '/decks', base + '/custom-items', base + '/builds/favourites'];
    const activeProfileHref = activeHrefFor(
        profileLinks.map((href) => ({ href })),
        pathname
    );
    const profileItemClass = (href) =>
        `${styles.navMenuItem}${activeProfileHref === href ? ` ${styles.navMenuItemActive}` : ''}`;
    const [open, setOpen] = React.useState(false);
    const menuTransition = useMenuTransition(open);
    const menuPortal = useMenuPortal(open || menuTransition.mounted, { align: 'center' });
    const hoverOpenTimer = React.useRef(null);
    const hoverCloseTimer = React.useRef(null);

    React.useEffect(
        () => () => {
            if (hoverOpenTimer.current) window.clearTimeout(hoverOpenTimer.current);
            if (hoverCloseTimer.current) window.clearTimeout(hoverCloseTimer.current);
        },
        []
    );

    const cancelHoverOpen = () => {
        if (hoverOpenTimer.current) {
            window.clearTimeout(hoverOpenTimer.current);
            hoverOpenTimer.current = null;
        }
    };

    const cancelHoverClose = () => {
        if (hoverCloseTimer.current) {
            window.clearTimeout(hoverCloseTimer.current);
            hoverCloseTimer.current = null;
        }
    };

    const handlePointerEnter = (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelHoverClose();
        if (open) return;
        cancelHoverOpen();
        hoverOpenTimer.current = window.setTimeout(() => {
            hoverOpenTimer.current = null;
            setOpen(true);
        }, 50);
    };

    const handlePointerLeave = (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelHoverOpen();
        cancelHoverClose();
        hoverCloseTimer.current = window.setTimeout(() => {
            hoverCloseTimer.current = null;
            setOpen(false);
        }, 140);
    };

    const handleKeepOpen = (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelHoverOpen();
        cancelHoverClose();
    };

    const handleToggle = () => {
        cancelHoverOpen();
        cancelHoverClose();
        setOpen((value) => !value);
    };

    function logout() {
        fetch('/api/auth/logout', { method: 'POST' })
            .then(() => {
                setUser(null);
                window.location.reload();
            })
            .catch(() => {});
    }

    return (
        <div className={styles.accountChip}>
            {!checked ? (
                // The session resolves after the first paint; reserving the
                // chip's 38px slot keeps the header controls (and everything
                // laid out against them) from shifting when it does. The login
                // icon and the signed-in avatar are both 38x38, so this matches
                // either outcome.
                <span className={styles.accountPlaceholder} aria-hidden="true" />
            ) : !user ? (
                <a
                    className={styles.accountIcon}
                    href={`/api/auth/discord/login?next=${encodeURIComponent(window.location.pathname)}`}
                    title={t('auth.loginWithDiscord')}
                    aria-label={t('auth.loginWithDiscord')}
                >
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">
                        <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                    </svg>
                </a>
            ) : (
                <div
                    className={styles.accountMenu}
                    onPointerEnter={handlePointerEnter}
                    onPointerLeave={handlePointerLeave}
                >
                    <button
                        ref={menuPortal.ref}
                        type="button"
                        className={styles.accountAvatar}
                        onClick={handleToggle}
                        title={user.globalName || user.username}
                        aria-label={t('header.accountMenu')}
                        aria-expanded={open}
                    >
                        {user.avatarUrl && <img className={styles.avatar} src={user.avatarUrl} alt="" />}
                        <svg
                            className={`${styles.navChevron}${open ? ` ${styles.navChevronOpen}` : ''}`}
                            viewBox="0 0 24 24"
                            width="13"
                            height="13"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            aria-hidden="true"
                        >
                            <path d="M6 9l6 6 6-6" />
                        </svg>
                    </button>
                    {(open || menuTransition.mounted) &&
                        typeof document !== 'undefined' &&
                        createPortal(
                            <>
                                <div className={styles.navBackdrop} onClick={() => setOpen(false)} />
                                <div
                                    className={`${styles.menuPanel} ${styles.menuOpen} ${styles.navMenu}${
                                        menuTransition.visible ? ` ${styles.navMenuVisible}` : ''
                                    }${menuPortal.scroll ? ` ${styles.menuScroll}` : ''}`}
                                    style={menuPortal.style}
                                    onPointerEnter={handleKeepOpen}
                                    onPointerLeave={handlePointerLeave}
                                >
                                    <Link
                                        className={profileItemClass(base + '/builds')}
                                        href={base + '/builds'}
                                        aria-current={activeProfileHref === base + '/builds' ? 'page' : undefined}
                                        onClick={() => setOpen(false)}
                                    >
                                        <TranslatableText identifier="auth.myBuilds" />
                                    </Link>
                                    <Link
                                        className={profileItemClass(base + '/decks')}
                                        href={base + '/decks'}
                                        aria-current={activeProfileHref === base + '/decks' ? 'page' : undefined}
                                        onClick={() => setOpen(false)}
                                    >
                                        <TranslatableText identifier="auth.myDecks" />
                                    </Link>
                                    <Link
                                        className={profileItemClass(base + '/custom-items')}
                                        href={base + '/custom-items'}
                                        aria-current={activeProfileHref === base + '/custom-items' ? 'page' : undefined}
                                        onClick={() => setOpen(false)}
                                    >
                                        <TranslatableText identifier="auth.myItems" />
                                    </Link>
                                    <Link
                                        className={profileItemClass(base + '/builds/favourites')}
                                        href={base + '/builds/favourites'}
                                        aria-current={
                                            activeProfileHref === base + '/builds/favourites' ? 'page' : undefined
                                        }
                                        onClick={() => setOpen(false)}
                                    >
                                        <TranslatableText identifier="auth.myFavourites" />
                                    </Link>
                                    <button
                                        type="button"
                                        className={`${styles.navMenuItem} ${styles.navMenuItemButton}`}
                                        onClick={logout}
                                    >
                                        <span className={styles.navMenuItemContent}>
                                            <svg
                                                viewBox="0 0 24 24"
                                                width="16"
                                                height="16"
                                                fill="currentColor"
                                                aria-hidden="true"
                                            >
                                                <path d="M10.09 15.59 11.5 17l5-5-5-5-1.41 1.41L12.67 11H3v2h9.67l-2.58 2.59zM19 3H5a2 2 0 0 0-2 2v4h2V5h14v14H5v-4H3v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z" />
                                            </svg>
                                            {t('header.signOut')}
                                        </span>
                                    </button>
                                </div>
                            </>,
                            document.body
                        )}
                </div>
            )}
        </div>
    );
}

// Font options for the settings: choices + label + the CSS font stack each
// maps to. The font picker itself lives on the account page's Settings.
export const FONT_ORDER = ['ubuntu', 'dyslexia', 'minecraft', 'default', 'mono'];
export const FONT_LABELS = {
    ubuntu: 'Default',
    dyslexia: 'OpenDyslexic',
    minecraft: 'Minecraft',
    default: 'Legacy',
    mono: 'Monospace',
};
export const FONT_STACKS = {
    ubuntu: "'Ubuntu', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    dyslexia: "'OpenDyslexic', 'Comic Sans MS', sans-serif",
    minecraft: "'Minecraft', monospace",
    mono: "'Ubuntu Mono', 'Courier New', monospace",
    default:
        "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif",
};

// Marks a link active for its own page and any nested page below it (for
// example Items stays active on /items/changes).
function sameSection(pathname, href) {
    if (!pathname || !href) return false;
    if (pathname === href) return true;
    return pathname.startsWith(href.endsWith('/') ? href : href + '/');
}

// The longest matching link wins across the whole nav, so a nested page such
// as /items/changes highlights only API changes, and /database/custom-items
// highlights only Public Items rather than also matching its /database parent.
function activeHrefFor(links, pathname) {
    return links.reduce((best, link) => {
        if (link.comingSoon || !sameSection(pathname, link.href)) return best;
        return !best || link.href.length > best.length ? link.href : best;
    }, null);
}

// A single link inside a nav dropdown. Links that are not built yet render as
// disabled rows with a "Coming soon" tag instead of navigating anywhere.
function NavMenuItem({ link, active, onNavigate }) {
    if (link.comingSoon) {
        return (
            <span className={`${styles.navMenuItem} ${styles.navMenuItemDisabled}`} aria-disabled="true">
                <span>{link.label}</span>
                <span className={styles.comingSoon}>{link.comingSoonLabel}</span>
            </span>
        );
    }
    return (
        <Link
            href={link.href}
            className={`${styles.navMenuItem}${active ? ' ' + styles.navMenuItemActive : ''}`}
            title={link.title}
            aria-current={active ? 'page' : undefined}
            onClick={onNavigate}
        >
            <span>{link.label}</span>
            {link.tag ? <span className={styles.navTag}>{link.tag}</span> : null}
        </Link>
    );
}

// One dropdown trigger in the desktop nav. The panel is portaled so it can
// frost the page underneath it (see useMenuPortal).
function NavDropdown({ group, activeHref, open, onOpen, onToggle, onClose }) {
    const t = useTranslation();
    // Keep the panel mounted through its close transition, then unmount it.
    const [mounted, setMounted] = React.useState(false);
    const [visible, setVisible] = React.useState(false);
    const menuPortal = useMenuPortal(open || mounted, { align: 'center' });
    const active = Boolean(activeHref && group.links.some((link) => link.href === activeHref));
    const openTimer = React.useRef(null);
    const closeTimer = React.useRef(null);

    React.useEffect(() => {
        if (open) {
            setMounted(true);
            return undefined;
        }
        setVisible(false);
        const timer = window.setTimeout(() => setMounted(false), 180);
        return () => window.clearTimeout(timer);
    }, [open]);

    React.useEffect(() => {
        if (!open || !mounted) return undefined;
        const frame = window.requestAnimationFrame(() => setVisible(true));
        return () => window.cancelAnimationFrame(frame);
    }, [open, mounted]);

    React.useEffect(
        () => () => {
            if (openTimer.current) window.clearTimeout(openTimer.current);
            if (closeTimer.current) window.clearTimeout(closeTimer.current);
        },
        []
    );

    const cancelOpen = () => {
        if (openTimer.current) {
            window.clearTimeout(openTimer.current);
            openTimer.current = null;
        }
    };

    const cancelClose = () => {
        if (closeTimer.current) {
            window.clearTimeout(closeTimer.current);
            closeTimer.current = null;
        }
    };

    // Hover opens the panel after a short intent delay. Leaving the trigger
    // starts a close timer that the panel cancels when the pointer arrives, so
    // the gap between the button and the panel does not close the menu.
    const handlePointerEnter = (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelClose();
        if (open) return;
        cancelOpen();
        openTimer.current = window.setTimeout(() => {
            openTimer.current = null;
            onOpen();
        }, 50);
    };

    const handlePointerLeave = (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelOpen();
        cancelClose();
        closeTimer.current = window.setTimeout(() => {
            closeTimer.current = null;
            onClose();
        }, 140);
    };

    const handleKeepOpen = (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelOpen();
        cancelClose();
    };

    const handleClick = () => {
        cancelOpen();
        cancelClose();
        onToggle();
    };

    const menuLabel = t('header.openMenu').replace('{section}', group.label);

    return (
        <div
            ref={menuPortal.ref}
            className={`${styles.navDropdown} ${styles.navButton}${
                active ? ' ' + styles.navButtonActive : ''
            }${open ? ' ' + styles.navButtonOpen : ''}`}
            onPointerEnter={handlePointerEnter}
            onPointerLeave={handlePointerLeave}
        >
            {group.href ? (
                <Link
                    href={group.href}
                    className={styles.navButtonLabel}
                    onClick={onClose}
                    aria-current={active ? 'page' : undefined}
                >
                    {group.label}
                </Link>
            ) : (
                <button
                    type="button"
                    className={styles.navButtonLabel}
                    onClick={handleClick}
                    aria-haspopup="true"
                    aria-expanded={open}
                >
                    {group.label}
                </button>
            )}
            <button
                type="button"
                className={styles.navButtonChevron}
                onClick={handleClick}
                aria-haspopup="true"
                aria-expanded={open}
                aria-label={menuLabel}
                title={menuLabel}
            >
                <svg
                    className={`${styles.navChevron}${open ? ' ' + styles.navChevronOpen : ''}`}
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                >
                    <path d="M6 9l6 6 6-6" />
                </svg>
            </button>
            {(open || mounted) &&
                typeof document !== 'undefined' &&
                createPortal(
                    <>
                        <div className={styles.navBackdrop} onClick={onClose} />
                        <div
                            ref={menuPortal.panelRef}
                            className={`${styles.menuPanel} ${styles.menuOpen} ${styles.navMenu}${
                                visible ? ' ' + styles.navMenuVisible : ''
                            }${menuPortal.scroll ? ' ' + styles.menuScroll : ''}`}
                            style={menuPortal.style}
                            onPointerEnter={handleKeepOpen}
                            onPointerLeave={handlePointerLeave}
                        >
                            {group.links.map((link) => (
                                <NavMenuItem
                                    key={link.href || link.label}
                                    link={link}
                                    active={link.href === activeHref}
                                    onNavigate={onClose}
                                />
                            ))}
                        </div>
                    </>,
                    document.body
                )}
        </div>
    );
}

// The STS nav, rendered in the center of the shared SiteNav top bar. The main
// sections are dropdowns so the bar stays compact and does not need a scrolling
// rail. On small screens the same groups collapse into a hamburger menu.
export function HeaderNav() {
    const t = useTranslation();
    const base = getStsBase();
    const pathname = usePathname();
    const [open, setOpen] = React.useState(false);
    const [openGroup, setOpenGroup] = React.useState(null);
    const menuPortal = useMenuPortal(open, { fullWidthOnMobile: true });

    // Close any open panel when the route changes (including browser back).
    React.useEffect(() => {
        setOpenGroup(null);
        setOpen(false);
    }, [pathname]);

    const groups = [
        {
            key: 'items',
            label: t('header.navItems'),
            href: base + '/items',
            links: [
                { href: base + '/items', label: t('header.itemBrowser') },
                { href: base + '/database/custom-items', label: t('header.publicItems') },
                {
                    href: base + '/items/changes',
                    label: t('header.apiChangesFull'),
                    tag: t('header.new'),
                },
            ],
        },
        {
            key: 'builds',
            label: t('header.navBuilds'),
            href: base + '/builder',
            links: [
                { href: base + '/builder', label: t('header.builder') },
                { href: base + '/database', label: t('header.publicBuilds') },
                { href: base + '/compare', label: t('header.compareBuilds') },
            ],
        },
        {
            key: 'community',
            label: t('header.navCommunity'),
            href: base + '/leaderboards',
            links: [
                {
                    href: base + '/leaderboards',
                    label: t('header.leaderboards'),
                    tag: t('header.new'),
                },
                { href: base + '/polls', label: t('header.polls') },
            ],
        },
        {
            key: 'runestones',
            label: t('header.navRunestones'),
            href: base + '/runestones',
            links: [
                { href: base + '/runestones', label: t('header.cards'), tag: t('header.new') },
                { href: base + '/runestones/builder', label: t('header.deckBuilder'), tag: t('header.new') },
            ],
        },
    ];

    const close = () => setOpen(false);
    const toggleGroup = (key) => setOpenGroup((current) => (current === key ? null : key));
    const activeHref = activeHrefFor(
        groups.flatMap((group) => group.links),
        pathname
    );

    return (
        <>
            <nav className={styles.navGroups} aria-label={t('header.primaryNav')}>
                {groups.map((group) => (
                    <NavDropdown
                        key={group.key}
                        group={group}
                        activeHref={activeHref}
                        open={openGroup === group.key}
                        onOpen={() => setOpenGroup(group.key)}
                        onToggle={() => toggleGroup(group.key)}
                        onClose={() => setOpenGroup((current) => (current === group.key ? null : current))}
                    />
                ))}
            </nav>
            <div className={styles.mobileNav}>
                <button
                    ref={menuPortal.ref}
                    type="button"
                    className={styles.menuBtn}
                    onClick={() => setOpen((o) => !o)}
                    aria-label={t('header.navigation')}
                    aria-expanded={open}
                >
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                        <path d="M3 6h18v2H3V6zm0 5h18v2H3v-2zm0 5h18v2H3v-2z" />
                    </svg>
                </button>
                {open &&
                    typeof document !== 'undefined' &&
                    createPortal(
                        <>
                            <div className={styles.menuBackdrop} onClick={close} />
                            <div
                                className={`${styles.menuPanel} ${styles.menuOpen} ${styles.mobileNavPanel}`}
                                style={menuPortal.style}
                            >
                                {groups.map((group) => (
                                    <div className={styles.mobileNavGroup} key={group.key}>
                                        <p className={styles.mobileNavHeading}>{group.label}</p>
                                        {group.links.map((link) => (
                                            <NavMenuItem
                                                key={link.href || link.label}
                                                link={link}
                                                active={link.href === activeHref}
                                                onNavigate={close}
                                            />
                                        ))}
                                    </div>
                                ))}
                            </div>
                        </>,
                        document.body
                    )}
            </div>
        </>
    );
}

// Classic matrix code rain: a canvas streaming katakana/digits down the
// page. Runs only while the matrix backdrop is selected (mounted as a
// portal by Header), tearing the animation down on unmount.
function MatrixRain() {
    const canvasRef = React.useRef(null);

    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return undefined;
        const ctx = canvas.getContext('2d');
        const chars =
            'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン0123456789';
        const fontSize = 16;
        let width = 0;
        let height = 0;
        let columns = 0;
        let drops = [];

        const resize = () => {
            width = canvas.width = Math.max(1, window.innerWidth);
            height = canvas.height = Math.max(1, window.innerHeight);
            columns = Math.ceil(width / fontSize);
            drops = Array.from({ length: columns }, () => Math.floor((Math.random() * -height) / fontSize));
        };
        resize();
        window.addEventListener('resize', resize);

        const colors = ['#00ff41', '#2bff67', '#0bbd3a', '#baffc9', '#7dffa0'];
        let frame = 0;
        let raf = 0;
        const tick = () => {
            // Fade previous frame toward black; the canvas keeps its own
            // dark base so text stays readable over any theme.
            ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
            ctx.fillRect(0, 0, width, height);
            ctx.font = fontSize + 'px monospace';
            for (let i = 0; i < drops.length; i++) {
                const char = chars[Math.floor(Math.random() * chars.length)];
                const head = drops[i] * fontSize;
                ctx.fillStyle = frame % 3 === 0 ? '#ccffd0' : colors[i % colors.length];
                ctx.fillText(char, i * fontSize, head);
                // Randomly reset a column once it falls off the bottom.
                if (head > height && Math.random() > 0.975) drops[i] = 0;
                drops[i]++;
            }
            frame++;
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener('resize', resize);
        };
    }, []);

    return (
        <div className="glass-matrix" aria-hidden="true">
            <canvas ref={canvasRef} />
        </div>
    );
}

// The STS app settings, rendered on the right side of the shared SiteNav bar.
export default function Header() {
    const [theme, setTheme] = React.useState('dark');
    const [glassScheme, setGlassScheme] = React.useState('enby');
    const [glassCustom, setGlassCustom] = React.useState([...DEFAULT_GLASS_CUSTOM_COLORS]);
    const [lookReady, setLookReady] = React.useState(false);
    const [glassFlag, setGlassFlag] = React.useState(false);
    const [glassBlur, setGlassBlur] = React.useState(0);
    const [glassCustomImage, setGlassCustomImage] = React.useState(null);
    const [glassAccent, setGlassAccent] = React.useState('');
    const { lowRes, toggle: toggleLowRes } = useLowResource();
    const session = useSessionState();
    const t = useTranslation();
    const pathname = usePathname();
    const activeSettingsHref = activeHrefFor(
        [{ href: '/account/profile' }, { href: '/account' }, { href: '/moderation' }, { href: '/settings' }],
        pathname
    );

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

    // Sync all look settings from storage/attributes. Theme choice itself
    // happens on the account page; the header only consumes the state to
    // render the glass backdrop and keep the <html> attributes applied
    // (data-round drives the rounded-corners styling site-wide).
    React.useEffect(() => {
        const applyState = () => {
            const state = readThemeState();
            const root = document.documentElement;
            root.dataset.theme = state.theme;
            if (state.round) root.dataset.round = 'true';
            else delete root.dataset.round;
            root.style.setProperty('--round-radius', parseRoundRadius(state.roundRadius) + 'px');
            setTheme(state.theme);
            setGlassScheme(state.glassScheme);
            root.dataset.glassScheme = state.glassScheme;
            setGlassCustom(sanitizeCustomColors(state.glassCustom));
            if (state.glassAnim) root.dataset.glassAnim = 'true';
            else delete root.dataset.glassAnim;
            setGlassFlag(state.glassFlag);
            if (state.glassFlag) root.dataset.glassFlag = 'true';
            else delete root.dataset.glassFlag;
            const blur = parseGlassBlur(state.glassBlur);
            setGlassBlur(blur);
            root.dataset.glassBlur = String(blur);
            root.style.setProperty('--glass-frost-blur', blur + 'px');
            setGlassCustomImage(state.glassCustomImage);
            const accent = parseGlassAccent(state.glassAccent);
            setGlassAccent(accent);
            if (accent) root.dataset.glassAccent = accent;
            else delete root.dataset.glassAccent;
            applyAccessibility(root, {
                highContrast: Boolean(state.highContrast),
                colorblind: state.colorblind || '',
                reduceMotion: Boolean(state.reduceMotion),
            });
            setLookReady(true);
        };
        applyState();
        // The font lives on the account page now, but it must still be
        // applied on load for the CSS rules to kick in site-wide.
        const storedFont = (() => {
            try {
                return localStorage.getItem('font');
            } catch (e) {
                return null;
            }
        })();
        if (FONT_ORDER.includes(storedFont)) {
            document.documentElement.dataset.font = storedFont;
        }
        // Look changes made elsewhere (the account page) re-sync this state.
        window.addEventListener('sts-theme-change', applyState);
        return () => window.removeEventListener('sts-theme-change', applyState);
    }, []);

    // While Glass is active (either dark or white), randomize the flag
    // gradient's angle per page load. The boot script already set a random
    // angle before first paint; keep it on hydration, then re-randomize when
    // the theme changes later. Blob positions come from the same boot vars.
    const initialAngleRef = React.useRef(true);
    React.useEffect(() => {
        if (!lookReady) return;
        if (!isGlassTheme(theme)) {
            initialAngleRef.current = false;
            return;
        }
        const root = document.documentElement;
        if (initialAngleRef.current && root.style.getPropertyValue('--glass-angle')) {
            initialAngleRef.current = false;
            return;
        }
        initialAngleRef.current = false;
        root.style.setProperty('--glass-angle', Math.round(115 + Math.random() * 40) + 'deg');
    }, [lookReady, theme]);

    // Theme accent: the app's --accent (hover states, selected chips, links,
    // highlight borders) follows the selected colour/pride backdrop scheme.
    // A custom accent colour overrides it on every theme; otherwise reset to
    // the theme's own accent whenever Glass isn't active.
    React.useEffect(() => {
        if (!lookReady) return;
        const root = document.documentElement;
        const accent =
            glassAccent ||
            (isGlassTheme(theme) ? getGlassAccent(glassScheme, glassCustom, theme === 'glass-light') : null);
        if (accent) root.style.setProperty('--accent', accent);
        else root.style.removeProperty('--accent');
    }, [lookReady, theme, glassScheme, glassCustom.join(','), glassAccent]);

    // Flag-mode body gradients come from CSS for the original schemes, but
    // newer schemes (and the custom blend) have no CSS rule - paint those
    // directly and clear the inline style otherwise so CSS applies. The
    // full-screen effect backdrops (matrix/wawa) ignore flag mode entirely.
    React.useEffect(() => {
        if (!lookReady) return;
        const body = document.body;
        if (isGlassTheme(theme) && glassFlag && !GLASS_EXTRA_SCHEMES.includes(glassScheme)) {
            if (glassScheme === CUSTOM_SCHEME) {
                const alpha = theme === 'glass' ? 0.6 : 0.72;
                const colors = sanitizeCustomColors(glassCustom);
                const stops =
                    colors.length === 1
                        ? `${hexToRgba(colors[0], alpha)} 0%, ${hexToRgba(colors[0], alpha)} 100%`
                        : colors.map((c, i) => `${hexToRgba(c, alpha)} ${(i / (colors.length - 1)) * 100}%`).join(', ');
                body.style.backgroundImage = `linear-gradient(var(--glass-angle, 135deg), ${stops})`;
            } else if (!GLASS_FLAG_CSS_SCHEMES.includes(glassScheme)) {
                const light = theme === 'glass-light';
                const colors = light ? GLASS_COLORS_LIGHT[glassScheme] : GLASS_COLORS[glassScheme];
                const stops = colors.map((c, i) => `${c} ${(i / (colors.length - 1)) * 100}%`).join(', ');
                body.style.backgroundImage = `linear-gradient(var(--glass-angle, 135deg), ${stops})`;
            } else {
                body.style.backgroundImage = '';
            }
        } else {
            body.style.backgroundImage = '';
        }
        // The pre-paint boot style can step aside now that the inline style
        // (or the CSS flag rule) is authoritative.
        const bootStyle = document.getElementById('sts-look-boot-style');
        if (bootStyle) bootStyle.remove();
    }, [lookReady, theme, glassFlag, glassScheme, glassCustom.join(',')]);

    // Keep the server-rendered blob colours in sync with the active scheme.
    React.useEffect(() => {
        if (!lookReady) return;
        applyGlassBackdropVars(document.documentElement, {
            theme,
            glassScheme,
            glassCustom,
            glassFlag,
        });
    }, [lookReady, theme, glassScheme, glassCustom.join(','), glassFlag]);

    const [menuOpen, setMenuOpen] = React.useState(false);
    const closeMenu = () => setMenuOpen(false);
    const gearMenuTransition = useMenuTransition(menuOpen);
    const gearMenuPortal = useMenuPortal(menuOpen || gearMenuTransition.mounted, { align: 'center' });
    const gearHoverOpen = React.useRef(null);
    const gearHoverClose = React.useRef(null);

    React.useEffect(
        () => () => {
            if (gearHoverOpen.current) window.clearTimeout(gearHoverOpen.current);
            if (gearHoverClose.current) window.clearTimeout(gearHoverClose.current);
        },
        []
    );

    const cancelGearOpen = () => {
        if (gearHoverOpen.current) {
            window.clearTimeout(gearHoverOpen.current);
            gearHoverOpen.current = null;
        }
    };

    const cancelGearClose = () => {
        if (gearHoverClose.current) {
            window.clearTimeout(gearHoverClose.current);
            gearHoverClose.current = null;
        }
    };

    const handleGearPointerEnter = (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelGearClose();
        if (menuOpen) return;
        cancelGearOpen();
        gearHoverOpen.current = window.setTimeout(() => {
            gearHoverOpen.current = null;
            setMenuOpen(true);
        }, 50);
    };

    const handleGearPointerLeave = (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelGearOpen();
        cancelGearClose();
        gearHoverClose.current = window.setTimeout(() => {
            gearHoverClose.current = null;
            setMenuOpen(false);
        }, 140);
    };

    const handleGearKeepOpen = (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelGearOpen();
        cancelGearClose();
    };

    const handleGearToggle = () => {
        cancelGearOpen();
        cancelGearClose();
        setMenuOpen((value) => !value);
    };

    return (
        <>
            {isGlassTheme(theme) &&
                glassScheme === 'matrix' &&
                typeof document !== 'undefined' &&
                createPortal(<MatrixRain />, document.body)}
            {isGlassTheme(theme) &&
                glassScheme === 'wawa' &&
                typeof document !== 'undefined' &&
                createPortal(<div className="glass-wawa" aria-hidden="true" />, document.body)}
            {isGlassTheme(theme) &&
                glassScheme === 'customimg' &&
                glassCustomImage &&
                typeof document !== 'undefined' &&
                createPortal(
                    <div
                        className="glass-photo"
                        aria-hidden="true"
                        style={{ backgroundImage: `url(${glassCustomImage})` }}
                    />,
                    document.body
                )}
            {isGlassTheme(theme) &&
                glassFlag &&
                !GLASS_EXTRA_SCHEMES.includes(glassScheme) &&
                typeof document !== 'undefined' &&
                createPortal(<div className="glass-frost" aria-hidden="true" />, document.body)}
            <div className={styles.controls}>
                <AccountChip session={session} />
                <button
                    ref={gearMenuPortal.ref}
                    type="button"
                    className={styles.menuBtn}
                    onClick={handleGearToggle}
                    onPointerEnter={handleGearPointerEnter}
                    onPointerLeave={handleGearPointerLeave}
                    aria-label={t('header.settings')}
                    aria-expanded={menuOpen}
                >
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                        <path d="M19.14 12.94a7.07 7.07 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.2 7.2 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.58.24-1.12.56-1.62.94l-2.39-.96a.5.5 0 0 0-.61.22L2.65 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.4.31.61.22l2.39-.96c.5.38 1.04.7 1.62.94l.36 2.54c.04.24.25.42.5.42h3.84c.25 0 .46-.18.5-.42l.36-2.54c.58-.24 1.12-.56 1.62-.94l2.39.96c.21.09.48 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8a3.5 3.5 0 0 1 0 7.5z" />
                    </svg>
                    <svg
                        className={`${styles.navChevron}${menuOpen ? ` ${styles.navChevronOpen}` : ''}`}
                        viewBox="0 0 24 24"
                        width="13"
                        height="13"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                    >
                        <path d="M6 9l6 6 6-6" />
                    </svg>
                </button>
                {(menuOpen || gearMenuTransition.mounted) &&
                    typeof document !== 'undefined' &&
                    createPortal(
                        <>
                            <div className={styles.navBackdrop} onClick={closeMenu} />
                            <div
                                ref={gearMenuPortal.panelRef}
                                data-quick-settings=""
                                className={`${styles.menuPanel} ${styles.menuOpen} ${styles.navMenu}${
                                    gearMenuTransition.visible ? ` ${styles.navMenuVisible}` : ''
                                }${gearMenuPortal.scroll ? ` ${styles.menuScroll}` : ''}`}
                                style={gearMenuPortal.style}
                                onPointerEnter={handleGearKeepOpen}
                                onPointerLeave={handleGearPointerLeave}
                            >
                                {session.user && (
                                    <div className={styles.navSection}>
                                        <p className={styles.navSectionHeading}>{t('header.quickSettings.account')}</p>
                                        <Link
                                            className={`${styles.navMenuItem}${
                                                activeSettingsHref === '/account' ? ` ${styles.navMenuItemActive}` : ''
                                            }`}
                                            href="/account"
                                            aria-current={activeSettingsHref === '/account' ? 'page' : undefined}
                                            onClick={closeMenu}
                                        >
                                            {t('auth.myAccount')}
                                        </Link>
                                        <Link
                                            className={`${styles.navMenuItem}${
                                                activeSettingsHref === '/account/profile'
                                                    ? ` ${styles.navMenuItemActive}`
                                                    : ''
                                            }`}
                                            href="/account/profile"
                                            aria-current={
                                                activeSettingsHref === '/account/profile' ? 'page' : undefined
                                            }
                                            onClick={closeMenu}
                                        >
                                            {t('profile.tab')}
                                        </Link>
                                        <label className={`${styles.toggle} ${styles.loreToggle}`}>
                                            <input
                                                type="checkbox"
                                                checked={session.anonymous}
                                                onChange={toggleAnonymize}
                                                aria-label={t('auth.anonymizeMe')}
                                            />
                                            <span className={itemsStyles.enchantTooltip} style={tooltipStyle}>
                                                <TranslatableText identifier="auth.anonymizeMe" />
                                                <span className={itemsStyles.enchantTooltipText}>
                                                    {t('header.anonymizeTooltip')}
                                                </span>
                                            </span>
                                        </label>
                                    </div>
                                )}
                                <div className={styles.navSection}>
                                    <p className={styles.navSectionHeading}>{t('header.quickSettings.display')}</p>
                                    <label className={`${styles.toggle} ${styles.loreToggle}`}>
                                        <input
                                            type="checkbox"
                                            checked={lowRes}
                                            onChange={toggleLowRes}
                                            aria-label={t('header.hideTextures')}
                                        />
                                        <span className={itemsStyles.enchantTooltip} style={tooltipStyle}>
                                            {t('header.hideTextures')}
                                            <span className={itemsStyles.enchantTooltipText}>
                                                {t('header.hideTexturesTooltip')}
                                            </span>
                                        </span>
                                    </label>
                                    <AnimationsToggle className={styles.loreToggle} />
                                    <LoreToggle className={styles.loreToggle} />
                                    <ObtainmentToggle className={styles.loreToggle} />
                                    <HideUnobtainableToggle className={styles.loreToggle} />
                                    <HideNonGearToggle className={styles.loreToggle} />
                                    <HideQuestItemsToggle className={styles.loreToggle} />
                                    <HideSkinsToggle className={styles.loreToggle} />
                                    <MaxMasterworkToggle className={styles.loreToggle} />
                                    <ItemHistoryToggle className={styles.loreToggle} />
                                    <LocationIdsToggle className={`${searchStyles.toggleLabel} ${styles.loreToggle}`} />
                                    <CharmTradersToggle
                                        className={`${searchStyles.toggleLabel} ${styles.loreToggle}`}
                                    />
                                </div>
                                <div className={styles.navSection}>
                                    <p className={styles.navSectionHeading}>{t('header.quickSettings.features')}</p>
                                    <FavouritesToggle className={styles.loreToggle} />
                                    <CardItemsFirstToggle
                                        className={`${searchStyles.toggleLabel} ${styles.loreToggle}`}
                                    />
                                </div>
                                <div className={`${styles.navSection} ${styles.navSectionLinks}`}>
                                    <p className={styles.navSectionHeading}>{t('header.quickSettings.site')}</p>
                                    {session.user && session.user.isModerator && (
                                        <Link
                                            className={`${styles.navMenuItem}${
                                                activeSettingsHref === '/moderation'
                                                    ? ` ${styles.navMenuItemActive}`
                                                    : ''
                                            }`}
                                            href="/moderation"
                                            aria-current={activeSettingsHref === '/moderation' ? 'page' : undefined}
                                            onClick={closeMenu}
                                        >
                                            {t('moderation.title')}
                                        </Link>
                                    )}
                                    <Link
                                        className={`${styles.navMenuItem}${
                                            activeSettingsHref === '/settings' ? ` ${styles.navMenuItemActive}` : ''
                                        }`}
                                        href="/settings"
                                        aria-current={activeSettingsHref === '/settings' ? 'page' : undefined}
                                        onClick={closeMenu}
                                    >
                                        {t('header.siteSettings')}
                                    </Link>
                                </div>
                            </div>
                        </>,
                        document.body
                    )}
            </div>
        </>
    );
}
