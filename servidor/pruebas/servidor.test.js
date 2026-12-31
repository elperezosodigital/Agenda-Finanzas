import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { almacenSqlite } from '../almacen-sqlite.js';
import { crearServidor } from '../servidor.js';

let base, servidor, nucleo, momento = new Date('2027-01-10T18:00:00Z'); // 12:00 en Costa Rica
const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'agenda-'));
before(async () => {
  ({ servidor, nucleo } = crearServidor({ datos, reloj: () => momento }));
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(async () => { servidor.closeAllConnections(); await new Promise(r => servidor.close(r)); fs.rmSync(datos, { recursive: true, force: true }); });

function cliente(token) {
  return async (metodo, ruta, cuerpo, cab = {}) => {
    const r = await fetch(`${base}/api/${ruta}`, {
      method: metodo, headers: { ...(cuerpo && !(cuerpo instanceof Uint8Array) && { 'Content-Type': 'application/json' }), 'X-Cliente': 'app', ...(token && { Authorization: `Bearer ${token}` }), ...cab },
      body: cuerpo instanceof Uint8Array ? cuerpo : cuerpo && JSON.stringify(cuerpo),
    });
    return { estado: r.status, cab: r.headers, ...(r.headers.get('content-type')?.includes('json') ? await r.json() : { bytes: Buffer.from(await r.arrayBuffer()) }) };
  };
}
const nadie = cliente();
const zona = 'America/Costa_Rica';
let ana, beto, caro;
const gasto = (x = {}) => ({ tipo: 'gasto', monto: 500000, moneda: 'CRC', fecha: '2027-01-10', categoria: 'Comida', detalle: 'Súper', ...x });

test('cuentas: la primera es libre, las demás piden código', async () => {
  assert.equal((await nadie('GET', 'estado')).nuevo, true);
  assert.equal((await nadie('POST', 'registro', { usuario: 'intruso', nombre: 'X', clave: 'clave-larga-0' }, { 'CF-Connecting-IP': '203.0.113.9' })).estado, 403, 'nadie crea la primera cuenta desde internet');
  assert.equal((await nadie('POST', 'registro', { usuario: 'ana', nombre: 'Ana', clave: 'corta' })).estado, 400);
  ana = cliente((await nadie('POST', 'registro', { usuario: 'Ana', nombre: 'Ana', clave: 'clave-larga-1', zona })).token);
  assert.equal((await nadie('POST', 'registro', { usuario: 'beto', nombre: 'Beto', clave: 'clave-larga-2' })).estado, 400);
  const { codigo } = await ana('POST', 'hogar/invitacion', { tipo: 'hogar' });
  beto = cliente((await nadie('POST', 'registro', { usuario: 'beto', nombre: 'Beto', clave: 'clave-larga-2', codigo, zona })).token);
  assert.equal((await nadie('POST', 'registro', { usuario: 'otro', nombre: 'Otro', clave: 'clave-larga-9', codigo })).estado, 400, 'el código sirve una sola vez');
  const aparte = await ana('POST', 'hogar/invitacion', { tipo: 'aparte' });
  caro = cliente((await nadie('POST', 'registro', { usuario: 'caro', nombre: 'Caro', clave: 'clave-larga-3', codigo: aparte.codigo, zona })).token);
  assert.deepEqual((await ana('GET', 'yo')).hogar.map(h => h.nombre), ['Beto']);
  assert.deepEqual((await caro('GET', 'yo')).hogar, []);
  assert.equal((await ana('GET', 'yo')).clave, undefined);
  assert.equal((await nadie('GET', 'yo')).estado, 401);
});

test('finanzas propias y compartidas', async () => {
  const propio = await ana('POST', 'movimientos', gasto());
  const comun = await ana('POST', 'movimientos', gasto({ monto: 900000, compartido: true }));
  await beto('POST', 'movimientos', gasto({ monto: 100000, compartido: true }));
  const mias = await ana('GET', 'finanzas?mes=2027-01&ambito=mias');
  assert.deepEqual(mias.movimientos.map(m => m.id), [propio.id]);
  const suyas = await beto('GET', 'finanzas?mes=2027-01&ambito=compartidas');
  assert.equal(suyas.totales.CRC.gastos, 1000000);
  assert.deepEqual(suyas.personas.map(p => [p.nombre, p.monto]), [['Ana', 900000], ['Beto', 100000]]);
  assert.equal((await caro('GET', 'finanzas?mes=2027-01&ambito=compartidas')).movimientos.length, 0);
  assert.equal((await beto('GET', `movimientos/${propio.id}`)).estado, 404);
  assert.equal((await beto('PATCH', `movimientos/${propio.id}`, { monto: 1 })).estado, 404);
  assert.equal((await beto('PATCH', `movimientos/${comun.id}`, { detalle: 'Feria' })).detalle, 'Feria');
  assert.equal((await beto('PATCH', `movimientos/${comun.id}`, { compartido: false })).estado, 403);
  assert.equal((await beto('DELETE', `movimientos/${comun.id}`)).estado, 403);
  assert.equal((await caro('DELETE', `movimientos/${comun.id}`)).estado, 404);
});

test('negocio: solo entradas y siempre privado', async () => {
  const x = await ana('POST', 'negocio', { monto: 25000, moneda: 'USD', fecha: '2027-01-09', cliente: 'Cliente', detalle: '', metodo: 'Zelle', tipo: 'gasto', compartido: true });
  assert.equal(x.estado, 200); assert.equal(x.tipo, undefined);
  assert.equal((await ana('POST', 'negocio', { monto: -5, moneda: 'USD', fecha: '2027-01-09', metodo: 'Zelle' })).estado, 400);
  assert.equal((await ana('GET', 'negocio?anio=2027')).meses.USD[0], 25000);
  assert.equal((await beto('GET', 'negocio?anio=2027')).ingresos.length, 0);
  assert.equal((await beto('GET', `negocio/${x.id}`)).estado, 404);
});

test('agenda, pagos y ocho días', async () => {
  const ev = x => ({ titulo: 'Cita', inicio: '2027-01-10T15:00', fin: '2027-01-10T16:00', repeticion: 'unico', recordar: 30, ...x });
  await ana('POST', 'eventos', ev({ compartido: true }));
  await ana('POST', 'eventos', ev({ titulo: 'Secreto' }));
  await ana('POST', 'eventos', ev({ titulo: 'Viaje', inicio: '2027-01-08T00:00', fin: '2027-01-12T00:00', todo_dia: true, recordar: null }));
  await ana('POST', 'eventos', ev({ titulo: 'Dia 8', inicio: '2027-01-17T09:00', fin: '2027-01-17T10:00' }));
  await ana('POST', 'eventos', ev({ titulo: 'Dia 9', inicio: '2027-01-18T09:00', fin: '2027-01-18T10:00' }));
  assert.equal((await ana('POST', 'eventos', ev({ fin: '2027-01-10T14:00' }))).estado, 400);
  const pago = await ana('POST', 'pagos', { nombre: 'Internet', monto: 2500000, moneda: 'CRC', vence: '2026-12-11', repeticion: 'mensual', categoria: 'Servicios', compartido: true, recordar: 1 });
  let i = await ana('GET', 'inicio');
  assert.equal(i.hoy, '2027-01-10'); assert.equal(i.dias.length, 8);
  assert.deepEqual(i.dias[0].items.map(x => x.titulo), ['Viaje', 'Cita', 'Secreto']);
  assert.deepEqual(i.dias[7].items.map(x => x.titulo), ['Dia 8']);
  assert.deepEqual(i.atrasados.map(x => x.fecha), ['2026-12-11']);
  assert.deepEqual((await beto('GET', 'inicio')).dias[0].items.map(x => [x.titulo, x.de]), [['Cita', 'Ana']]);
  assert.equal((await beto('POST', `pagos/${pago.id}/pagar`, { fecha: '2027-01-11' })).estado, 200);
  assert.equal((await beto('POST', `pagos/${pago.id}/pagar`, { fecha: '2027-01-11' })).estado, 409);
  assert.equal((await ana('POST', `pagos/${pago.id}/pagar`, { fecha: '2027-01-12' })).estado, 400);
  i = await ana('GET', 'inicio');
  assert.equal(i.dias[1].items.find(x => x.clase === 'pago').pagado, true);
  assert.equal((await ana('GET', `pagos/${pago.id}`)).proximo, '2026-12-11');
  assert.equal((await ana('DELETE', `pagos/${pago.id}/pagar?fecha=2027-01-11`)).estado, 403);
  assert.equal((await beto('DELETE', `pagos/${pago.id}/pagar?fecha=2027-01-11`)).estado, 200);
  assert.equal((await beto('GET', 'finanzas?mes=2027-01&ambito=compartidas')).movimientos.some(m => m.detalle === 'Internet'), false);
});

test('recordatorios: llegan una vez, a cada quien lo suyo', async () => {
  momento = new Date('2027-01-10T20:29:00Z'); nucleo.generarAvisos();
  assert.equal((await ana('GET', 'avisos')).avisos.some(a => a.titulo === 'Cita'), false);
  momento = new Date('2027-01-10T20:30:00Z'); nucleo.generarAvisos(); nucleo.generarAvisos();
  const a = (await ana('GET', 'avisos')).avisos;
  assert.equal(a.filter(x => x.titulo === 'Cita').length, 1);
  assert.match(a.find(x => x.titulo === 'Cita').texto, /Hoy a las 3:00 p\. m\./);
  assert.match(a.find(x => x.titulo === 'Pago: Internet').texto, /vence mañana/);
  assert.deepEqual((await beto('GET', 'avisos')).avisos.map(x => x.titulo).sort(), ['Ana agregó: Cita', 'Ana agregó: Internet', 'Cita', 'Pago: Internet']);
  assert.equal((await caro('GET', 'avisos')).avisos.length, 0);
});

test('recibos: se revisa el contenido y quién lo ve', async () => {
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(50)]);
  const r = await ana('POST', 'recibos', new Uint8Array(jpg), { 'X-Nombre': encodeURIComponent('súper.jpg') });
  assert.equal(r.tipo, 'image/jpeg');
  assert.equal((await ana('POST', 'recibos', new Uint8Array(Buffer.from('<script>x</script>')), { 'X-Nombre': 'a.jpg' })).estado, 415);
  assert.equal((await ana('POST', 'recibos', new Uint8Array(Buffer.from('%PDF-1.7 x')))).tipo, 'application/pdf');
  assert.equal((await beto('GET', `recibos/${r.id}`)).estado, 404);
  assert.equal((await beto('POST', 'movimientos', gasto({ recibo_id: r.id }))).estado, 404, 'no se puede adjuntar un recibo ajeno');
  await ana('POST', 'movimientos', gasto({ recibo_id: r.id, compartido: true }));
  assert.deepEqual((await beto('GET', `recibos/${r.id}`)).bytes, jpg);
  assert.equal((await caro('GET', `recibos/${r.id}`)).estado, 404);
});

