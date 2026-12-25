export const rival = (lado) => lado === 0 ? 1 : 0;
export const héroe = (lado) => -1 - lado;
export const presentes = (lista) => lista.filter((x) => x !== null);
export const tiene = (m, c, p) => m.cartas[c.id].keywords.includes(p);
export const topeNatural = (m) => m.topeÉter ?? ((m.calibración ?? 0) >= 6 ? 7 : 6);
export const ETER_MAXIMO = 8;
export function puntos(c, nombre) {
    for (const k of c.keywords)
        if (typeof k !== 'string' && k.name === nombre)
            return k.value;
    return 0;
}
export function invocada(m, id) {
    const carta = m.cartas[id];
    return { id, res: carta.res, escudo: puntos(carta, 'Escudo'), veneno: 0, furia: 0, temporal: 0,
        oculta: carta.keywords.includes('Sigilo'), usada: false, marca: null, equipos: [] };
}
export function cuerpo(m, id) {
    for (const b of m.bandos)
        for (const c of b.fila)
            if (c?.id === id)
                return c;
    return null;
}
export function fuentes(b) {
    return [...presentes(b.fila).flatMap(c => [c.id, ...c.equipos]), ...presentes(b.soporte), ...b.reliquias];
}
export function ataque(m, lado, c) {
    let total = m.cartas[c.id].atk + c.temporal + c.furia;
    if (lado === 1 && m.faseJefe !== undefined)
        total += m.fasesJefe?.[m.faseJefe]?.atqCriaturas ?? 0;
    for (const dueño of [lado, rival(lado)]) {
        const b = m.bandos[dueño];
        for (const id of [...presentes(b.fila).flatMap(u => u.equipos), ...presentes(b.soporte), ...b.reliquias]) {
            for (const e of m.cartas[id].effects) {
                if (e.trigger !== 'mientrasActiva')
                    continue;
                if ((e.target === 'portadora' && c.equipos.includes(id)) ||
                    (e.target === 'todasAliadas' && dueño === lado) || (e.target === 'todasRivales' && dueño !== lado))
                    total += e.value;
            }
        }
    }
    return Math.max(0, total);
}
export function objetivosAtaque(m, c) {
    if (m.ganador !== null || m.fase !== 'batalla' || m.turno === 1 || c.usada || !m.bandos[m.activo].fila.includes(c))
        return [];
    const otro = rival(m.activo);
    const fila = presentes(m.bandos[otro].fila);
    if (!fila.length)
        return [héroe(otro)];
    const visibles = fila.filter(d => !d.oculta && (!tiene(m, d, 'Volador') || tiene(m, c, 'A distancia')));
    if (c.marca !== null && fila.some(d => d.id === c.marca))
        return visibles.filter(d => d.id === c.marca).map(d => d.id);
    const guardias = visibles.filter(d => tiene(m, d, 'Guardia'));
    const objetivos = (!c.oculta && guardias.length ? guardias : visibles).map(d => d.id);
    if ((m.calibración ?? 0) >= 6 && tiene(m, c, 'Asalto'))
        objetivos.push(héroe(otro));
    return objetivos;
}
function copiarBando(b) {
    return { ...b, mano: [...b.mano], mazo: [...b.mazo], descarte: [...b.descarte], soporte: [...b.soporte],
        ...(b.agotadas ? { agotadas: [...b.agotadas] } : {}),
        reliquias: [...b.reliquias], fila: b.fila.map(c => c && ({ ...c, equipos: [...c.equipos] })) };
}
export function copiar(m) {
    const copia = { ...m, bandos: [copiarBando(m.bandos[0]), copiarBando(m.bandos[1])] };
    if (m.elección)
        copia.elección = { ...m.elección, opciones: [...m.elección.opciones] };
    return copia;
}
