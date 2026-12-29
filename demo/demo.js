// Demostración sin servidor: usa las mismas reglas (comun/nucleo.js) con datos inventados en memoria.
import { almacenMemoria } from '../servidor/comun/almacen-memoria.js';
import { crearNucleo } from '../servidor/comun/nucleo.js';
import { ahoraEn, sumarDias, sumarMinutos } from '../servidor/comun/fechas.js';
import { iniciar } from '../web/app.js';

const bd = almacenMemoria(), nucleo = crearNucleo(bd), zona = 'America/Costa_Rica';
const ahora = ahoraEn(zona), hoy = ahora.slice(0, 10), en = n => sumarDias(hoy, n), mes = hoy.slice(0, 7), dia = +hoy.slice(8);
const persona = (usuario, nombre) => bd.insertar('usuarios', { usuario, nombre, clave: '', hogar_id: 1, moneda: 'CRC', zona, creado: nucleo.sello() });
const diego = persona('diego', 'Diego'), ana = persona('ana', 'Ana');
let actual = diego;
const poner = (id, ruta, d) => nucleo.atender('POST', ruta, bd.uno('usuarios', { id }), d);

const evento = (id, titulo, n, h, dur, x = {}) => poner(id, 'eventos', { titulo, inicio: `${en(n)}T${h}`, fin: sumarMinutos(`${en(n)}T${h}`, dur), lugar: '', notas: '', repeticion: 'unico', recordar: 30, ...x });
evento(diego, 'Reunión con proveedor', 0, '10:00', 60, { lugar: 'Oficina' });
evento(ana, 'Cena con los papás de Ana', 0, '19:00', 120, { compartido: true, lugar: 'Heredia' });
evento(diego, 'Dentista', 1, '08:30', 45, { lugar: 'Clínica del centro' });
evento(ana, 'Yoga', 2, '18:00', 60, { repeticion: 'semanal' });
evento(diego, 'Fútbol con los amigos', 3, '20:00', 90, { repeticion: 'semanal' });
evento(ana, 'Fin de semana en la playa', 5, '00:00', 1440, { todo_dia: true, compartido: true, lugar: 'Sámara' });
evento(diego, 'Entregar propuesta', 7, '15:00', 60);
evento(diego, 'Aniversario', 16, '00:00', 0, { todo_dia: true, compartido: true, repeticion: 'anual', recordar: 1440 });

const pago = (id, nombre, monto, n, x = {}) => poner(id, 'pagos', { nombre, monto: monto * 100, moneda: 'CRC', vence: en(n), repeticion: 'mensual', categoria: 'Servicios', recordar: 1, ...x });
pago(ana, 'Electricidad', 38450, -2, { compartido: true, variable: true });
pago(diego, 'Internet', 26900, 1, { compartido: true });
pago(diego, 'Nube', 9.99, 4, { moneda: 'USD', categoria: 'Suscripciones', monto: 999 });
pago(ana, 'Alquiler', 350000, 6, { compartido: true, categoria: 'Casa', recordar: 3 });
pago(diego, 'Refrigeradora', 32000, 5, { categoria: 'Deudas', cuotas: 12 });
pago(diego, 'Marchamo', 185000, 2, { repeticion: 'anual', categoria: 'Transporte' });

const atras = n => en(-Math.min(n, dia - 1)); // siempre dentro de este mes
const mov = (id, tipo, monto, categoria, detalle, n, x = {}) => poner(id, 'movimientos', { tipo, monto: monto * 100, moneda: 'CRC', fecha: atras(n), categoria, detalle, ...x });
mov(diego, 'ingreso', 950000, 'Negocio', 'Retiro del negocio', 12);
mov(diego, 'gasto', 42500, 'Transporte', 'Gasolina', 6); mov(diego, 'gasto', 18900, 'Comida', 'Almuerzos', 3);
mov(diego, 'gasto', 12500, 'Diversión', 'Cine', 2); mov(diego, 'gasto', 31000, 'Salud', 'Farmacia', 1);
mov(ana, 'ingreso', 780000, 'Salario', 'Salario', 13); mov(ana, 'gasto', 27000, 'Ropa', 'Zapatos', 4);
mov(diego, 'gasto', 86400, 'Comida', 'Supermercado', 5, { compartido: true }); mov(ana, 'gasto', 34200, 'Comida', 'Feria y carnicería', 2, { compartido: true });
mov(ana, 'gasto', 52000, 'Casa', 'Arreglo del fregadero', 7, { compartido: true });