test('cuotas, monto variable y recibos por revisar', async () => {
  const p = await caro('POST', 'pagos', { nombre: 'Luz', monto: 3000000, moneda: 'CRC', vence: '2027-01-10', repeticion: 'mensual', cuotas: 3, variable: true, categoria: 'Servicios' });
  const { items } = await caro('GET', 'agenda?desde=2027-01-01&hasta=2027-12-31');
  assert.deepEqual(items.map(i => [i.fecha, i.cuota]), [['2027-01-10', 1], ['2027-02-10', 2], ['2027-03-10', 3]]);
  assert.equal((await caro('GET', 'inicio')).por_pagar.CRC, 3000000);
  assert.equal((await caro('POST', `pagos/${p.id}/pagar`, { fecha: '2027-04-10' })).estado, 400);
  await caro('POST', `pagos/${p.id}/pagar`, { fecha: '2027-01-10', monto: 3123400 });
  const m = (await caro('GET', 'finanzas?mes=2027-01&ambito=mias')).movimientos[0];
  assert.deepEqual([m.monto, m.detalle], [3123400, 'Luz (cuota 1 de 3)']);
  assert.equal((await caro('PATCH', `pagos/${p.id}`, { vence: '2027-02-15' })).cuotas, 2);
  const r = await caro('POST', 'recibos', new Uint8Array(Buffer.from('%PDF-1.7 x')), { 'X-Pendiente': '1' });
  assert.equal((await caro('GET', 'inicio')).por_revisar, 1);
  assert.equal((await ana('DELETE', `recibos/${r.id}`)).estado, 404);
  await caro('POST', 'movimientos', gasto({ recibo_id: r.id }));
  assert.equal((await caro('GET', 'inicio')).por_revisar, 0);
});

