import styles from '../../styles/Items.module.css';
import CharmFormatter from '../../utils/items/charmFormatter';
import { displayTier } from '../../utils/items/tierDisplay';
import { locationText } from '../../utils/items/locationDisplay';
import { useLocationIds } from './locationIdsContext';
import ItemHistoryPanel from './itemHistoryPanel';
import TileAuthor from './tileAuthor';
import LoreText from './loreText';
import { renderObfuscated } from './obfuscatedText';
import TranslatableText from '../translatableText';
import React from 'react';
import { useLowResource } from '../lowResourceContext';
import { useBuildList } from './buildListContext';
import { useBuildListEnabled } from './buildListEnabledContext';
import { useHideObtainment } from './hideObtainmentContext';
import { useHideLore } from './hideLoreContext';
import { useItemFavourites } from './itemFavouritesContext';
import { getMappedSpriteClass } from '../../utils/items/spritesheetMap';
import { getSpriteStyle, hasSpriteClass } from '../../utils/items/spritePositions';
import { useItemSpriteMap } from '../useItemSpriteMap';
import { locationStyle } from '../../utils/items/locationColor';
import { CHARM_TRADERS_WIKI, charmTradersFor, wikiHref } from '../../utils/items/charmWiki';
import { useCharmTraders } from './charmTradersContext';
import { useTranslation } from '../useTranslation';

function camelCase(str) {
    if (!str) return '';
    return str
        .replaceAll("'", '')
        .replace(/(?:^\w|[A-Z]|\b\w)/g, function (word, index) {
            return index == 0 ? word.toLowerCase() : word.toUpperCase();
        })
        .replace(/\s+/g, '');
}

function makePowerString(power, t) {
    return (
        <span>
            {t('items.searchForm.charmPower')}: <span className={styles.masterworkStar}>{'★'.repeat(power)}</span>
        </span>
    );
}

function makeClassString(className) {
    // Custom charm items have no class; leave the class label out then.
    if (!className) return null;
    return <span className={styles[className.toLowerCase()]}>{className}</span>;
}

function getImageName(charmTier, charmClass, charmPower) {
    // Custom charm items have no class: fall back to the plain charm sprite.
    const cls = charmClass || 'Generalist';
    if (charmTier == 'Epic') {
        return `Epic-Charm-${charmPower}`;
    }
    return `${cls == 'Alchemist' ? 'Alch' : cls == 'Generalist' ? 'Gen' : cls}-Charm${charmTier == 'Base' ? '' : `-${charmTier}`}-${charmPower}`;
}

function getCharmSheetClass(charmName) {
    return `monumenta-${charmName.replaceAll(' ', '-').replaceAll('_', '-').replaceAll("'", '').trim()}`;
}

// The sprite CSS has thousands of classes, so walking every stylesheet for
// each lookup added up fast when many charm tiles mounted at once (scrolling
// the item grid). Collect the class names once and cache them.
let spriteClassNames = null;
function collectSpriteClassNames() {
    const names = new Set();
    try {
        for (const sheet of document.styleSheets) {
            let rules;
            try {
                rules = sheet.cssRules;
            } catch (e) {
                // Cross-origin stylesheets (e.g., CDN bootstrap) throw on cssRules.
                continue;
            }
            if (!rules) continue;
            for (const rule of rules) {
                const text = rule && rule.selectorText;
                if (!text) continue;
                if (/^\.[A-Za-z0-9_][A-Za-z0-9_-]*$/.test(text)) names.add(text.slice(1));
            }
        }
    } catch (e) {}
    return names;
}

function doesStyleExist(className) {
    if (spriteClassNames === null) spriteClassNames = collectSpriteClassNames();
    return spriteClassNames.has(className);
}