const entradas = [410, 520, 465, 610, 580, 720, 690, 640, 755, 810, 770, 905];
entradas.slice(0, +mes.slice(5)).forEach((k, n) => {
  const m = String(n + 1).padStart(2, '0'), ultimo = m === mes.slice(5);
  poner(diego, 'negocio', { monto: k * 100000, moneda: 'CRC', fecha: ultimo ? atras(3) : `${mes.slice(0, 4)}-${m}-12`, cliente: ['Taller Rojas', 'Soda La Esquina', 'Cabinas del Mar'][n % 3], detalle: 'Mensualidad', metodo: n % 2 ? 'SINPE Móvil' : 'Transferencia' });
});
for (const t of ['Comprar café y filtros', 'Preguntar el precio de las llantas']) poner(diego, 'notas', { texto: t });
poner(diego, 'siri/nota', { texto: 'Llamar al electricista el lunes' });
poner(ana, 'notas', { texto: 'Lista para la playa: bloqueador, sombrilla' });
// Ana deja ver sus totales, y un rato lo marca solo como ocupado.
nucleo.guardarCambio(`${mes.slice(0, 4)}-01-01`, 50500);
nucleo.atender('PATCH', 'yo', bd.uno('usuarios', { id: ana }), { privacidad: 'totales' });
evento(ana, 'Comprar el regalo de Diego', 4, '16:00', 60, { ocupado: true });
mov(diego, 'gasto', 24.99, 'Suscripciones', 'Programa de diseño', 4, { moneda: 'USD', monto: 2499 });
nucleo.generarAvisos();

const archivos = new Map();
{
  const lineas = ['SODA LA ESQUINA', `Fecha: ${hoy.slice(8)}/${hoy.slice(5, 7)}/${hoy.slice(0, 4)}`, 'Casado x 2', 'Subtotal ₡8 000', 'IVA 13% ₡1 040', 'TOTAL ₡9 040'];
  const id = bd.insertar('recibos', { usuario_id: diego, nombre: 'recibo.png', tipo: 'image/svg+xml', tamano: 0, archivo: '', pendiente: 1, creado: nucleo.sello() });
  poner(diego, `recibos/${id}/texto`, { texto: lineas.join('\n') });
  archivos.set(id, { tipo: 'image/svg+xml', url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 330"><rect width="360" height="330" fill="#fff"/><g font-family="monospace" font-size="19" fill="#222">${lineas.map((t, n) => `<text x="30" y="${50 + n * 48}">${t}</text>`).join('')}</g></svg>`)}` });
}
const api = {
  async pedir(metodo, ruta, cuerpo) {
    const u = new URL(ruta, 'http://demo/'), yo = bd.uno('usuarios', { id: actual });
    nucleo.generarAvisos();
    return JSON.parse(JSON.stringify(nucleo.atender(metodo, u.pathname.slice(1), yo, cuerpo ? JSON.parse(JSON.stringify(cuerpo)) : {}, Object.fromEntries(u.searchParams))));
  },
  async subir(a, pendiente) {
    if (!/^image\/|^application\/pdf$/.test(a.type)) throw new Error('Solo se aceptan fotos o PDF');
    const id = bd.insertar('recibos', { usuario_id: actual, nombre: a.name, tipo: a.type, tamano: a.size, archivo: '', pendiente: pendiente ? 1 : 0, creado: nucleo.sello() });
    archivos.set(id, { url: URL.createObjectURL(a), tipo: a.type });
    return { id, nombre: a.name };
  },
  verRecibo: id => archivos.get(+id),
};
const app = iniciar(api, { demo: true });
for (const b of document.querySelectorAll('#demo button')) b.addEventListener('click', async () => {
  actual = b.dataset.quien === 'ana' ? ana : diego;
  for (const x of document.querySelectorAll('#demo button')) x.setAttribute('aria-pressed', String(x === b));
  await app.reiniciar();
});
