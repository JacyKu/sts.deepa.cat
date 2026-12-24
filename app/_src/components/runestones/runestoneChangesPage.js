'use client';

import React from 'react';
import itemsStyles from '../../styles/Items.module.css';
import styles from '../../styles/History.module.css';
import { Card, Muted, Page, Title } from '../ui';
import { formatDateString, formatMonthString } from '../../utils/dateFormat';
import { buildRunestoneRunGroups } from '../../utils/runestoneDiff';
import { useTranslation } from '../useTranslation';
import { useRunNames } from '../useRunNames';
import { ChangesTabs } from '../databaseTabs';

function monthKey(at) {
    return String(at || '').slice(0, 7);
}

function groupByMonth(runs) {
    const groups = [];
    for (const run of runs) {
        const key = monthKey(run.at);
        const last = groups[groups.length - 1];
        if (last && last.month === key) last.runs.push(run);
        else groups.push({ month: key, runs: [run] });
    }
    return groups;
}

function cardMeta(card) {
    if (!card) return '';
    return [card.cost, card.tier, card.type].filter(Boolean).join(' \u00b7 ');
}

function RunestoneThumb({ card, small = false }) {
    if (!card || card.id == null) return null;
    return (
        <img
            className={`${styles.runestoneThumb}${small ? ` ${styles.runestoneThumbSmall}` : ''}`}
            src={`/runestone-cards/art/${encodeURIComponent(card.id)}.webp`}
            alt=""
            width={small ? 48 : 72}
            height={small ? 37 : 56}
            loading="lazy"
            decoding="async"
        />
    );
}

function DiffRow({ line }) {
    return (
        <div className={styles.sideBySide}>
            <span className={styles.sideBySideLabel}>{line.label}</span>
            <div
                className={`${styles.sideBySideCell} ${styles.sideBySideOld}${
                    line.old ? '' : ` ${styles.sideBySideEmpty}`
                }`}
            >
                {line.old || '\u00a0'}
            </div>
            <div
                className={`${styles.sideBySideCell} ${styles.sideBySideNew}${
                    line.fresh ? '' : ` ${styles.sideBySideEmpty}`
                }`}
            >
                {line.fresh || '\u00a0'}
            </div>
        </div>
    );
}

function ChangedEntry({ entry }) {
    const card = entry.after && entry.after.id != null ? entry.after : entry.before;
    return (
        <div className={styles.changeEntry}>
            <div className={styles.changeEntryHead}>
                <RunestoneThumb card={card} />
                <span className={styles.changeEntryTitles}>
                    <span className={styles.groupName}>{entry.name}</span>
                    <span className={styles.groupMeta}>{cardMeta(card)}</span>
                </span>
            </div>
            <div className={`${styles.changeEntryDiffs} ${styles.classDiff}`}>
                {entry.lines.map((line) => (
                    <DiffRow key={line.key} line={line} />
                ))}
            </div>
        </div>
    );
}

function EntryChip({ card, removed }) {
    return (
        <span className={`${styles.itemChip} ${styles.runestoneChip}${removed ? ` ${styles.itemChipRemoved}` : ''}`}>
            <RunestoneThumb card={card} small />
            <span className={styles.runestoneChipText}>
                <span className={styles.chipName}>{card.name || `#${card.id}`}</span>
                <span className={styles.chipMeta}>{cardMeta(card)}</span>
            </span>
        </span>
    );
}

