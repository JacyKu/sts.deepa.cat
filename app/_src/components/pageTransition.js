'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import styles from '../styles/PageTransition.module.css';

const TRANSITION_MS = 500;
const CONTENT_MS = 440;
const EASE = 'cubic-bezier(0.4, 0, 0.2, 1)';
const HEADER_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const PENDING_TAB_TTL_MS = 5000;

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

function motionDisabled() {
    if (typeof window === 'undefined') return false;
    const root = document.documentElement;
    return (
        root.dataset.motion === 'off' ||
        root.classList.contains('low-res') ||
        root.dataset.performance === 'low' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
}

function hasTablist(el) {
    return Boolean(el && el.matches && (el.matches('[role="tablist"]') || el.querySelector('[role="tablist"]')));
}

// Find the page header/tab-switcher group and the page content below it.
// Pages vary in nesting (some wrap the title and tabs in a detail card or a
// sub-nav div), so walk up from the tablist until there are content siblings.
function splitTabPage(panel) {
    const root = panel.querySelector('main') || panel;
    const tablist = root.querySelector('[role="tablist"]');
    if (!tablist) {
        // Loading skeletons for tabbed pages render the page title while the
        // real page (and its tablist) streams in. Keep the title separate so
        // it doesn't slide sideways with the placeholder content.
        const title = root.querySelector('h1');
        if (title && title.parentElement && root.contains(title.parentElement)) {
            const container = title.parentElement;
            const siblings = Array.from(container.children);
            const titleIndex = siblings.indexOf(title);
            if (titleIndex !== -1) {
                let headerEnd = titleIndex;
                const next = siblings[headerEnd + 1];
                if (next && /tab/i.test(typeof next.className === 'string' ? next.className : '')) {
                    headerEnd += 1;
                }
                return {
                    header: siblings.slice(0, headerEnd + 1),
                    content: siblings.slice(headerEnd + 1),
                };
            }
        }
        return { header: [], content: Array.from(root.children) };
    }

    let container = tablist.parentElement;
    let branch = tablist;
    while (branch.parentElement && branch.parentElement !== container) {
        branch = branch.parentElement;
    }
    let header = [];
    let content = [];

    for (let depth = 0; depth < 8 && container; depth += 1) {
        const children = Array.from(container.children);
        const branchIndex = children.indexOf(branch);
        if (branchIndex === -1) break;

        let headerEnd = branchIndex;
        while (headerEnd + 1 < children.length && hasTablist(children[headerEnd + 1])) {
            headerEnd += 1;
        }
        const candidateContent = children.slice(headerEnd + 1);
        header = children.slice(0, headerEnd + 1);
        content = candidateContent;

        if (candidateContent.length > 0 || container === root) break;
        if (!container.parentElement) break;
        branch = container;
        container = container.parentElement;
    }

    return { header, content };
}

function collectHeaderParts(headerNodes) {
    const textNodes = [];
    const tabButtons = [];

    function walk(node) {
        if (!node || node.nodeType !== 1) return;
        if (node.matches('[role="tablist"]')) {
            tabButtons.push(...node.querySelectorAll('[role="tab"]'));
            return;
        }
        if (node.matches('[role="tab"]')) {
            tabButtons.push(node);
            return;
        }
        const nestedTablist = node.querySelector('[role="tablist"]');
        if (nestedTablist) {
            for (const child of node.children) walk(child);
            return;
        }
        textNodes.push(node);
    }

    for (const node of headerNodes) walk(node);
    return { textNodes, tabButtons };
}

function measureSlideDistance(panels) {
    const viewport = window.innerWidth || document.documentElement.clientWidth || 320;
    let distance = viewport;
    for (const panel of panels) {
        const { content } = splitTabPage(panel);
        for (const el of content) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) continue;
            distance = Math.max(distance, rect.right + 24, viewport - rect.left + 24, rect.width + 24);
        }
    }
    return distance;
}