test('saltar un pago: no se cobra, no avisa y la cuota se corre al final', async () => {
  const p = await caro('POST', 'pagos', { nombre: 'Curso', monto: 100, moneda: 'CRC', vence: '2027-01-12', repeticion: 'mensual', cuotas: 3, categoria: 'Otros' });
  assert.equal((await caro('POST', `pagos/${p.id}/saltar`, { fecha: '2027-02-12' })).estado, 200);
  const curso = async () => (await caro('GET', 'agenda?desde=2027-01-01&hasta=2027-12-31')).items.filter(i => i.titulo === 'Curso').map(i => [i.fecha, i.cuota, i.saltado]);
  assert.deepEqual(await curso(), [['2027-01-12', 1, false], ['2027-02-12', null, true], ['2027-03-12', 2, false], ['2027-04-12', 3, false]]);
  assert.equal((await caro('POST', `pagos/${p.id}/pagar`, { fecha: '2027-02-12' })).estado, 409);
  assert.equal((await caro('DELETE', `pagos/${p.id}/pagar?fecha=2027-02-12`)).estado, 200);
  assert.equal((await curso()).length, 3);
  await caro('DELETE', `pagos/${p.id}`);
});

test('eventos: quitar uno solo, para quién, ocupado y aviso a la pareja', async () => {
  const yo = await ana('GET', 'yo'), e = await ana('POST', 'eventos', { titulo: 'Clase', inicio: '2027-03-01T10:00', fin: '2027-03-01T11:00', repeticion: 'semanal', compartido: true, para: yo.hogar[0].id, recordar: 60, recordar2: 1440, avisar: 'otro' });
  const de = async (q, d = '2027-03-01', h = '2027-03-15') => (await q('GET', `agenda?desde=${d}&hasta=${h}`)).items.filter(i => i.clase === 'evento');
  assert.equal((await ana('DELETE', `eventos/${e.id}?fecha=2027-03-09`)).estado, 400);
  assert.equal((await ana('DELETE', `eventos/${e.id}?fecha=2027-03-08`)).estado, 200);
  assert.deepEqual((await de(beto)).map(i => [i.fecha, i.para, i.color]), [['2027-03-01', 'Beto', 'b'], ['2027-03-15', 'Beto', 'b']]);
  assert.equal((await ana('POST', 'eventos', { titulo: 'X', inicio: '2027-03-01T10:00', fin: '2027-03-01T11:00', repeticion: 'unico', para: 999 })).estado, 400);
  await ana('PATCH', `eventos/${e.id}`, { lugar: 'Centro' });
  const av = (await beto('GET', 'avisos')).avisos;
  assert.deepEqual(av.slice(0, 3).map(a => [a.titulo, a.ref]), [['Ana cambió: Clase', e.id], ['Ana quitó: Clase', e.id], ['Ana agregó: Clase', e.id]]);
  assert.match(av[0].texto, /Cambió el lugar\. Es el 1\/3 a las 10:00/);
  assert.equal((await ana('GET', 'avisos')).avisos.some(a => /Clase/.test(a.titulo)), false);
  const antes = momento; momento = new Date('2027-02-28T17:00:00Z');
  const rec = async q => (await q('GET', 'recordatorios')).recordatorios.filter(r => r.titulo === 'Clase' && r.cuando < '2027-03-02').map(r => r.cuando);
  assert.deepEqual([await rec(ana), await rec(beto)], [[], ['2027-03-01T09:00']], 'solo avisa al otro; el de un día antes ya pasó');
  momento = antes;
  const s = await ana('POST', 'eventos', { titulo: 'Sorpresa', lugar: 'Joyería', inicio: '2027-03-02T10:00', fin: '2027-03-02T11:00', repeticion: 'unico', ocupado: true, recordar: 30 });
  const visto = (await de(beto, '2027-03-02', '2027-03-02'))[0];
  assert.deepEqual([visto.titulo, visto.lugar, visto.recordar, visto.reservado], ['Ana: ocupado', '', null, true]);
  assert.equal((await beto('GET', `eventos/${s.id}`)).estado, 404);
  assert.equal((await caro('GET', 'agenda?desde=2027-03-02&hasta=2027-03-02')).items.length, 0);
  await ana('DELETE', `eventos/${e.id}`); await ana('DELETE', `eventos/${s.id}`);
});

