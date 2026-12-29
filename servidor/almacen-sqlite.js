import { DatabaseSync } from 'node:sqlite';
import { TABLAS } from './comun/nucleo.js';

const ENTEROS = new Set(['usuario_id', 'hogar_id', 'pago_id', 'movimiento_id', 'recibo_id', 'monto', 'todo_dia', 'compartido', 'recordar', 'hecha', 'leido', 'tamano', 'variable', 'cuotas', 'pendiente', 'recordar2', 'para', 'ocupado', 'saltado', 'evento_id', 'tipo_cambio', 'negocio_en_casa', 'cambio', 'valor', 'ref']);
const UNICOS = { usuarios: 'usuario', pagos_hechos: 'pago_id, fecha', avisos: 'usuario_id, clave', eventos_quitados: 'evento_id, fecha', cambios: 'fecha' };

export function almacenSqlite(archivo) {
  const bd = new DatabaseSync(archivo);
  bd.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
  const crear = (n, campos) => {
    bd.exec(`CREATE TABLE IF NOT EXISTS ${n} (id INTEGER PRIMARY KEY AUTOINCREMENT, ${campos.map(c => `${c} ${ENTEROS.has(c) ? 'INTEGER' : 'TEXT'}`).join(', ')}) STRICT`);
    // Una base de una versión anterior recibe los campos nuevos vacíos.
    const hay = new Set(bd.prepare(`PRAGMA table_info(${n})`).all().map(c => c.name));
    for (const c of campos) if (!hay.has(c)) bd.exec(`ALTER TABLE ${n} ADD COLUMN ${c} ${ENTEROS.has(c) ? 'INTEGER' : 'TEXT'}`);
    if (campos.includes('usuario_id')) bd.exec(`CREATE INDEX IF NOT EXISTS ${n}_usuario ON ${n}(usuario_id)`);
    if (UNICOS[n]) bd.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ${n}_unico ON ${n}(${UNICOS[n]})`);
  };
  const tablas = { ...TABLAS, sesiones: ['usuario_id', 'huella', 'nombre', 'alcance', 'creado', 'usado'], invitaciones: ['usuario_id', 'huella', 'tipo', 'creado'] };
  for (const [n, c] of Object.entries(tablas)) crear(n, c);

  const listas = new Map();
  const preparar = sql => listas.get(sql) ?? listas.set(sql, bd.prepare(sql)).get(sql);
  // Los nombres de tabla y campo salen siempre del código, nunca de quien llama a la API.
  const revisar = (n, d) => { for (const c of Object.keys(d)) if (c !== 'id' && !tablas[n].includes(c)) throw new Error(`Campo desconocido ${n}.${c}`); };
  const donde = f => Object.keys(f).length ? ` WHERE ${Object.keys(f).map(c => `${c} IS ?`).join(' AND ')}` : '';
  let dentro = false;
  return {
    buscar(n, f) { revisar(n, f); return preparar(`SELECT * FROM ${n}${donde(f)} ORDER BY id`).all(...Object.values(f)).map(x => ({ ...x })); },
    uno(n, f) { revisar(n, f); const x = preparar(`SELECT * FROM ${n}${donde(f)} LIMIT 1`).get(...Object.values(f)); return x && { ...x }; },
    insertar(n, d) {
      revisar(n, d); const k = Object.keys(d);
      return Number(preparar(`INSERT INTO ${n} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...Object.values(d)).lastInsertRowid);
    },
    actualizar(n, id, d) { revisar(n, d); preparar(`UPDATE ${n} SET ${Object.keys(d).map(c => `${c}=?`).join(',')} WHERE id=?`).run(...Object.values(d), id); },
    borrar(n, f) { if (!Object.keys(f).length) throw new Error('Borrado sin filtro'); revisar(n, f); preparar(`DELETE FROM ${n}${donde(f)}`).run(...Object.values(f)); },
    junto(f) {
      if (dentro) return f();
      bd.exec('BEGIN IMMEDIATE'); dentro = true;
      try { const r = f(); bd.exec('COMMIT'); return r; } catch (e) { bd.exec('ROLLBACK'); throw e; } finally { dentro = false; }
    },
    respaldar(destino) { bd.prepare('VACUUM INTO ?').run(destino); },
    cerrar: () => bd.close(),
  };
}