function animateTabTransition(outgoingPanel, incomingPanel, direction) {
    const animations = [];
    const distance = measureSlideDistance([outgoingPanel, incomingPanel]);
    const outgoingContentX = direction === 'back' ? distance : -distance;
    const incomingContentX = direction === 'back' ? -distance : distance;
    const easeOut = 'cubic-bezier(0.4, 0, 1, 1)';
    const animatedIncoming = new WeakSet();
    let progressSource = null;

    function add(el, keyframes, options) {
        if (!el || typeof el.animate !== 'function') return null;
        try {
            const animation = el.animate(keyframes, options);
            animations.push(animation);
            return animation;
        } catch (e) {
            // Web Animations unavailable; the page still updates normally.
            return null;
        }
    }

    function animatePanel(panel, isOutgoing) {
        const { header, content } = splitTabPage(panel);
        const { textNodes, tabButtons } = collectHeaderParts(header);

        for (const el of content) {
            const animation = add(
                el,
                isOutgoing
                    ? [
                          { transform: 'translate3d(0, 0, 0)' },
                          { transform: `translate3d(${outgoingContentX}px, 0, 0)` },
                      ]
                    : [
                          { transform: `translate3d(${incomingContentX}px, 0, 0)` },
                          { transform: 'translate3d(0, 0, 0)' },
                      ],
                { duration: CONTENT_MS, easing: EASE, fill: 'both' }
            );
            if (!isOutgoing) {
                animatedIncoming.add(el);
                if (!progressSource && animation) progressSource = animation;
            }
        }

        for (const el of textNodes) {
            add(
                el,
                isOutgoing
                    ? [
                          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
                          { opacity: 0, transform: 'translate3d(0, -8px, 0)' },
                      ]
                    : [
                          { opacity: 0, transform: 'translate3d(0, 8px, 0)' },
                          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
                      ],
                {
                    duration: isOutgoing ? 150 : 270,
                    delay: isOutgoing ? 0 : 70,
                    easing: isOutgoing ? easeOut : HEADER_EASE,
                    fill: 'both',
                }
            );
        }

        tabButtons.forEach((el, index) => {
            add(
                el,
                isOutgoing
                    ? [
                          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
                          { opacity: 0, transform: 'translate3d(0, -4px, 0)' },
                      ]
                    : [
                          { opacity: 0, transform: 'translate3d(0, 6px, 0)' },
                          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
                      ],
                {
                    duration: isOutgoing ? 130 : 250,
                    delay: isOutgoing ? 0 : 50 + index * 25,
                    easing: isOutgoing ? easeOut : HEADER_EASE,
                    fill: 'both',
                }
            );
        });
    }

    animatePanel(outgoingPanel, true);
    animatePanel(incomingPanel, false);

    const startTime = performance.now();
    function animateLateIncoming() {
        const elapsed = performance.now() - startTime;
        if (elapsed >= TRANSITION_MS) return;
        let progress = Math.min(1, Math.max(0, elapsed / CONTENT_MS));
        if (progressSource && progressSource.effect) {
            const timing = progressSource.effect.getComputedTiming();
            if (timing && typeof timing.progress === 'number') progress = timing.progress;
        }
        const remaining = Math.max(0, 1 - progress);
        if (remaining < 0.015) return;
        const remainingMs = Math.max(120, Math.round(CONTENT_MS - elapsed));
        const fromX = incomingContentX * remaining;
        const { content } = splitTabPage(incomingPanel);
        for (const el of content) {
            if (animatedIncoming.has(el)) continue;
            animatedIncoming.add(el);
            add(
                el,
                [
                    { transform: `translate3d(${fromX}px, 0, 0)` },
                    { transform: 'translate3d(0, 0, 0)' },
                ],
                { duration: remainingMs, easing: EASE, fill: 'both' }
            );
        }
    }

    let observer = null;
    if (typeof MutationObserver !== 'undefined') {
        observer = new MutationObserver(animateLateIncoming);
        observer.observe(incomingPanel, { childList: true, subtree: true });
    }

    return {
        cleanup() {
            if (observer) observer.disconnect();
            for (const animation of animations) {
                try {
                    animation.cancel();
                } catch (e) {
                    // ignore
                }
            }
        },
    };
}

