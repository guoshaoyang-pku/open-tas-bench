const destinos = new WeakMap();
export function emitir(m, e) { destinos.get(m)?.push(e); }
export function observar(m, cola, operación) {
    destinos.set(m, cola);
    try {
        operación();
    }
    finally {
        destinos.delete(m);
    }
}