function CharmTile(data) {
    const item = data.item;
    const t = useTranslation();
    const [cssClass, setCssClass] = React.useState(getCharmSheetClass(item.name));
    const [baseBackgroundClass, setBaseBackgroundClass] = React.useState('monumenta-charms');
    const spriteMap = useItemSpriteMap();
    const { lowRes } = useLowResource();
    const { hidden: hideObtainment } = useHideObtainment();
    const { hidden: hideLore } = useHideLore();
    const { useIds: locationIds } = useLocationIds();
    const { show: showCharmTraders } = useCharmTraders();
    const { items: listItems, toggleItem } = useBuildList();
    const { enabled: buildListEnabled } = useBuildListEnabled();
    const { favouriteSet, authenticated, enabled, toggle: toggleFavourite } = useItemFavourites();

    let formattedCharm = CharmFormatter.formatCharm(item.stats, item.statColors);
    // Sellers only exist for the basic charms the wiki's trader list covers.
    const charmTraders = showCharmTraders ? charmTradersFor(item) : [];
    // Which coordinate box was just copied, so it can flash "Copied!".
    const [copiedCoords, setCopiedCoords] = React.useState(null);
    const copiedCoordsTimeoutRef = React.useRef(null);
    React.useEffect(
        () => () => {
            if (copiedCoordsTimeoutRef.current) clearTimeout(copiedCoordsTimeoutRef.current);
        },
        []
    );
    function copyCoords(coords) {
        if (!navigator.clipboard) return;
        navigator.clipboard.writeText(coords).then(
            () => {
                setCopiedCoords(coords);
                if (copiedCoordsTimeoutRef.current) clearTimeout(copiedCoordsTimeoutRef.current);
                copiedCoordsTimeoutRef.current = setTimeout(() => setCopiedCoords(null), 1800);
            },
            () => {}
        );
    }

    React.useEffect(() => {
        // Prefer the explicit mapping generated from the texture pack.
        const mappedClass = getMappedSpriteClass(spriteMap, item.name);
        if (mappedClass && (hasSpriteClass(mappedClass) || doesStyleExist(mappedClass))) {
            setBaseBackgroundClass('monumenta-items');
            setCssClass(mappedClass);
            return;
        }
        if (mappedClass && !spriteMap) {
            // Map still loading (stale cache or first fetch); the class was
            // found via the already-loaded map, so use it.
            setBaseBackgroundClass('monumenta-items');
            setCssClass(mappedClass);
            return;
        }

        // The charm doesn't have its own texture on the itemsheet, and must be defaulted to the default charms.
        setBaseBackgroundClass('monumenta-charms');
        if (!doesStyleExist(getCharmSheetClass(item.name))) {
            setCssClass(`monumenta-${getImageName(item.tier, item.class_name, item.power)}`);
        } else {
            setCssClass(getCharmSheetClass(item.name));
        }
    }, [item.name, item.tier, item.class_name, item.power, spriteMap]);

    return (
        <div className={`${styles.itemTile} ${data.hidden ? styles.hidden : ''}`}>
            {buildListEnabled && data.showListButton && (
                <button
                    type="button"
                    className={`${styles.listAddButton}${listItems.includes(item.name) ? ` ${styles.listAddButtonOn}` : ''}`}
                    onClick={() => toggleItem(item.name, item.type)}
                    aria-label={
                        listItems.includes(item.name)
                            ? `${t('common.remove')} ${item.name} ${t('items.buildList.fromBuildList')}`
                            : `${t('common.add')} ${item.name} ${t('items.buildList.toBuildList')}`
                    }
                >
                    {listItems.includes(item.name) ? '✓' : '+'}
                </button>
            )}
            {enabled && data.showFavouriteButton && (
                <button
                    type="button"
                    className={`${styles.favouriteButton}${favouriteSet.has(item.name) ? ` ${styles.favouriteButtonOn}` : ''}`}
                    onClick={() =>
                        authenticated
                            ? toggleFavourite(item.name)
                            : (window.location.href = `/api/auth/discord/login?next=${encodeURIComponent(
                                  window.location.pathname + window.location.search
                              )}`)
                    }
                    aria-label={
                        favouriteSet.has(item.name)
                            ? `${t('common.remove')} ${item.name} ${t('items.favourite.fromFavourites')}`
                            : authenticated
                              ? `${t('common.add')} ${item.name} ${t('items.favourite.toFavourites')}`
                              : t('items.favourite.login')
                    }
                    title={
                        favouriteSet.has(item.name)
                            ? `${t('common.remove')} ${t('items.favourite.fromFavourites')}`
                            : `${t('common.add')} ${t('items.favourite.toFavourites')}`
                    }
                >
                    <svg viewBox="0 0 512 512" width="15" height="15" aria-hidden="true">
                        <path
                            fill={favouriteSet.has(item.name) ? 'currentColor' : 'none'}
                            stroke="currentColor"
                            strokeWidth="36"
                            d="M47.6 300.4 228.3 469.1c7.5 7 17.4 10.9 27.7 10.9s20.2-3.9 27.7-10.9L464.4 300.4c30.4-28.3 47.6-68 47.6-109.5v-5.8c0-69.9-50.5-129.5-119.4-141C347 36.5 300.6 51.4 268 84L256 96.5 244 84c-32.6-32.6-79-47.5-124.6-39.9C50.5 55.6 0 115.2 0 185.1v5.8c0 41.5 17.2 81.2 47.6 109.5z"
                        />
                    </svg>
                </button>
            )}
            <div className={styles.imageIcon}>
                {lowRes ? (
                    <div className={styles.lowResIcon}></div>
                ) : (
                    <div
                        className={[baseBackgroundClass, cssClass].join(' ')}
                        style={getSpriteStyle(cssClass)}
                    ></div>
                )}
            </div>
            <span
                style={locationStyle(item)}
                className={`${styles[camelCase(item.location)]} ${styles[camelCase(item.tier)]} ${styles.name}`}
            >
                <a href={wikiHref(item.name, item)} target="_blank" rel="noreferrer">
                    {item.name}
                </a>
            </span>
            <span className={styles.infoText}>
                <TranslatableText identifier="items.type.charm"></TranslatableText>
            </span>
            {item['original_item'] ? (
                <span className={styles.infoText}>{`${t('items.skinFor')} ${item['original_item']} `}</span>
            ) : (
                ''
            )}
            <span className={styles.infoText}>
                {makePowerString(item.power, t)}
                {/* Custom charm items carry no class; drop the label then. */}
                {item.class_name && <> - {makeClassString(item.class_name)}</>}
            </span>
            {formattedCharm}
            <span>
                {item.region && <span className={styles.infoText}>{`${item.region} `}</span>}
                <span className={`${styles[camelCase(item.tier)]} ${styles.gameText}`}>
                    {item.tier && item.tier != 'Base' ? `${displayTier(item.tier)} ` : ''}
                    {t('items.type.charm')}
                </span>
            </span>
            {item.location && (
                <span style={locationStyle(item)} className={`${styles[camelCase(item.location)]} ${styles.gameText}`}>
                    {renderObfuscated(locationText(item, locationIds))}
                </span>
            )}
            {charmTraders.length > 0 && (
                <>
                    <span className={styles.charmTraderLine}>
                        {t('items.charmTraders.soldBy')}{' '}
                        {charmTraders.map((trader, index) => (
                            <React.Fragment key={trader.npc}>
                                {index > 0 ? ' / ' : ''}
                                <a href={`${CHARM_TRADERS_WIKI}#${trader.section}`} target="_blank" rel="noreferrer">
                                    {trader.npc}
                                </a>
                            </React.Fragment>
                        ))}
                    </span>
                    <span className={styles.charmTraderCoords}>
                        {charmTraders.map((trader, index) => (
                            <React.Fragment key={trader.coords}>
                                {index > 0 ? ' / ' : ''}
                                <button
                                    type="button"
                                    className={styles.charmTraderCoordsButton}
                                    onClick={() => copyCoords(trader.coords)}
                                    title={t('items.charmTraders.copyCoords')}
                                    aria-label={`${t('items.charmTraders.copyCoords')}: ${trader.coords}`}
                                >
                                    {copiedCoords === trader.coords ? t('common.copied') : `[${trader.coords}]`}
                                </button>
                            </React.Fragment>
                        ))}
                    </span>
                </>
            )}
            {item.lore ? <LoreText text={item.lore} className={styles.infoText} questOnly={hideLore} /> : ''}
            {!hideObtainment && (
                <>
                    {item.extras?.poi ? (
                        <p className={`${styles.infoText} m-0`}>{`${t('items.foundIn')} ${item.extras.poi}`}</p>
                    ) : (
                        ''
                    )}
                    {item.extras?.notes ? <p className={`${styles.infoText} m-0`}>{`${item.extras.notes}`}</p> : ''}
                </>
            )}
            <ItemHistoryPanel summary={data.history} historyKey={data.historyKey} currentItem={item} />
            {data.authorName ? <TileAuthor name={data.authorName} avatar={data.authorAvatar} /> : null}
        </div>
    );
}

export default React.memo(CharmTile);
