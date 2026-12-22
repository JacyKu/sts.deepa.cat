'use client';

import itemsStyles from '../../styles/Items.module.css';
import styles from '../../styles/History.module.css';
import { useTranslation } from '../useTranslation';
import { ChangesTabs } from '../databaseTabs';

// Loading placeholder for /runestones/changes: title, summary line and run
// cards matching the real page's geometry.
export default function RunestoneChangesSkeleton() {
    const t = useTranslation();
    return (
        <div className={itemsStyles.container} data-page-motion-skeleton="">
            <main className={itemsStyles.main}>
                <h1>{t('runestones.changes.title')}</h1>
                <ChangesTabs active="runestones" />
                <div className={`${itemsStyles.skeleton} ${styles.skeletonSummary}`} />
                <div className={styles.groupList}>
                    {Array.from({ length: 4 }).map((_, i) => (
                        <div key={i} className={styles.skeletonRunCard}>
                            <div className={`${itemsStyles.skeleton} ${styles.skeletonLine}`} />
                            <div className={`${itemsStyles.skeleton} ${styles.skeletonLineShort}`} />
                        </div>
                    ))}
                </div>
            </main>
        </div>
    );
}
