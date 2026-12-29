import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
  assert.deepEqual((await beto('GET', 'avisos')).avisos.map(x => x.titulo).sort(), ['Cita', 'Pago: Internet']);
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
});

test('salir del hogar corta lo compartido', async () => {
  await beto('POST', 'hogar/salir');
  assert.equal((await beto('GET', 'finanzas?mes=2027-01&ambito=compartidas')).movimientos.every(m => m.de === 'Beto'), true);
  assert.deepEqual((await ana('GET', 'yo')).hogar, []);
  assert.equal(fs.readdirSync(path.join(datos, 'respaldos')).length, 1);
});