test('privacidad: la pareja ve nada, solo totales o todo', async () => {
  const ver = () => beto('GET', 'finanzas?mes=2027-01&ambito=pareja');
  assert.equal((await ver()).estado, 403);
  await ana('PATCH', 'yo', { privacidad: 'totales' });
  let v = await ver();
  assert.equal(v.solo_totales, true); assert.ok(v.totales.CRC.gastos > 0); assert.deepEqual([v.movimientos, v.categorias, v.por_revisar], [[], [], []]);
  await ana('PATCH', 'yo', { privacidad: 'todo' });
  v = await ver();
  assert.ok(v.movimientos.length > 0); assert.ok(v.movimientos.every(m => m.de === 'Ana' && !m.compartido && m.recibo_id === null));
  assert.equal((await beto('GET', `movimientos/${v.movimientos[0].id}`)).estado, 404, 'ver la lista no da permiso de editar');
  assert.equal((await caro('GET', 'finanzas?mes=2027-01&ambito=pareja')).estado, 403);
  assert.equal((await ana('PATCH', 'yo', { privacidad: 'x' })).estado, 400);
  await ana('PATCH', 'yo', { privacidad: 'nada' });
  assert.equal((await ver()).estado, 403);
});

test('colones y dólares: el cambio queda guardado con cada movimiento', async () => {
  const mes = () => caro('GET', 'finanzas?mes=2027-02&ambito=mias'), en = { fecha: '2027-02-01', moneda: 'USD', monto: 1000 };
  await caro('POST', 'movimientos', gasto(en));
  assert.equal((await mes()).en_una, null, 'sin tipo de cambio no se inventa el total');
  nucleo.guardarCambio('2027-01-10', 50000);
  assert.equal((await mes()).en_una.gastos, 500000);
  await caro('POST', 'movimientos', gasto(en));
  nucleo.guardarCambio('2027-01-10', 60000);
  assert.equal((await mes()).en_una.gastos, 600000 + 500000, 'lo ya anotado no cambia de valor');
  await caro('PATCH', 'yo', { negocio_en_casa: true });
  await caro('POST', 'negocio', { monto: 700, moneda: 'CRC', fecha: '2027-02-03', metodo: 'Efectivo' });
  assert.equal((await mes()).totales.CRC.ingresos, 700);
  await caro('PATCH', 'yo', { negocio_en_casa: false, tipo_cambio: 51000 });
  assert.equal((await mes()).totales.CRC, undefined);
  assert.equal((await caro('GET', 'yo')).cambio_hoy, 51000);
});

