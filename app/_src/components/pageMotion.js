'use client';

import React from 'react';

// Lightweight global layout motion: FLIP existing elements when a DOM
// mutation displaces them and gently fade/scale in newly inserted elements.
// Everything is driven by the Web Animations API on compositor-friendly
// properties (translate/scale/opacity), so there are no per-frame React
// renders and no permanent will-change layers.

const MOVE_MS = 200;
const ENTER_MS = 170;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const MAX_ANIMATED = 48;
const MAX_TRACKED_ELEMENTS = 1400;
const TYPING_QUIET_MS = 150;
const SCROLL_QUIET_MS = 120;

// Text/inline/icon elements never need their own FLIP transform; their
// nearest layout box (card, row, section, list item) moves as a unit.
const SKIP_TAGS = new Set([
    'SPAN',
    'P',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'B',
    'STRONG',
    'EM',
    'I',
    'SMALL',
    'BR',
    'HR',
    'IMG',
    'PICTURE',
    'SOURCE',
    'VIDEO',
    'CANVAS',
    'SVG',
    'PATH',
    'CIRCLE',
    'ELLIPSE',
    'RECT',
    'LINE',
    'POLYLINE',
    'POLYGON',
    'G',
    'DEFS',
    'USE',
    'STYLE',
    'SCRIPT',
    'LINK',
    'META',
    'CODE',
    'PRE',
    'TD',
    'TH',
    'THEAD',
]);

