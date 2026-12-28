import React from 'react';
import { ErrorText, Muted, Page, Title } from './ui';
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

export default function ChangelogPage({ entries = [], loadError = null }) {
    return (
        <Page className={styles.container}>
            <header className={styles.pageHeader}>
                <Title className={styles.title}>Changelog</Title>
            </header>
            {loadError ? <ErrorText className={styles.error}>{loadError}</ErrorText> : null}
            {entries.length === 0 ? (
                <Muted className={styles.empty}>No changelog entries yet.</Muted>
            ) : (
                <div className={styles.entries}>
                    {entries.map((entry) => (
                        <ChangelogEntry key={entry.id} entry={entry} />
                    ))}
                </div>
            )}
        </Page>
    );
}
