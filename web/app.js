import { ahoraEn, sumarDias, sumarMeses, sumarMinutos } from '/comun/fechas.js';
import { leerMonto, mostrarMonto } from '/comun/dinero.js';

// ---------- HTML seguro: todo lo que se interpola se escapa, salvo otro html`` ----------
class Html { constructor(t) { this.t = t; } }
const escapar = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const plano = v => v instanceof Html ? v.t : Array.isArray(v) ? v.map(plano).join('') : v == null || v === false ? '' : escapar(v);
const html = (p, ...v) => new Html(p.reduce((a, t, i) => a + plano(v[i - 1]) + t));

const TRAZOS = {
  inicio: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', agenda: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4',
  finanzas: 'M4 7h16v12H4zM4 7l11-3v3M16 13h.01', negocio: 'M4 9h16v11H4zM9 9V5h6v4M4 14h16', notas: 'M6 4h12v16H6zM9 9h6M9 13h6M9 17h3',
  mas: 'M12 5v14M5 12h14', campana: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', izq: 'M15 5l-7 7 7 7', der: 'M9 5l7 7-7 7', ok: 'M5 13l4 4L19 7',
  recibo: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', camara: 'M4 8h4l2-3h4l2 3h4v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6', junto: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3 19c0-4 12-4 12 0M16 5a3 3 0 0 1 0 6M18 15c2 .6 3 2 3 4',
  cerrar: 'M6 6l12 12M18 6L6 18', repite: 'M5 10a7 7 0 0 1 12-3l2 2M19 5v4h-4M19 14a7 7 0 0 1-12 3l-2-2M5 19v-4h4', entra: 'M12 5v13M6 12l6 6 6-6', sale: 'M12 19V6M6 12l6-6 6 6',
};
const icono = n => html`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${TRAZOS[n]}"/></svg>`;

const REPETIR = { unico: 'Una sola vez', diario: 'Cada día', semanal: 'Cada semana', catorcenal: 'Cada 2 semanas', quincenal: 'Cada quincena (2 veces al mes)', mensual: 'Cada mes', anual: 'Cada año' };
const REC_EVENTO = [['', 'Sin recordatorio'], [0, 'A la hora'], [10, '10 minutos antes'], [30, '30 minutos antes'], [60, '1 hora antes'], [1440, '1 día antes'], [10080, '1 semana antes']];
const REC_PAGO = [['', 'Sin recordatorio'], [0, 'El mismo día'], [1, '1 día antes'], [3, '3 días antes'], [7, '1 semana antes']];
const PRIVACIDAD = [['nada', 'Nada'], ['totales', 'Solo los totales del mes'], ['todo', 'Todo, sin poder cambiarlo']];
const PESTANAS = [['inicio', 'Inicio'], ['agenda', 'Agenda'], ['finanzas', 'Finanzas'], ['negocio', 'Negocio'], ['notas', 'Apuntes']];
const ACEPTA = 'image/jpeg,image/png,image/webp,image/heic,application/pdf';

const enFecha = f => new Date(`${f}T12:00:00`);
const di = (f, o) => new Intl.DateTimeFormat('es', o).format(enFecha(f));
const mayus = t => t[0].toUpperCase() + t.slice(1);
const largo = f => mayus(di(f, { weekday: 'long', day: 'numeric', month: 'long' }));
const corta = f => di(f, { day: 'numeric', month: 'short' });
const nombreMes = m => mayus(di(`${m}-01`, { month: 'long', year: 'numeric' }));
const hora = h => `${+h.slice(0, 2) % 12 || 12}:${h.slice(3)} ${+h.slice(0, 2) < 12 ? 'a. m.' : 'p. m.'}`;
const montoCampo = c => c == null ? '' : (c / 100).toFixed(c % 100 ? 2 : 0);

