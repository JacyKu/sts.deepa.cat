'use client';

import { Page, Title } from '../ui';
import styles from '../../styles/CustomItems.module.css';
import { CustomItemCardSkeleton } from './customItemsSkeleton';
import { useTranslation } from '../useTranslation';

// Loading placeholder for /custom-items/[id]: same page/main wrapper and
// single .customItem card the share view renders (heart + copy actions, no
// edit pencil).
export default function CustomItemSkeleton() {
    const t = useTranslation();
    return (
        <Page as="div" className={styles.page} data-page-motion-skeleton="">
            <main className={styles.main}>
                <Title center>{t('customItems.view.title')}</Title>
                <CustomItemCardSkeleton copy={false} edit={false} />
            </main>
        </Page>
    );
}
