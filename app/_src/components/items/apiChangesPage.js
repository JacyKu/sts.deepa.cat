'use client';

import React from 'react';
import Link from 'next/link';
import itemsStyles from '../../styles/Items.module.css';
import styles from '../../styles/History.module.css';
import sf from '../../styles/SearchForm.module.css';
import { Badge, Card, Input, Muted, Page, Title } from '../ui';
import InfiniteScroll from '../infiniteScroll';
import SpookyArt from '../spookyArt';
import HistoryIcon from './historyIcon';
import DiffLine from './itemDiffLine';
import { useMaxMasterwork } from './maxMasterworkContext';
import { formatDateString, formatMonthString } from '../../utils/dateFormat';
import { buildRunGroups } from '../../utils/items/apiChanges';
import { allStatLines, itemDataDiffs, humanizeField } from '../../utils/items/itemDiff';
import { useTranslation } from '../useTranslation';
import { ChangesTabs } from '../databaseTabs';
import { wikiHref } from '../../utils/items/charmWiki';

// Runs are processed and rendered a page at a time, and an open run renders
// its changed items a page at a time, so a long history (or one huge update)
// cannot lock up the page by building every diff at once.
const RUNS_PER_PAGE = 8;
const CHANGES_PER_PAGE = 25;
// Preference: reveal every non-stat item field change (location id/colour,
// lore, effect colours, ...) in the entry diffs. Off by default, kept in
// localStorage like the items page's quick toggles.
const SHOW_DATA_KEY = 'sts.apiChangesShowData';

function ItemLink({ name, item }) {
    return (
        <Link href={wikiHref(name, item)} target="_blank" rel="noreferrer">
            {name}
        </Link>
    );
}

// Runs are grouped by month; each run shows its full timestamp (UTC) so
// several runs on one day stay distinct.
function monthKey(at) {
    return String(at || '').slice(0, 7);
}

// Runs arrive newest-first; collect them under their month (also
// newest-first) so the page reads as a dated changelog.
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

function ChangedEntry({ entry, showDataChanges }) {
    const t = useTranslation();
    // Masterwork variants of one item share an entry; the star switcher (the
    // same as the item tiles) picks which variant's diff is shown. The
    // default follows the header's "max masterwork" setting, like the item
    // tiles do.
    const { enabled: maxMasterworkDefault } = useMaxMasterwork();
    const defaultIndex = React.useMemo(() => {
        if (entry.variants.length === 0) return 0;
        if (!maxMasterworkDefault) return 0;
        let best = 0;
        for (let i = 1; i < entry.variants.length; i++) {
            if (entry.variants[i].masterwork > entry.variants[best].masterwork) best = i;
        }
        return best;
    }, [entry.variants, maxMasterworkDefault]);
    const [activeIndex, setActiveIndex] = React.useState(defaultIndex);
    React.useEffect(() => {
        setActiveIndex(defaultIndex);
    }, [defaultIndex]);
    const variant = entry.variants[Math.min(activeIndex, entry.variants.length - 1)];
    // The full stat block of the variant, in the item display order; changed
    // stats are marked, unchanged ones are shown so the item is readable.
    const statLines = allStatLines(variant.before, variant.after);
    // Non-stat fields only render with the "show item data changes" toggle on.
    const dataLines = showDataChanges ? itemDataDiffs(variant.before, variant.after) : [];
    const statCount = statLines.filter((line) => line.kind !== 'same').length;
    const meta = [
        variant.masterwork > 0 ? `${t('items.changes.masterwork')} ${variant.masterwork}` : null,
        statCount > 0 ? `${statCount} ${statCount === 1 ? t('items.changes.stat') : t('items.changes.stats')}` : null,
    ]
        .filter(Boolean)
        .join(' · ');
    return (
        <div className={styles.changeEntry}>
            <div className={styles.changeEntryHead}>
                <HistoryIcon item={variant.item} name={variant.key} compact />
                <span className={styles.changeEntryTitles}>
                    <span className={styles.groupName}>
                        <ItemLink name={entry.name} item={entry.item} />
                    </span>
                    <span className={styles.groupMeta}>{meta}</span>
                </span>
                {entry.variants.length > 1 && (
                    <span className={styles.masterworkSwitcher} role="group" aria-label={t('items.changes.masterwork')}>
                        {entry.variants.map((v, i) => (
                            <button
                                key={v.key}
                                type="button"
                                className={`${styles.masterworkStar}${
                                    v.masterwork <= variant.masterwork ? ` ${styles.masterworkStarOn}` : ''
                                }`}
                                aria-pressed={i === activeIndex}
                                aria-label={`${t('items.changes.masterwork')} ${v.masterwork}`}
                                title={`${t('items.changes.masterwork')} ${v.masterwork}`}
                                onClick={() => setActiveIndex(i)}
                            >
                                ★
                            </button>
                        ))}
                    </span>
                )}
            </div>
            <div className={styles.changeEntryDiffs}>
                {statLines.map((line) => (
                    <DiffLine key={'stat-' + line.name} line={line} sideBySide />
                ))}
                {dataLines.map((line, i) =>
                    line.complex ? (
                        <div key={`data-${i}`} className={styles.complexLine}>
                            {humanizeField(line.key)} {t('items.history.changed')}
                        </div>
                    ) : (
                        <div key={`data-${i}`} className={styles.sideBySide}>
                <span className={styles.sideBySideLabel}>{humanizeField(line.key)}</span>
                <div className={`${styles.sideBySideCell} ${styles.sideBySideOld}`}>
                    {line.old || t('common.none')}
                </div>
                <div className={`${styles.sideBySideCell} ${styles.sideBySideNew}`}>
                    {line.fresh || t('common.none')}
                </div>
            </div>
                    )
                )}
                {statCount === 0 && dataLines.length === 0 && (
                    <div className={styles.complexLine}>{t('items.changes.noDiff')}</div>
                )}
            </div>
        </div>
    );
}