export function iniciar(api, { extra = () => '', demo = false } = {}) {
  const raiz = document.getElementById('app');
  const E = { yo: null, vista: 'inicio', dia: null, mes: null, filtro: 'todo', mesFin: null, ambito: 'mias', anio: null, avisos: [], vistos: null };
  let turno = 0;

  // ---------- avisos en pantalla ----------
  function decir(texto, clase = '', boton = null) {
    let c = document.getElementById('mensajes');
    if (!c) { c = document.createElement('div'); c.id = 'mensajes'; c.setAttribute('role', 'status'); document.body.append(c); }
    if (c.showPopover) { c.popover = 'manual'; if (c.matches(':popover-open')) c.hidePopover(); c.showPopover(); } // por encima de los formularios
    const m = document.createElement('div'); m.className = `mensaje ${clase}`; m.textContent = texto; c.append(m);
    while (c.children.length > 2) c.firstChild.remove();
    if (boton) { const b = document.createElement('button'); b.textContent = boton[0]; b.dataset.a = boton[1]; b.dataset.id = boton[2]; m.append(b); }
    setTimeout(() => m.remove(), boton ? 12000 : 5000);
  }
  const intentar = f => async (...a) => {
    try { return await f(...a); } catch (e) {
      if (e.estado === 401 && E.yo) { E.yo = null; return acceso(); }
      if (e.estado === undefined) console.error(e);
      decir(e.message, 'mal');
    }
  };

  // ---------- entrar ----------
  async function acceso(modo) {
    const { nuevo } = await api.pedir('GET', 'estado');
    const crear = nuevo || modo === 'crear';
    raiz.innerHTML = html`<main class="acceso"><form class="caja" data-form="${crear ? 'registro' : 'entrar'}">
      <h1>${crear ? (nuevo ? 'Cree su usuario' : 'Usuario nuevo') : 'Su agenda y sus finanzas'}</h1>
      <p class="suave">${crear ? (nuevo ? 'Usted será la primera persona en este servidor. Después podrá invitar a los demás.' : 'Pida el código a quien ya usa este servidor.') : 'Entre con su usuario.'}</p>
      ${crear && !nuevo && html`<label>Código de invitación<input name="codigo" required autocomplete="off" autocapitalize="characters"></label>`}
      ${crear && html`<label>Su nombre<input name="nombre" required maxlength="60" autocomplete="given-name"></label>`}
      <label>Usuario<input name="usuario" required autocomplete="username" autocapitalize="none" spellcheck="false"></label>
      <label>Clave<input name="clave" type="password" required ${crear && html`minlength="10"`} autocomplete="${crear ? 'new-password' : 'current-password'}">${crear && html`<small>Al menos 10 caracteres</small>`}</label>
      ${crear && html`<label>Moneda principal<select name="moneda"><option value="CRC">Colones (₡)</option><option value="USD">Dólares ($)</option></select></label>`}
      <button class="boton">${crear ? 'Crear usuario' : 'Entrar'}</button>
      ${!nuevo && html`<button type="button" class="enlace" data-a="${crear ? 'ver-entrar' : 'ver-crear'}">${crear ? 'Ya tengo usuario' : 'Tengo un código de invitación'}</button>`}
    </form></main>`.t;
  }

  // ---------- armazón ----------
  async function arrancar() {
    E.yo = await api.pedir('GET', 'yo');
    E.dia = E.yo.hoy; E.mes = E.mesFin = E.yo.hoy.slice(0, 7); E.anio = E.yo.hoy.slice(0, 4); E.vistos = null; E.vista = 'inicio';
    raiz.innerHTML = html`${extra()}<div class="marco">
      <nav class="barra" aria-label="Secciones"><b class="nombre">Mi agenda</b>${PESTANAS.map(([v, t]) => html`<button data-a="ir" data-v="${v}">${icono(v)}<span>${t}</span></button>`)}</nav>
      <div class="cuerpo"><header class="tope"><h1 id="titulo"></h1>
        <button class="redondo" data-a="avisos" aria-label="Avisos">${icono('campana')}<i id="punto" hidden></i></button>
        <button class="inicial" data-a="ajustes" aria-label="Ajustes">${E.yo.nombre[0].toUpperCase()}</button></header>
        <main id="vista"></main></div>
      <button class="nuevo" data-a="nuevo" aria-label="Agregar">${icono('mas')}<span>Agregar</span></button></div>`.t;
    await pintar(); await avisar();
  }
  const VISTAS = {
    inicio: [() => `Hola, ${E.yo.nombre}`, verInicio], agenda: [() => 'Agenda', verAgenda], finanzas: [() => 'Finanzas', verFinanzas],
    negocio: [() => 'Ingresos del negocio', verNegocio], notas: [() => 'Apuntes', verNotas],
  };
  async function pintar() {
    const n = ++turno, [titulo, ver] = VISTAS[E.vista];
    const t = await ver();
    if (n !== turno || !E.yo) return; // ya se pidió otra pantalla
    document.getElementById('titulo').textContent = titulo();
    document.getElementById('vista').innerHTML = t.t;
    for (const b of document.querySelectorAll('.barra [data-v]')) b.dataset.v === E.vista ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  }

  // ---------- piezas ----------
  const vacio = (t, a, b) => html`<div class="vacio"><p>${t}</p>${a && html`<button class="boton claro" data-a="${a}">${b}</button>`}</div>`;
  const quien = i => i.compartido ? html`<span class="ficha">${icono('junto')}${i.mio ? 'Compartido' : i.de}</span>` : '';
  function renglon(i, conFecha) {
    const pago = i.clase === 'pago';
    return html`<li class="item ${i.clase} ${i.pagado || i.saltado ? 'pagado' : ''} ${i.vencido ? 'vencido' : ''}">
      <button class="abre" data-a="${i.reservado ? 'reservado' : `abrir-${i.clase}`}" data-id="${i.id}" data-f="${i.ocurrencia ?? i.fecha}">${E.yo.hogar.length > 0 && html`<i class="de de-${i.color}"></i>`}
        <span class="cuando">${conFecha ? corta(i.fecha) : pago ? 'Pago' : i.hora ? hora(i.hora) : i.hora_fin ? `Hasta ${hora(i.hora_fin)}` : 'Todo el día'}</span>
        <span class="que"><b>${i.titulo}</b><small>${pago && (i.pagado ? 'Pagado' : i.saltado ? 'Este se saltó' : i.vencido && html`<span class="vence">Vencido</span>`)}${i.para && html`<span>Para ${i.para}</span>`}${i.cuota && html`<span>Cuota ${i.cuota} de ${i.cuotas}</span>`}${!pago && i.dias > 1 && `Día ${i.dia} de ${i.dias}`}${i.lugar && html` <span>${i.lugar}</span>`}${i.repeticion !== 'unico' && html`<span class="ficha">${icono('repite')}${REPETIR[i.repeticion].split(' (')[0]}</span>`}${quien(i)}</small></span>
        ${pago && html`<span class="monto">${i.variable === 1 && !i.pagado && html`<small>aprox.</small> `}${mostrarMonto(i.monto, i.moneda)}</span>`}</button>
      ${pago && html`<button class="marca" data-a="${i.pagado || i.saltado ? 'despagar' : 'pagar'}" data-id="${i.id}" data-f="${i.fecha}" data-variable="${i.variable || ''}" aria-pressed="${String(i.pagado)}" aria-label="${i.saltado ? 'Volver a dejarlo pendiente' : i.pagado ? 'Quitar la marca de pagado' : 'Marcar como pagado'}: ${i.titulo}">${icono('ok')}</button>`}</li>`;
  }
  const cifras = (t, juntas) => {
    const l = Object.entries(t);
    return (l.length ? l : [[E.yo.moneda, { ingresos: 0, gastos: 0 }]]).map(([m, x]) => juntas && !x.ingresos ? html`<div class="cifras"><div><span>Gastaron juntos</span><b>${mostrarMonto(x.gastos, m)}</b></div></div>` : html`<div class="cifras">
      <div><span>Entró</span><b>${mostrarMonto(x.ingresos, m)}</b></div><div><span>Salió</span><b>${mostrarMonto(x.gastos, m)}</b></div>
      <div class="queda"><span>${x.ingresos >= x.gastos ? 'Queda' : 'Faltó'}</span><b>${mostrarMonto(Math.abs(x.ingresos - x.gastos), m)}</b></div></div>`);
  };
  const juntoEn = t => t && html`<p class="todo-en">Todo en ${t.moneda === 'USD' ? 'dólares' : 'colones'}: entró ${mostrarMonto(t.ingresos, t.moneda)}, salió ${mostrarMonto(t.gastos, t.moneda)}</p>`;
  const plata = t => Object.entries(t).map(([m, c]) => mostrarMonto(c, m)).join(' y ');
  const barras = l => html`<ul class="barras">${l.map(c => {
    const max = Math.max(...l.filter(x => x.moneda === c.moneda).map(x => x.monto));
    return html`<li><span>${c.nombre}</span><b>${mostrarMonto(c.monto, c.moneda)}</b><i style="width:${Math.max(2, c.monto / max * 100).toFixed(1)}%"></i></li>`;
  })}</ul>`;
  const pasar = (t, a) => html`<div class="pasar"><button class="redondo" data-a="${a}" data-n="-1" aria-label="Anterior">${icono('izq')}</button><h2>${t}</h2><button class="redondo" data-a="${a}" data-n="1" aria-label="Siguiente">${icono('der')}</button></div>`;
  const elegir = (a, l, v) => html`<div class="elegir" role="group">${l.map(([k, t]) => html`<button data-a="${a}" data-k="${k}" aria-pressed="${String(k === v)}">${t}</button>`)}</div>`;

  // ---------- pantallas ----------
  async function verInicio() {
    const d = await api.pedir('GET', 'inicio');
    const nombre = (f, n) => n === 0 ? 'Hoy' : n === 1 ? 'Mañana' : mayus(di(f, { weekday: 'long' }));
    const hay = d.dias.some(x => x.items.length);
    return html`<section class="tira"><h2>Sus próximos 8 días${Object.keys(d.por_pagar).length > 0 && html`<span>Por pagar: ${plata(d.por_pagar)}</span>`}</h2><div class="dias">${d.dias.map((x, n) => {
      const ev = x.items.filter(i => i.clase === 'evento').length, pg = x.items.filter(i => i.clase === 'pago' && !i.pagado && !i.saltado).length;
      return html`<button data-a="al-dia" data-f="${x.fecha}" class="${n === 0 ? 'hoy' : ''}" aria-label="${largo(x.fecha)}: ${ev} eventos, ${pg} pagos"><span>${n ? di(x.fecha, { weekday: 'short' }).replace('.', '') : 'hoy'}</span><b>${+x.fecha.slice(8)}</b><em>${ev > 0 && html`<i class="p-ev"></i>`}${pg > 0 && html`<i class="p-pg"></i>`}</em></button>`;
    })}</div></section>
    <div class="dos"><div>
      ${d.por_revisar > 0 && html`<button class="boton claro" data-a="ir" data-v="finanzas">${icono('recibo')}${d.por_revisar === 1 ? 'Tiene 1 recibo por revisar' : `Tiene ${d.por_revisar} recibos por revisar`}</button>`}
      ${d.atrasados.length > 0 && html`<section class="tarjeta atraso"><h2>Pagos atrasados</h2><ul class="lista">${d.atrasados.map(i => renglon(i, true))}</ul></section>`}
      ${hay ? d.dias.map((x, n) => x.items.length > 0 && html`<section class="dia" id="d-${x.fecha}"><h2>${nombre(x.fecha, n)} <span>${di(x.fecha, { day: 'numeric', month: 'long' })}</span></h2><ul class="lista tarjeta">${x.items.map(i => renglon(i))}</ul></section>`)
        : vacio('No tiene nada en los próximos 8 días.', 'nuevo-evento', 'Agregar un evento')}
    </div><aside>
      <section class="tarjeta"><h2>Usted este mes</h2>${cifras(d.mes)}${juntoEn(d.mes_en_una)}<p class="suave">Suma lo suyo y lo que usted puso en lo compartido${d.negocio_sumado && ', más lo que entró al negocio'}.</p>${Object.keys(d.por_pagar_mes).length > 0 && html`<p class="falta"><span>Falta pagar este mes</span><b>${plata(d.por_pagar_mes)}</b></p>`}<button class="enlace" data-a="ir" data-v="finanzas">Ver el detalle</button></section>
      <section class="tarjeta"><h2>Apuntes recientes</h2>${d.notas.length ? html`<ul class="notitas">${d.notas.map(n => html`<li>${n.texto}</li>`)}</ul>` : html`<p class="suave">Todavía no hay apuntes.</p>`}<button class="enlace" data-a="nuevo-nota">Escribir un apunte</button></section>
    </aside></div>`;
  }
  async function verAgenda() {
    const primero = `${E.mes}-01`, desde = sumarDias(primero, -((enFecha(primero).getDay() + 6) % 7)), hasta = sumarDias(desde, 41);
    const { items } = await api.pedir('GET', `agenda?desde=${desde}&hasta=${hasta}`);
    const pasa = i => E.filtro === 'todo' || i.clase === E.filtro;
    const de = f => items.filter(i => i.fecha === f && pasa(i));
    const delDia = de(E.dia);
    const debe = {};
    for (const i of items) if (i.clase === 'pago' && !i.pagado && !i.saltado && i.fecha.startsWith(E.mes)) debe[i.moneda] = (debe[i.moneda] ?? 0) + i.monto;
    return html`<div class="dos agenda"><section class="tarjeta">${pasar(nombreMes(E.mes), 'mes')}
      ${elegir('filtro', [['todo', 'Todo'], ['evento', 'Eventos'], ['pago', 'Pagos']], E.filtro)}
      <div class="mes">${['L', 'K', 'M', 'J', 'V', 'S', 'D'].map(x => html`<span>${x}</span>`)}${Array.from({ length: 42 }, (_, n) => {
        const f = sumarDias(desde, n), l = de(f);
        return html`<button data-a="dia" data-f="${f}" class="${f.startsWith(E.mes) ? '' : 'otro'} ${f === E.yo.hoy ? 'hoy' : ''}" aria-pressed="${String(f === E.dia)}" aria-label="${largo(f)}, ${l.length} anotaciones"><b>${+f.slice(8)}</b>${l.slice(0, 2).map(i => html`<em class="${i.clase} ${i.pagado || i.saltado ? 'pagado' : ''}">${i.clase === 'pago' ? mostrarMonto(i.monto, i.moneda) : i.titulo}</em>`)}${l.length > 2 && html`<small>+${l.length - 2}</small>`}<u>${l.slice(0, 3).map(i => html`<i class="${i.clase === 'pago' ? 'p-pg' : 'p-ev'}"></i>`)}</u></button>`;
      })}</div>
      <p class="pie">${Object.keys(debe).length ? html`Por pagar en ${di(primero, { month: 'long' })}: <b>${Object.entries(debe).map(([m, c]) => mostrarMonto(c, m)).join(' y ')}</b>` : `Sin pagos pendientes en ${di(primero, { month: 'long' })}.`}</p></section>
    <section class="dia"><h2>${largo(E.dia)}</h2>${delDia.length ? html`<ul class="lista tarjeta">${delDia.map(i => renglon(i))}</ul>` : vacio('Día libre.')}
      <div class="fila"><button class="boton claro" data-a="nuevo-evento">Agregar evento</button><button class="boton claro" data-a="nuevo-pago">Agregar pago</button></div></section></div>`;
  }
  const movimiento = (m, fijo) => html`<li class="item"><button class="abre" data-a="${fijo ? 'ajeno' : 'abrir-mov'}" data-id="${m.id}"><span class="signo ${m.tipo}">${icono(m.tipo === 'gasto' ? 'sale' : 'entra')}</span>
    <span class="que"><b>${m.detalle || m.categoria}</b><small><span>${corta(m.fecha)}</span><span>${m.categoria}</span>${quien(m)}</small></span><span class="monto">${m.tipo === 'gasto' ? '−' : '+'}${mostrarMonto(m.monto, m.moneda)}</span></button>
    ${m.recibo_id && html`<button class="redondo" data-a="recibo" data-id="${m.recibo_id}" aria-label="Ver recibo">${icono('recibo')}</button>`}</li>`;
  async function verFinanzas() {
    const d = await api.pedir('GET', `finanzas?mes=${E.mesFin}&ambito=${E.ambito}`), juntas = E.ambito === 'compartidas', ajeno = E.ambito === 'pareja', pareja = E.yo.hogar.find(h => h.privacidad !== 'nada');
    return html`<div class="fila sep">${elegir('ambito', [['mias', 'Solo mías'], ['compartidas', 'Compartidas'], ...(pareja ? [['pareja', `De ${pareja.nombre}`]] : [])], E.ambito)}${pasar(nombreMes(E.mesFin), 'mes-fin')}</div>
    ${d.por_revisar.length > 0 && html`<section class="tarjeta atraso revisar"><h2>Recibos por revisar</h2><ul class="lista">${d.por_revisar.map(r => html`<li class="item"><button class="abre" data-a="recibo" data-id="${r.id}"><span class="signo gasto">${icono('recibo')}</span><span class="que"><b>${r.sugerido?.comercio ?? r.nombre}</b><small>${r.sugerido?.monto && html`<span>${mostrarMonto(r.sugerido.monto, r.sugerido.moneda ?? E.yo.moneda)}</span>`}${r.sugerido?.fecha && html`<span>${corta(r.sugerido.fecha)}</span>`}<span>Ver recibo</span></small></span></button><button class="boton" data-a="completar" data-id="${r.id}">Anotar</button><button class="redondo" data-a="descartar" data-id="${r.id}" aria-label="Descartar recibo">${icono('cerrar')}</button></li>`)}</ul></section>`}
    <section class="resumen">${cifras(d.totales, juntas)}${juntoEn(d.en_una)}${d.negocio_sumado && html`<p class="todo-en">Incluye lo que entró al negocio.</p>`}</section>
    <div class="dos"><section class="tarjeta"><h2>Movimientos</h2>${d.solo_totales ? html`<p class="suave">${pareja.nombre} comparte solo los totales.</p>` : ajeno && !d.movimientos.length ? vacio('Sin movimientos este mes.') : d.movimientos.length ? html`<ul class="lista">${d.movimientos.map(m => movimiento(m, ajeno))}</ul>`
      : vacio(juntas ? (E.yo.hogar.length ? 'Nada compartido este mes.' : 'Para compartir, primero invite a su pareja.') : 'Sin movimientos este mes.', juntas && !E.yo.hogar.length ? 'ajustes' : 'nuevo-gasto', juntas && !E.yo.hogar.length ? 'Invitar' : 'Anotar un gasto')}</section>
    <aside>${d.personas.length > 0 && html`<section class="tarjeta"><h2>Quién pagó</h2>${barras(d.personas)}</section>`}
      ${d.categorias.length > 0 && html`<section class="tarjeta"><h2>En qué se fue</h2>${barras(d.categorias)}</section>`}</aside></div>`;
  }
  async function verNegocio() {
    const d = await api.pedir('GET', `negocio?anio=${E.anio}`), l = Object.entries(d.meses), mesHoy = +E.yo.hoy.slice(5, 7) - 1, tri = mesHoy - mesHoy % 3;
    return html`<div class="fila sep"><p class="suave">Aquí solo se anotan entradas. Nadie más las ve.</p>${pasar(E.anio, 'anio')}</div>
    <section class="resumen">${(l.length ? l : [[E.yo.moneda, Array(12).fill(0)]]).map(([m, v]) => {
      const max = Math.max(...v, 1);
      return html`<div class="anio"><div><span>Total ${E.anio}</span><b>${mostrarMonto(v.reduce((a, b) => a + b), m)}</b>${E.anio === E.yo.hoy.slice(0, 4) && html`<p><span>Este mes</span> ${mostrarMonto(v[mesHoy], m)}</p><p><span>Este trimestre</span> ${mostrarMonto(v.slice(tri, tri + 3).reduce((a, b) => a + b), m)}</p>`}</div>
        <div class="columnas" role="img" aria-label="Ingresos por mes: ${v.map((c, n) => `${di(`2027-${String(n + 1).padStart(2, '0')}-01`, { month: 'long' })} ${mostrarMonto(c, m)}`).join(', ')}">${v.map((c, n) => html`<span title="${mostrarMonto(c, m)}"><i style="height:${(c / max * 100).toFixed(1)}%"></i><small>${'EFMAMJJASOND'[n]}</small></span>`)}</div></div>`;
    })}${d.en_una && html`<p class="todo-en">Todo en ${d.en_una.moneda === 'USD' ? 'dólares' : 'colones'}: ${mostrarMonto(d.en_una.ingresos, d.en_una.moneda)}</p>`}</section>
    <section class="tarjeta"><div class="fila sep"><h2>Entradas</h2><button class="boton claro" data-a="nuevo-negocio">Registrar entrada</button></div>${d.ingresos.length ? html`<ul class="lista">${d.ingresos.map(i => html`<li class="item"><button class="abre" data-a="abrir-negocio" data-id="${i.id}"><span class="signo ingreso">${icono('entra')}</span><span class="que"><b>${i.cliente || i.detalle || 'Entrada'}</b><small><span>${corta(i.fecha)}</span><span>${i.metodo}</span>${i.cliente && i.detalle && html`<span>${i.detalle}</span>`}</small></span><span class="monto">+${mostrarMonto(i.monto, i.moneda)}</span></button>${i.recibo_id && html`<button class="redondo" data-a="recibo" data-id="${i.recibo_id}" aria-label="Ver recibo">${icono('recibo')}</button>`}</li>`)}</ul>` : vacio('Sin entradas este año.')}</section>`;
  }
  async function verNotas() {
    const { notas } = await api.pedir('GET', 'notas');
    return html`<form class="apuntar" data-form="nota-rapida"><label class="oculto" for="nr">Apunte nuevo</label><textarea id="nr" name="texto" rows="2" maxlength="4000" placeholder="Escriba un apunte" required></textarea><button class="boton">Guardar</button></form>
    ${notas.length ? html`<ul class="lista tarjeta">${notas.map(n => html`<li class="item ${n.hecha ? 'pagado' : ''}"><button class="marca" data-a="nota-hecha" data-id="${n.id}" data-h="${n.hecha}" aria-pressed="${String(!!n.hecha)}" aria-label="Marcar como hecho">${icono('ok')}</button><button class="abre" data-a="abrir-nota" data-id="${n.id}"><span class="que"><b class="texto">${n.texto}</b><small><span>${corta(ahoraEn(E.yo.zona, new Date(n.creado)).slice(0, 10))}</span>${n.origen === 'siri' && html`<span class="ficha">Con Siri</span>`}</small></span></button></li>`)}</ul>` : vacio('Todavía no hay apuntes.')}`;
  }

  // ---------- formularios ----------
  function ventana(titulo, dentro) {
    document.querySelector('dialog')?.remove();
    const d = document.createElement('dialog');
    d.innerHTML = html`<header><h2>${titulo}</h2><button class="redondo" data-a="cerrar" aria-label="Cerrar">${icono('cerrar')}</button></header>${dentro}`.t;
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
    return d;
  }
  const cerrar = () => document.querySelector('dialog')?.close();
  const op = (l, v) => l.map(([k, t]) => html`<option value="${k}" ${String(k) === String(v ?? '') && html`selected`}>${t}</option>`);
  const lista = l => l.map(x => [x, x]);
  const campoMonto = x => html`<div class="par dinero"><label>Monto<input name="monto" inputmode="decimal" required autocomplete="off" placeholder="0" value="${montoCampo(x.monto)}"></label><label>Moneda<select name="moneda">${op([['CRC', '₡ Colones'], ['USD', '$ Dólares']], x.moneda ?? E.yo.moneda)}</select></label></div>`;
  const compartir = (x, t) => !E.yo.hogar.length ? '' : x.usuario_id && x.usuario_id !== E.yo.id ? html`<p class="suave">Lo comparte ${E.yo.hogar.find(h => h.id === x.usuario_id)?.nombre}.</p>`
    : html`<label class="llave"><input type="checkbox" name="compartido" ${x.compartido ? html`checked` : ''}><span>${t} con ${E.yo.hogar.map(h => h.nombre).join(' y ')}</span></label>`;
  const avisarA = x => {
    if (!E.yo.hogar.length) return '';
    const mio = !x.id || x.usuario_id === E.yo.id, o = E.yo.hogar.map(h => h.nombre).join(' y '), dueno = mio ? 'Solo a mí' : `Solo a ${E.yo.hogar.find(h => h.id === x.usuario_id)?.nombre}`;
    return html`<label class="si-comparte">A quién avisar<select name="avisar">${op([['todos', 'A los dos'], ['yo', dueno], ['otro', mio ? `Solo a ${o}` : 'Solo a mí']], x.avisar ?? 'todos')}</select></label>`;
  };
  const campoAvisos = (x, l, a, b) => html`<div class="par"><label>Recordarme<select name="recordar">${op(l, x.id ? x.recordar : a)}</select></label><label>Y otra vez<select name="recordar2">${op(l, x.id ? x.recordar2 : b)}</select></label></div>`;
  const campoRecibo = x => html`<fieldset class="recibo"><legend>Recibo</legend><input type="hidden" name="recibo_id" value="${x.recibo_id ?? ''}">
    <div class="fila"><label class="boton claro">${icono('camara')}Tomar foto<input type="file" accept="image/*" capture="environment" data-recibo></label><label class="boton claro">${icono('recibo')}Subir captura o PDF<input type="file" accept="${ACEPTA}" data-recibo></label></div><p class="suave" data-estado>${x.recibo_id ? 'Ya tiene un recibo. Si sube otro, lo reemplaza.' : ''}</p></fieldset>`;
  const pieForm = (x, tabla) => html`<footer>${x.id && x.usuario_id === E.yo.id && html`<button type="button" class="enlace mal" data-a="borrar" data-t="${tabla}" data-id="${x.id}">Borrar</button>`}<button class="boton">Guardar</button></footer>`;
  const abrir = (tabla, x, titulo, dentro) => { const d = ventana(titulo, html`<form data-form="guardar" data-t="${tabla}" data-id="${x.id ?? ''}">${dentro}${pieForm(x, tabla)}</form>`); d.anterior = x; return d; };

  function formMov(x, duda) {
    const cat = E.yo.categorias[x.tipo], l = x.categoria && !cat.includes(x.categoria) ? [x.categoria, ...cat] : cat;
    abrir('movimientos', x, x.id ? 'Editar movimiento' : x.tipo === 'gasto' ? 'Anotar gasto' : 'Anotar ingreso', html`<input type="hidden" name="tipo" value="${x.tipo}">${duda && html`<p class="suave">${duda}</p>`}${campoMonto(x)}
      <label>Detalle<input name="detalle" maxlength="200" value="${x.detalle}" placeholder="${x.tipo === 'gasto' ? 'Supermercado' : 'Salario'}"></label>
      <div class="par"><label>Categoría<select name="categoria">${op(lista(l), x.categoria)}</select></label><label>Fecha<input type="date" name="fecha" required value="${x.fecha ?? E.yo.hoy}"></label></div>
      ${compartir({ compartido: E.ambito === 'compartidas' && E.vista === 'finanzas' && !x.id, ...x }, 'Compartir')}${campoRecibo(x)}`);
  }
  const formNegocio = x => abrir('negocio', x, x.id ? 'Editar entrada' : 'Registrar entrada del negocio', html`${campoMonto(x)}<label>Cliente<input name="cliente" maxlength="120" value="${x.cliente}"></label><label>Detalle<input name="detalle" maxlength="200" value="${x.detalle}"></label>
    <div class="par"><label>Cómo le pagaron<select name="metodo">${op(lista(E.yo.metodos), x.metodo ?? 'Transferencia')}</select></label><label>Fecha<input type="date" name="fecha" required value="${x.fecha ?? E.yo.hoy}"></label></div>${campoRecibo(x)}`);
  function formEvento(x, f = x.inicio?.slice(0, 10)) {
    const ini = x.inicio ?? `${E.vista === 'agenda' ? E.dia : E.yo.hoy}T09:00`, fin = x.fin ?? sumarMinutos(ini, 60);
    abrir('eventos', x, x.id ? 'Editar evento' : 'Nuevo evento', html`<label>Título<input name="titulo" required maxlength="120" value="${x.titulo}"></label>
      <label class="llave"><input type="checkbox" name="todo_dia" ${x.todo_dia ? html`checked` : ''}><span>Todo el día</span></label>
      <div class="par"><label>Empieza<input type="date" name="d1" required value="${ini.slice(0, 10)}"></label><label class="h">Hora<input type="time" name="h1" value="${ini.slice(11)}"></label></div>
      <div class="par"><label>Termina<input type="date" name="d2" required value="${fin.slice(0, 10)}"></label><label class="h">Hora<input type="time" name="h2" value="${fin.slice(11)}"></label></div>
      <label>Lugar<input name="lugar" maxlength="160" value="${x.lugar}"></label>
      <label>Se repite<select name="repeticion">${op(Object.entries(REPETIR), x.repeticion ?? 'unico')}</select></label>
      <label class="hasta">Repetir hasta (opcional)<input type="date" name="hasta" value="${x.hasta}"></label>
      ${campoAvisos(x, REC_EVENTO, 60, '')}
      ${compartir(x, 'Compartir')}${E.yo.hogar.length > 0 && html`<div class="par si-comparte"><label>Para quién<select name="para">${op([['', 'Para los dos'], [E.yo.id, 'Para mí'], ...E.yo.hogar.map(h => [h.id, `Para ${h.nombre}`])], x.para)}</select></label>${avisarA(x)}</div>
      ${(!x.id || x.usuario_id === E.yo.id) && html`<label class="llave no-comparte"><input type="checkbox" name="ocupado" ${x.ocupado ? html`checked` : ''}><span>Que ${E.yo.hogar.map(h => h.nombre).join(' y ')} vea solo “ocupado”</span></label>`}`}<label>Notas<textarea name="notas" rows="2" maxlength="2000">${x.notas}</textarea></label>${x.id && x.repeticion !== 'unico' && html`<p class="suave">Los cambios se aplican a todas las repeticiones.</p>${x.usuario_id === E.yo.id && html`<button type="button" class="enlace mal" data-a="borrar-uno" data-id="${x.id}" data-f="${f}">Borrar solo el del ${corta(f)}</button>`}`}`);
  }
  const formPago = (x, f) => abrir('pagos', x, x.id ? 'Editar pago' : 'Nuevo pago', html`<label>Qué hay que pagar<input name="nombre" required maxlength="120" value="${x.nombre}" placeholder="Internet"></label>${campoMonto(x)}
      <div class="par"><label>${x.id ? 'Próximo vencimiento' : 'Vence'}<input type="date" name="vence" required value="${x.proximo ?? x.vence ?? (E.vista === 'agenda' ? E.dia : E.yo.hoy)}"></label><label>Se repite<select name="repeticion">${op(Object.entries(REPETIR), x.repeticion ?? 'mensual')}</select></label></div>
      <div class="par hasta"><label>Cuántas cuotas (opcional)<input type="number" inputmode="numeric" min="1" max="600" name="cuotas" value="${x.cuotas}"></label><label>O repetir hasta<input type="date" name="hasta" value="${x.hasta}"></label></div>
      <label class="llave"><input type="checkbox" name="variable" ${x.variable ? html`checked` : ''}><span>El monto cambia cada vez (luz, agua)</span></label>
      <label>Categoría<select name="categoria">${op(lista(E.yo.categorias.gasto), x.categoria ?? 'Servicios')}</select></label>${campoAvisos(x, REC_PAGO, 3, 0)}
      ${compartir(x, 'Compartir')}${avisarA(x)}${x.id && x.repeticion !== 'unico' && f && html`<button type="button" class="enlace" data-a="saltar" data-id="${x.id}" data-f="${f}">Saltar solo el del ${corta(f)}</button>`}<p class="suave">Al marcarlo como pagado se anota solo en sus gastos.</p>`);
  const formNota = x => abrir('notas', x, x.id ? 'Editar apunte' : 'Nuevo apunte', html`<label>Apunte<textarea name="texto" rows="6" required maxlength="4000">${x.texto}</textarea></label>`);

  function ajustes() {
    const h = E.yo.hogar;
    ventana('Ajustes', html`<form data-form="perfil"><label>Su nombre<input name="nombre" required maxlength="60" value="${E.yo.nombre}"></label>
      <label>Moneda principal<select name="moneda">${op([['CRC', 'Colones (₡)'], ['USD', 'Dólares ($)']], E.yo.moneda)}</select></label>
      <label>Zona horaria<input name="zona" value="${E.yo.zona}" list="zonas" spellcheck="false"><datalist id="zonas"><option value="America/Costa_Rica"><option value="America/New_York"><option value="America/Chicago"><option value="America/Los_Angeles"></datalist></label>
      <label>Colones por dólar<input name="tipo_cambio" inputmode="decimal" value="${montoCampo(E.yo.tipo_cambio)}" placeholder="${E.yo.cambio_hoy ? `Automático: ${montoCampo(E.yo.cambio_hoy)}` : 'Por ejemplo 505'}"><small>Déjelo vacío para usar el que publica Hacienda cada día.</small></label>
      ${h.length > 0 && html`<label>De lo que no comparte, ${h.map(x => x.nombre).join(' y ')} puede ver<select name="privacidad">${op(PRIVACIDAD, E.yo.privacidad)}</select></label>`}
      <label class="llave"><input type="checkbox" name="negocio_en_casa" ${E.yo.negocio_en_casa ? html`checked` : ''}><span>Sumar los ingresos del negocio a mis finanzas</span></label><footer><button class="boton">Guardar</button></footer></form>
      <section><h3>Compartir con su pareja</h3><p class="suave">${h.length ? `Está compartiendo con ${h.map(x => x.nombre).join(' y ')}. Cada quien decide aquí arriba qué ve la otra persona de lo que no comparte.` : 'Cada quien tiene sus finanzas aparte. Solo se ve lo que marquen como compartido.'}</p>
        ${demo ? html`<p class="suave">En la demostración las dos personas ya están conectadas.</p>` : html`<div class="fila"><button class="boton claro" data-a="invitar" data-k="hogar">Código para mi pareja</button>${h.length ? html`<button class="enlace mal" data-a="salir-hogar">Dejar de compartir</button>` : html`<button class="enlace" data-a="ver-unirse">Tengo un código</button>`}</div>`}<div id="codigo"></div></section>
      ${!demo && html`<section><h3>Siri</h3><p class="suave">Cree una llave para usar los atajos de Siri sin instalar la app. La guía está en docs/siri.md.</p><button class="boton claro" data-a="llave-siri">Crear llave para Siri</button><div id="llave"></div></section>
      <section><h3>Dispositivos conectados</h3><ul class="lista" id="disp"></ul></section>
      <section><h3>Otros usuarios</h3><p class="suave">Para alguien que use este servidor sin compartir nada con usted.</p><button class="boton claro" data-a="invitar" data-k="aparte">Código para usuario aparte</button></section>
      <footer><button class="enlace mal" data-a="salir">Cerrar sesión</button></footer>`}`);
    if (!demo) dispositivos();
  }
  const dispositivos = intentar(async () => {
    const { dispositivos: l } = await api.pedir('GET', 'dispositivos'), u = document.getElementById('disp');
    if (u) u.innerHTML = html`${l.map(d => html`<li class="item"><span class="que"><b>${d.nombre}</b><small>${d.este ? 'Este dispositivo' : `Último uso: ${corta(d.usado.slice(0, 10))}`}</small></span>${!d.este && html`<button class="enlace mal" data-a="quitar-disp" data-id="${d.id}">Quitar</button>`}</li>`)}`.t;
  });

  // ---------- avisos ----------
  async function avisar() {
    if (!E.yo) return;
    const { avisos } = await api.pedir('GET', 'avisos').catch(() => ({ avisos: E.avisos }));
    E.avisos = avisos;
    const punto = document.getElementById('punto'); if (punto) punto.hidden = !avisos.some(a => !a.leido);
    if (E.vistos) for (const a of avisos.filter(a => !E.vistos.has(a.id) && !a.leido)) {
      decir(`${a.titulo}. ${a.texto}`);
      try { if (globalThis.Notification?.permission === 'granted') new Notification(a.titulo, { body: a.texto, tag: a.clave }); } catch { /* el iPhone no lo permite desde la página */ }
    }
    E.vistos = new Set(avisos.map(a => a.id));
  }

  // ---------- acciones ----------
  const abrirUno = (t, f) => async b => f(await api.pedir('GET', `${t}/${b.dataset.id}`), b.dataset.f);
  const nuevo = f => () => { cerrar(); f(); };
  const listo = async t => { cerrar(); decir(t); await pintar(); };
  const pagado = id => decir('Pagado. Ya está en sus gastos.', '', ['Adjuntar comprobante', 'comprobante', id]);
  const A = {
    ir: b => { E.vista = b.dataset.v; scrollTo(0, 0); return pintar(); },
    cerrar,
    'ver-crear': () => acceso('crear'), 'ver-entrar': () => acceso(),
    nuevo: () => { ventana('¿Qué quiere agregar?', html`<div class="opciones">${[['recibo', 'camara', 'Recibo para revisar'], ['gasto', 'sale', 'Gasto'], ['ingreso', 'entra', 'Ingreso'], ['evento', 'agenda', 'Evento'], ['pago', 'repite', 'Pago por hacer'], ['negocio', 'negocio', 'Entrada del negocio'], ['nota', 'notas', 'Apunte']].map(([k, i, t]) => html`<button data-a="nuevo-${k}">${icono(i)}${t}</button>`)}</div>`); },
    'nuevo-recibo': () => { ventana('Guardar un recibo', html`<form data-bandeja><p class="suave">Guárdelo ahora y anote el gasto después. Le queda en “Recibos por revisar”.</p>${campoRecibo({})}</form>`); },
    completar: async b => {
      const { por_revisar } = await api.pedir('GET', `finanzas?mes=${E.mesFin}&ambito=mias`), s = por_revisar.find(r => r.id === +b.dataset.id)?.sugerido;
      formMov({ tipo: 'gasto', recibo_id: +b.dataset.id, ...(s && { detalle: s.comercio, ...(s.fecha && { fecha: s.fecha }), monto: s.monto, ...(s.moneda && { moneda: s.moneda }), categoria: s.categoria }) }, s?.dudoso ? 'La suma del recibo no calza. Revise bien el monto.' : s && 'Estos datos se leyeron del recibo. Revíselos antes de guardar.');
    },
    reservado: () => decir('Su pareja marcó ese rato como ocupado, sin más detalles.'),
    ajeno: () => decir('Solo quien lo anotó puede abrirlo.'),
    'borrar-uno': async b => { if (!b.dataset.seguro) { b.dataset.seguro = 1; b.textContent = '¿Borrar solo ese día?'; return; } await api.pedir('DELETE', `eventos/${b.dataset.id}?fecha=${b.dataset.f}`); await listo('Borrado solo ese día.'); },
    saltar: async b => { await api.pedir('POST', `pagos/${b.dataset.id}/saltar`, { fecha: b.dataset.f }); await listo('Ese no se cobra. Los demás siguen igual.'); },
    comprobante: b => { b.closest('.mensaje')?.remove(); ventana('Adjuntar comprobante', html`<form data-form="comprobante" data-id="${b.dataset.id}">${campoRecibo({})}<footer><button class="boton">Guardar</button></footer></form>`); },
    descartar: async b => { if (!b.dataset.seguro) { b.dataset.seguro = 1; b.classList.add('seguro'); decir('Toque otra vez para descartarlo.'); return; } await api.pedir('DELETE', `recibos/${b.dataset.id}`); await pintar(); },
    'nuevo-gasto': nuevo(() => formMov({ tipo: 'gasto' })), 'nuevo-ingreso': nuevo(() => formMov({ tipo: 'ingreso' })), 'nuevo-evento': nuevo(() => formEvento({})),
    'nuevo-pago': nuevo(() => formPago({})), 'nuevo-negocio': nuevo(() => formNegocio({})), 'nuevo-nota': nuevo(() => formNota({})),
    'abrir-mov': b => abrirUno('movimientos', x => formMov(x))(b), 'abrir-evento': abrirUno('eventos', formEvento), 'abrir-pago': abrirUno('pagos', formPago), 'abrir-negocio': abrirUno('negocio', formNegocio), 'abrir-nota': abrirUno('notas', formNota),
    'al-dia': b => { const s = document.getElementById(`d-${b.dataset.f}`); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); else { E.vista = 'agenda'; E.dia = b.dataset.f; E.mes = E.dia.slice(0, 7); return pintar(); } },
    dia: async b => { const f = b.dataset.f; E.dia = f; E.mes = f.slice(0, 7); await pintar(); document.querySelector(`[data-a="dia"][data-f="${f}"]`)?.focus({ preventScroll: true }); },
    mes: b => { E.mes = sumarMeses(`${E.mes}-01`, +b.dataset.n).slice(0, 7); E.dia = E.yo.hoy.startsWith(E.mes) ? E.yo.hoy : `${E.mes}-01`; return pintar(); },
    'mes-fin': b => { E.mesFin = sumarMeses(`${E.mesFin}-01`, +b.dataset.n).slice(0, 7); return pintar(); },
    anio: b => { E.anio = String(+E.anio + +b.dataset.n); return pintar(); },
    filtro: b => { E.filtro = b.dataset.k; return pintar(); }, ambito: b => { E.ambito = b.dataset.k; return pintar(); },
    pagar: async b => {
      if (b.dataset.variable) {
        const p = await api.pedir('GET', `pagos/${b.dataset.id}`);
        ventana(p.nombre, html`<form data-form="pagar-real" data-id="${p.id}" data-f="${b.dataset.f}"><label>¿Cuánto pagó esta vez? (${p.moneda === 'USD' ? 'dólares' : 'colones'})<input name="monto" inputmode="decimal" required value="${montoCampo(p.monto)}"></label><footer><button class="boton">Marcar como pagado</button></footer></form>`);
        return;
      }
      b.disabled = true; try { const { movimiento_id } = await api.pedir('POST', `pagos/${b.dataset.id}/pagar`, { fecha: b.dataset.f }); pagado(movimiento_id); await pintar(); } finally { b.disabled = false; } },
    despagar: async b => { await api.pedir('DELETE', `pagos/${b.dataset.id}/pagar?fecha=${b.dataset.f}`); decir('Quedó pendiente otra vez.'); await pintar(); },
    'nota-hecha': async b => { await api.pedir('PATCH', `notas/${b.dataset.id}`, { hecha: b.dataset.h !== '1' }); await pintar(); },
    borrar: async b => {
      if (!b.dataset.seguro) { b.dataset.seguro = 1; b.textContent = '¿Borrar de verdad?'; return; }
      await api.pedir('DELETE', `${b.dataset.t}/${b.dataset.id}`); await listo('Borrado.');
    },
    recibo: async b => { const u = await api.verRecibo(b.dataset.id); const pdf = u.tipo === 'application/pdf'; const dir = u.url ?? u;
      const d = ventana('Recibo', html`<div class="ver"><img alt="Recibo" src="${dir}"></div><footer><a class="enlace" href="${dir}" target="_blank" rel="noopener">Abrir aparte</a></footer>`);
      const cambia = () => { d.querySelector('.ver').innerHTML = html`<p>Este recibo es un PDF o un formato que este navegador no muestra aquí.</p>`.t; };
      if (pdf) cambia(); else d.querySelector('img').onerror = cambia; },
    ajustes, salir: async () => { await api.pedir('POST', 'salir', {}); cerrar(); E.yo = null; await acceso(); },
    invitar: async b => { const { codigo } = await api.pedir('POST', 'hogar/invitacion', { tipo: b.dataset.k }); document.getElementById('codigo').innerHTML = html`<p class="codigo">${codigo.slice(0, 5)}-${codigo.slice(5)}</p><p class="suave">${b.dataset.k === 'hogar' ? 'Déselo a su pareja.' : 'Déselo a la otra persona.'} Sirve una vez y vence en 7 días.</p>`.t; document.getElementById('codigo').scrollIntoView({ block: 'center' }); },
    'ver-unirse': () => { document.getElementById('codigo').innerHTML = html`<form data-form="unirse"><label>Código<input name="codigo" required autocomplete="off"></label><footer><button class="boton">Conectar</button></footer></form>`.t; },
    'salir-hogar': async b => { if (!b.dataset.seguro) { b.dataset.seguro = 1; b.textContent = '¿Dejar de compartir de verdad?'; return; } await api.pedir('POST', 'hogar/salir', {}); cerrar(); await arrancar(); },
    'llave-siri': async () => { const { token } = await api.pedir('POST', 'dispositivos/atajo', {}); document.getElementById('llave').innerHTML = html`<p class="codigo chico">${token}</p><p class="suave">Cópiela ahora; no se vuelve a mostrar. Solo permite leer el día y guardar apuntes.</p>`.t; await dispositivos(); },
    'quitar-disp': async b => { await api.pedir('DELETE', `dispositivos/${b.dataset.id}`); await dispositivos(); },
    avisos: async () => {
      const permiso = globalThis.Notification?.permission === 'default' && !demo;
      ventana('Avisos', html`${permiso && html`<button class="boton claro" data-a="permiso">Mostrar avisos en este equipo</button>`}${E.avisos.length ? html`<ul class="lista">${E.avisos.map(a => html`<li class="item ${a.leido ? '' : 'sin-leer'}"><button class="abre" data-a="${a.ref ? `abrir-${a.clase}` : 'cerrar'}" data-id="${a.ref}"><span class="que"><b>${a.titulo}</b><small>${a.texto}</small></span></button></li>`)}</ul>` : vacio('No tiene avisos.')}`);
      await api.pedir('POST', 'avisos/leidos', {}); await avisar();
    },
    permiso: async b => { await Notification.requestPermission(); b.remove(); },
  };

  const valores = f => Object.fromEntries([...new FormData(f)].filter(([, v]) => typeof v === 'string'));
  const F = {
    entrar: async f => { await api.pedir('POST', 'entrar', valores(f)); await arrancar(); },
    registro: async f => { await api.pedir('POST', 'registro', { ...valores(f), zona: Intl.DateTimeFormat().resolvedOptions().timeZone }); await arrancar(); },
    perfil: async f => { const v = valores(f), cambio = v.tipo_cambio.trim() ? leerMonto(v.tipo_cambio) : null;
      if (v.tipo_cambio.trim() && !cambio) throw Object.assign(new Error('Escriba el tipo de cambio, por ejemplo 505,30'), { estado: 0 });
      await api.pedir('PATCH', 'yo', { ...v, tipo_cambio: cambio, negocio_en_casa: f.negocio_en_casa.checked }); cerrar(); await arrancar(); decir('Guardado.'); },
    unirse: async f => { await api.pedir('POST', 'hogar/unirse', valores(f)); cerrar(); await arrancar(); decir('Ya están conectados.'); },
    'nota-rapida': async f => { await api.pedir('POST', 'notas', valores(f)); await pintar(); },
    comprobante: async f => { if (!f.recibo_id.value) throw Object.assign(new Error('Primero elija el comprobante'), { estado: 0 }); await api.pedir('PATCH', `movimientos/${f.dataset.id}`, { recibo_id: +f.recibo_id.value }); await listo('Comprobante guardado.'); },
    'pagar-real': async f => {
      const monto = leerMonto(f.monto.value); if (!monto) throw Object.assign(new Error('Escriba un monto válido, por ejemplo 12500'), { estado: 0 });
      const { movimiento_id } = await api.pedir('POST', `pagos/${f.dataset.id}/pagar`, { fecha: f.dataset.f, monto }); cerrar(); pagado(movimiento_id); await pintar();
    },
    guardar: async f => {
      const t = f.dataset.t, antes = f.closest('dialog').anterior, v = valores(f);
      if (f.dataset.subiendo) throw Object.assign(new Error('Espere a que termine de subir el recibo'), { estado: 0 });
      if ('monto' in v) { v.monto = leerMonto(v.monto); if (!v.monto) throw Object.assign(new Error('Escriba un monto válido, por ejemplo 12500'), { estado: 0 }); }
      for (const k of ['recordar', 'recordar2', 'para']) if (k in v) v[k] = v[k] === '' ? null : +v[k];
      if ('recibo_id' in v) v.recibo_id = v.recibo_id ? +v.recibo_id : null;
      for (const c of f.querySelectorAll('[type=checkbox]')) v[c.name] = c.checked;
      if (t === 'eventos') {
        v.inicio = `${v.d1}T${v.todo_dia ? '00:00' : v.h1 || '00:00'}`; v.fin = `${v.d2}T${v.todo_dia ? '00:00' : v.h2 || v.h1 || '00:00'}`;
        for (const k of ['d1', 'd2', 'h1', 'h2']) delete v[k];
      }
      if ('cuotas' in v) v.cuotas = v.cuotas && v.repeticion !== 'unico' ? +v.cuotas : null;
      if ('hasta' in v && v.repeticion === 'unico') v.hasta = null;
      // La fecha base solo se mueve si la persona la cambió; si no, un pago del 31 quedaría en 28 después de febrero.
      if (t === 'pagos' && f.dataset.id && v.vence === antes.proximo) delete v.vence;
      await api.pedir(f.dataset.id ? 'PATCH' : 'POST', f.dataset.id ? `${t}/${f.dataset.id}` : t, v);
      await listo('Guardado.');
    },
  };

  document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && A[b.dataset.a]) { e.preventDefault(); intentar(A[b.dataset.a])(b); } });
  document.addEventListener('submit', async e => {
    const f = e.target.closest('[data-form]'); if (!f) return;
    e.preventDefault(); const b = f.querySelector('.boton:not(label)'); if (b.disabled) return;
    b.disabled = true; await intentar(F[f.dataset.form])(f); b.disabled = false;
  });
  document.addEventListener('change', intentar(async e => {
    const c = e.target, f = c.form;
    if (c.name === 'd1' && f.d2.value < c.value) f.d2.value = c.value;
    if (c.name === 'h1' && f.d1.value === f.d2.value && f.h2.value <= c.value && c.value) { const n = sumarMinutos(`${f.d1.value}T${c.value}`, 60); f.d2.value = n.slice(0, 10); f.h2.value = n.slice(11); }
    if (!('recibo' in c.dataset) || !c.files[0]) return;
    const estado = f.querySelector('[data-estado]'); estado.textContent = 'Subiendo…'; f.dataset.subiendo = 1;
    try { const r = await api.subir(c.files[0], 'bandeja' in f.dataset); if ('bandeja' in f.dataset) return await listo('Recibo guardado para revisar.'); f.recibo_id.value = r.id; estado.textContent = `Recibo listo: ${r.nombre}`; } catch (x) { estado.textContent = ''; throw x; } finally { delete f.dataset.subiendo; c.value = ''; }
  }));
  setInterval(avisar, 20_000);
  document.addEventListener('visibilitychange', () => { // al volver a la app se ve lo que cambió la otra persona
    if (document.hidden || !E.yo || document.querySelector('dialog') || document.activeElement?.matches('textarea,input')) return;
    intentar(async () => { E.yo = await api.pedir('GET', 'yo'); await pintar(); await avisar(); })();
  });
  const empezar = () => arrancar().catch(e => e.estado === 401 ? intentar(acceso)() : decir(e.message, 'mal'));
  empezar();
  return { reiniciar: () => { cerrar(); return empezar(); } };
}
