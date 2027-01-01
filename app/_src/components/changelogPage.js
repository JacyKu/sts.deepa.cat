'use client';

import React from 'react';
import { ErrorText, Muted, Page, Tabs, Title } from './ui';
import styles from '../styles/Changelog.module.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDate(date) {
    if (!date) return '';
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date).trim());
    if (!match) return String(date);
    const month = MONTHS[Number(match[2]) - 1];
    if (!month) return String(date);
    return `${month} ${Number(match[3])}, ${match[1]}`;
}

function InlineText({ text }) {
    const value = String(text == null ? '' : text);
    const parts = value.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
    return (
        <>
            {parts.map((part, index) => {
                if (!part) return null;
                if (part.startsWith('**') && part.endsWith('**')) {
                    return <strong key={index}>{part.slice(2, -2)}</strong>;
                }
                if (part.startsWith('`') && part.endsWith('`')) {
                    return (
                        <code key={index} className={styles.code}>
                            {part.slice(1, -1)}
                        </code>
                    );
                }
                const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
                if (link) {
                    const external = /^https?:\/\//i.test(link[2]);
                    return (
                        <a
                            key={index}
                            className={styles.link}
                            href={link[2]}
                            {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                        >
                            {link[1]}
                        </a>
                    );
                }
                return part;
            })}
        </>
    );
}

function ChangelogSection({ section }) {
    const items = Array.isArray(section.items) ? section.items : [];
    return (
        <section className={styles.section}>
            <h3 className={styles.sectionTitle}>{section.name}</h3>
            {items.length > 0 ? (
                <ul className={styles.items}>
                    {items.map((item, index) => (
                        <li key={index} className={styles.item}>
                            {item.lead ? (
                                <>
                                    <strong className={styles.lead}>{item.lead}</strong>
                                    {item.text ? (
                                        <>
                                            {' - '}
                                            <InlineText text={item.text} />
                                        </>
                                    ) : null}
                                </>
                            ) : (
                                <InlineText text={item.text} />
                            )}
                        </li>
                    ))}
                </ul>
            ) : (
                <Muted className={styles.noEntries}>No entries.</Muted>
            )}
        </section>
    );
}

function ChangelogEntry({ entry }) {
    const date = formatDate(entry.date);
    const unreleased = entry.status === 'unreleased';
    const sections = Array.isArray(entry.sections) ? entry.sections : [];

    return (
        <article className={styles.entry}>
            <header className={styles.entryHeader}>
                <h2 className={styles.version}>v{entry.version}</h2>
                {date || unreleased ? (
                    <div className={styles.entryMeta}>
                        {unreleased ? <span>Unreleased</span> : null}
                        {date ? <time dateTime={entry.date}>{date}</time> : null}
                    </div>
                ) : null}
            </header>
            {entry.summary ? (
                <p className={styles.summary}>
                    <InlineText text={entry.summary} />
                </p>
            ) : null}
            {sections.map((section) => (
                <ChangelogSection key={section.name} section={section} />
            ))}
        </article>
    );
}

const TABS = [
    { key: 'main', label: 'Main' },
    { key: 'mod', label: 'Mod' },
    { key: 'bot', label: 'Bot' },
];

function motionDisabled() {
    if (typeof window === 'undefined') return false;
    const root = document.documentElement;
    return (
        root.dataset.motion === 'off' ||
        root.classList.contains('low-res') ||
        root.dataset.performance === 'low' ||
        (typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    );
}

export default function ChangelogPage({
    entries = [],
    modEntries = [],
    botEntries = [],
    loadError = null,
}) {
    const [activeTab, setActiveTab] = React.useState('main');
    const [outgoing, setOutgoing] = React.useState(null);
    const contentRef = React.useRef(null);
    const outgoingRef = React.useRef(null);
    const hadOutgoingRef = React.useRef(false);
    const activeEntries =
        activeTab === 'mod' ? modEntries : activeTab === 'bot' ? botEntries : entries;

    function switchTab(nextTab) {
        if (nextTab === activeTab) return;
        const currentIndex = TABS.findIndex((tab) => tab.key === activeTab);
        const nextIndex = TABS.findIndex((tab) => tab.key === nextTab);
        const content = contentRef.current;
        if (motionDisabled() || !content) {
            setActiveTab(nextTab);
            setOutgoing(null);
            return;
        }
        setOutgoing({
            id: Date.now(),
            html: content.innerHTML,
            direction: nextIndex < currentIndex ? 'back' : 'forward',
        });
        setActiveTab(nextTab);
    }

    React.useLayoutEffect(() => {
        if (outgoing) {
            hadOutgoingRef.current = true;
            return undefined;
        }
        if (hadOutgoingRef.current) {
            hadOutgoingRef.current = false;
            window.dispatchEvent(new Event('sts-page-slide-settled'));
        }
        return undefined;
    }, [outgoing]);

    React.useLayoutEffect(() => {
        if (!outgoing) return undefined;
        const incoming = contentRef.current;
        const outgoingEl = outgoingRef.current;
        if (!incoming || !outgoingEl) return undefined;
        const width = Math.max(
            incoming.getBoundingClientRect().width || 0,
            outgoingEl.getBoundingClientRect().width || 0
        );
        const distance = Math.max(window.innerWidth || 320, width + 24);
        const incomingX = outgoing.direction === 'back' ? -distance : distance;
        const outgoingX = outgoing.direction === 'back' ? distance : -distance;
        const options = {
            duration: 440,
            easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
            fill: 'both',
        };
        const incomingAnimation = incoming.animate(
            [
                { transform: `translate3d(${incomingX}px, 0, 0)` },
                { transform: 'translate3d(0, 0, 0)' },
            ],
            options
        );
        const outgoingAnimation = outgoingEl.animate(
            [
                { transform: 'translate3d(0, 0, 0)' },
                { transform: `translate3d(${outgoingX}px, 0, 0)` },
            ],
            options
        );
        const timer = window.setTimeout(() => setOutgoing(null), 500);
        return () => {
            window.clearTimeout(timer);
            incomingAnimation.cancel();
            outgoingAnimation.cancel();
        };
    }, [outgoing]);

    return (
        <Page className={styles.container}>
            <header className={styles.pageHeader}>
                <Title className={styles.title}>Changelog</Title>
            </header>
            <Tabs
                align="start"
                active={activeTab}
                label="Changelog sections"
                tabs={TABS.map((tab) => ({
                    key: tab.key,
                    label: tab.label,
                    onClick: () => switchTab(tab.key),
                }))}
            />
            <div className={styles.contentWrap} data-page-motion="skip">
                {outgoing ? (
                    <div
                        key={outgoing.id}
                        ref={outgoingRef}
                        className={styles.outgoingContent}
                        data-page-motion="skip"
                        aria-hidden="true"
                        inert={true}
                        dangerouslySetInnerHTML={{ __html: outgoing.html }}
                    />
                ) : null}
                <div
                    ref={contentRef}
                    className={styles.content}
                    role="tabpanel"
                    aria-label={`${TABS.find((tab) => tab.key === activeTab)?.label || ''} changelog`}
                >
                    {loadError ? <ErrorText className={styles.error}>{loadError}</ErrorText> : null}
                    {activeEntries.length === 0 ? (
                        <Muted className={styles.empty}>No changelog entries yet.</Muted>
                    ) : (
                        <div className={styles.entries}>
                            {activeEntries.map((entry) => (
                                <ChangelogEntry key={entry.id} entry={entry} />
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </Page>
    );
}
