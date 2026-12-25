import { ARMOR_FLOOR, IGNORES_ARMOR, SIZE_MULT } from '../data/index.mjs';
export function resolveHit(shield, armor, size, damage, type, shieldMult) {
    let d = damage;
    let shieldDamage = 0;
    if (shield > 0) {
        const s = d * shieldMult;
        shieldDamage = Math.min(shield, s);
        d *= 1 - shieldDamage / s;
        if (d <= 0) return {
            shieldDamage,
            hpDamage: 0
        };
    }
    const armorEff = IGNORES_ARMOR[type] ? 0 : armor;
    return {
        shieldDamage,
        hpDamage: Math.max(ARMOR_FLOOR, (d - armorEff) * SIZE_MULT[type][size])
    };
}
