// Reglas de la aplicación. No sabe de HTTP, de SQLite ni de archivos:
// las usa igual el servidor real y la demostración que corre en el navegador.
import {
  REPETICIONES, ahoraEn, diasEntre, esFecha, esFechaHora, esZona, ocurrencias, sumarDias, sumarMeses, sumarMinutos,
} from './fechas.js';
import { MONEDAS, mostrarMonto } from './dinero.js';
import { leerRecibo } from './lector.js';

export const TABLAS = {
  usuarios: ['usuario', 'nombre', 'clave', 'hogar_id', 'moneda', 'zona', 'creado', 'privacidad', 'tipo_cambio', 'negocio_en_casa'],
  movimientos: ['usuario_id', 'tipo', 'monto', 'moneda', 'fecha', 'categoria', 'detalle', 'compartido', 'recibo_id', 'creado', 'cambio'],
  negocio: ['usuario_id', 'monto', 'moneda', 'fecha', 'cliente', 'detalle', 'metodo', 'recibo_id', 'creado', 'cambio'],
  eventos: ['usuario_id', 'titulo', 'inicio', 'fin', 'todo_dia', 'lugar', 'notas', 'compartido', 'repeticion', 'hasta', 'recordar', 'creado', 'recordar2', 'avisar', 'para', 'ocupado'],
  eventos_quitados: ['evento_id', 'fecha'],
  pagos: ['usuario_id', 'nombre', 'monto', 'moneda', 'variable', 'vence', 'repeticion', 'hasta', 'cuotas', 'categoria', 'compartido', 'recordar', 'creado', 'recordar2', 'avisar'],
  pagos_hechos: ['pago_id', 'fecha', 'movimiento_id', 'saltado'],
  notas: ['usuario_id', 'texto', 'origen', 'hecha', 'creado'],
  recibos: ['usuario_id', 'nombre', 'tipo', 'tamano', 'archivo', 'pendiente', 'creado', 'sugerido'],
  avisos: ['usuario_id', 'clave', 'titulo', 'texto', 'leido', 'creado', 'clase', 'ref'],
  cambios: ['fecha', 'valor'],
};
export const CATEGORIAS = {
  gasto: ['Comida', 'Casa', 'Servicios', 'Transporte', 'Salud', 'Educación', 'Ropa', 'Diversión', 'Suscripciones', 'Deudas', 'Otros'],
  ingreso: ['Salario', 'Negocio', 'Regalo', 'Reembolso', 'Otros'],
};
export const METODOS = ['Efectivo', 'Transferencia', 'SINPE Móvil', 'Tarjeta', 'Cheque', 'Zelle', 'Otro'];

// Qué ve la pareja de lo que cada quien no comparte.
export const PRIVACIDAD = ['nada', 'totales', 'todo'];
const AVISAR = ['todos', 'yo', 'otro'];

export class ErrorApp extends Error {
  constructor(mensaje, estado = 400) { super(mensaje); this.estado = estado; }
}
const falla = (m, e) => { throw new ErrorApp(m, e); };

// ---------- validación ----------
const texto = (max, obligatorio) => (v, campo) => {
  const t = v == null ? '' : typeof v === 'string' ? v.trim() : falla(`${campo}: texto inválido`);
  if (obligatorio && !t) falla(`Falta ${campo}`);
  if (t.length > max) falla(`${campo}: máximo ${max} caracteres`);
  return t;
};
const opcion = lista => (v, campo) => lista.includes(v) ? v : falla(`${campo}: opción inválida`);
const siNo = v => v === true || v === 1 ? 1 : 0;
const monto = v => Number.isSafeInteger(v) && v > 0 && v <= 1e14 ? v : falla('Escriba un monto mayor que cero');
const fecha = (v, campo) => esFecha(v) ? v : falla(`${campo}: fecha inválida`);
const fechaHora = (v, campo) => esFechaHora(v) ? v : falla(`${campo}: fecha u hora inválida`);
const nulo = f => (v, campo) => v == null || v === '' ? null : f(v, campo);
const entero = (min, max) => (v, campo) => Number.isInteger(v) && v >= min && v <= max ? v : falla(`${campo}: valor inválido`);
const id = entero(1, Number.MAX_SAFE_INTEGER);
const avisar = (v, campo) => v == null ? 'todos' : opcion(AVISAR)(v, campo);

