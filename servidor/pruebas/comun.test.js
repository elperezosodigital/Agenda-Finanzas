import test from 'node:test';
import assert from 'node:assert/strict';
import { ahoraEn, esFecha, ocurrencias, sumarMeses, sumarMinutos } from '../comun/fechas.js';
import { leerMonto } from '../comun/dinero.js';
import { leerRecibo } from '../comun/lector.js';

test('fechas repetidas', () => {
  assert.deepEqual(ocurrencias('2027-01-31', 'mensual', '2027-01-01', '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.deepEqual(ocurrencias('2027-01-30', 'quincenal', '2027-01-01', '2027-03-20'), ['2027-01-30', '2027-02-15', '2027-02-28', '2027-03-15']);
  assert.deepEqual(ocurrencias('2027-01-01', 'quincenal', '2027-06-01', '2027-06-30'), ['2027-06-01', '2027-06-16']);
  assert.deepEqual(ocurrencias('2027-01-04', 'catorcenal', '2027-02-01', '2027-02-28'), ['2027-02-01', '2027-02-15']);
  assert.deepEqual(ocurrencias('2024-02-29', 'anual', '2027-01-01', '2028-12-31'), ['2027-02-28', '2028-02-29']);
  assert.deepEqual(ocurrencias('2027-01-01', 'semanal', '2027-01-01', '2027-12-31', '2027-01-09'), ['2027-01-01', '2027-01-08']);
  assert.deepEqual(ocurrencias('2027-01-05', 'unico', '2027-01-06', '2027-02-01'), []);
});
test('saltar al rango da lo mismo que recorrer desde el principio', () => {
  for (const r of ['diario', 'semanal', 'catorcenal', 'quincenal', 'mensual', 'anual']) {
    for (const base of ['2020-01-31', '2020-02-29', '2020-12-15', '2020-06-16']) {
      const todo = ocurrencias(base, r, base, '2031-12-31');
      for (const [a, b] of [['2025-02-01', '2025-04-30'], ['2030-12-31', '2031-03-31'], ['2020-03-01', '2020-03-31']]) {
        assert.deepEqual(ocurrencias(base, r, a, b), todo.filter(f => f >= a && f <= b), `${r} ${base} ${a}`);
      }
    }
  }
});
test('utilidades de fecha', () => {
  assert.equal(sumarMeses('2027-01-31', -2), '2026-11-30');
  assert.equal(sumarMinutos('2027-01-01T00:10', -30), '2026-12-31T23:40');
  assert.equal(esFecha('2027-02-30'), false);
  assert.equal(ahoraEn('America/Costa_Rica', new Date('2027-01-01T03:00:00Z')), '2026-12-31T21:00');
});
test('montos escritos a mano', () => {
  for (const [t, c] of [['12500', 1250000], ['12.500', 1250000], ['₡12 500,5', 1250050], ['12,500.50', 1250050], ['0,75', 75], ['1.250.000', 125000000], ['0', null], ['-5', null], ['1.2.3', null], ['abc', null], ['', null]]) assert.equal(leerMonto(t), c, t);
});
test('leer recibos', () => {
  const casos = [
    ['SUPER LA CANASTA\nCed. Juridica 3-101-123456\nTel 2222-3333\nFecha: 28/12/2026 14:35\nArroz 2 x 1.250,00 2.500,00\nSubtotal 10.000,00\nIVA 13% 1.300,00\nTOTAL ₡11.300,00\nEfectivo 20.000,00\nVuelto 8.700,00', ['SUPER LA CANASTA', '2026-12-28', 1130000, 'CRC', false]],
    ['Factura electrónica\nFerretería El Clavo\n15 de diciembre de 2026\nSub-total\n₡ 8 000\nImpuesto\n₡ 1 040\nTotal a pagar\n₡ 9 040', ['Ferretería El Clavo', '2026-12-15', 904000, 'CRC', false]],
    ['Comprobante SINPE Móvil\nBanco Ejemplo\nMonto: ₡25.000,00\nFecha 2026-12-20\nReferencia 2026122012345678', ['Banco Ejemplo', '2026-12-20', 2500000, 'CRC', false]],
    ['HARDWARE STORE\n12/24/2026\nSubtotal $20.00\nTax $1.33\nTotal $21.33', ['HARDWARE STORE', '2026-12-24', 2133, 'USD', false]],
    ['Soda Uno\nSubtotal 1.000\nIVA 130\nTotal 7.130', ['Soda Uno', null, 713000, null, true]],
    ['', [null, null, null, null, false]],
  ];
  for (const [t, e] of casos) { const r = leerRecibo(t, '2026-12-29'); assert.deepEqual([r.comercio, r.fecha, r.monto, r.moneda, r.dudoso], e, t.slice(0, 30)); }
});
