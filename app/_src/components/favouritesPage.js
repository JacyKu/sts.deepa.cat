'use client';

import React from 'react';
import Select from 'react-select';
import TranslatableText from './translatableText';
import BuildCard from './buildCard';
import InfiniteScroll from './infiniteScroll';
import SpookyArt from './spookyArt';
import styles from '../styles/Database.module.css';
import sf from '../styles/SearchForm.module.css';
import DatabaseSkeleton from './databaseSkeleton';
import DatabaseTabs from './databaseTabs';
import { MyPagesTabs } from './databaseTabs';
import FloatingLabel from './items/floatingLabel';
import { getStsBase } from '../utils/base';
import { isSearchCacheEnabled, FAVOURITES_SEARCH_CACHE_KEY } from '../utils/cachePrefs';
import { useLanguageContext } from './languageContext';
import { translate } from '../utils/translation/translate';
import { Button, ErrorText, Input, LoginPrompt, Muted, Page, Title } from './ui';
import {
    FilterRow,
    buildFilterCategories,
    buildSlotOptions,
    buildSortOptions,
    selectTheme,
    selectStyles,
} from './builds/filterRow';

export default function FavouritesPage({
    classOptions = [],
    specMap = {},
    itemGroups = {},
    skillOptions = [],
    skillMap = null,
}) {
    const { lang } = useLanguageContext();
    const t = (id) => translate(lang, id);

    const base = getStsBase();
    const [authChecked, setAuthChecked] = React.useState(false);
    const [user, setUser] = React.useState(null);
    const [builds, setBuilds] = React.useState([]);
    const [rows, setRows] = React.useState([{ key: 0, category: null, value: null }]);
    const [searchName, setSearchName] = React.useState('');
    const [sort, setSort] = React.useState('top');

    // The applied filters survive page switches (behind the "Cache searches"
    // setting, like the other database pages).
    const suppressCacheSaveRef = React.useRef(false);
    React.useEffect(() => {
        if (!isSearchCacheEnabled()) return;
        try {
            const raw = window.localStorage.getItem(FAVOURITES_SEARCH_CACHE_KEY);
            if (!raw) return;
            const cache = JSON.parse(raw);
            if (cache && typeof cache.searchName === 'string' && cache.searchName) setSearchName(cache.searchName);
            if (cache && (cache.sort === 'top' || cache.sort === 'new')) setSort(cache.sort);
            if (cache && Array.isArray(cache.rows) && cache.rows.length > 0) {
                const now = Date.now();
                setRows(
                    cache.rows.map((row, i) => ({
                        key: now + i,
                        category: row.category || null,
                        value: row.value ?? null,
                        slot: row.slot || null,
                    }))
                );
            }
        } catch (e) {}
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    React.useEffect(() => {
        const timer = setTimeout(() => {
            if (suppressCacheSaveRef.current) {
                suppressCacheSaveRef.current = false;
                return;
            }
            if (!isSearchCacheEnabled()) return;
            try {
                window.localStorage.setItem(
                    FAVOURITES_SEARCH_CACHE_KEY,
                    JSON.stringify({
                        rows: rows.map(({ key, ...rest }) => rest),
                        searchName,
                        sort,
                    })
                );
            } catch (e) {}
        }, 500);
        return () => clearTimeout(timer);
    }, [rows, searchName, sort]);

    const slotOptions = React.useMemo(() => buildSlotOptions(t), [t]);
    const selectedClass = React.useMemo(() => {
        for (const r of rows) {
            if (r.category === 'class' && r.value) return r.value;
        }
        return null;
    }, [rows]);
    const categories = React.useMemo(
        () =>
            buildFilterCategories(classOptions, specMap, t, {
                includeSort: false,
                skillOptions,
                skillMap,
                selectedClass,
            }),
        [classOptions, specMap, t, skillOptions, skillMap, selectedClass]
    );

    React.useEffect(() => {
        if (!selectedClass || !skillMap) return;
        const valid = new Set(skillMap[selectedClass] || []);
        setRows((prev) => {
            let changed = false;
            const next = prev.map((r) => {
                if (r.category === 'skill' && r.value && !valid.has(r.value)) {
                    changed = true;
                    return { ...r, value: null };
                }
                return r;
            });
            return changed ? next : prev;
        });
    }, [selectedClass, skillMap]);
    const sortOptions = React.useMemo(() => buildSortOptions(t), [t]);

    const [page, setPage] = React.useState(1);
    const [hasMore, setHasMore] = React.useState(true);
    const [loaded, setLoaded] = React.useState(false);
    const [error, setError] = React.useState(false);
    const [baseLoaded, setBaseLoaded] = React.useState(false);

    React.useEffect(() => {
        setBaseLoaded(true);
        fetch('/api/auth/session')
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
                setUser(d && d.user ? d.user : null);
                setAuthChecked(true);
            })
            .catch(() => setAuthChecked(true));
    }, []);

    const loadingRef = React.useRef(false);
    const pageRef = React.useRef(page);
    pageRef.current = page;
    const nameRef = React.useRef(searchName);
    nameRef.current = searchName;
    const rowsRef = React.useRef(rows);
    rowsRef.current = rows;
    const sortRef = React.useRef(sort);
    sortRef.current = sort;
    const loadSeq = React.useRef(0);

    function loadPage(nextPage, replace) {
        if (loadingRef.current && !replace) return;
        loadingRef.current = true;
        const seq = ++loadSeq.current;
        const params = new URLSearchParams({
            page: String(nextPage),
            limit: '24',
            sort: sortRef.current,
        });
        if (nameRef.current.trim()) params.set('q', nameRef.current.trim());
        const seen = new Set();
        for (const r of rowsRef.current) {
            if (!r.category || !r.value || r.value === 'Any' || seen.has(r.category)) continue;
            seen.add(r.category);
            if (r.category === 'hasCharms') params.set('has_charms', r.value);
            else params.set(r.category, r.value);
        }
        fetch(`/api/v2/builds/favourites?${params.toString()}`)
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => {
                if (seq !== loadSeq.current) return;
                setBuilds((prev) => (replace ? d.builds : [...prev, ...d.builds]));
                setHasMore(d.hasMore);
                setPage(nextPage);
                setError(false);
            })
            .catch(() => {
                if (seq === loadSeq.current) setError(true);
            })
            .finally(() => {
                if (seq === loadSeq.current) {
                    loadingRef.current = false;
                    setLoaded(true);
                }
            });
    }

    React.useEffect(() => {
        if (!authChecked || !user || !baseLoaded) return;
        setLoaded(false);
        loadPage(1, true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authChecked, user, baseLoaded]);

    // Debounced refetch when filters/search/sort change (same as the public
    // database pages). The first run is skipped: the auth effect above loads.
    const filtersMounted = React.useRef(false);
    React.useEffect(() => {
        if (!filtersMounted.current) {
            filtersMounted.current = true;
            return;
        }
        if (!authChecked || !user) return;
        const timer = setTimeout(() => loadPage(1, true), 400);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rows, searchName, sort]);

    function addFilterRow() {
        setRows((prev) => [...prev, { key: Date.now(), category: null, value: null }]);
    }

    function changeCategory(key, category) {
        setRows((prev) =>
            prev.map((r) => {
                if (r.key !== key) return r;
                const cat = categories.find((c) => c.name === category);
                if (cat && cat.type === 'cascade') return { ...r, category, slot: 'Mainhand', value: 'Any' };
                const first =
                    cat && cat.type === 'select'
                        ? cat.options.map((o) => (typeof o === 'string' ? o : o.value))[0]
                        : null;
                return { ...r, category, value: first, slot: null };
            })
        );
    }

    function changeSlot(key, slot) {
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, slot, value: 'Any' } : r)));
    }

    function changeValue(key, value) {
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, value: value || null } : r)));
    }

    function deleteRow(key) {
        setRows((prev) => prev.filter((r) => r.key !== key));
    }

    function searchNow() {
        loadPage(1, true);
    }

    function resetFilters() {
        setRows([{ key: Date.now(), category: null, value: null }]);
        setSearchName('');
        setSort('top');
        // Reset means "nothing applied": drop the cached search and skip the
        // save that the state change above would otherwise schedule.
        suppressCacheSaveRef.current = true;
        try {
            window.localStorage.removeItem(FAVOURITES_SEARCH_CACHE_KEY);
        } catch (e) {}
    }

    function toggleFavourite(buildId) {
        setBuilds((prev) => prev.filter((b) => b.id !== buildId));
    }

    const hasActiveFilters = Boolean(
        searchName.trim() || rows.some((r) => r.category && r.value && r.value !== 'Any')
    );

    return (
        <Page>
            <Title>
                <TranslatableText identifier="database.favTitle" />
            </Title>
            <MyPagesTabs active="favourites" />
            {user && (
                <DatabaseTabs
                    active="builds"
                    tabs={[
                        { key: 'builds', label: t('database.tabs.builds'), href: `${base}/builds/favourites` },
                        {
                            key: 'custom-items',
                            label: t('database.tabs.customItems'),
                            href: `${base}/custom-items/favourites`,
                        },
                    ]}
                />
            )}

            {!authChecked || (user && !loaded) ? (
                <DatabaseSkeleton />
            ) : !user ? (
                <LoginPrompt
                    href={`/api/auth/discord/login?next=${encodeURIComponent('/builds/favourites')}`}
                    action={t('auth.loginWithDiscord')}
                >
                    <TranslatableText identifier="database.favLogin" />
                </LoginPrompt>
            ) : error ? (
                <ErrorText center>
                    <TranslatableText identifier="database.loadError" />
                </ErrorText>
            ) : builds.length === 0 && !hasActiveFilters ? (
                <Muted center className={styles.muted}>
                    <TranslatableText identifier="database.favEmpty" />
                </Muted>
            ) : (
                <>
                    <div className={styles.sortControl}>
                        <FloatingLabel label={t('database.filters.sort')}>
                            <Select
                                classNamePrefix="sts-select"
                                instanceId="favourites-build-sort"
                                options={sortOptions}
                                value={sortOptions.find((o) => o.value === sort) || null}
                                onChange={(opt) => setSort(opt ? opt.value : 'top')}
                                isSearchable={false}
                                menuPosition="absolute"
                                menuPlacement="auto"
                                theme={selectTheme}
                                styles={selectStyles}
                            />
                        </FloatingLabel>
                    </div>
                    {rows.length > 0 && (
                        <div className={styles.rows}>
                            {rows.map((row) => (
                                <div className={styles.rowWrap} key={row.key}>
                                    <FilterRow
                                        categories={categories}
                                        row={row}
                                        onChangeCategory={changeCategory}
                                        onChangeSlot={changeSlot}
                                        onChangeValue={changeValue}
                                        onDelete={deleteRow}
                                        t={t}
                                        itemGroups={itemGroups}
                                        slotOptions={slotOptions}
                                    />
                                </div>
                            ))}
                        </div>
                    )}
                    <div className={styles.toolbar}>
                        <Button
                            className={styles.addBtn}
                            aria-label={t('database.addFilter')}
                            onClick={addFilterRow}
                        >
                            {t('database.addFilter')}
                        </Button>
                    </div>
                    <Input
                        variant="search"
                        className={styles.searchName}
                        value={searchName}
                        onChange={(e) => setSearchName(e.target.value)}
                        placeholder={t('database.filters.search')}
                        aria-label={t('database.favSearch')}
                    />
                    <div className={sf.filterActions}>
                        <input
                            type="button"
                            className={sf.submitButton}
                            value={t('common.search')}
                            onClick={searchNow}
                        />
                        <input
                            type="button"
                            className={sf.warningButton}
                            value={t('common.reset')}
                            onClick={resetFilters}
                            aria-label={t('database.favResetSearch')}
                        />
                    </div>
                    {builds.length === 0 ? (
                        <Muted center className={styles.muted}>
                            <SpookyArt
                                name="spooky_assets_0011"
                                width={128}
                                style={{ display: 'block', margin: '0 auto 10px' }}
                            />
                            <TranslatableText identifier="database.empty" />
                        </Muted>
                    ) : (
                        <InfiniteScroll
                            className={styles.centeredGrid}
                            hasMore={hasMore}
                            next={() => loadPage(pageRef.current + 1, false)}
                        >
                            {builds.map((build) => (
                                <BuildCard
                                    key={build.id}
                                    build={build}
                                    user={user}
                                    base={base}
                                    onToggleFavourite={(id) => toggleFavourite(id)}
                                />
                            ))}
                        </InfiniteScroll>
                    )}
                </>
            )}
        </Page>
    );
}
