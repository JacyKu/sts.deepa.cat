'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Button, ErrorText, Input, Muted, Page, Title } from '../ui';
import styles from '../../styles/CustomItems.module.css';
import dbStyles from '../../styles/Database.module.css';
import sf from '../../styles/SearchForm.module.css';
import CustomItemsSkeleton, { CustomItemCardSkeleton } from './customItemsSkeleton';
import CustomItemCard from './customItemCard';
import CustomItemHeart from './customItemHeart';
import SpookyArt from '../spookyArt';
import { getStsBase } from '../../utils/base';
import { useSessionState } from '../header';
import { MyPagesTabs } from '../databaseTabs';
import { isCustomItemsCacheEnabled } from '../../utils/cachePrefs';
import { useTranslation } from '../useTranslation';
import { readCustomItemsCache, writeCustomItemsCache } from './customItemsUtils';

// Same pencil as the builder header's build-name edit button.
function EditIcon({ className, onClick }) {
    return (
        <svg
            className={className}
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="currentColor"
            aria-hidden="true"
            onClick={onClick}
        >
            <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
        </svg>
    );
}

export default function CustomItemsPage() {
    const t = useTranslation();
    const router = useRouter();
    const session = useSessionState();
    const user = session.user;
    const authChecked = session.checked;
    const base = getStsBase();

    const [items, setItems] = React.useState(null);
    const [searchName, setSearchName] = React.useState('');
    const [error, setError] = React.useState(null);
    const [copiedId, setCopiedId] = React.useState(null);
    const [addedId, setAddedId] = React.useState(null);
    const [confirmDeleteId, setConfirmDeleteId] = React.useState(null); // item id awaiting 2nd click
    const [publicBusyId, setPublicBusyId] = React.useState(null); // item id whose visibility is saving

    React.useEffect(() => {
        if (!authChecked || !user) return undefined;
        let active = true;
        const userId = user.id;
        // Cache-first: show the stored list immediately (when the "Cache
        // custom items" setting is on), then refresh from the server.
        if (isCustomItemsCacheEnabled()) {
            const cached = readCustomItemsCache(userId);
            if (cached && active) setItems(cached);
        }
        fetch(`${base}/api/v2/custom-items`)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                if (!active) return;
                const list = Array.isArray(data.items) ? data.items : [];
                setItems(list);
                writeCustomItemsCache(userId, list);
            })
            .catch(() => {
                if (active) {
                    // Only surface an error when there was no cached list to
                    // fall back on.
                    if (!readCustomItemsCache(userId)) {
                        setItems([]);
                        setError('load');
                    }
                }
            });
        return () => {
            active = false;
        };
    }, [authChecked, user, base]);

    function refreshItems() {
        const userId = user ? user.id : null;
        return fetch(`${base}/api/v2/custom-items`)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                const list = Array.isArray(data.items) ? data.items : [];
                setItems(list);
                // Mutations refresh through here, so the cache always tracks
                // saves/edits/deletes.
                if (userId) writeCustomItemsCache(userId, list);
            });
    }

    // The management buttons live inside the card, which is a link - stop the
    // click from navigating (same pattern as the builds page's card actions).
    const stop = (fn) => (event) => {
        event.preventDefault();
        event.stopPropagation();
        fn();
    };

    function openEdit(item) {
        router.push(`${base}/custom-items/${encodeURIComponent(item.id)}/edit`);
    }

    function deleteItem(id) {
        fetch(`${base}/api/v2/custom-items/${id}`, { method: 'DELETE' })
            .then((response) => (response.ok ? refreshItems() : Promise.reject(new Error('HTTP ' + response.status))))
            .catch(() => setError('delete'));
    }

    function requestDeleteItem(item) {
        if (confirmDeleteId === item.id) {
            setConfirmDeleteId(null);
            deleteItem(item.id);
            return;
        }
        setConfirmDeleteId(item.id);
        setTimeout(() => setConfirmDeleteId((cur) => (cur === item.id ? null : cur)), 2500);
    }

    // Public/private switch: public items appear in the custom items database
    // and their share link works for everyone; private items are only visible
    // to their owner.
    function togglePublic(item) {
        if (publicBusyId) return;
        setPublicBusyId(item.id);
        setError(null);
        fetch(`${base}/api/v2/custom-items/${item.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isPublic: !item.isPublic }),
        })
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                const updated = data && data.item ? data.item : { ...item, isPublic: !item.isPublic };
                // Update the list in place (and the cache) so the card's
                // badge/button flip without refetching the whole list.
                setItems((prev) => {
                    if (!prev) return prev;
                    const list = prev.map((cur) => (cur.id === item.id ? { ...cur, ...updated } : cur));
                    if (user) writeCustomItemsCache(user.id, list);
                    return list;
                });
            })
            .catch(() => setError('visibility'))
            .finally(() => setPublicBusyId(null));
    }

    function copyShareLink(item) {
        const url = `${window.location.origin}${base}/custom-items/${item.id}`;
        navigator.clipboard
            .writeText(url)
            .then(() => {
                setCopiedId(item.id);
                setTimeout(() => setCopiedId((current) => (current === item.id ? null : current)), 1500);
            })
            .catch(() => {});
    }

    // Adds the custom item to the builder's build list (localStorage) so it
    // can be equipped on /builder. Only the owner's browser has the item, so
    // the build list import works exactly like it does for regular items.
    function addToBuild(item) {
        try {
            const raw = window.localStorage.getItem('sts.buildList.v1');
            const list = raw ? JSON.parse(raw) : [];
            if (!Array.isArray(list)) return;
            if (!list.some((entry) => (typeof entry === 'string' ? entry : entry.name) === item.name)) {
                list.push({ name: item.name, type: item.type });
                window.localStorage.setItem('sts.buildList.v1', JSON.stringify(list));
            }
            setAddedId(item.id);
            setTimeout(() => setAddedId((current) => (current === item.id ? null : current)), 1500);
        } catch (e) {}
    }

    // Name search over the user's own items. The list is fully loaded, so the
    // filter is client-side; the field matches the database pages' search.
    const visibleItems = React.useMemo(() => {
        if (!items) return null;
        const query = searchName.trim().toLowerCase();
        return query ? items.filter((item) => item.name.toLowerCase().includes(query)) : items;
    }, [items, searchName]);

    if (!authChecked) {
        return <CustomItemsSkeleton />;
    }

    if (!user) {
        return (
            <Page as="div" className={styles.page}>
                <Title center>{t('customItems.title')}</Title>
                <div className={styles.loginPrompt}>
                    <p>{t('customItems.loginRequired')}</p>
                    <Button as="a" className={styles.loginBtn} href="/api/auth/discord/login?next=/custom-items">
                        {t('auth.loginWithDiscord')}
                    </Button>
                </div>
            </Page>
        );
    }

    return (
        <Page as="div" className={styles.page}>
            <main className={styles.main}>
                <Title center>{t('customItems.title')}</Title>
                <MyPagesTabs active="custom-items" className={styles.myTabs} />

                <div className={styles.listHeader}>
                    <Title as="h2" className={styles.formTitle}>
                        {t('customItems.myItems.title')} ({visibleItems ? visibleItems.length : 0}
                        {searchName.trim() && items ? ` ${t('customItems.myItems.of')} ${items.length}` : ''})
                    </Title>
                    <Button as="a" className={styles.addBtn} href={`${base}/custom-items/new`}>
                        {t('customItems.form.newTitle')}
                    </Button>
                </div>

                {error === 'load' && <ErrorText>{t('customItems.loadError')}</ErrorText>}
                {error === 'delete' && <ErrorText>{t('customItems.deleteError')}</ErrorText>}
                {error === 'visibility' && <ErrorText>{t('customItems.visibilityError')}</ErrorText>}

                {items === null ? (
                    <div className={styles.itemGrid}>
                        {Array.from({ length: 6 }).map((_, i) => (
                            <CustomItemCardSkeleton key={i} />
                        ))}
                    </div>
                ) : items.length === 0 ? (
                    <Muted>
                        <SpookyArt
                            name="spooky_assets_0006"
                            width={128}
                            style={{ display: 'block', margin: '0 auto 10px' }}
                        />
                        {t('customItems.myItems.empty')}
                    </Muted>
                ) : (
                    <>
                        <Input
                            variant="search"
                            type="text"
                            className={dbStyles.searchName}
                            value={searchName}
                            onChange={(e) => setSearchName(e.target.value)}
                            placeholder={t('customItems.search.placeholder')}
                            aria-label={t('customItems.myItems.searchAria')}
                        />
                        <div className={sf.filterActions}>
                            <Button className={sf.submitButton} onClick={() => {}}>
                                {t('common.search')}
                            </Button>
                            <Button
                                className={sf.warningButton}
                                onClick={() => setSearchName('')}
                                aria-label={t('customItems.search.resetAria')}
                            >
                                {t('common.reset')}
                            </Button>
                        </div>
                        {visibleItems.length === 0 ? (
                            <Muted>
                                <SpookyArt
                                    name="spooky_assets_0011"
                                    width={128}
                                    style={{ display: 'block', margin: '0 auto 10px' }}
                                />
                                {t('customItems.myItems.noResults')}
                            </Muted>
                        ) : (
                            <div className={`${styles.itemGrid} ${styles.searchResults}`}>
                                {visibleItems.map((item) => (
                                    <CustomItemCard
                                        key={item.id}
                                        item={item}
                                        href={`${base}/custom-items/${item.id}/edit`}
                                        heart={
                                            <CustomItemHeart
                                                itemId={item.id}
                                                favourite={item.myFavourite}
                                                count={item.favouriteCount}
                                                user={user}
                                            />
                                        }
                                        topRight={
                                            <>
                                                <button
                                                    type="button"
                                                    className={`${styles.copyLinkIconBtn}${
                                                        copiedId === item.id ? ` ${styles.copyLinkIconBtnDone}` : ''
                                                    }`}
                                                    onClick={stop(() => copyShareLink(item))}
                                                    aria-label={
                                                        copiedId === item.id ? t('common.copied') : t('common.copyLink')
                                                    }
                                                    title={copiedId === item.id ? t('common.copied') : t('common.copyLink')}
                                                >
                                                    <svg
                                                        viewBox="0 0 24 24"
                                                        width="15"
                                                        height="15"
                                                        fill="none"
                                                        stroke="currentColor"
                                                        strokeWidth="2"
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                        aria-hidden="true"
                                                    >
                                                        {copiedId === item.id ? (
                                                            <path d="M4 12.5l5 5L20 6.5" />
                                                        ) : (
                                                            <>
                                                                <rect x="9" y="9" width="11" height="11" rx="1.5" />
                                                                <path d="M5 15V5.5A1.5 1.5 0 0 1 6.5 4H16" />
                                                            </>
                                                        )}
                                                    </svg>
                                                </button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className={styles.editIconBtn}
                                                    onClick={stop(() => openEdit(item))}
                                                    aria-label={`${t('common.edit')} ${item.name}`}
                                                    title={t('common.edit')}
                                                >
                                                    <EditIcon />
                                                </Button>
                                            </>
                                        }
                                        actions={
                                            <div className={styles.cardActions}>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className={`${styles.rowBtn}${
                                                        item.isPublic ? ` ${styles.rowBtnPublic}` : ''
                                                    }`}
                                                    onClick={stop(() => togglePublic(item))}
                                                    disabled={publicBusyId === item.id}
                                                    title={
                                                        item.isPublic
                                                            ? t('database.unpublish')
                                                            : t('database.publicise')
                                                    }
                                                >
                                                    {item.isPublic
                                                        ? t('database.publicBadge')
                                                        : t('database.publicise')}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className={styles.rowBtn}
                                                    onClick={stop(() => addToBuild(item))}
                                                >
                                                    {addedId === item.id
                                                        ? t('customItems.myItems.added')
                                                        : t('customItems.myItems.addToBuild')}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className={`${styles.rowBtn} ${styles.rowBtnDanger}`}
                                                    onClick={stop(() => requestDeleteItem(item))}
                                                >
                                                    {confirmDeleteId === item.id
                                                        ? t('customItems.confirm')
                                                        : t('common.delete')}
                                                </Button>
                                            </div>
                                        }
                                    />
                                ))}
                            </div>
                        )}
                    </>
                )}
            </main>
        </Page>
    );
}
