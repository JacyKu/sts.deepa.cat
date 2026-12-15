import Enchants from './enchants';
import LoreText from './loreText';
import ItemHistoryPanel from './itemHistoryPanel';
import TileAuthor from './tileAuthor';
import { renderObfuscated } from './obfuscatedText';
import { displayTier } from '../../utils/items/tierDisplay';
import { locationText } from '../../utils/items/locationDisplay';
import { useLocationIds } from './locationIdsContext';
import styles from '../../styles/Items.module.css';
import TranslatableText from '../translatableText';
import React from 'react';
import { getMappedSpriteClass, isKnownSpriteToken, normalizeSpriteToken } from '../../utils/items/spritesheetMap';
import { getSpriteStyle } from '../../utils/items/spritePositions';
import { useItemSpriteMap } from '../useItemSpriteMap';
import { getMinecraftTextureKey } from '../../utils/items/minecraftFallback';
import { locationStyle } from '../../utils/items/locationColor';
import { useHideLore } from './hideLoreContext';
import { useHideObtainment } from './hideObtainmentContext';
import { useLowResource } from '../lowResourceContext';
import { useBuildList } from './buildListContext';
import { useBuildListEnabled } from './buildListEnabledContext';
import { useItemFavourites } from './itemFavouritesContext';
import { useTranslation } from '../useTranslation';

function camelCase(str, upper) {
    if (!str) return '';
    return str
        .replaceAll("'", '')
        .replace(/(?:^\w|[A-Z]|\b\w)/g, function (word, index) {
            return index == 0 && !upper ? word.toLowerCase() : word.toUpperCase();
        })
        .replace(/\s+/g, '');
}

function getItemType(item) {
    if (item.type != undefined) {
        return camelCase(item.type);
    }
    return 'misc';
}

function getItemsheetClass(itemName) {
    return `monumenta-${camelCase(
        itemName
            .replace(/^EX\s+/, '') // EX items share the base item's texture
            .replaceAll('-', '')
            .replaceAll('.', '')
            .replaceAll("'", '')
            .replace(/\(.*\)/g, '')
            .trim()
            .replaceAll(' ', '-')
            .replaceAll('_', '-')
            .toLowerCase(),
        true
    )}`;
}

function doesNameContainNonASCII(name) {
    for (let i = 0; i < name.length; i++) {
        if (name.charCodeAt(i) > 127) {
            return true;
        }
    }
    return false;
}

function resolveSpriteClasses(item, name, spriteMap) {
    // Custom items carry their chosen texture directly; regular items go
    // through the sprite map (preferred) or the legacy name heuristic.
    // A token that no longer exists in the map (dropped by a later
    // spritesheet import) falls back to the name-based mapping.
    const tokenClass =
        item.textureToken && (!spriteMap || isKnownSpriteToken(spriteMap, item.textureToken))
            ? `monumenta-${normalizeSpriteToken(item.textureToken)}`
            : null;
    if (tokenClass) {
        return { baseBackgroundClass: 'monumenta-items', cssClass: tokenClass };
    }
    const mappedClass = getMappedSpriteClass(spriteMap, name) || getMappedSpriteClass(spriteMap, item.name);
    if (mappedClass) {
        return { baseBackgroundClass: 'monumenta-items', cssClass: mappedClass };
    }

    // While the sprite map is still loading, fall back to the legacy class-name heuristic.
    if (!spriteMap) {
        return { baseBackgroundClass: 'monumenta-items', cssClass: getItemsheetClass(item.name) };
    }

    // Otherwise, default to a minecraft texture.
    return {
        baseBackgroundClass: 'minecraft',
        cssClass: `minecraft-${getMinecraftTextureKey(item['base_item'])}`,
    };
}

function ItemTile(data) {
    const item = data.item;
    const t = useTranslation();
    const { hidden: hideLore } = useHideLore();
    const { hidden: hideObtainment } = useHideObtainment();
    const { useIds: locationIds } = useLocationIds();
    const { lowRes } = useLowResource();
    const { items: listItems, toggleItem } = useBuildList();
    const { enabled: buildListEnabled } = useBuildListEnabled();
    const { favouriteSet, authenticated, enabled, toggle: toggleFavourite } = useItemFavourites();
    const spriteMap = useItemSpriteMap();

    // If the item name has accented characters, they are actually not present in the item's name property,
    // but they are present in the item's key. In that case, set the name to the key.
    if (doesNameContainNonASCII(data.name)) {
        item.name = data.name;
    }

    // Resolve during render rather than in an effect: the old state/effect
    // painted the wrong (heuristic) sprite first and re-rendered the tile once
    // the map resolved, which showed up as a flash on the first item pick.
    const { baseBackgroundClass, cssClass } = resolveSpriteClasses(item, data.name, spriteMap);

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
                className={`${styles[camelCase(item.location)]} ${item.tier == 'Tier 3' && item.region == 'Ring' ? styles['tier5'] : styles[camelCase(item.tier)]} ${styles.name}`}
            >
                <a
                    href={`https://monumenta.wiki.gg/wiki/${item.name
                        .replace(/\(.*\)/g, '')
                        .trim()
                        .replaceAll(' ', '_')}`}
                    target="_blank"
                    rel="noreferrer"
                >
                    {item.name}
                </a>
            </span>
            <span className={styles.infoText}>
                <TranslatableText identifier={`items.type.${getItemType(item)}`}></TranslatableText>
                {item['base_item'] ? ` - ${item['base_item']} ` : ''}
            </span>
            {item['original_item'] ? (
                <span className={styles.infoText}>{`${t('items.skinFor')} ${item['original_item']} `}</span>
            ) : (
                ''
            )}
            <Enchants item={item}></Enchants>
            <span>
                <span className={styles.infoText}>{`${item.region ? item.region : ''} `}</span>
                <span className={`${styles[camelCase(item.tier)]} ${styles.gameText}`}>{displayTier(item.tier)}</span>
            </span>
            <span style={locationStyle(item)} className={`${styles[camelCase(item.location)]} ${styles.gameText}`}>
                {renderObfuscated(locationText(item, locationIds))}
            </span>
            {item.lore ? <LoreText text={item.lore} className={styles.infoText} questOnly={hideLore} /> : ''}
            {!hideObtainment && (
                <>
                    {item.extras?.poi ? (
                        <p className={`${styles.infoText} m-0`}>{`${t('items.foundIn')} ${item.extras.poi}`}</p>
                    ) : (
                        ''
                    )}
                    {item.extras?.notes ? <p className={`${styles.infoText} m-0`}>{item.extras.notes}</p> : ''}
                </>
            )}
            <ItemHistoryPanel summary={data.history} historyKey={data.historyKey} currentItem={item} />
            {data.authorName ? <TileAuthor name={data.authorName} avatar={data.authorAvatar} /> : null}
        </div>
    );
}

export default React.memo(ItemTile);
