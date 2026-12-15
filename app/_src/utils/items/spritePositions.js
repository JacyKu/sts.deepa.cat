import itemsheetPositions from '../../../../public/spritesheets/itemsheet-positions.json';
import minecraftPositions from '../../../../public/spritesheets/minecraft-positions.json';

function hasOwn(map, key) {
    return Object.prototype.hasOwnProperty.call(map, key);
}

export function hasItemSpriteToken(token) {
    return Boolean(token) && hasOwn(itemsheetPositions, token);
}

export function hasMinecraftSpriteKey(key) {
    return Boolean(key) && hasOwn(minecraftPositions, key);
}

export function hasSpriteClass(className) {
    if (!className) return false;
    return String(className)
        .split(/\s+/)
        .some((cls) => {
            if (cls.startsWith('monumenta-')) return hasItemSpriteToken(cls.slice('monumenta-'.length));
            if (cls.startsWith('minecraft-')) return hasMinecraftSpriteKey(cls.slice('minecraft-'.length));
            return false;
        });
}

// Sprite classes keep their names, but the per-token background-position rules
// come from compact JSON metadata and are applied inline instead of shipping a
// megabyte-scale stylesheet with thousands of single-declaration rules.
export function getSpriteStyle(className) {
    if (!className) return undefined;
    const classes = String(className).split(/\s+/);
    for (const cls of classes) {
        if (cls.startsWith('monumenta-')) {
            const pos = itemsheetPositions[cls.slice('monumenta-'.length)];
            if (pos) return { backgroundPosition: `${pos[0]}px ${pos[1]}px` };
        } else if (cls.startsWith('minecraft-')) {
            const pos = minecraftPositions[cls.slice('minecraft-'.length)];
            if (pos) return { backgroundPosition: `${pos[0]}px ${pos[1]}px` };
        }
    }
    return undefined;
}
