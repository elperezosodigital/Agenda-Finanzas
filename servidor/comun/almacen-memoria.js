// Guarda en memoria con las mismas operaciones que almacen-sqlite.js. Lo usan la demostración y las pruebas.
import { TABLAS } from './nucleo.js';
export function almacenMemoria() {
  const t = Object.fromEntries(Object.keys(TABLAS).map(n => [n, []]));
  let siguiente = 1;
  const cumple = f => x => Object.entries(f).every(([k, v]) => x[k] === v);
  return {
    buscar: (n, f) => t[n].filter(cumple(f)).map(x => ({ ...x })),
    uno(n, f) { const x = t[n].find(cumple(f)); return x && { ...x }; },
    insertar(n, d) { const id = siguiente++; t[n].push({ id, ...d }); return id; },
    actualizar(n, id, d) { Object.assign(t[n].find(x => x.id === id), d); },
    borrar(n, f) { t[n] = t[n].filter(x => !cumple(f)(x)); },
    junto: f => f(),
  };
}