const FORMAS = {
  movimientos: {
    tipo: [opcion(['gasto', 'ingreso']), 'tipo'], monto: [monto], moneda: [opcion(MONEDAS), 'moneda'], fecha: [fecha, 'Fecha'],
    categoria: [texto(40, true), 'categoría'], detalle: [texto(200), 'detalle'], compartido: [siNo], recibo_id: [nulo(id), 'recibo'],
  },
  negocio: {
    monto: [monto], moneda: [opcion(MONEDAS), 'moneda'], fecha: [fecha, 'Fecha'], cliente: [texto(120), 'cliente'],
    detalle: [texto(200), 'detalle'], metodo: [opcion(METODOS), 'método'], recibo_id: [nulo(id), 'recibo'],
  },
  eventos: {
    titulo: [texto(120, true), 'el título'], inicio: [fechaHora, 'Inicio'], fin: [fechaHora, 'Fin'], todo_dia: [siNo],
    lugar: [texto(160), 'lugar'], notas: [texto(2000), 'notas'], compartido: [siNo], repeticion: [opcion(REPETICIONES), 'repetición'],
    hasta: [nulo(fecha), 'Repetir hasta'], recordar: [nulo(entero(0, 40320)), 'recordatorio'], recordar2: [nulo(entero(0, 40320)), 'segundo recordatorio'],
    avisar: [avisar, 'a quién avisar'], para: [nulo(id), 'para quién'], ocupado: [siNo],
  },
  pagos: {
    nombre: [texto(120, true), 'el nombre'], monto: [monto], moneda: [opcion(MONEDAS), 'moneda'], vence: [fecha, 'Vencimiento'],
    repeticion: [opcion(REPETICIONES), 'repetición'], hasta: [nulo(fecha), 'Repetir hasta'], categoria: [texto(40, true), 'categoría'],
    compartido: [siNo], recordar: [nulo(entero(0, 30)), 'recordatorio'], recordar2: [nulo(entero(0, 30)), 'segundo recordatorio'], avisar: [avisar, 'a quién avisar'], variable: [siNo], cuotas: [nulo(entero(1, 600)), 'cuotas'],
  },
  notas: { texto: [texto(4000, true), 'el texto'], hecha: [siNo] },
};
function limpiar(tabla, cuerpo, parcial) {
  const salida = {};
  for (const [campo, [f, nombre]] of Object.entries(FORMAS[tabla])) {
    if (parcial && !(campo in cuerpo)) continue;
    salida[campo] = f(cuerpo[campo], nombre ?? campo);
  }
  return salida;
}