test('recibo leído: propone, recuerda la categoría y solo al dueño', async () => {
  const r = await caro('POST', 'recibos', new Uint8Array(Buffer.from('%PDF-1.7 x')), { 'X-Pendiente': '1' });
  await caro('POST', 'movimientos', gasto({ detalle: 'Soda Tapia', categoria: 'Diversión' }));
  const { sugerido } = await caro('POST', `recibos/${r.id}/texto`, { texto: 'SODA TAPIA\nFecha: 09/01/2027\nTotal ₡12.500' });
  assert.deepEqual(sugerido, { comercio: 'SODA TAPIA', fecha: '2027-01-09', monto: 1250000, moneda: 'CRC', dudoso: false, categoria: 'Diversión' });
  assert.deepEqual((await caro('GET', 'finanzas?mes=2027-01&ambito=mias')).por_revisar[0].sugerido, sugerido);
  assert.equal((await ana('POST', `recibos/${r.id}/texto`, { texto: 'x' })).estado, 404);
});

test('una base de la versión anterior se abre y recibe los campos nuevos', () => {
  const archivo = path.join(datos, 'vieja.db'), v = new DatabaseSync(archivo);
  v.exec("CREATE TABLE pagos_hechos (id INTEGER PRIMARY KEY AUTOINCREMENT, pago_id INTEGER, fecha TEXT, movimiento_id INTEGER) STRICT; INSERT INTO pagos_hechos (pago_id, fecha, movimiento_id) VALUES (1, '2027-01-01', 5)");
  v.close();
  const bd = almacenSqlite(archivo);
  assert.deepEqual(bd.uno('pagos_hechos', { pago_id: 1 }), { id: 1, pago_id: 1, fecha: '2027-01-01', movimiento_id: 5, saltado: null });
  bd.cerrar();
});

test('Siri: lee el día, apunta, y su llave no abre lo demás', async () => {
  const { token } = await ana('POST', 'dispositivos/atajo', {});
  const siri = cliente(token);
  const { texto } = await siri('GET', 'siri/hoy');
  assert.match(texto, /Hoy tiene 3 eventos: Viaje, Cita a las 3:00 p\. m\. y Secreto/);
  assert.equal((await siri('POST', 'siri/nota', { texto: 'comprar café' })).estado, 200);
  assert.equal((await ana('GET', 'notas')).notas[0].texto, 'comprar café');
  assert.equal((await siri('GET', 'finanzas?mes=2027-01&ambito=mias')).estado, 403);
  assert.equal((await siri('POST', 'recibos', new Uint8Array(4))).estado, 403);
});

