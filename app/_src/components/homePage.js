'use client';

import styles from '../styles/Home.module.css';
import Link from 'next/link';
import { getStsBase } from '../utils/base';
import TranslatableText from './translatableText';
import SpookyArt from './spookyArt';
import { useTranslation } from './useTranslation';

export default function HomePage({ itemCount = null }) {
    const t = useTranslation();
    const base = getStsBase();
    const pages = [
        { key: 'items', href: '/items' },
        { key: 'builder', href: '/builder' },
        { key: 'database', href: '/database' },
        { key: 'compare', href: '/compare' },
    ];

    return (
        <div className={styles.container}>
            <main className={styles.main}>
                <div className={styles.frame}>
                    <div className={styles.center}>
                        <SpookyArt name="spooky_assets_0006" width={192} style={{ marginBottom: '0.25rem' }} />
                        <h1 className={styles.title}>Spare the Sympathy</h1>
                        {itemCount !== null && (
                            <p className={styles.stats}>
                                {itemCount.toLocaleString()} {t('index.itemsCatalogued')}
                            </p>
                        )}
                    </div>
                    <div className={styles.cards}>
                        {pages.map((page) => (
                            <Link key={page.key} href={base + page.href} className={styles.card}>
                                <h2>
                                    <TranslatableText identifier={`index.pages.${page.key}.title`}></TranslatableText>
                                </h2>
                                <p>
                                    <TranslatableText
                                        identifier={`index.pages.${page.key}.description`}
                                    ></TranslatableText>
                                </p>
                            </Link>
                        ))}
                    </div>
                </div>
            </main>
        </div>
    );
}