export default function PageTransition({ children }) {
    const pathname = usePathname();
    const pendingTabRef = React.useRef(null);
    const pathRef = React.useRef(pathname);
    pathRef.current = pathname;
    const childrenRef = React.useRef(children);
    childrenRef.current = children;
    const containerRef = React.useRef(null);
    const outgoingPanelRef = React.useRef(null);
    const currentPanelRef = React.useRef(null);
    const [panelId, setPanelId] = React.useState(0);
    const panelIdRef = React.useRef(0);
    const [transition, setTransition] = React.useState(null);
    const [holdSkip, setHoldSkip] = React.useState(false);
    const slideActiveRef = React.useRef(false);

    // Remember which tab was clicked so only tab-switcher navigations slide.
    React.useEffect(() => {
        function onClick(event) {
            if (
                motionDisabled() ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
            ) {
                return;
            }
            const target = event.target;
            const tab = target && target.closest ? target.closest('a[role="tab"][href]') : null;
            if (!tab) return;
            const tablist = tab.closest('[role="tablist"]');
            if (!tablist) return;
            let url;
            try {
                url = new URL(tab.href, window.location.href);
            } catch (e) {
                return;
            }
            if (url.origin !== window.location.origin) return;
            if (url.pathname === pathRef.current) return;

            const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
            const clickedIndex = tabs.indexOf(tab);
            const activeIndex = tabs.findIndex((item) => item.getAttribute('aria-selected') === 'true');
            const direction =
                activeIndex >= 0 && clickedIndex >= 0 && clickedIndex < activeIndex ? 'back' : 'forward';
            pendingTabRef.current = {
                fromPath: pathRef.current,
                toPath: url.pathname,
                direction,
                at: Date.now(),
                children: childrenRef.current,
                html: currentPanelRef.current ? currentPanelRef.current.innerHTML : '',
            };
        }
        document.addEventListener('click', onClick, true);
        return () => document.removeEventListener('click', onClick, true);
    }, []);

    // Wait until Next has actually rendered the target page in the panel before
    // starting the slide. Pathname updates can arrive before the new children
    // on slower navigations; sliding early would show the old page behind the
    // outgoing snapshot.
    useIsomorphicLayoutEffect(() => {
        const pending = pendingTabRef.current;
        if (!pending) return;
        if (pathname !== pending.fromPath && pathname !== pending.toPath) {
            pendingTabRef.current = null;
            return;
        }
        if (pathname !== pending.toPath) return;
        if (Date.now() - pending.at > PENDING_TAB_TTL_MS) {
            pendingTabRef.current = null;
            return;
        }
        const panel = currentPanelRef.current;
        if (!panel) {
            pendingTabRef.current = null;
            return;
        }
        const contentChanged =
            childrenRef.current !== pending.children || panel.innerHTML !== pending.html;
        if (!contentChanged) return;

        pendingTabRef.current = null;
        if (motionDisabled()) return;

        const oldId = panelIdRef.current;
        const newId = oldId + 1;
        panelIdRef.current = newId;
        setHoldSkip(false);
        setPanelId(newId);
        setTransition({ id: oldId, direction: pending.direction, html: pending.html });
    }, [pathname, children]);

    React.useEffect(() => {
        if (!transition) return undefined;
        const transitionId = transition.id;
        const timer = window.setTimeout(() => {
            setTransition((prev) => (prev && prev.id === transitionId ? null : prev));
            setHoldSkip(true);
        }, TRANSITION_MS);
        return () => window.clearTimeout(timer);
    }, [transition]);

    React.useEffect(() => {
        if (!holdSkip) return undefined;
        const timer = window.setTimeout(() => {
            setHoldSkip(false);
        }, 0);
        return () => window.clearTimeout(timer);
    }, [holdSkip]);

    React.useEffect(() => {
        const active = Boolean(transition || holdSkip);
        if (active) {
            slideActiveRef.current = true;
            return;
        }
        if (slideActiveRef.current) {
            slideActiveRef.current = false;
            window.dispatchEvent(new Event('sts-page-slide-settled'));
        }
    }, [transition, holdSkip]);

    useIsomorphicLayoutEffect(() => {
        if (!transition) return undefined;
        const outgoing = outgoingPanelRef.current;
        const incoming = currentPanelRef.current;
        if (!outgoing || !incoming || motionDisabled()) return undefined;
        const motion = animateTabTransition(outgoing, incoming, transition.direction);
        return () => motion.cleanup();
    }, [transition]);

    const outgoingHtml = transition ? transition.html : null;
    const outgoingId = transition ? transition.id : null;
    const skipPageMotion = Boolean(transition || holdSkip);

    return (
        <div ref={containerRef} className={styles.container}>
            {outgoingHtml !== null ? (
                <div
                    key={`panel-${outgoingId}`}
                    ref={outgoingPanelRef}
                    className={`${styles.panel} ${styles.outgoing}`}
                    data-page-slide-root=""
                    data-page-motion="skip"
                    aria-hidden="true"
                    inert={true}
                    dangerouslySetInnerHTML={{ __html: outgoingHtml }}
                />
            ) : null}
            <div
                key={`panel-${panelId}`}
                ref={currentPanelRef}
                className={styles.panel}
                data-page-slide-root=""
                data-page-motion={skipPageMotion ? 'skip' : undefined}
            >
                {children}
            </div>
        </div>
    );
}