function motionDisabled() {
    const root = document.documentElement;
    return (
        root.dataset.motion === 'off' ||
        root.classList.contains('low-res') ||
        root.dataset.performance === 'low' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
}

function intersectsViewport(rect, scrollX, scrollY, margin = 120) {
    const left = rect.x - scrollX;
    const top = rect.y - scrollY;
    return (
        left + rect.w > -margin &&
        left < window.innerWidth + margin &&
        top + rect.h > -margin &&
        top < window.innerHeight + margin
    );
}

function isSkippedElement(el) {
    if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return true;
    return SKIP_TAGS.has(el.tagName.toUpperCase());
}

function isMotionExcluded(el) {
    return Boolean(el.closest && el.closest('[data-page-motion="skip"]'));
}

function isSlideRoot(el) {
    return Boolean(el && el.hasAttribute && el.hasAttribute('data-page-slide-root'));
}

const SKELETON_SELECTOR = '[data-page-motion-skeleton]';

function isSkeletonElement(el) {
    if (!el || el.nodeType !== 1) return false;
    return Boolean(
        (el.matches && el.matches(SKELETON_SELECTOR)) || (el.querySelector && el.querySelector(SKELETON_SELECTOR))
    );
}

// Loading placeholders should appear instantly and never leave a fading ghost
// behind. Once the last skeleton is replaced by loaded content, that content
// is allowed to animate in normally (once).
function isSkeletonAddition(record) {
    const target = record.target;
    if (target && target.nodeType === 1 && target.closest && target.closest(SKELETON_SELECTOR)) {
        return true;
    }
    for (const node of record.addedNodes) {
        if (node.nodeType === 1 && isSkeletonElement(node)) return true;
    }
    return false;
}

function isMenuOverlayMutation(record) {
    const overlaySelector = '.sts-select__menu, [aria-live], [class*="a11yText"], .sr-only, [class*="srOnly"]';
    const target = record.target;
    if (target && target.nodeType === 1 && target.closest && target.closest(overlaySelector)) {
        return true;
    }
    for (const node of [...record.addedNodes, ...record.removedNodes]) {
        if (node.nodeType !== 1) continue;
        if (node.matches && node.matches(overlaySelector)) return true;
        if (node.closest && node.closest(overlaySelector)) return true;
    }
    return false;
}

function collectRects(root) {
    const map = new Map();
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const nodes = root.querySelectorAll('*');
    for (let i = 0; i < nodes.length; i += 1) {
        const el = nodes[i];
        if (isSkippedElement(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        map.set(el, {
            x: rect.left + scrollX,
            y: rect.top + scrollY,
            w: rect.width,
            h: rect.height,
        });
    }
    return map;
}

export default function PageMotion() {
    React.useEffect(() => {
        const root = document.querySelector('.site-main');
        if (!root || typeof Element === 'undefined' || typeof Element.prototype.animate !== 'function') {
            return undefined;
        }

        let lastRects = new Map();
        let pendingRecords = [];
        let resizeTimer = 0;
        let scrollTimer = 0;
        let initialFrame = 0;
        let disposed = false;
        let scrolling = false;
        let lastScrollAt = 0;
        let lastTypingAt = -Infinity;
        const runningAnimations = new Set();
        const ghostElements = new Set();

        function cancelRunning() {
            for (const animation of runningAnimations) {
                animation.cancel();
            }
            runningAnimations.clear();
        }

        function track(animation) {
            runningAnimations.add(animation);
            const remove = () => runningAnimations.delete(animation);
            animation.addEventListener('finish', remove, { once: true });
            animation.addEventListener('cancel', remove, { once: true });
        }

        function captureBaseline() {
            if (root.getElementsByTagName('*').length > MAX_TRACKED_ELEMENTS) {
                lastRects = new Map();
                return;
            }
            lastRects = collectRects(root);
        }

        function animateMoves(moved) {
            let count = 0;
            for (const [el, delta] of moved) {
                if (count >= MAX_ANIMATED) break;
                if (isMotionExcluded(el) || isSlideRoot(el)) continue;
                // Skip descendants of another moved element so nested cards
                // and their children don't receive compounding transforms.
                let parent = el.parentElement;
                let covered = false;
                while (parent && parent !== root.parentElement) {
                    if (moved.has(parent)) {
                        covered = true;
                        break;
                    }
                    parent = parent.parentElement;
                }
                if (covered) continue;
                const animation = el.animate([{ translate: `${delta.dx}px ${delta.dy}px` }, { translate: '0px 0px' }], {
                    duration: MOVE_MS,
                    easing: EASE,
                });
                track(animation);
                count += 1;
            }
        }

        function animateEnterElement(el, current) {
            if (!current) return;
            if (current.w < 24 || current.h < 16) return;
            if (!intersectsViewport(current, window.scrollX, window.scrollY, 40)) return;
            const style = window.getComputedStyle(el);
            if (style.display === 'inline' || style.display === 'contents') return;
            if (style.position === 'fixed' || style.position === 'absolute') return;
            const hasOwnTransform = style.transform !== 'none';
            const keyframes = hasOwnTransform
                ? [{ opacity: 0 }, { opacity: 1 }]
                : [
                      { opacity: 0, translate: '0px 6px', scale: '0.985' },
                      { opacity: 1, translate: '0px 0px', scale: '1' },
                  ];
            const animation = el.animate(keyframes, { duration: ENTER_MS, easing: EASE });
            track(animation);
        }

        function animateAdditions(records, oldRects, newRects) {
            const added = [];
            const addedSet = new Set();
            for (const record of records) {
                if (record.type !== 'childList') continue;
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1 || !root.contains(node)) continue;
                    if (addedSet.has(node)) continue;
                    addedSet.add(node);
                    added.push(node);
                }
            }
            if (added.length === 0) return;
            // Only animate the outermost newly-added element in each subtree.
            for (const el of added) {
                if (
                    isSkippedElement(el) ||
                    oldRects.has(el) ||
                    isMotionExcluded(el) ||
                    isSkeletonElement(el) ||
                    isSlideRoot(el)
                )
                    continue;
                let parent = el.parentElement;
                let nested = false;
                while (parent && parent !== root) {
                    if (addedSet.has(parent)) {
                        nested = true;
                        break;
                    }
                    parent = parent.parentElement;
                }
                if (nested) continue;
                animateEnterElement(el, newRects.get(el));
            }
        }

        // On very large pages (cards/grids with hundreds of nodes) FLIP tracking
        // is too expensive, but a route change still swaps the whole page root.
        // Find only those page-level additions so the normal page enter
        // animation still plays without measuring the rest of the tree.
        function collectPageRootAdditions(records) {
            const added = [];
            const seen = new Set();
            for (const record of records) {
                if (record.type !== 'childList') continue;
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1 || seen.has(node) || !root.contains(node)) continue;
                    const parent = node.parentElement;
                    const isPageRoot =
                        node.tagName === 'MAIN' ||
                        Boolean(parent && parent.hasAttribute && parent.hasAttribute('data-page-slide-root'));
                    if (!isPageRoot) continue;
                    seen.add(node);
                    added.push(node);
                }
            }
            if (added.length <= 1) return added;
            return added.filter((el) => {
                let parent = el.parentElement;
                while (parent && parent !== root) {
                    if (seen.has(parent)) return false;
                    parent = parent.parentElement;
                }
                return true;
            });
        }

        function animateRemovals(records, oldRects, scrollX, scrollY) {
            const removed = [];
            const seen = new Set();
            for (const record of records) {
                if (record.type !== 'childList') continue;
                for (const node of record.removedNodes) {
                    if (node.nodeType !== 1 || seen.has(node)) continue;
                    seen.add(node);
                    removed.push(node);
                }
            }
            let count = 0;
            for (const el of removed) {
                if (count >= 24) break;
                if (isSkippedElement(el) || isMotionExcluded(el) || isSkeletonElement(el) || isSlideRoot(el)) continue;
                const rect = oldRects.get(el);
                if (!rect || rect.w < 24 || rect.h < 16) continue;
                if (!intersectsViewport(rect, scrollX, scrollY, 40)) continue;
                if (rect.w > window.innerWidth || rect.h > window.innerHeight * 0.9) continue;
                let ghost;
                try {
                    ghost = el.cloneNode(true);
                } catch (e) {
                    continue;
                }
                ghost.removeAttribute('id');
                for (const child of ghost.querySelectorAll('[id]')) child.removeAttribute('id');
                ghost.setAttribute('aria-hidden', 'true');
                ghost.inert = true;
                ghost.style.cssText += `;position:fixed;left:${rect.x - scrollX}px;top:${rect.y - scrollY}px;width:${rect.w}px;height:${rect.h}px;margin:0;pointer-events:none;z-index:40;box-sizing:border-box;`;
                document.body.appendChild(ghost);
                ghostElements.add(ghost);
                const animation = ghost.animate(
                    [
                        { opacity: 1, translate: '0px 0px', scale: '1' },
                        { opacity: 0, translate: '0px 6px', scale: '0.985' },
                    ],
                    { duration: ENTER_MS, easing: EASE }
                );
                const clean = () => {
                    ghostElements.delete(ghost);
                    ghost.remove();
                };
                animation.addEventListener('finish', clean, { once: true });
                animation.addEventListener('cancel', clean, { once: true });
                count += 1;
            }
        }

        function processMutations() {
            if (disposed) return;
            // Process synchronously in the MutationObserver microtask, before
            // the browser can paint the mutated layout. Waiting for rAF lets a
            // frame of the final layout flash before the FLIP starts.
            if (initialFrame) {
                window.cancelAnimationFrame(initialFrame);
                initialFrame = 0;
            }
            // Never force a layout measurement while the user is scrolling;
            // keep the mutation records and process them once scrolling settles.
            if (scrolling) return;
            const records = pendingRecords;
            pendingRecords = [];
            if (records.length === 0) return;

            // Very large pages (hundreds of cards/chips) are interaction-heavy:
            // skip FLIP tracking there so ordinary filtering/scrolling stays
            // native-speed rather than re-measuring thousands of nodes. Page
            // root swaps on route changes are still animated individually.
            if (root.getElementsByTagName('*').length > MAX_TRACKED_ELEMENTS) {
                if (lastRects.size > 0) lastRects = new Map();
                const pageRoots = collectPageRootAdditions(records);
                if (pageRoots.length > 0) {
                    if (runningAnimations.size > 0) cancelRunning();
                    if (motionDisabled() || records.some(isSkeletonAddition)) return;
                    if (performance.now() - lastTypingAt < TYPING_QUIET_MS) return;
                    for (const el of pageRoots) {
                        if (isSkippedElement(el) || isMotionExcluded(el) || isSkeletonElement(el) || isSlideRoot(el)) {
                            continue;
                        }
                        const rect = el.getBoundingClientRect();
                        animateEnterElement(el, {
                            x: rect.left + window.scrollX,
                            y: rect.top + window.scrollY,
                            w: rect.width,
                            h: rect.height,
                        });
                    }
                }
                return;
            }

            // Cancel in-flight transforms before measuring the new layout,
            // but first sample the currently rendered positions. A follow-up
            // mutation must animate from where elements visually are right
            // now, otherwise cancelling mid-flight makes elements snap back
            // to their old layout for a frame before landing again.
            const hadRunning = runningAnimations.size > 0;
            let animatedRects = null;
            if (hadRunning) {
                animatedRects = collectRects(root);
                cancelRunning();
            }
            const skeletonAddition = records.some(isSkeletonAddition);
            const previousRects = lastRects;
            const newRects = collectRects(root);
            lastRects = newRects;

            if (motionDisabled() || skeletonAddition) return;
            if (performance.now() - lastTypingAt < TYPING_QUIET_MS) return;

            // Account for any in-flight translate by applying the same visual
            // offset to the element's previous layout rect. The difference
            // between the two rect snapshots is the current animation offset
            // relative to the post-mutation layout.
            const oldRects = new Map(previousRects);
            if (hadRunning && animatedRects) {
                for (const [el, next] of newRects) {
                    const prev = previousRects.get(el);
                    const animated = animatedRects.get(el);
                    if (!prev || !animated) continue;
                    oldRects.set(el, {
                        x: prev.x + (animated.x - next.x),
                        y: prev.y + (animated.y - next.y),
                        w: prev.w,
                        h: prev.h,
                    });
                }
            }

            const moved = new Map();
            const scrollX = window.scrollX;
            const scrollY = window.scrollY;
            for (const [el, next] of newRects) {
                const prev = oldRects.get(el);
                if (!prev) continue;
                const dx = prev.x - next.x;
                const dy = prev.y - next.y;
                if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
                if (!intersectsViewport(prev, scrollX, scrollY) && !intersectsViewport(next, scrollX, scrollY)) {
                    continue;
                }
                moved.set(el, { dx, dy });
            }

            animateAdditions(records, oldRects, newRects);
            animateRemovals(records, oldRects, scrollX, scrollY);
            if (moved.size > 0) animateMoves(moved);
        }

        function isLayoutNode(node) {
            if (node.nodeType !== 1) return false;
            return !isSkippedElement(node);
        }

        const observer = new MutationObserver((records) => {
            // Route/tab slide transitions own the layout while active; ignore
            // their DOM churn and wait for the settle event to recapture.
            if (root.querySelector('[data-page-slide-root][data-page-motion="skip"]')) {
                pendingRecords = [];
                return;
            }
            const meaningful = records.filter((record) => {
                if (record.type !== 'childList') return false;
                if (isMenuOverlayMutation(record)) return false;
                for (const node of record.addedNodes) if (isLayoutNode(node)) return true;
                for (const node of record.removedNodes) if (isLayoutNode(node)) return true;
                return false;
            });
            if (meaningful.length === 0) return;
            pendingRecords.push(...meaningful);
            if (!scrolling) processMutations();
        });
        observer.observe(root, { childList: true, subtree: true });

        function onSlideSettled() {
            if (disposed) return;
            pendingRecords = [];
            cancelRunning();
            if (!scrolling) captureBaseline();
        }
        window.addEventListener('sts-page-slide-settled', onSlideSettled);
        window.addEventListener('sts-layout-settled', onSlideSettled);

        // Capture the settled initial layout after hydration.
        initialFrame = window.requestAnimationFrame(() => {
            initialFrame = 0;
            if (!disposed) captureBaseline();
        });

        function onResize() {
            window.clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(() => {
                if (disposed || scrolling) return;
                cancelRunning();
                captureBaseline();
            }, 150);
        }
        window.addEventListener('resize', onResize);

        // While scrolling, fully detach the mutation observer and drop running
        // transforms. This avoids callback/layout traffic for the whole scroll
        // and reconnects fresh once scrolling has settled.
        function scheduleScrollCheck() {
            window.clearTimeout(scrollTimer);
            scrollTimer = window.setTimeout(() => {
                if (disposed) return;
                const elapsed = performance.now() - lastScrollAt;
                if (elapsed < SCROLL_QUIET_MS) {
                    scrollTimer = window.setTimeout(scheduleScrollCheck, SCROLL_QUIET_MS - elapsed);
                    return;
                }
                endScroll();
            }, SCROLL_QUIET_MS);
        }

        function beginScroll() {
            scrolling = true;
            observer.disconnect();
            pendingRecords = [];
            cancelRunning();
        }

        function endScroll() {
            if (disposed || !scrolling) return;
            scrolling = false;
            window.clearTimeout(scrollTimer);
            scrollTimer = 0;
            captureBaseline();
            observer.observe(root, { childList: true, subtree: true });
        }

        function onScroll() {
            lastScrollAt = performance.now();
            if (!scrolling) {
                beginScroll();
                scheduleScrollCheck();
            }
        }
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('scrollend', endScroll, { passive: true });

        function markTyping(event) {
            const el = event.target;
            if (!el) return;
            if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable) {
                lastTypingAt = performance.now();
                return;
            }
            if (el.tagName !== 'INPUT') return;
            // Checkbox/radio toggles are clicks, not typing; treating them as
            // typing skips PageMotion for rows they reveal (e.g. infusions).
            const type = el.type;
            if (
                type === 'checkbox' ||
                type === 'radio' ||
                type === 'button' ||
                type === 'submit' ||
                type === 'reset' ||
                type === 'range' ||
                type === 'color' ||
                type === 'file'
            ) {
                return;
            }
            lastTypingAt = performance.now();
        }
        window.addEventListener('input', markTyping, { capture: true, passive: true });

        return () => {
            disposed = true;
            observer.disconnect();
            window.removeEventListener('resize', onResize);
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('scrollend', endScroll);
            window.removeEventListener('input', markTyping, { capture: true });
            window.removeEventListener('sts-page-slide-settled', onSlideSettled);
            window.removeEventListener('sts-layout-settled', onSlideSettled);
            if (initialFrame) window.cancelAnimationFrame(initialFrame);
            window.clearTimeout(resizeTimer);
            window.clearTimeout(scrollTimer);
            cancelRunning();
            for (const ghost of ghostElements) ghost.remove();
            ghostElements.clear();
        };
    }, []);

    return null;
}