function RunCard({ run, defaultOpen, showLoreOnly, showDataChanges }) {
    const t = useTranslation();
    const [open, setOpen] = React.useState(defaultOpen);
    const [shownChanged, setShownChanged] = React.useState(CHANGES_PER_PAGE);
    // Reset the page window when the lore-only filter changes or the card is
    // reused for another run (cards are keyed by timestamp, but the run prop
    // can update when more runs load).
    React.useEffect(() => {
        setShownChanged(CHANGES_PER_PAGE);
    }, [showLoreOnly, run.at]);
    const counts = [
        run.added.length ? { kind: 'added', text: `${run.added.length} ${t('items.changes.added')}` } : null,
        run.changed.length ? { kind: 'changed', text: `${run.changed.length} ${t('items.changes.changed')}` } : null,
        run.removed.length ? { kind: 'removed', text: `${run.removed.length} ${t('items.changes.removed')}` } : null,
    ].filter(Boolean);
    // Lore-only entries are hidden unless the page toggle is on; the section
    // count shows how many were recorded so nothing is lost silently.
    const visibleChanged = showLoreOnly ? run.changed : run.changed.filter((entry) => !entry.loreOnly);
    const hiddenChanged = run.changed.length - visibleChanged.length;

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
                <span className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`} aria-hidden="true">
                    ▸
                </span>
            </button>
            {open && (
                <div className={styles.timeline}>
                    {run.added.length > 0 && (
                        <section className={styles.runSection} data-kind="added">
                            <h3 className={styles.runSectionTitle}>
                                {t('items.changes.newItems')}{' '}
                                <span className={styles.runSectionCount}>{run.added.length}</span>
                            </h3>
                            <div className={styles.chipList}>
                                {run.added.map((entry) => (
                                    <span key={entry.key} className={styles.itemChip}>
                                        <ItemLink name={entry.name} item={entry.item} />
                                    </span>
                                ))}
                            </div>
                        </section>
                    )}
                    {run.changed.length > 0 && (
                        <section className={styles.runSection} data-kind="changed">
                            <h3 className={styles.runSectionTitle}>
                                {t('items.changes.changedItems')}{' '}
                                <span className={styles.runSectionCount}>
                                    {hiddenChanged > 0
                                        ? `${visibleChanged.length}/${run.changed.length}`
                                        : run.changed.length}
                                </span>
                            </h3>
                            {visibleChanged.length > 0 && (
                                <InfiniteScroll
                                    className={styles.changeList}
                                    next={() => setShownChanged((n) => n + CHANGES_PER_PAGE)}
                                    hasMore={shownChanged < visibleChanged.length}
                                >
                                    {visibleChanged.slice(0, shownChanged).map((entry) => (
                                        <ChangedEntry
                                            key={entry.name}
                                            entry={entry}
                                            showDataChanges={showDataChanges}
                                        />
                                    ))}
                                </InfiniteScroll>
                            )}
                        </section>
                    )}
                    {run.removed.length > 0 && (
                        <section className={styles.runSection} data-kind="removed">
                            <h3 className={styles.runSectionTitle}>
                                {t('items.changes.removedItems')}{' '}
                                <span className={styles.runSectionCount}>{run.removed.length}</span>
                            </h3>
                            <div className={styles.chipList}>
                                {run.removed.map((entry) => (
                                    <span key={entry.key} className={`${styles.itemChip} ${styles.itemChipRemoved}`}>
                                        <ItemLink name={entry.name} item={entry.item} />
                                    </span>
                                ))}
                            </div>
                        </section>
                    )}
                </div>
            )}
        </Card>
    );
}

export default function ApiChangesPage({ itemData, history }) {
    const t = useTranslation();
    const allRuns = Array.isArray(history && history.runs) ? history.runs : [];
    const [runsToShow, setRunsToShow] = React.useState(RUNS_PER_PAGE);
    const [query, setQuery] = React.useState('');
    const [appliedQuery, setAppliedQuery] = React.useState('');
    // Debounce the input: a search scans every recorded run, so the filter
    // runs shortly after typing pauses rather than on each keystroke.
    React.useEffect(() => {
        const timer = setTimeout(() => setAppliedQuery(query), 200);
        return () => clearTimeout(timer);
    }, [query]);
    const searching = appliedQuery.trim().length > 0;
    const runs = React.useMemo(
        () =>
            searching
                ? buildRunGroups(history, itemData || {}, { query: appliedQuery })
                : buildRunGroups(history, itemData || {}, { limit: runsToShow }),
        [history, itemData, runsToShow, appliedQuery, searching]
    );
    const monthGroups = React.useMemo(() => groupByMonth(runs), [runs]);
    const updatedAt = history && history.updatedAt ? history.updatedAt : null;
    const [showLoreOnly, setShowLoreOnly] = React.useState(false);
    const [showDataChanges, setShowDataChanges] = React.useState(false);
    // Restore the data-changes preference once on mount (localStorage is not
    // available during SSR).
    React.useEffect(() => {
        try {
            setShowDataChanges(localStorage.getItem(SHOW_DATA_KEY) === 'true');
        } catch (e) {
            // storage unavailable; default off
        }
    }, []);
    function toggleDataChanges(checked) {
        setShowDataChanges(checked);
        try {
            localStorage.setItem(SHOW_DATA_KEY, String(checked));
        } catch (e) {
            // storage unavailable; the toggle still works for this visit
        }
    }
    const loreOnlyCount = React.useMemo(
        () => runs.reduce((sum, run) => sum + run.changed.filter((entry) => entry.loreOnly).length, 0),
        [runs]
    );

    return (
        <Page>
            <Title>
                {t('items.changes.title')}{' '}
                <Badge variant="accent" className={styles.experimentalBadge}>
                    {t('items.changes.experimental')}
                </Badge>
            </Title>
            <ChangesTabs active="api" />
            <Muted as="div" className={styles.summaryLine}>
                <Link href="/items" className={styles.backLink}>
                    ← {t('items.changes.backToItems')}
                </Link>
                {runs.length > 0 && (
                    <span>
                        {runs.length} {runs.length === 1 ? t('items.changes.update') : t('items.changes.updates')}
                        {updatedAt ? (
                            <span>
                                {' '}
                                · {t('items.history.lastUpdated')}{' '}
                                {formatDateString(updatedAt, { includeTime: true, utc: true })} UTC
                            </span>
                        ) : null}
                    </span>
                )}
            </Muted>
            <Input
                variant="search"
                className={styles.searchInput}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('items.changes.searchPlaceholder')}
                aria-label={t('items.changes.searchPlaceholder')}
            />
            <div className={styles.toggleRow}>
                {loreOnlyCount > 0 && (
                    <label className={sf.toggleLabel}>
                        <input
                            type="checkbox"
                            checked={showLoreOnly}
                            onChange={(e) => setShowLoreOnly(e.target.checked)}
                            aria-label={t('items.changes.showLoreOnly')}
                        />
                        {t('items.changes.showLoreOnly')} ({loreOnlyCount})
                    </label>
                )}
                <label className={sf.toggleLabel}>
                    <input
                        type="checkbox"
                        checked={showDataChanges}
                        onChange={(e) => toggleDataChanges(e.target.checked)}
                        aria-label={t('items.changes.showDataChanges')}
                    />
                    {t('items.changes.showDataChanges')}
                </label>
            </div>
            {runs.length === 0 ? (
                <div className={itemsStyles.emptyState}>
                    <SpookyArt
                        name="spooky_assets_0011"
                        width={128}
                        style={{ display: 'block', margin: '0 auto 10px' }}
                    />
                    <b>{searching ? t('items.changes.searchEmpty') : t('items.changes.empty')}</b>
                </div>
            ) : (
                <InfiniteScroll
                    className={styles.groupList}
                    next={() => setRunsToShow((n) => n + RUNS_PER_PAGE)}
                    hasMore={!searching && runsToShow < allRuns.length}
                >
                    {monthGroups.map((group) => (
                        <section key={group.month} className={styles.dateGroup}>
                            <h2 className={styles.dateHeading}>{formatMonthString(group.month)}</h2>
                            {group.runs.map((run) => (
                                <RunCard
                                    key={run.at}
                                    run={run}
                                    defaultOpen={run === runs[0]}
                                    showLoreOnly={showLoreOnly}
                                    showDataChanges={showDataChanges}
                                />
                            ))}
                        </section>
                    ))}
                </InfiniteScroll>
            )}
        </Page>
    );
}