test('defensas', async () => {
  assert.equal((await ana('POST', 'notas', { texto: 'x' }, { Origin: 'https://otra.example' })).estado, 403);
  assert.equal((await ana('POST', 'notas', { texto: 'x' }, { 'Content-Type': 'text/plain' })).estado, 415);
  assert.equal((await ana('GET', 'constructor')).estado, 404);
  for (const r of ['/..%2fservidor.js', '/comun/..%2f..%2fdatos%2fagenda.db', '/../servidor/servidor.js']) assert.equal((await fetch(base + r)).status, 404, r);
  for (let n = 0; n < 8; n++) assert.equal((await nadie('POST', 'entrar', { usuario: 'caro', clave: 'mala' })).estado, 401);
  assert.equal((await nadie('POST', 'entrar', { usuario: 'caro', clave: 'clave-larga-3' })).estado, 429);
  const r = await fetch(`${base}/api/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'beto', clave: 'clave-larga-2' }) });
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
});

test('por el túnel: cada dirección tiene su propio freno y el dueño no queda afuera', async () => {
  const desde = (ip, clave) => nadie('POST', 'entrar', { usuario: 'ana', clave }, { 'CF-Connecting-IP': ip, 'X-Forwarded-Proto': 'https' });
  for (let n = 0; n < 8; n++) assert.equal((await desde('203.0.113.9', 'mala')).estado, 401);
  assert.equal((await desde('203.0.113.9', 'clave-larga-1')).estado, 429);
  const dueno = await desde('198.51.100.7', 'clave-larga-1');
  assert.equal(dueno.estado, 200);
  assert.match(dueno.cab.get('strict-transport-security'), /max-age/);
  const sinCifrar = { 'CF-Connecting-IP': '198.51.100.7', 'X-Forwarded-Proto': 'http' };
  assert.equal((await nadie('POST', 'entrar', { usuario: 'ana', clave: 'clave-larga-1' }, sinCifrar)).estado, 403);
  const r = await fetch(`${base}/`, { headers: sinCifrar, redirect: 'manual' });
  assert.deepEqual([r.status, r.headers.get('location')], [308, `https://${new URL(base).host}/`]);
});

test('salir del hogar corta lo compartido', async () => {
  await beto('POST', 'hogar/salir');
  assert.equal((await beto('GET', 'finanzas?mes=2027-01&ambito=compartidas')).movimientos.every(m => m.de === 'Beto'), true);
  assert.deepEqual((await ana('GET', 'yo')).hogar, []);
  assert.equal(fs.readdirSync(path.join(datos, 'respaldos')).length, 1);
});

test('editar cada cosa responde bien y el cambio queda', async () => {
  const f = { fecha: '2027-01-10', moneda: 'CRC' };
  for (const [tabla, nuevo, cambio] of [
    ['movimientos', gasto(), { monto: 700, moneda: 'USD', categoria: 'Salud', detalle: 'Farmacia', compartido: true }],
    ['negocio', { ...f, monto: 100, metodo: 'Efectivo' }, { monto: 900, moneda: 'USD', cliente: 'Nuevo' }],
    ['eventos', { titulo: 'A', inicio: '2027-01-10T09:00', fin: '2027-01-10T10:00', repeticion: 'unico', compartido: true }, { titulo: 'B', fin: '2027-01-10T11:00' }],
    ['pagos', { ...f, nombre: 'Luz', monto: 100, vence: '2027-01-10', repeticion: 'mensual', categoria: 'Servicios', compartido: true }, { monto: 200, categoria: 'Salud' }],
    ['notas', { texto: 'uno' }, { texto: 'dos' }],
  ]) {
    const { id } = await ana('POST', tabla, nuevo);
    assert.equal((await ana('PATCH', `${tabla}/${id}`, cambio)).estado, 200, tabla);
    if (tabla === 'movimientos') assert.equal((await ana('PATCH', `${tabla}/${id}`, { monto: 800 })).estado, 200, 'ya compartido');
    const x = await ana('GET', `${tabla}/${id}`);
    for (const k of Object.keys(cambio)) assert.equal(x[k], tabla === 'movimientos' && k === 'monto' ? 800 : k === 'compartido' ? 1 : cambio[k], `${tabla}.${k}`);
  }
  assert.ok((await ana('GET', 'avisos')).avisos.concat((await beto('GET', 'avisos')).avisos).every(a => !a.texto.includes('..')));
});
