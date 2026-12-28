// Fechas como texto local: 'AAAA-MM-DD' y 'AAAA-MM-DDTHH:MM'. Sin horas UTC de por medio.
const DIA_MS = 86400000;
export const REPETICIONES = ['unico', 'diario', 'semanal', 'catorcenal', 'quincenal', 'mensual', 'anual'];

const aMs = f => Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10));
const aTexto = ms => new Date(ms).toISOString().slice(0, 10);

export function esFecha(f) {
  return typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && +f.slice(0, 4) >= 1970 && aTexto(aMs(f)) === f;
}
export function esFechaHora(f) {
  return typeof f === 'string' && /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(f) && esFecha(f.slice(0, 10));
}
export const sumarDias = (f, n) => aTexto(aMs(f) + n * DIA_MS);
export const diasEntre = (a, b) => Math.round((aMs(b) - aMs(a)) / DIA_MS);

// Suma meses sin pasarse: 31 de enero + 1 mes = último día de febrero.
export function sumarMeses(f, n) {
  const total = +f.slice(0, 4) * 12 + (+f.slice(5, 7) - 1) + n;
  const anio = Math.floor(total / 12), mes = total % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return aTexto(Date.UTC(anio, mes, Math.min(+f.slice(8, 10), ultimo)));
}
export function sumarMinutos(fh, min) {
  return new Date(aMs(fh) + (+fh.slice(11, 13) * 60 + +fh.slice(14, 16) + min) * 60000).toISOString().slice(0, 16);
}

// Fecha y hora "de pared" en una zona horaria.
export function ahoraEn(zona, momento = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: zona, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(momento).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export function esZona(z) {
  try { new Intl.DateTimeFormat('es', { timeZone: z }); return typeof z === 'string' && z.length > 0; } catch { return false; }
}

// Todas las fechas en que cae algo repetido, dentro de [desde, hasta].
export function ocurrencias(base, repeticion, desde, hasta, fin = null) {
  const tope = fin && fin < hasta ? fin : hasta;
  if (repeticion === 'unico') return base >= desde && base <= tope ? [base] : [];
  const paso = { diario: 1, semanal: 7, catorcenal: 14 }[repeticion];
  const meses = { mensual: 1, anual: 12 }[repeticion];
  let en = k => paso ? sumarDias(base, k * paso) : sumarMeses(base, k * meses);
  let largo = paso ?? meses * 31;
  if (repeticion === 'quincenal') { // dos veces al mes: 15 y 30, 1 y 16, etc.
    const dia = +base.slice(8, 10), bajo = dia <= 15 ? dia : dia - 15, corre = dia <= 15 ? 0 : 1;
    const primero = base.slice(0, 8);
    en = k => {
      const mes = sumarMeses(primero + '01', Math.floor((k + corre) / 2)).slice(0, 8);
      const quiere = (k + corre) % 2 ? bajo + 15 : bajo;
      const ultimo = +sumarDias(sumarMeses(mes + '01', 1), -1).slice(8, 10);
      return mes + String(Math.min(quiere, ultimo)).padStart(2, '0');
    };
    largo = 16;
  }
  let k = desde > base ? Math.max(0, Math.floor(diasEntre(base, desde) / largo) - 1) : 0;
  const salida = [];
  for (; ; k++) {
    const f = en(k);
    if (f > tope) return salida;
    if (f >= desde && f >= base) salida.push(f);
  }
}
