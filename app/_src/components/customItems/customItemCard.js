'use client';

import React from 'react';
import Link from 'next/link';
import { Badge, Card } from '../ui';
import styles from '../../styles/CustomItems.module.css';
import StatFormatter from '../../utils/items/statFormatter';
import { formatDateString } from '../../utils/dateFormat';
import { getMappedSpriteClass, isKnownSpriteToken, normalizeSpriteToken } from '../../utils/items/spritesheetMap';
import { getSpriteStyle } from '../../utils/items/spritePositions';
import { useItemSpriteMap } from '../useItemSpriteMap';
import { getMinecraftTextureKey } from '../../utils/items/minecraftFallback';
import { useTranslation } from '../useTranslation';

// Custom items store a spritesheet token; if a later spritesheet import
// dropped it, fall back to the item's name mapping / base texture so the
// card never renders a wrong sheet cell.
function useIconClass(item) {
    const spriteMap = useItemSpriteMap();
    if (!item.textureToken) {
        // In-game uploads may have no site sprite: use the vanilla base item.
        if (item.baseItem) return { base: 'minecraft', icon: `minecraft-${getMinecraftTextureKey(item.baseItem)}` };
        return { base: 'monumenta-items', icon: null };
    }
    if (!spriteMap || isKnownSpriteToken(spriteMap, item.textureToken)) {
        return { base: 'monumenta-items', icon: `monumenta-${normalizeSpriteToken(item.textureToken)}` };
    }
    const mapped = getMappedSpriteClass(spriteMap, item.name);
    if (mapped) return { base: 'monumenta-items', icon: mapped };
    if (item.baseItem) return { base: 'minecraft', icon: `minecraft-${getMinecraftTextureKey(item.baseItem)}` };
    return { base: 'monumenta-items', icon: null };
}

function avatarSrc(item) {
    if (!item.authorAvatar) return null;
    // Accounts that picked their Minecraft head as profile picture store a
    // (relative) image URL; otherwise it is a Discord avatar hash.
    if (item.authorAvatar.startsWith('http') || item.authorAvatar.startsWith('/')) return item.authorAvatar;
    return `https://cdn.discordapp.com/avatars/${item.userId}/${item.authorAvatar}.png?size=64`;
}

// The standard custom item card, shared by the My Items list, the share view
// and the favourites list. `href` turns the whole card into a link; the
// `heart`, `topRight` and `actions` slots wrap the standard title / tags /
// body / footer.
export default function CustomItemCard({
    item,
    href = null,
    heart = null,
    topRight = null,
    actions = null,
    authorFallback = null,
    className = '',
}) {
    const t = useTranslation();
    const author = item.authorName || authorFallback || t('customItems.card.you');
    const icon = useIconClass(item);
    // Rendered after mount so the user's date-format preference (stored in
    // the browser) can apply without a hydration mismatch.
    const [created, setCreated] = React.useState('');
    React.useEffect(() => {
        setCreated(formatDateString(item.createdAt));
    }, [item.createdAt]);

    const content = (
        <>
            <div className={styles.cardTop}>
                <div className={styles.cardTitle} title={item.name}>
                    {item.name}
                </div>
                {(heart || topRight) && (
                    <span className={styles.cardTopBtns}>
                        {heart}
                        {topRight}
                    </span>
                )}
            </div>
            <div className={styles.cardTags}>
                <Badge>{item.type}</Badge>
                {!item.isPublic && <Badge variant="danger">{t('customItems.card.privateBadge')}</Badge>}
            </div>
            <div className={styles.cardBody}>
                <div className={styles.imageIcon}>
                    <div
                        className={[icon.base, icon.icon].filter(Boolean).join(' ')}
                        style={getSpriteStyle(icon.icon)}
                    ></div>
                </div>
                <div className={styles.stats}>{StatFormatter.formatStats(item.stats, item.statColors)}</div>
            </div>
            <div className={styles.cardBottom}>
                <span className={styles.author} title={author}>
                    {avatarSrc(item) && (
                        <img
                            className={styles.avatar}
                            src={avatarSrc(item)}
                            alt=""
                            width={24}
                            height={24}
                            loading="lazy"
                            decoding="async"
                        />
                    )}
                    {author}
                </span>
                <span className={styles.date}>{created}</span>
            </div>
            {actions}
        </>
    );

    const cls = `${styles.customItem}${className ? ' ' + className : ''}`;
    function preventCardNavigation(event) {
        const target = event.target;
        const interactive =
            target && typeof target.closest === 'function'
                ? target.closest('button, input, select, textarea, label')
                : null;
        if (interactive) {
            event.preventDefault();
            event.stopPropagation();
        }
    }
    if (href) {
        return (
            <Card as={Link} href={href} className={cls} onClick={preventCardNavigation}>
                {content}
            </Card>
        );
    }
    return <Card className={cls}>{content}</Card>;
}
