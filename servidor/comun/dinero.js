// El dinero se guarda en céntimos enteros para no perder precisión.
export const MONEDAS = ['CRC', 'USD'];

// Entiende 12500 · 12.500 · 12,500.50 · 12 500,5. Un separador final con 1 o 2 cifras es decimal.
export function leerMonto(texto) {
  const t = String(texto ?? '').replace(/[\s₡$]/g, '');
  const m = /^(\d[\d.,]*?)(?:[.,](\d{1,2}))?$/.exec(t);
  if (!m) return null;
  if (!/^(\d+|\d{1,3}([.,]\d{3})+)$/.test(m[1])) return null;
  const c = Number(m[1].replace(/[.,]/g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(c) && c > 0 && c <= 1e14 ? c : null;
}
export function mostrarMonto(centimos, moneda) {
  const con = centimos % 100 !== 0;
  return new Intl.NumberFormat(moneda === 'USD' ? 'en-US' : 'es-CR', {
    style: 'currency', currency: moneda, currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: con ? 2 : 0, maximumFractionDigits: 2,
  }).format(centimos / 100);
}