// ---------- textos ----------
export function horaCorta(fh) {
  const h = +fh.slice(11, 13);
  return `${h % 12 || 12}:${fh.slice(14, 16)} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}
const diaCorto = f => `${+f.slice(8, 10)}/${+f.slice(5, 7)}`;
const unir = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`;

export function crearNucleo(bd, { reloj = () => new Date() } = {}) {
  const ahora = yo => ahoraEn(yo.zona, reloj());
  const hoyDe = yo => ahora(yo).slice(0, 10);
  const sello = () => reloj().toISOString();

  // ---------- quién ve qué ----------
  const miembros = yo => yo.hogar_id ? bd.buscar('usuarios', { hogar_id: yo.hogar_id }) : [yo];
  function visibles(tabla, yo) {
    return miembros(yo).flatMap((u, n) => bd.buscar(tabla, u.id === yo.id ? { usuario_id: u.id } : { usuario_id: u.id, compartido: 1 })
      .map(x => ({ ...x, de: u.nombre, mio: u.id === yo.id, color: 'ab'[n % 2] })));
  }
  // De un evento privado marcado como "ocupado", la pareja solo sabe que a esa hora no puede.
  function eventosPara(yo) {
    const casa = miembros(yo);
    return [...visibles('eventos', yo), ...casa.flatMap((u, n) => u.id === yo.id ? [] : bd.buscar('eventos', { usuario_id: u.id, compartido: 0, ocupado: 1 })
      .map(e => ({ ...e, titulo: `${u.nombre}: ocupado`, lugar: '', recordar: null, recordar2: null, para: u.id, de: u.nombre, mio: false, color: 'ab'[n % 2], reservado: true })))]
      .map(e => {
        const n = casa.findIndex(u => u.id === (e.compartido ? e.para : e.usuario_id));
        return { ...e, para_nombre: e.compartido && n >= 0 ? casa[n].nombre : null, color: n < 0 ? 'ambos' : 'ab'[n % 2] };
      });
  }
  const NO_COMPARTIBLES = ['negocio', 'notas'];
  function ver(tabla, yo, cual) {
    const x = bd.uno(tabla, { id: +cual });
    if (x?.usuario_id === yo.id) return x;
    if (x?.compartido && !NO_COMPARTIBLES.includes(tabla) && miembros(yo).some(m => m.id === x.usuario_id)) return x;
    falla('No existe o no tiene acceso', 404);
  }
  function puedeVerRecibo(yo, cual) {
    const r = bd.uno('recibos', { id: +cual });
    if (r && (r.usuario_id === yo.id || visibles('movimientos', yo).some(m => m.recibo_id === r.id))) return r;
    falla('Recibo no encontrado', 404);
  }

  // ---------- agenda ----------
  function agenda(yo, desde, hasta) {
    const items = [];
    for (const e of eventosPara(yo)) {
      const quitados = new Set(bd.buscar('eventos_quitados', { evento_id: e.id }).map(q => q.fecha));
      const dias = diasEntre(e.inicio.slice(0, 10), e.fin.slice(0, 10));
      for (const f of ocurrencias(e.inicio.slice(0, 10), e.repeticion, sumarDias(desde, -dias), hasta, e.hasta)) {
        if (quitados.has(f)) continue;
        for (let n = 0; n <= dias; n++) {
          const dia = sumarDias(f, n);
          if (dia < desde || dia > hasta) continue;
          items.push({
            clase: 'evento', id: e.id, fecha: dia, ocurrencia: f, dia: n + 1, dias: dias + 1,
            hora: e.todo_dia || n > 0 ? null : e.inicio.slice(11), hora_fin: e.todo_dia || n < dias ? null : e.fin.slice(11),
            titulo: e.titulo, lugar: e.lugar, compartido: e.compartido, repeticion: e.repeticion, recordar: e.recordar, recordar2: e.recordar2, avisar: e.avisar, de: e.de, mio: e.mio,
            color: e.color, para: e.para_nombre, reservado: e.reservado ?? false,
          });
        }
      }
    }
    for (const p of visibles('pagos', yo)) items.push(...cuotas({ ...p, hoy: hoyDe(yo) }, desde, hasta));
    return items.sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora ?? '').localeCompare(b.hora ?? '') || a.titulo.localeCompare(b.titulo));
  }
  function cuotas(p, desde, hasta) {
    const hechos = new Map(bd.buscar('pagos_hechos', { pago_id: p.id }).map(h => [h.fecha, h])), saltada = f => Boolean(hechos.get(f)?.saltado);
    // Una cuota saltada no se pierde: se corre al final.
    const numero = p.cuotas ? new Map(ocurrencias(p.vence, p.repeticion, p.vence, hasta < p.vence ? p.vence : hasta, p.hasta).filter(f => !saltada(f)).slice(0, p.cuotas).map((f, n) => [f, n + 1])) : null;
    const hoy = p.hoy ?? '';
    return ocurrencias(p.vence, p.repeticion, desde, hasta, p.hasta).filter(f => !numero || numero.has(f) || saltada(f)).map(f => ({
      variable: p.variable, cuota: numero?.get(f) ?? null, cuotas: p.cuotas,
      clase: 'pago', id: p.id, fecha: f, hora: null, titulo: p.nombre, monto: p.monto, moneda: p.moneda, categoria: p.categoria,
      compartido: p.compartido, repeticion: p.repeticion, recordar: p.recordar, recordar2: p.recordar2, avisar: p.avisar,
      pagado: hechos.has(f) && !saltada(f), saltado: saltada(f), vencido: f < hoy && !hechos.has(f), de: p.de, mio: p.mio, color: p.compartido ? 'ambos' : p.color ?? 'a',
    }));
  }
  const debe = i => i.clase === 'pago' && !i.pagado && !i.saltado;
  function atrasados(yo) {
    const ayer = sumarDias(hoyDe(yo), -1);
    return visibles('pagos', yo).flatMap(p => p.vence <= ayer ? cuotas({ ...p, hoy: hoyDe(yo) }, p.vence, ayer) : []).filter(c => debe(c))
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
  }
  function recordatorios(yo, desde, hasta) {
    return agenda(yo, desde.slice(0, 10), sumarDias(hasta.slice(0, 10), 31)).flatMap(i => {
      if (i.pagado || i.saltado || i.dia > 1 || i.compartido && i.avisar === (i.mio ? 'otro' : 'yo')) return [];
      return [...new Set([i.recordar, i.recordar2])].filter(r => r != null).flatMap(antes => {
        const cuando = i.clase === 'pago' ? `${sumarDias(i.fecha, -antes)}T09:00` : sumarMinutos(`${i.fecha}T${i.hora ?? '08:00'}`, -antes);
        if (cuando < desde || cuando > hasta) return [];
        const dia = i.fecha === cuando.slice(0, 10) ? 'hoy' : i.fecha === sumarDias(cuando, 1) ? 'mañana' : `el ${diaCorto(i.fecha)}`;
        return [{
          clave: `${i.clase}-${i.id}-${i.fecha}-${cuando}`, cuando, clase: i.clase, ref: i.id,
          titulo: i.clase === 'pago' ? `Pago: ${i.titulo}` : i.titulo,
          texto: i.clase === 'pago' ? `${mostrarMonto(i.monto, i.moneda)} · vence ${dia}`
            : `${dia[0].toUpperCase()}${dia.slice(1)}${i.hora ? ` a las ${horaCorta(`${i.fecha}T${i.hora}`)}` : ', todo el día'}${i.lugar ? ` · ${i.lugar}` : ''}`,
        }];
      });
    }).sort((a, b) => a.cuando.localeCompare(b.cuando));
  }
  // Le cuenta a la pareja qué pasó con algo compartido.
  function contar(tabla, yo, verbo, x, detalle) {
    if (!x.compartido || !['eventos', 'pagos'].includes(tabla)) return;
    const clase = tabla === 'eventos' ? 'evento' : 'pago', creado = sello();
    const cuando = clase === 'pago' ? `${mostrarMonto(x.monto, x.moneda)} · vence el ${diaCorto(x.vence)}`
      : `${diaCorto(x.inicio)}${x.todo_dia ? ', todo el día' : ` a las ${horaCorta(x.inicio)}`}${x.lugar ? ` · ${x.lugar}` : ''}`;
    for (const u of miembros(yo)) if (u.id !== yo.id) bd.insertar('avisos', {
      usuario_id: u.id, clave: `cambio-${clase}-${x.id}-${creado}-${++contados}`, titulo: `${yo.nombre} ${verbo}: ${x.titulo ?? x.nombre}`, texto: detalle || cuando,
      leido: 0, creado, clase: verbo === 'borró' ? null : clase, ref: verbo === 'borró' ? null : x.id,
    });
  }
  let contados = 0;
  const NOMBRES = { titulo: 'el nombre', nombre: 'el nombre', inicio: 'la fecha u hora', fin: 'la hora en que termina', todo_dia: 'la duración', lugar: 'el lugar', notas: 'las notas', repeticion: 'la repetición', hasta: 'hasta cuándo se repite', monto: 'el monto', moneda: 'la moneda', vence: 'el vencimiento', cuotas: 'las cuotas', categoria: 'la categoría', para: 'para quién es' };
  function generarAvisos() {
    for (const yo of bd.buscar('usuarios', {})) {
      const t = ahora(yo);
      for (const r of recordatorios(yo, sumarMinutos(t, -1440), t)) {
        if (bd.uno('avisos', { usuario_id: yo.id, clave: r.clave })) continue;
        bd.insertar('avisos', { usuario_id: yo.id, clave: r.clave, titulo: r.titulo, texto: r.texto, leido: 0, creado: sello(), clase: r.clase, ref: r.ref });
      }
    }
  }

  // ---------- finanzas ----------
  function totales(lista) {
    const t = {};
    for (const m of lista) {
      const x = t[m.moneda] ??= { ingresos: 0, gastos: 0 };
      x[m.tipo === 'ingreso' ? 'ingresos' : 'gastos'] += m.monto;
    }
    return t;
  }
  // Colones por dólar, en céntimos. Manda el que la persona escribió; si no, el último que se consultó.
  function cambioDe(yo, dia) {
    if (yo.tipo_cambio) return yo.tipo_cambio;
    const l = bd.buscar('cambios', {}).sort((a, b) => a.fecha.localeCompare(b.fecha));
    return (l.findLast(c => c.fecha <= dia) ?? l[0])?.valor ?? null;
  }
  const convertir = (yo, monto, moneda, cambio) => moneda === yo.moneda ? monto : !cambio ? null : Math.round(moneda === 'USD' ? monto * cambio / 100 : monto * 100 / cambio);
  // Todo junto en la moneda de la persona, con el cambio del día en que se anotó cada cosa. Nulo si no hace falta o si falta el cambio.
  function enUna(yo, lista) {
    if (!lista.some(m => m.moneda !== yo.moneda)) return null;
    const hoy = cambioDe(yo, hoyDe(yo)), t = { moneda: yo.moneda, ingresos: 0, gastos: 0 };
    for (const m of lista) {
      const c = convertir(yo, m.monto, m.moneda, m.cambio ?? hoy);
      if (c == null) return null;
      t[m.tipo === 'ingreso' ? 'ingresos' : 'gastos'] += c;
    }
    return t;
  }
  const negocioDe = (yo, desde) => bd.buscar('negocio', { usuario_id: yo.id }).filter(x => x.fecha.startsWith(desde));
  const sumarNegocio = (yo, mes) => yo.negocio_en_casa ? negocioDe(yo, mes).map(x => ({ ...x, tipo: 'ingreso' })) : [];
  function finanzas(yo, mes, ambito) {
    const pareja = ambito === 'pareja' ? miembros(yo).find(m => m.id !== yo.id && m.privacidad && m.privacidad !== 'nada') ?? falla('Su pareja no comparte esa parte', 403) : null;
    const lista = (pareja ? bd.buscar('movimientos', { usuario_id: pareja.id, compartido: 0 }).map(m => ({ ...m, recibo_id: null, de: pareja.nombre, mio: false })) : visibles('movimientos', yo))
      .filter(m => m.fecha.startsWith(mes) && (pareja || (ambito === 'compartidas' ? m.compartido : m.mio && !m.compartido)))
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
    const agrupar = (de) => {
      const g = new Map();
      for (const m of lista.filter(x => x.tipo === 'gasto')) {
        const k = `${m[de]}|${m.moneda}`;
        const x = g.get(k) ?? { nombre: m[de], moneda: m.moneda, monto: 0 };
        x.monto += m.monto; g.set(k, x);
      }
      return [...g.values()].sort((a, b) => b.monto - a.monto);
    };
    const suma = [...lista, ...(ambito === 'mias' ? sumarNegocio(yo, mes) : [])], base = { mes, ambito, totales: totales(suma), en_una: enUna(yo, suma), negocio_sumado: ambito === 'mias' && Boolean(yo.negocio_en_casa) };
    if (pareja?.privacidad === 'totales') return { ...base, categorias: [], personas: [], movimientos: [], por_revisar: [], solo_totales: true };
    return { ...base, categorias: agrupar('categoria'), personas: ambito === 'compartidas' ? agrupar('de') : [], movimientos: lista, por_revisar: pareja ? [] : porRevisar(yo) };
  }

  // ---------- pantallas y acciones ----------
  const yoPublico = yo => ({
    id: yo.id, usuario: yo.usuario, nombre: yo.nombre, moneda: yo.moneda, zona: yo.zona, hoy: hoyDe(yo),
    hogar: miembros(yo).filter(m => m.id !== yo.id).map(m => ({ id: m.id, nombre: m.nombre, privacidad: m.privacidad ?? 'nada' })),
    privacidad: yo.privacidad ?? 'nada', tipo_cambio: yo.tipo_cambio ?? null, cambio_hoy: cambioDe(yo, hoyDe(yo)), negocio_en_casa: Boolean(yo.negocio_en_casa),
    categorias: CATEGORIAS, metodos: METODOS,
  });
  const porRevisar = yo => bd.buscar('recibos', { usuario_id: yo.id, pendiente: 1 }).map(({ id, nombre, tipo, creado, sugerido }) => ({ id, nombre, tipo, creado, sugerido: proponer(yo, sugerido) }));
  // La categoría sale de la última vez que se anotó algo en ese comercio.
  function proponer(yo, guardado) {
    if (!guardado) return null;
    const s = JSON.parse(guardado), igual = t => t.trim().toLowerCase() === s.comercio?.toLowerCase();
    const antes = s.comercio && bd.buscar('movimientos', { usuario_id: yo.id, tipo: 'gasto' }).findLast(m => igual(m.detalle));
    return { ...s, categoria: antes ? antes.categoria : null };
  }
  function anotarTexto(yo, cual, leido) {
    const r = bd.uno('recibos', { id: cual, usuario_id: yo.id }) ?? falla('Recibo no encontrado', 404);
    const sugerido = JSON.stringify(leerRecibo(texto(20000)(leido, 'texto'), hoyDe(yo)));
    bd.actualizar('recibos', r.id, { sugerido });
    return { sugerido: proponer(yo, sugerido) };
  }
  function porPagar(items) {
    const t = {};
    for (const i of items) if (debe(i)) t[i.moneda] = (t[i.moneda] ?? 0) + i.monto;
    return t;
  }
  function inicio(yo) {
    const hoy = hoyDe(yo), fin = sumarDias(hoy, 7), items = agenda(yo, hoy, fin);
    const delMes = [...visibles('movimientos', yo).filter(m => m.mio && m.fecha.startsWith(hoy.slice(0, 7))), ...sumarNegocio(yo, hoy.slice(0, 7))];
    return {
      hoy, atrasados: atrasados(yo), por_revisar: porRevisar(yo).length, por_pagar: porPagar(items), por_pagar_mes: porPagar(agenda(yo, `${hoy.slice(0, 7)}-01`, sumarDias(sumarMeses(`${hoy.slice(0, 7)}-01`, 1), -1))),
      dias: Array.from({ length: 8 }, (_, n) => { const f = sumarDias(hoy, n); return { fecha: f, items: items.filter(i => i.fecha === f) }; }),
      mes: totales(delMes), mes_en_una: enUna(yo, delMes), negocio_sumado: Boolean(yo.negocio_en_casa),
      notas: bd.buscar('notas', { usuario_id: yo.id, hecha: 0 }).reverse().slice(0, 3),
    };
  }
  function pagar(yo, cual, { fecha: cuota, pagado_el, monto: real }) {
    const p = ver('pagos', yo, cual);
    if (!esFecha(cuota) || !cuotas(p, cuota, cuota).length) falla('Ese pago no vence en esa fecha');
    if (bd.uno('pagos_hechos', { pago_id: p.id, fecha: cuota })) falla('Ese pago ya estaba marcado', 409);
    const dia = pagado_el ? fecha(pagado_el, 'Fecha de pago') : hoyDe(yo);
    return bd.junto(() => {
      const movimiento_id = bd.insertar('movimientos', {
        usuario_id: yo.id, tipo: 'gasto', monto: real == null ? p.monto : monto(real), moneda: p.moneda, fecha: dia, cambio: cambioDe(yo, dia),
        categoria: p.categoria, detalle: p.nombre + (p.cuotas ? ` (cuota ${cuotas(p, cuota, cuota)[0].cuota} de ${p.cuotas})` : ''), compartido: p.compartido, recibo_id: null, creado: sello(),
      });
      bd.insertar('pagos_hechos', { pago_id: p.id, fecha: cuota, movimiento_id });
      return { movimiento_id };
    });
  }
  function saltar(yo, cual, { fecha: cuota }) {
    const p = ver('pagos', yo, cual);
    if (p.repeticion === 'unico') falla('Ese pago es una sola vez; si ya no va, bórrelo');
    if (!esFecha(cuota) || !cuotas(p, cuota, cuota).length) falla('Ese pago no vence en esa fecha');
    if (bd.uno('pagos_hechos', { pago_id: p.id, fecha: cuota })) falla('Ese pago ya estaba marcado', 409);
    bd.insertar('pagos_hechos', { pago_id: p.id, fecha: cuota, movimiento_id: null, saltado: 1 });
    contar('pagos', yo, 'saltó', p, `No se paga el del ${diaCorto(cuota)}`);
    return {};
  }
  function despagar(yo, cual, cuota) {
    const p = ver('pagos', yo, cual);
    const h = bd.uno('pagos_hechos', { pago_id: p.id, fecha: cuota }) ?? falla('Ese pago no estaba marcado', 404);
    const m = h.movimiento_id && bd.uno('movimientos', { id: h.movimiento_id });
    if (m && m.usuario_id !== yo.id) falla('Solo quien lo pagó puede deshacerlo', 403);
    bd.junto(() => { bd.borrar('pagos_hechos', { id: h.id }); if (m) bd.borrar('movimientos', { id: m.id }); });
    return {};
  }
  function siriHoy(yo) {
    const hoy = hoyDe(yo), items = agenda(yo, hoy, hoy);
    const ev = items.filter(i => i.clase === 'evento'), pg = items.filter(i => debe(i));
    if (!ev.length && !pg.length) return 'Hoy no tiene eventos ni pagos pendientes.';
    const partes = [];
    if (ev.length) partes.push(`Hoy tiene ${ev.length} ${ev.length === 1 ? 'evento' : 'eventos'}: ${unir(ev.map(e => `${e.titulo}${e.hora ? ` a las ${horaCorta(`${hoy}T${e.hora}`)}` : ''}`))}.`);
    if (pg.length) partes.push(`Hoy vence${pg.length > 1 ? 'n' : ''} ${unir(pg.map(p => `${p.titulo} por ${(p.monto / 100).toLocaleString('es-CR', { useGrouping: false, maximumFractionDigits: 2 })} ${p.moneda === 'USD' ? 'dólares' : 'colones'}`))}.`);
    return partes.join(' ');
  }

  const CON_CAMBIO = ['movimientos', 'negocio'];
  function crear(tabla, yo, cuerpo, extra = {}) {
    const d = limpiar(tabla, cuerpo, false);
    revisar(tabla, yo, d, null);
    if (CON_CAMBIO.includes(tabla)) extra = { ...extra, cambio: cambioDe(yo, d.fecha) };
    const nuevo = bd.insertar(tabla, { ...d, ...extra, usuario_id: yo.id, creado: sello() }), x = bd.uno(tabla, { id: nuevo });
    revisado(d);
    contar(tabla, yo, 'agregó', x);
    return x;
  }
  function revisar(tabla, yo, d, antes) {
    const j = { ...antes, ...d };
    if (tabla === 'eventos') {
      if (j.fin < j.inicio) falla('El evento termina antes de empezar');
      if (diasEntre(j.inicio.slice(0, 10), j.fin.slice(0, 10)) > 366) falla('El evento es demasiado largo');
      if (d.para && !miembros(yo).some(m => m.id === d.para)) falla('Esa persona no está en su hogar');
    }
    if (d.recibo_id && d.recibo_id !== antes?.recibo_id && !bd.uno('recibos', { id: d.recibo_id, usuario_id: yo.id })) falla('Recibo no encontrado', 404);
  }
  const revisado = d => { if (d.recibo_id) bd.actualizar('recibos', d.recibo_id, { pendiente: 0 }); };
  function editar(tabla, yo, cual, cuerpo) {
    const x = ver(tabla, yo, cual), d = limpiar(tabla, cuerpo, true);
    if ('compartido' in d && d.compartido !== x.compartido && x.usuario_id !== yo.id) falla('Solo quien lo creó puede dejar de compartirlo', 403);
    revisar(tabla, yo, d, x);
    // Si se mueve la fecha de un pago en cuotas, se empieza a contar desde las que faltan.
    if (tabla === 'pagos' && d.vence && d.vence !== x.vence && x.cuotas && (d.cuotas ?? x.cuotas) === x.cuotas) d.cuotas = Math.max(1, x.cuotas - bd.buscar('pagos_hechos', { pago_id: x.id }).filter(h => !h.saltado).length);
    if (Object.keys(d).length) bd.actualizar(tabla, x.id, d);
    revisado(d);
    const y = bd.uno(tabla, { id: x.id }), cambiados = [...new Set(Object.keys(d).filter(k => NOMBRES[k] && d[k] !== x[k]).map(k => NOMBRES[k]))];
    if (y.compartido && !x.compartido) contar(tabla, yo, 'compartió', y);
    else if (cambiados.length && ['eventos', 'pagos'].includes(tabla)) contar(tabla, yo, 'cambió', y, `Cambió ${unir(cambiados)}. ${y.inicio ? `Es el ${diaCorto(y.inicio)}${y.todo_dia ? '' : ` a las ${horaCorta(y.inicio)}`}` : `${mostrarMonto(y.monto, y.moneda)}, vence el ${diaCorto(y.vence)}`}.`.replace('..', '.'));
    return y;
  }
  function borrar(tabla, yo, cual, solo) {
    const x = ver(tabla, yo, cual);
    if (x.usuario_id !== yo.id) falla('Solo quien lo creó puede borrarlo', 403);
    if (solo) { // solo una de las veces que se repite
      if (tabla !== 'eventos' || !esFecha(solo) || !ocurrencias(x.inicio.slice(0, 10), x.repeticion, solo, solo, x.hasta).length) falla('Ese evento no cae en esa fecha');
      if (!bd.uno('eventos_quitados', { evento_id: x.id, fecha: solo })) { bd.insertar('eventos_quitados', { evento_id: x.id, fecha: solo }); contar(tabla, yo, 'quitó', x, `Ya no es el ${diaCorto(solo)}; las demás fechas siguen igual.`); }
      return {};
    }
    bd.junto(() => {
      if (tabla === 'pagos') bd.borrar('pagos_hechos', { pago_id: x.id });
      if (tabla === 'movimientos') bd.borrar('pagos_hechos', { movimiento_id: x.id });
      if (tabla === 'eventos') bd.borrar('eventos_quitados', { evento_id: x.id });
      bd.borrar(tabla, { id: x.id });
    });
    contar(tabla, yo, 'borró', x);
    return {};
  }
  function rango(q) {
    if (!esFecha(q.desde) || !esFecha(q.hasta) || q.hasta < q.desde || diasEntre(q.desde, q.hasta) > 400) falla('Rango de fechas inválido');
    return [q.desde, q.hasta];
  }

  const RUTAS = {
    'GET yo': yo => yoPublico(yo),
    'PATCH yo': (yo, _, c) => {
      const d = {};
      if ('nombre' in c) d.nombre = texto(60, true)(c.nombre, 'su nombre');
      if ('moneda' in c) d.moneda = opcion(MONEDAS)(c.moneda, 'moneda');
      if ('zona' in c) d.zona = esZona(c.zona) ? c.zona : falla('Zona horaria inválida');
      if ('privacidad' in c) d.privacidad = opcion(PRIVACIDAD)(c.privacidad, 'privacidad');
      if ('tipo_cambio' in c) d.tipo_cambio = nulo(entero(100, 1e7))(c.tipo_cambio, 'tipo de cambio');
      if ('negocio_en_casa' in c) d.negocio_en_casa = siNo(c.negocio_en_casa);
      if (Object.keys(d).length) bd.actualizar('usuarios', yo.id, d);
      return yoPublico({ ...yo, ...d });
    },
    'GET inicio': yo => inicio(yo),
    'GET agenda': (yo, _, __, q) => ({ items: agenda(yo, ...rango(q)) }),
    'GET finanzas': (yo, _, __, q) => {
      if (!esFecha(`${q.mes}-01`)) falla('Mes inválido');
      return finanzas(yo, q.mes, ['compartidas', 'pareja'].includes(q.ambito) ? q.ambito : 'mias');
    },
    'GET negocio': (yo, _, __, q) => {
      if (!/^\d{4}$/.test(q.anio ?? '')) falla('Año inválido');
      const ingresos = negocioDe(yo, q.anio).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
      const meses = {};
      for (const i of ingresos) { const m = meses[i.moneda] ??= Array(12).fill(0); m[+i.fecha.slice(5, 7) - 1] += i.monto; }
      return { anio: q.anio, meses, ingresos, en_una: enUna(yo, ingresos.map(i => ({ ...i, tipo: 'ingreso' }))) };
    },
    'GET notas': yo => ({ notas: bd.buscar('notas', { usuario_id: yo.id }).sort((a, b) => a.hecha - b.hecha || b.id - a.id) }),
    'GET recordatorios': yo => { const t = ahora(yo); return { recordatorios: recordatorios(yo, t, `${sumarDias(t, 30)}T23:59`).slice(0, 60) }; },
    'GET avisos': yo => ({ avisos: bd.buscar('avisos', { usuario_id: yo.id }).reverse().slice(0, 30) }),
    'POST avisos/leidos': yo => { for (const a of bd.buscar('avisos', { usuario_id: yo.id, leido: 0 })) bd.actualizar('avisos', a.id, { leido: 1 }); return {}; },
    'DELETE recibos/#': (yo, i) => { const r = bd.uno('recibos', { id: i, usuario_id: yo.id }) ?? falla('Recibo no encontrado', 404); bd.actualizar('recibos', r.id, { pendiente: 0 }); return {}; },
    'POST recibos/#/texto': (yo, i, c) => anotarTexto(yo, i, c.texto),
    'GET siri/hoy': yo => ({ texto: siriHoy(yo) }),
    'POST siri/nota': (yo, _, c) => { crear('notas', yo, { texto: c.texto }, { origen: 'siri' }); return { texto: 'Listo, ya lo apunté.' }; },
    'POST movimientos': (yo, _, c) => crear('movimientos', yo, c),
    'POST negocio': (yo, _, c) => crear('negocio', yo, c),
    'POST eventos': (yo, _, c) => crear('eventos', yo, c),
    'POST pagos': (yo, _, c) => crear('pagos', yo, c),
    'POST notas': (yo, _, c) => crear('notas', yo, c, { origen: 'app' }),
    'POST pagos/#/pagar': (yo, i, c) => pagar(yo, i, c),
    'POST pagos/#/saltar': (yo, i, c) => saltar(yo, i, c),
    'DELETE pagos/#/pagar': (yo, i, _, q) => despagar(yo, i, q.fecha),
    'GET pagos/#': (yo, i) => {
      const p = ver('pagos', yo, i);
      const proximo = cuotas(p, p.vence, sumarMeses(hoyDe(yo) > p.vence ? hoyDe(yo) : p.vence, 13)).find(debe)?.fecha ?? p.vence;
      return { ...p, proximo };
    },
  };
  for (const t of Object.keys(FORMAS)) {
    RUTAS[`GET ${t}/#`] ??= (yo, i) => ver(t, yo, i);
    RUTAS[`PATCH ${t}/#`] = (yo, i, c) => editar(t, yo, i, c);
    RUTAS[`DELETE ${t}/#`] = (yo, i, _, q) => borrar(t, yo, i, q.fecha);
  }

  function atender(metodo, ruta, yo, cuerpo = {}, consulta = {}) {
    let i = null;
    const clave = ruta.replace(/(^|\/)(\d{1,15})(?=\/|$)/, (_, a, n) => { i = +n; return `${a}#`; });
    const f = Object.hasOwn(RUTAS, `${metodo} ${clave}`) ? RUTAS[`${metodo} ${clave}`] : falla('No existe esa dirección', 404);
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) falla('Datos inválidos');
    return f(yo, i, cuerpo, consulta);
  }
  function guardarCambio(dia, valor) {
    const c = bd.uno('cambios', { fecha: dia });
    c ? bd.actualizar('cambios', c.id, { valor }) : bd.insertar('cambios', { fecha: dia, valor });
  }
  return { atender, generarAvisos, guardarCambio, puedeVerRecibo, sello };
}
