'use client';

import itemsStyles from '../styles/Items.module.css';
import styles from '../styles/Compare.module.css';
import { Badge, Card, Page, Title } from './ui';
import { useTranslation } from './useTranslation';

// Loading placeholder for /compare: same container, title and two picker
// panels (flex 1 1 360px / max-width 520) the real page renders.
export default function CompareSkeleton() {
    const t = useTranslation();
    return (
        <Page data-page-motion-skeleton="">
            <Title>
                {t('compare.title')}{' '}
                <Badge variant="accent" className={styles.experimentalBadge}>
                    {t('compare.experimental')}
                </Badge>
            </Title>
            <div className={styles.pickers}>
                {['Build A', 'Build B'].map((label) => (
                    <Card key={label} className={styles.picker}>
                        <span className={`${itemsStyles.skeleton} ${styles.skeletonPickerTitle}`} />
                        <div className={styles.pickerRow}>
                            <div className={`${itemsStyles.skeleton} ${styles.skeletonInput}`} />
                            <div className={`${itemsStyles.skeleton} ${styles.skeletonButton}`} />
                        </div>
                    </Card>
                ))}
            </div>
            <div className={`${itemsStyles.skeleton} ${styles.skeletonHint}`} />
        </Page>
    );
}
