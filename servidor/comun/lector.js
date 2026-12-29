// Propone comercio, fecha y total a partir del texto de un recibo. La persona siempre confirma.
import { esFecha, sumarDias } from './fechas.js';
import { leerMonto } from './dinero.js';

const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12, jan: 1, apr: 4, aug: 8, dec: 12 };
const llano = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const CIFRA = /(?:₡|¢|\$|crc|usd)?\s*\d{1,3}(?:[ .,]\d{3})+(?:[.,]\d{1,2})?(?![\d/-])|(?:₡|¢|\$|crc|usd)?\s*\d+(?:[.,]\d{1,2})?(?![\d/-])/gi;
const montos = l => (l.replace(/\d+(?:[.,]\d+)?\s*%/g, ' ').match(CIFRA) ?? []).map(t => leerMonto(t.replace(/¢|crc|usd/gi, ''))).filter(Boolean);

function buscarFecha(texto, hoy) {
  const sirve = (a, m, d) => {
    const f = `${a < 100 ? 2000 + a : a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return esFecha(f) && f <= sumarDias(hoy, 1) && f >= sumarDias(hoy, -1100) ? f : null;
  };
  for (const m of texto.matchAll(/(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)|(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)|(?<!\d)(\d{1,2})[ \-/.]*(?:de )?([a-z]{3})[a-z]*\.?[ \-/.,]*(?:del? )?(\d{4})(?!\d)/g)) {
    // En Costa Rica va primero el día; si no calza, se prueba el orden de Estados Unidos.
    const f = m[1] ? sirve(+m[1], +m[2], +m[3]) : m[4] ? sirve(+m[6], +m[5], +m[4]) ?? sirve(+m[6], +m[4], +m[5]) : MESES[m[8]] ? sirve(+m[9], MESES[m[8]], +m[7]) : null;
    if (f) return f;
  }
  return null;
}

export function leerRecibo(texto, hoy) {
  const lineas = String(texto ?? '').slice(0, 20000).split(/\r?\n/).map(l => l.trim()).filter(Boolean), bajas = lineas.map(llano);
  // El valor puede venir en la misma línea o, si el lector separa columnas, en la siguiente.
  const junto = (si, no) => bajas.flatMap((l, n) => {
    if (!si.test(l) || no?.test(l)) return [];
    const aqui = montos(lineas[n]);
    if (aqui.length) return [aqui.at(-1)];
    const abajo = lineas[n + 1] ?? '';
    return /^[^a-z]*(?:crc|usd)?[^a-z]*$/i.test(abajo) ? montos(abajo).slice(-1) : [];
  });
  const NO = /sub\s*-?total|total\s*(?:de\s*)?(?:iva|impuesto|descuento|articulos|lineas|items|gravad|exent|exonerad|venta net)|descuento|ahorr|vuelto|cambio|puntos/;
  const fuertes = junto(/total\s*(?:a\s*pagar|general|comprobante|factura|final)|monto\s*(?:total|a pagar|pagado|transferido|debitado)|gran total/, NO);
  const totales = fuertes.length ? fuertes : junto(/\btotal\b|\bmonto\b/, NO);
  const monto = totales.length ? Math.max(...totales) : null;
  const sub = junto(/sub\s*-?total/)[0], iva = junto(/\b(?:iva|i\.v\.a|impuesto|tax)\b/, /sub|incluid/).at(-1);
  const t = bajas.join('\n');
  const moneda = /usd|us\$|dolar/.test(t) && !/₡|¢|colon|crc/.test(t) ? 'USD' : /₡|¢|colon|crc/.test(t) ? 'CRC' : /\$/.test(t) ? 'USD' : null;
  const comercio = lineas.find((l, n) => (l.match(/\p{L}/gu) ?? []).length >= 3 && l.length <= 60
    && !/^(?:factura|tiquete|ticket|recibo|comprobante|fecha|hora|cedula|ced|tel|telefono|cliente|direccion|clave|consecutivo|www|http|total|bienvenid|gracias|original|copia|documento|numero|caja|no\.)/.test(bajas[n]) && !/@|\d{5,}/.test(l));
  return {
    comercio: comercio?.replace(/\s+/g, ' ') ?? null, fecha: buscarFecha(t, hoy), monto, moneda,
    // Si subtotal más impuesto no da el total, algo se leyó mal.
    dudoso: Boolean(monto && sub && iva && Math.abs(sub + iva - monto) > 100),
  };
}
