'use client';

import React from 'react';
import cardStyles from '../styles/Cards.module.css';
import { KEYWORD_COLORS, KEYWORD_NAMES, MANA_INFO, costTokensList } from '../utils/runestoneDeck';
import { useRunestoneAssetUrl } from './runestoneAssetVersion';
import { useTranslation } from './useTranslation';

const COST_IMAGE_BASE = '/runestone-cards/cost';
const ART_IMAGE_BASE = '/runestone-cards/art';

const TYPE_COLORS = {
    Mob: '#e6dcc3',
    Artifact: '#8cc2b4',
    Spell: '#d09edb',
};

const TIER_COLORS = {
    Elite: '#b88e4f',
    Boss: '#bd1c1c',
    Token: '#a6a6a6',
};

const NAME_COLOR_OVERRIDES = {
    222: '#318c66',
};

const KEYWORD_LOOKUP = new Map(
    Object.entries(KEYWORD_COLORS).map(([keyword, color]) => [keyword.toLowerCase(), color])
);

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const KEYWORD_REGEX = new RegExp(
    `\\b(${KEYWORD_NAMES.slice()
        .sort((a, b) => b.length - a.length)
        .map(escapeRegExp)
        .join('|')})\\b`,
    'gi'
);

function formatDescription(description) {
    return String(description || '')
        .replace(/\r\n/g, '\n')
        .replace(/\n{2,}/g, '\n')
        .trim();
}

function nameColorFor(card) {
    if (NAME_COLOR_OVERRIDES[card.id]) return NAME_COLOR_OVERRIDES[card.id];
    return TIER_COLORS[card.tier] || TYPE_COLORS[card.type] || 'inherit';
}

function tokenFor(symbol) {
    if (/\d/.test(symbol)) return { file: `cost_${symbol}`, label: `${symbol} Nihilo` };
    const mana = MANA_INFO[symbol];
    return mana ? { file: mana.file, label: mana.name } : null;
}

function pushKeywordText(nodes, text) {
    if (!text) return;
    for (const piece of text.split(KEYWORD_REGEX)) {
        if (!piece) continue;
        const color = KEYWORD_LOOKUP.get(piece.toLowerCase());
        if (!color) {
            nodes.push(piece);
            continue;
        }
        nodes.push(
            <span
                key={nodes.length}
                className={cardStyles.keyword}
                style={{ '--game-color': color }}
                data-keyword={piece}
            >
                {piece}
            </span>
        );
    }
}

function ManaText({ text }) {
    const assetUrl = useRunestoneAssetUrl();
    const parts = String(text || '').split(/(\{[^}]+\})/g);
    const nodes = [];
    for (const part of parts) {
        const match = part.match(/^\{([^}]+)\}$/);
        const token = match ? tokenFor(match[1]) : null;
        if (!token) {
            pushKeywordText(nodes, part);
            continue;
        }
        const last = nodes.length - 1;
        if (last >= 0 && typeof nodes[last] === 'string') {
            nodes[last] = nodes[last].replace(/ $/, '\u00A0');
        }
        nodes.push(
            <img
                key={nodes.length}
                className={cardStyles.manaIcon}
                src={assetUrl(`${COST_IMAGE_BASE}/${token.file}.png`)}
                alt={token.label}
                title={token.label}
                loading="lazy"
                decoding="async"
            />
        );
    }
    return nodes;
}

