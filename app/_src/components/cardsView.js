'use client';

import React from 'react';
import styles from '../styles/Cards.module.css';
import { useTranslation } from './useTranslation';
import SelectInput from './items/selectInput';

const TIER_ORDER = ['Normal', 'Elite', 'Boss', 'Token'];
const TYPE_ORDER = ['Mob', 'Artifact', 'Spell'];

function manaValue(cost) {
    const text = String(cost || '');
    const numbers = text.match(/\d+/g) || [];
    return numbers.reduce((total, value) => total + Number(value || 0), 0) + text.replace(/\d/g, '').length;
}

function CardTile({ card }) {
    const t = useTranslation();
    const tierClass = styles[`tier${card.tier}`] || styles.tierNormal;

    return (
        <article className={`${styles.card} ${tierClass}`}>
            <div className={styles.cardTop}>
                <span className={styles.cost} aria-label={t('cards.cost')}>
                    {card.cost || '0'}
                </span>
                <span className={styles.tier}>{card.tier}</span>
            </div>
            <h2 className={styles.cardName}>{card.name}</h2>
            <p className={styles.cardType}>{card.tierRaw || `${card.tier} ${card.type}`}</p>
            {card.species.length ? (
                <p className={styles.species}>{card.species.join(' · ')}</p>
            ) : null}
            {card.description ? <p className={styles.cardText}>{card.description}</p> : null}
            {card.power !== null || card.health !== null ? (
                <div className={styles.stats}>
                    {card.power !== null ? (
                        <span className={styles.stat}>
                            <span className={styles.statLabel}>{t('cards.power')}</span>
                            {card.power}
                        </span>
                    ) : null}
                    {card.health !== null ? (
                        <span className={styles.stat}>
                            <span className={styles.statLabel}>{t('cards.health')}</span>
                            {card.health}
                        </span>
                    ) : null}
                </div>
            ) : null}
        </article>
    );
}

export default function CardsView({ cards }) {
    const t = useTranslation();
    const [query, setQuery] = React.useState('');
    const [type, setType] = React.useState('all');
    const [tier, setTier] = React.useState('all');
    const [sort, setSort] = React.useState('name');

    const typeOptions = React.useMemo(() => {
        const counts = new Map();
        for (const card of cards) counts.set(card.type, (counts.get(card.type) || 0) + 1);
        return [
            { value: 'all', label: t('cards.allTypes') },
            ...TYPE_ORDER.filter((name) => counts.has(name)).map((name) => ({
                value: name,
                label: `${name} (${counts.get(name)})`,
            })),
        ];
    }, [cards, t]);

    const tierOptions = React.useMemo(() => {
        const counts = new Map();
        for (const card of cards) counts.set(card.tier, (counts.get(card.tier) || 0) + 1);
        return [
            { value: 'all', label: t('cards.allTiers') },
            ...TIER_ORDER.filter((name) => counts.has(name)).map((name) => ({
                value: name,
                label: `${name} (${counts.get(name)})`,
            })),
        ];
    }, [cards, t]);

    const visible = React.useMemo(() => {
        const needle = query.trim().toLowerCase();
        const filtered = cards.filter((card) => {
            if (type !== 'all' && card.type !== type) return false;
            if (tier !== 'all' && card.tier !== tier) return false;
            if (!needle) return true;
            return `${card.name} ${card.description} ${card.type} ${card.tier} ${card.species.join(' ')}`
                .toLowerCase()
                .includes(needle);
        });

        return [...filtered].sort((a, b) => {
            if (sort === 'cost') {
                return manaValue(a.cost) - manaValue(b.cost) || a.name.localeCompare(b.name);
            }
            if (sort === 'power') {
                return (b.power ?? -1) - (a.power ?? -1) || a.name.localeCompare(b.name);
            }
            if (sort === 'health') {
                return (b.health ?? -1) - (a.health ?? -1) || a.name.localeCompare(b.name);
            }
            return a.name.localeCompare(b.name);
        });
    }, [cards, query, type, tier, sort]);

    const filtersActive = query.trim() !== '' || type !== 'all' || tier !== 'all';

    return (
        <main className={styles.page}>
            <h1 className={styles.title}>{t('cards.title')}</h1>
            <p className={styles.description}>{t('cards.description')}</p>
            <p className={styles.count}>
                {t('cards.showing')
                    .replace('{visible}', String(visible.length))
                    .replace('{total}', String(cards.length))}
            </p>

            <div className={styles.filters}>
                <label className={styles.searchField}>
                    <input
                        type="text"
                        className={styles.input}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={t('cards.searchPlaceholder')}
                        aria-label={t('cards.search')}
                    />
                </label>
                <div className={styles.filterField}>
                    <SelectInput
                        name="card-type"
                        floatingLabel={t('cards.type')}
                        sortableStats={typeOptions}
                        value={type}
                        onChange={(option) => setType(option ? option.value : 'all')}
                    />
                </div>
                <div className={styles.filterField}>
                    <SelectInput
                        name="card-tier"
                        floatingLabel={t('cards.tier')}
                        sortableStats={tierOptions}
                        value={tier}
                        onChange={(option) => setTier(option ? option.value : 'all')}
                    />
                </div>
                <div className={styles.filterField}>
                    <SelectInput
                        name="card-sort"
                        floatingLabel={t('cards.sort')}
                        sortableStats={[
                            { value: 'name', label: t('cards.sortName') },
                            { value: 'cost', label: t('cards.sortCost') },
                            { value: 'power', label: t('cards.sortPower') },
                            { value: 'health', label: t('cards.sortHealth') },
                        ]}
                        value={sort}
                        onChange={(option) => setSort(option ? option.value : 'name')}
                    />
                </div>
            </div>

            {filtersActive ? (
                <button
                    type="button"
                    className={styles.clear}
                    onClick={() => {
                        setQuery('');
                        setType('all');
                        setTier('all');
                    }}
                >
                    {t('cards.clearFilters')}
                </button>
            ) : null}

            {visible.length ? (
                <div className={styles.grid}>
                    {visible.map((card) => (
                        <CardTile key={card.id} card={card} />
                    ))}
                </div>
            ) : (
                <p className={styles.empty}>{t('cards.noResults')}</p>
            )}
        </main>
    );
}
