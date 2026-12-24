'use client';

import { Page, Title } from '../ui';
import MyPagesTabs from '../databaseTabs';
import itemsStyles from '../../styles/Items.module.css';
import styles from '../../styles/CustomItems.module.css';
import { useTranslation } from '../useTranslation';

const blockClass = (extra = '') =>
    [itemsStyles.skeleton, styles.skeletonBlock, extra].filter(Boolean).join(' ');

// One placeholder custom-item card, mirroring the real .customItem markup.
// My Items shows the heart, copy and edit buttons plus the actions row; the
// share view shows the heart and actions; favourites show only the heart.
export function CustomItemCardSkeleton({
    heart = true,
    copy = true,
    edit = true,
    actions = true,
    actionCount = 2,
}) {
    const hasTopButtons = heart || copy || edit;
    return (
        <div className={styles.customItem} data-page-motion-skeleton="">
            <div className={styles.cardTop}>
                <div className={blockClass(styles.skeletonCardTitle)} />
                {hasTopButtons && (
                    <span className={styles.cardTopBtns}>
                        {heart && <div className={blockClass(styles.skeletonCardHeart)} />}
                        {copy && <div className={blockClass(styles.skeletonCardIconBtn)} />}
                        {edit && <div className={blockClass(styles.skeletonCardIconBtn)} />}
                    </span>
                )}
            </div>
            <div className={styles.cardTags}>
                <div className={blockClass(styles.skeletonCardTag)} />
            </div>
            <div className={styles.cardBody}>
                <div className={blockClass(styles.skeletonCardIcon)} />
                <div className={styles.skeletonCardLines}>
                    <div className={blockClass(styles.skeletonCardLine)} />
                    <div className={blockClass(styles.skeletonCardLine)} />
                    <div className={blockClass(styles.skeletonCardShort)} />
                </div>
            </div>
            <div className={styles.cardBottom}>
                <span className={styles.skeletonAuthor}>
                    <span className={blockClass(styles.skeletonCardAvatar)} />
                    <span className={blockClass(styles.skeletonCardAuthor)} />
                </span>
                <span className={blockClass(styles.skeletonCardDate)} />
            </div>
            {actions && (
                <div className={styles.cardActions}>
                    <div className={blockClass(styles.skeletonCardBtn)} />
                    {actionCount > 1 && <div className={blockClass(styles.skeletonCardBtnShort)} />}
                </div>
            )}
        </div>
    );
}

// The filter controls and card grid shared by the My Items page and its
// loading skeleton, so the controls keep their place while the list loads.
export function CustomItemsListSkeleton({ showNewItem = true, cardProps = {} }) {
    return (
        <>
            <div className={blockClass(styles.skeletonSortControl)} />
            <div className={blockClass(styles.skeletonFilterRow)} />
            <div className={blockClass(styles.skeletonToolbarBtn)} />
            <div className={blockClass(styles.skeletonSearch)} />
            <div className={styles.skeletonActionRow}>
                <div className={blockClass(styles.skeletonActionBtn)} />
                <div className={blockClass(styles.skeletonActionBtn)} />
            </div>
            {showNewItem && (
                <div className={styles.newItemRow}>
                    <div className={blockClass(styles.skeletonNewBtn)} />
                </div>
            )}
            <div className={`${styles.itemGrid} ${styles.searchResults}`}>
                {Array.from({ length: 6 }).map((_, i) => (
                    <CustomItemCardSkeleton key={i} {...cardProps} />
                ))}
            </div>
        </>
    );
}

// Loading placeholder for /custom-items: title, My Pages switcher and the
// same control rows + card grid the loaded page renders.
export default function CustomItemsSkeleton() {
    const t = useTranslation();
    return (
        <Page data-page-motion-skeleton="">
            <Title>{t('customItems.title')}</Title>
            <MyPagesTabs active="custom-items" />
            <div className={styles.main}>
                <CustomItemsListSkeleton />
            </div>
        </Page>
    );
}

// Loading placeholder for the separate create/edit custom item page: title,
// My Pages switcher and the editor form slab (max-width 820).
export function CustomItemEditorSkeleton() {
    const t = useTranslation();
    return (
        <Page data-page-motion-skeleton="">
            <Title>{t('customItems.title')}</Title>
            <MyPagesTabs active="custom-items" />
            <div className={styles.main}>
                <div className={blockClass(styles.skeletonForm)} />
            </div>
        </Page>
    );
}
