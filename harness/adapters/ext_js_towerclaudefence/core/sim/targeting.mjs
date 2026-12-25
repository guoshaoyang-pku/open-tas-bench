export function inRange(e, cx, cy, range, minRange) {
    const d = Math.hypot(e.x - cx, e.y - cy);
    return d <= range && d >= minRange;
}
export function rankTargets(enemies, cx, cy, range, minRange, mode, prefersUnslowed) {
    const key = (e)=>{
        switch(mode){
            case 'first':
                return e.distanceToCore;
            case 'last':
                return -e.distanceToCore;
            case 'strongest':
                return -(e.hp + e.shield);
            case 'weakest':
                return e.hp + e.shield;
            case 'closest':
                return Math.hypot(e.x - cx, e.y - cy);
        }
    };
    const stale = (e)=>prefersUnslowed && (e.slowed || e.slowImmune) ? 1 : 0;
    return enemies.filter((e)=>inRange(e, cx, cy, range, minRange)).sort((a, b)=>stale(a) - stale(b) || key(a) - key(b) || a.id - b.id);
}