// A non-interactive card front used by the alternative-art picker. It shares
// Cards.module.css with the full browser cards so each option previews the
// complete card (name, cost, art/full-card art, rules text, stats and footer)
// at a smaller scale instead of showing only the art crop.
export default function RunestoneCardPreview({ card, artUrl = null, fullCard = false, noShadow = false }) {
    const assetUrl = useRunestoneAssetUrl();
    const t = useTranslation();
    const tokens = costTokensList(card.cost);
    const costLabel = tokens.map((token) => token.label).join(', ');
    const description = formatDescription(card.description);
    const textSizeClass =
        description.length > 300
            ? cardStyles.cardTextVeryLong
            : description.length > 200
              ? cardStyles.cardTextLong
              : '';
    const nameColor = nameColorFor(card);
    const typeColor = TYPE_COLORS[card.type] || 'inherit';
    const headerClass =
        card.type === 'Artifact'
            ? cardStyles.headerArtifact
            : card.tier === 'Normal' && card.type === 'Spell'
              ? cardStyles.headerSpell
              : '';
    const nameLength = String(card.name || '').length;
    const nameClass =
        nameLength > 30
            ? cardStyles.cardNameTiny
            : nameLength > 24
              ? cardStyles.cardNameSmall
              : nameLength > 18
                ? cardStyles.cardNameCompact
                : '';
    const cardArtUrl = artUrl || `${ART_IMAGE_BASE}/${card.id}.webp`;

    return (
        <div
            className={`${cardStyles.card} ${cardStyles.cardFlipped} ${headerClass}`}
            style={{ '--card-accent': card.accent || '#b7a47e' }}
            aria-hidden="true"
        >
            <div className={cardStyles.cardTilt}>
                <div className={cardStyles.cardInner}>
                    <div
                        className={`${cardStyles.cardFront}${fullCard ? ` ${cardStyles.cardFullArt}` : ''}`}
                        style={
                            fullCard
                                ? {
                                      backgroundImage: `url(${assetUrl(cardArtUrl)})`,
                                      '--card-accent': card.accent || '#b7a47e',
                                      ...(noShadow ? { boxShadow: 'none' } : {}),
                                  }
                                : {
                                      '--card-accent': card.accent || '#b7a47e',
                                      ...(noShadow ? { boxShadow: 'none' } : {}),
                                  }
                        }
                    >
                        <header className={cardStyles.cardHeader}>
                            <h2
                                className={`${cardStyles.cardName}${nameClass ? ` ${nameClass}` : ''}`}
                                style={
                                    nameColor && nameColor !== 'inherit'
                                        ? { '--game-color': nameColor }
                                        : undefined
                                }
                            >
                                {card.name}
                            </h2>
                            <span className={cardStyles.cardCost} role="img" aria-label={costLabel}>
                                {tokens.map((token, index) => (
                                    <img
                                        key={`${token.file}-${index}`}
                                        className={cardStyles.costIcon}
                                        src={assetUrl(`${COST_IMAGE_BASE}/${token.file}.png`)}
                                        alt=""
                                        loading="lazy"
                                        decoding="async"
                                    />
                                ))}
                            </span>
                        </header>
                        {!fullCard ? (
                            <img
                                className={cardStyles.cardArt}
                                src={assetUrl(cardArtUrl)}
                                alt=""
                                width={268}
                                height={208}
                                loading="lazy"
                                decoding="async"
                            />
                        ) : null}
                        <div className={cardStyles.cardBody}>
                            {description ? (
                                <p className={`${cardStyles.cardText} ${textSizeClass}`}>
                                    <ManaText text={description} />
                                </p>
                            ) : null}
                            <footer className={cardStyles.cardFooter}>
                                <span className={`${cardStyles.footerStat} ${cardStyles.footerPower}`}>
                                    {card.power !== null && card.power !== undefined ? (
                                        <>
                                            <span className={cardStyles.statLabel}>{t('cards.power')}</span>
                                            <span className={cardStyles.statValue}>{card.power}</span>
                                        </>
                                    ) : null}
                                </span>
                                <div className={cardStyles.cardMeta}>
                                    <span
                                        className={cardStyles.cardType}
                                        style={
                                            typeColor && typeColor !== 'inherit'
                                                ? { '--game-color': typeColor }
                                                : undefined
                                        }
                                    >
                                        {card.tierRaw || `${card.tier} ${card.type}`}
                                    </span>
                                    {card.species?.length ? (
                                        <span className={cardStyles.species}>
                                            {card.species.join(' · ')}
                                        </span>
                                    ) : null}
                                </div>
                                <span className={`${cardStyles.footerStat} ${cardStyles.footerHealth}`}>
                                    {card.health !== null && card.health !== undefined ? (
                                        <>
                                            <span className={cardStyles.statLabel}>{t('cards.health')}</span>
                                            <span className={cardStyles.statValue}>{card.health}</span>
                                        </>
                                    ) : null}
                                </span>
                            </footer>
                            <span className={cardStyles.cardGloss} aria-hidden="true" />
                            <span className={cardStyles.cardFlatEdge} aria-hidden="true" />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