function RunCard({ run, defaultOpen, runName }) {
    const t = useTranslation();
    const [open, setOpen] = React.useState(defaultOpen);
    const counts = [
        run.addedCount ? { kind: 'added', text: `${run.addedCount} ${t('items.changes.added')}` } : null,
        run.changedCount ? { kind: 'changed', text: `${run.changedCount} ${t('items.changes.changed')}` } : null,
        run.removedCount ? { kind: 'removed', text: `${run.removedCount} ${t('items.changes.removed')}` } : null,
    ].filter(Boolean);

    const sections = [
        {
            key: 'added',
            kind: 'added',
            title: t('runestones.changes.newCards'),
            entries: run.added,
            changed: false,
            removed: false,
        },
        {
            key: 'changed',
            kind: 'changed',
            title: t('runestones.changes.changedCards'),
            entries: run.changed,
            changed: true,
            removed: false,
        },
        {
            key: 'removed',
            kind: 'removed',
            title: t('runestones.changes.removedCards'),
            entries: run.removed,
            changed: false,
            removed: true,
        },
    ].filter((section) => section.entries.length > 0);

    return (
        <Card className={styles.card}>
            <button
                type="button"
                className={`${styles.groupHeader} ${styles.runHeader}`}
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
            >
                <span className={styles.runTime}>
                    {formatDateString(run.at, { includeTime: true, utc: true })}{' '}
                    <span className={styles.runTimeZone}>UTC</span>
                </span>
                <span className={styles.runCounts}>
                    {counts.map((count) => (
                        <span key={count.kind} className={styles.runCount} data-kind={count.kind}>
                            {count.text}
                        </span>
                    ))}
                </span>
                {runName ? <span className={styles.runName}>{runName}</span> : null}
                <span className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`} aria-hidden="true">
                    {'\u25b8'}
                </span>
            </button>
            {open && (
                <div className={styles.timeline}>
                    {sections.map((section) => (
                        <section key={section.key} className={styles.runSection} data-kind={section.kind}>
                            <h3 className={styles.runSectionTitle}>
                                {section.title}{' '}
                                <span className={styles.runSectionCount}>{section.entries.length}</span>
                            </h3>
                            {section.changed ? (
                                <div className={styles.changeList}>
                                    {section.entries.map((entry) => (
                                        <ChangedEntry key={entry.id ?? entry.name} entry={entry} />
                                    ))}
                                </div>
                            ) : (
                                <div className={styles.chipList}>
                                    {section.entries.map((card) => (
                                        <EntryChip key={card.id ?? card.name} card={card} removed={section.removed} />
                                    ))}
                                </div>
                            )}
                        </section>
                    ))}
                </div>
            )}
        </Card>
    );
}

export default function RunestoneChangesPage({ history }) {
    const t = useTranslation();
    const runNames = useRunNames('runestone');
    const runs = React.useMemo(() => buildRunestoneRunGroups(history), [history]);
    const monthGroups = React.useMemo(() => groupByMonth(runs), [runs]);
    const updatedAt = history && history.updatedAt ? history.updatedAt : null;

    return (
        <Page>
            <Title>{t('runestones.changes.title')}</Title>
            <ChangesTabs active="runestones" />
            {runs.length > 0 && (
                <Muted as="div" className={styles.summaryLine}>
                    <span>
                        {runs.length}{' '}
                        {runs.length === 1 ? t('runestones.changes.update') : t('runestones.changes.updates')}
                        {updatedAt ? (
                            <span>
                                {' '}
                                {'\u00b7'} {t('items.history.lastUpdated')}{' '}
                                {formatDateString(updatedAt, { includeTime: true, utc: true })} UTC
                            </span>
                        ) : null}
                    </span>
                </Muted>
            )}
            {runs.length === 0 ? (
                <div className={itemsStyles.emptyState}>
                    <b>{t('runestones.changes.empty')}</b>
                </div>
            ) : (
                <div className={styles.groupList}>
                    {monthGroups.map((group) => (
                        <section key={group.month} className={styles.dateGroup}>
                            <h2 className={styles.dateHeading}>{formatMonthString(group.month)}</h2>
                            {group.runs.map((run) => (
                                <RunCard
                                    key={run.at}
                                    run={run}
                                    defaultOpen={run === runs[0]}
                                    runName={runNames[run.at]}
                                />
                            ))}
                        </section>
                    ))}
                </div>
            )}
        </Page>
    );
}
