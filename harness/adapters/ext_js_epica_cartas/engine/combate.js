import { Azar } from './azar.js';
import { emitir } from './eventos.js';
import { cuerpo, ETER_MAXIMO, invocada, objetivosAtaque, presentes, rival, topeNatural } from './mesa.js';
import { efectosTurno, elige, entrada, intercambio, jugarInmediato, pulso, resolverElección, robar } from './resolucion.js';
function bando(mazo, máximo) {
    return { pv: máximo, máximo, éter: 0, límite: 0, fatiga: 0, mano: [], mazo, descarte: [],
        fila: Array(5).fill(null), soporte: Array(3).fill(null), reliquias: [] };
}
function cambiarFase(m, fase) {
    m.fase = fase;
    emitir(m, { type: 'phaseChanged', fase, turno: m.turno, activo: m.activo });
}
function inicio(m) {
    const b = m.bandos[m.activo];
    const reposición = (m.calibración ?? 0) >= 6 && m.activo === 0 && b.mano.length <= (m.umbralReposición ?? 0);
    b.límite = b.límite ? Math.min(ETER_MAXIMO, topeNatural(m) + (b.aumentoLímite ?? 0), b.límite + 1) : 2;
    b.éter = b.límite;
    for (const c of presentes(b.fila))
        c.usada = false;
    cambiarFase(m, 'principal1');
    efectosTurno(m, 'inicioPropio');
    if (reposición && m.ganador === null)
        emitir(m, { type: 'replenishmentTriggered', lado: 0, turno: m.turno });
    robar(m, m.activo, reposición ? 2 : 1, reposición ? 'reposicion' : 'turno');
}
export function crearCombate(config, semilla, apertura = {}) {
    const azar = new Azar(semilla);
    const cartas = [];
    function registrar(c) { return cartas.push(c) - 1; }
    const [jugador, enemigo] = config.mazos.map((mazo, lado) => {
        const flujo = apertura.semillasMazo ? new Azar(apertura.semillasMazo[lado]) : azar;
        return flujo.barajar(mazo.map(registrar));
    });
    const bandos = [bando(jugador, config.máximoJugador ?? 25), bando(enemigo, config.pvRival ?? 18)];
    bandos[0].pv = config.pvJugador ?? 25;
    if (bandos.some(b => !Number.isInteger(b.pv) || b.pv < 1 || b.pv > b.máximo))
        throw Error('PV iniciales inválidos');
    if (cartas.some(c => c.type === 'relic') || [...config.reliquias ?? [], ...config.reliquiasRival ?? []].some(c => c.type !== 'relic'))
        throw Error('Reliquia fuera de su barra');
    bandos[0].reliquias = (config.reliquias ?? []).map(registrar);
    bandos[1].reliquias = (config.reliquiasRival ?? []).map(registrar);
    const m = { reglas: '0.3', semilla, azar: azar.estado, turno: 1, activo: apertura.inicia ?? 0, fase: 'principal1', ganador: null, cartas, bandos };
    if (config.perfilIA)
        m.perfilIA = config.perfilIA;
    if ((config.calibración ?? 0) >= 6) {
        m.calibración = config.calibración;
        if (config.topeÉter !== undefined)
            m.topeÉter = config.topeÉter;
        if (config.umbralReposición !== undefined)
            m.umbralReposición = config.umbralReposición;
    }
    if (config.fasesJefe?.length) {
        let previa = bandos[1].máximo;
        for (const f of config.fasesJefe) {
            if (!Number.isInteger(f.hastaPV) || f.hastaPV <= 0 || f.hastaPV >= previa || !f.anuncio || !Number.isInteger(f.atqCriaturas ?? 0))
                throw Error('Fase de jefe inválida');
            previa = f.hastaPV;
        }
        m.fasesJefe = config.fasesJefe;
        m.faseJefe = -1;
    }
    robar(m, 0, (m.calibración ?? 0) >= 6 ? 5 : 4);
    robar(m, 1, 4);
    inicio(m);
    return m;
}
function destinosJuego(m, efecto) {
    if (efecto.target === 'unaAliada')
        return presentes(m.bandos[m.activo].fila).map(c => c.id);
    const rivalDeTurno = m.bandos[rival(m.activo)];
    if (efecto.target === 'soporteRival')
        return presentes(rivalDeTurno.soporte);
    return presentes(rivalDeTurno.fila).filter(c => !c.oculta).map(c => c.id);
}
function opcionesJuego(m, id) {
    const b = m.bandos[m.activo], carta = m.cartas[id];
    if (carta.cost === undefined || carta.cost > b.éter)
        return [];
    if ((m.calibración ?? 0) >= 6 && carta.effects.some(e => (e.action === 'ciclar' && b.mano.length < 2) || (e.action === 'descubrir' && !b.mazo.length)))
        return [];
    let zonas = [-1];
    function libres(lista) { return lista.flatMap((x, i) => x === null ? [i] : []); }
    if (carta.type === 'creature')
        zonas = libres(b.fila);
    if (carta.type === 'reaction' || carta.subtype === 'continuo')
        zonas = libres(b.soporte);
    if (carta.subtype === 'equipo')
        zonas = presentes(b.fila).map(c => c.id);
    let elecciones = [[]];
    for (const e of carta.effects.filter(elige)) {
        const destinos = destinosJuego(m, e);
        if (!destinos.length && e.trigger === 'alEntrar' && (m.calibración ?? 0) >= 6)
            continue;
        elecciones = elecciones.flatMap(anterior => destinos.map(d => [...anterior, d]));
    }
    return zonas.flatMap(zona => elecciones.map(objetivos => ({ tipo: 'jugar', id, zona, objetivos })));
}
export function ataquesLegales(m) {
    return presentes(m.bandos[m.activo].fila).flatMap(c => objetivosAtaque(m, c).map(objetivo => ({ tipo: 'atacar', id: c.id, objetivo })));
}
export function acciones(m) {
    if (m.ganador !== null)
        return [];
    const b = m.bandos[m.activo];
    if (m.fase === 'eleccion')
        return m.elección.opciones.map(id => ({ tipo: 'elegirCarta', id }));
    if (m.fase === 'descarte')
        return b.mano.map(id => ({ tipo: 'descartar', id }));
    const pasar = { tipo: 'pasar' };
    if (m.fase === 'batalla')
        return [pasar, ...ataquesLegales(m)];
    const retirar = presentes(b.soporte).filter(id => m.cartas[id].subtype === 'continuo').map(id => ({ tipo: 'retirar', id }));
    return [pasar, ...retirar, ...b.mano.flatMap(id => opcionesJuego(m, id))];
}
function siguienteTurno(m) {
    const b = m.bandos[m.activo];
    if ((m.calibración ?? 0) >= 6)
        b.éter = Math.min(b.éter, b.límite);
    m.activo = rival(m.activo);
    m.turno++;
    inicio(m);
}
function pasar(m) {
    if (m.fase === 'principal1') {
        cambiarFase(m, 'batalla');
        return;
    }
    if (m.fase === 'batalla') {
        cambiarFase(m, 'principal2');
        return;
    }
    pulso(m);
    efectosTurno(m, 'finPropio');
    if (m.ganador !== null)
        return;
    for (const lado of [0, 1])
        for (const c of presentes(m.bandos[lado].fila)) {
            c.temporal = 0;
            if (lado === m.activo)
                c.marca = null;
        }
    if (m.bandos[m.activo].mano.length > 7) {
        cambiarFase(m, 'descarte');
        emitir(m, { type: 'discardRequired', lado: m.activo, exceso: m.bandos[m.activo].mano.length - 7 });
    }
    else
        siguienteTurno(m);
}
function deMano(b, id) { b.mano.splice(b.mano.indexOf(id), 1); }
/** Solo para acciones obtenidas de acciones(m) sobre la misma posición. */
export function resolverLegal(m, a) {
    const b = m.bandos[m.activo];
    switch (a.tipo) {
        case 'elegirCarta':
            resolverElección(m, a.id);
            return;
        case 'pasar':
            pasar(m);
            return;
        case 'atacar':
            intercambio(m, cuerpo(m, a.id), a.objetivo);
            return;
        case 'retirar': {
            const slot = b.soporte.indexOf(a.id);
            b.soporte[slot] = null;
            b.descarte.push(a.id);
            emitir(m, { type: 'supportDiscarded', lado: m.activo, slot, instanceId: a.id });
            return;
        }
        case 'descartar':
            deMano(b, a.id);
            b.descarte.push(a.id);
            if (b.mano.length <= 7)
                siguienteTurno(m);
            else
                emitir(m, { type: 'discardRequired', lado: m.activo, exceso: b.mano.length - 7 });
            return;
        case 'jugar': {
            const carta = m.cartas[a.id];
            deMano(b, a.id);
            b.éter -= carta.cost;
            emitir(m, { type: 'cardPlayed', lado: m.activo, instanceId: a.id, cardId: carta.type === 'reaction' ? null : carta.id, zona: a.zona });
            if (carta.type === 'creature') {
                // Las órdenes omiten las elecciones sin candidatos. Recupera sus huecos antes de invocar.
                let índice = 0;
                const elecciones = carta.effects.filter(e => e.trigger === 'alEntrar' && elige(e))
                    .map(e => destinosJuego(m, e).length ? a.objetivos[índice++] : undefined);
                b.fila[a.zona] = invocada(m, a.id);
                emitir(m, { type: 'unitSummoned', lado: m.activo, instanceId: a.id, slot: a.zona });
                entrada(m, a.id, elecciones);
            }
            else if (carta.type === 'reaction' || carta.subtype === 'continuo') {
                b.soporte[a.zona] = a.id;
                emitir(m, { type: 'supportPlaced', lado: m.activo, instanceId: a.id, slot: a.zona });
            }
            else if (carta.subtype === 'equipo')
                cuerpo(m, a.zona).equipos.push(a.id);
            else {
                jugarInmediato(m, a.id, a.objetivos);
                if ((m.calibración ?? 0) >= 6 && carta.agotar) {
                    (b.agotadas ??= []).push(a.id);
                    emitir(m, { type: 'cardExhausted', lado: m.activo, instanceId: a.id, cardId: carta.id });
                }
                else
                    b.descarte.push(a.id);
            }
        }
    }
}
function equivalente(a, b) {
    if (a.tipo !== b.tipo)
        return false;
    switch (a.tipo) {
        case 'pasar': return true;
        case 'atacar': return b.tipo === 'atacar' && a.id === b.id && a.objetivo === b.objetivo;
        case 'jugar': return b.tipo === 'jugar' && a.id === b.id && a.zona === b.zona &&
            a.objetivos.length === b.objetivos.length && a.objetivos.every((v, i) => v === b.objetivos[i]);
        default: return 'id' in b && a.id === b.id;
    }
}
/** Entrada para interfaz y replay. Una elección ilegal no cambia el estado. */
export function ejecutar(m, a) {
    if (!acciones(m).some(b => equivalente(a, b)))
        throw Error('Acción ilegal');
    resolverLegal(m, a);
}
