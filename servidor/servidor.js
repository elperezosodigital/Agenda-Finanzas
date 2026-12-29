import http from 'node:http';
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { almacenSqlite } from './almacen-sqlite.js';
import { ErrorApp, crearNucleo } from './comun/nucleo.js';
import { ahoraEn, esZona } from './comun/fechas.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MAX_JSON = 100_000, MAX_RECIBO = 20 * 1024 * 1024, SESION_DIAS = 90;
const derivar = promisify(scrypt);
const huella = t => createHash('sha256').update(t).digest('hex');
const VERSION = JSON.parse(fs.readFileSync(path.join(AQUI, 'package.json'), 'utf8')).version;
const falla = (m, e = 400) => { throw new ErrorApp(m, e); };

async function cifrarClave(clave) {
  const sal = randomBytes(16);
  return `${sal.toString('hex')}:${(await derivar(clave, sal, 64)).toString('hex')}`;
}
async function claveCorrecta(clave, guardada) {
  const [sal, h] = guardada.split(':');
  return timingSafeEqual(await derivar(clave, Buffer.from(sal, 'hex'), 64), Buffer.from(h, 'hex'));
}

// El tipo se decide por el contenido, no por el nombre ni por lo que diga el navegador.
export function tipoDeRecibo(b) {
  const a = b.subarray(0, 12).toString('latin1');
  if (a.startsWith('\xff\xd8\xff')) return ['image/jpeg', 'jpg'];
  if (a.startsWith('\x89PNG\r\n\x1a\n')) return ['image/png', 'png'];
  if (a.startsWith('%PDF-')) return ['application/pdf', 'pdf'];
  if (a.startsWith('RIFF') && a.slice(8) === 'WEBP') return ['image/webp', 'webp'];
  if (a.slice(4, 8) === 'ftyp' && ['heic', 'heix', 'mif1', 'msf1', 'heim', 'hevc'].includes(a.slice(8))) return ['image/heic', 'heic'];
  return null;
}
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};
const CABECERAS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
};

// Tipo de cambio de venta del dólar que publica Hacienda. Si no responde, se usa el último guardado o el que cada quien escriba.
async function cambioDeHacienda() {
  const r = await fetch('https://api.hacienda.go.cr/indicadores/tc/dolar', { signal: AbortSignal.timeout(10_000) });
  const valor = Math.round((await r.json())?.venta?.valor * 100);
  if (!r.ok || !(valor > 10_000 && valor < 200_000)) throw new Error('Hacienda no dio un tipo de cambio válido');
  return valor;
}

export function crearServidor({ datos, reloj = () => new Date(), consultarCambio = null }) {
  const recibos = path.join(datos, 'recibos');
  fs.mkdirSync(recibos, { recursive: true });
  const bd = almacenSqlite(path.join(datos, 'agenda.db'));
  const nucleo = crearNucleo(bd, { reloj });

  // ---------- sesiones ----------
  function abrirSesion(usuario_id, nombre, alcance = 'todo') {
    const t = randomBytes(32).toString('base64url');
    bd.insertar('sesiones', { usuario_id, huella: huella(t), nombre: String(nombre).slice(0, 80), alcance, creado: nucleo.sello(), usado: nucleo.sello() });
    return t;
  }
  function sesionDe(pide) {
    const portador = /^Bearer (\S+)$/.exec(pide.headers.authorization ?? '')?.[1];
    const t = portador ?? /(?:^|;\s*)sesion=([\w-]+)/.exec(pide.headers.cookie ?? '')?.[1];
    const s = t && bd.uno('sesiones', { huella: huella(t) });
    if (!s) falla('Inicie sesión', 401);
    if (s.alcance === 'todo' && reloj() - new Date(s.usado) > SESION_DIAS * 864e5) { bd.borrar('sesiones', { id: s.id }); falla('La sesión venció', 401); }
    if (reloj() - new Date(s.usado) > 36e5) bd.actualizar('sesiones', s.id, { usado: nucleo.sello() });
    return { ...s, porCookie: !portador, yo: bd.uno('usuarios', { id: s.usuario_id }) };
  }

  // Detrás del túnel todo llega desde este mismo equipo; la dirección real la pone Cloudflare en una cabecera
  // que solo se cree si la conexión es local, para que nadie la invente desde la red.
  function origen(pide) {
    const directa = pide.socket.remoteAddress ?? '', local = /^(::1|(::ffff:)?127\.)/.test(directa);
    const porTunel = local && pide.headers['cf-connecting-ip'];
    return { ip: porTunel || directa, publico: Boolean(porTunel) };
  }

  // Freno a quien prueba claves, cada 15 minutos: 8 fallos por usuario desde una dirección, 30 por dirección
  // y 100 por usuario entre todas. El primero es por dirección para que un extraño no pueda dejar afuera al dueño.
  const fallos = new Map();
  const recientes = k => { const l = (fallos.get(k) ?? []).filter(t => reloj() - t < 9e5); l.length ? fallos.set(k, l) : fallos.delete(k); return l; };
  const frenar = (k, max) => { if (recientes(k).length >= max) falla('Demasiados intentos. Espere 15 minutos.', 429); };
  const anotarFallo = (...ks) => ks.forEach(k => fallos.set(k, [...recientes(k), +reloj()]));

  // ---------- cuentas ----------
  function nuevaInvitacion(usuario_id, tipo) {
    for (const i of bd.buscar('invitaciones', { usuario_id, tipo })) bd.borrar('invitaciones', { id: i.id });
    const letras = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const codigo = Array.from({ length: 10 }, () => letras[randomInt(letras.length)]).join('');
    bd.insertar('invitaciones', { usuario_id, huella: huella(codigo), tipo, creado: nucleo.sello() });
    return codigo;
  }
  function invitacion(codigo, ip) {
    frenar(`inv:${ip}`, 10);
    const i = bd.uno('invitaciones', { huella: huella(String(codigo ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')) });
    if (!i || reloj() - new Date(i.creado) > 7 * 864e5) { anotarFallo(`inv:${ip}`); falla('El código no sirve o ya venció'); }
    return i;
  }
  function entrarAlHogar(nuevoId, invitador) {
    const hogar = invitador.hogar_id ?? invitador.id;
    bd.actualizar('usuarios', invitador.id, { hogar_id: hogar });
    bd.actualizar('usuarios', nuevoId, { hogar_id: hogar });
  }
  async function registrar(c, ip) {
    const usuario = String(c.usuario ?? '').trim().toLowerCase(), nombre = String(c.nombre ?? '').trim(), clave = String(c.clave ?? '');
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) falla('El usuario lleva de 3 a 30 letras o números, sin espacios');
    if (!nombre || nombre.length > 60) falla('Escriba su nombre');
    if (clave.length < 10 || clave.length > 200) falla('La clave debe tener al menos 10 caracteres');
    if (bd.uno('usuarios', {})) invitacion(c.codigo, ip);
    const cifrada = await cifrarClave(clave);
    return bd.junto(() => { // se revisa otra vez: pudo entrar otra persona mientras se cifraba
      const inv = bd.uno('usuarios', {}) ? invitacion(c.codigo, ip) : null;
      if (bd.uno('usuarios', { usuario })) falla('Ese usuario ya existe');
      const id = bd.insertar('usuarios', {
        usuario, nombre, clave: cifrada, hogar_id: null, moneda: c.moneda === 'USD' ? 'USD' : 'CRC',
        zona: esZona(c.zona) ? c.zona : 'America/Costa_Rica', creado: nucleo.sello(),
      });
      if (inv) { bd.borrar('invitaciones', { id: inv.id }); if (inv.tipo === 'hogar') entrarAlHogar(id, bd.uno('usuarios', { id: inv.usuario_id })); }
      return id;
    });
  }

  const relleno = cifrarClave(randomBytes(12).toString('hex')); // para tardar lo mismo si el usuario no existe
  async function publica(metodo, ruta, c, { ip, publico }) {
    if (metodo === 'GET' && ruta === 'estado') return { nombre: 'Agenda Finanzas', version: VERSION, nuevo: !bd.uno('usuarios', {}) };
    if (publico && ruta === 'registro' && !bd.uno('usuarios', {})) falla('El primer usuario se crea desde la red de la casa, no desde internet', 403);
    if (metodo === 'POST' && ruta === 'registro') return { entrar: await registrar(c, ip) };
    if (metodo === 'POST' && ruta === 'entrar') {
      const usuario = String(c.usuario ?? '').trim().toLowerCase().slice(0, 40);
      const claves = [`u:${usuario}|${ip}`, `ip:${ip}`, `u:${usuario}`];
      [8, 30, 100].forEach((max, n) => frenar(claves[n], max));
      const u = bd.uno('usuarios', { usuario });
      const bien = await claveCorrecta(String(c.clave ?? '').slice(0, 200), u?.clave ?? await relleno);
      if (!u || !bien) { anotarFallo(...claves); falla('Usuario o clave incorrectos', 401); }
      return { entrar: u.id };
    }
  }
  function deCuenta(metodo, ruta, s, c, ip) {
    const yo = s.yo;
    switch (`${metodo} ${ruta}`) {
      case 'POST salir': bd.borrar('sesiones', { id: s.id }); return { salir: true };
      case 'POST hogar/invitacion': return { codigo: nuevaInvitacion(yo.id, c.tipo === 'aparte' ? 'aparte' : 'hogar') };
      case 'POST hogar/unirse': {
        const inv = invitacion(c.codigo, ip);
        if (inv.tipo !== 'hogar') falla('Ese código es para crear un usuario aparte');
        if (inv.usuario_id === yo.id) falla('Ese código lo creó usted; es para la otra persona');
        if (yo.hogar_id) falla('Primero salga del hogar actual');
        bd.junto(() => { entrarAlHogar(yo.id, bd.uno('usuarios', { id: inv.usuario_id })); bd.borrar('invitaciones', { id: inv.id }); });
        return {};
      }
      case 'POST hogar/salir': {
        const quedan = yo.hogar_id ? bd.buscar('usuarios', { hogar_id: yo.hogar_id }).filter(u => u.id !== yo.id) : [];
        bd.junto(() => {
          // El hogar lleva el número de quien lo abrió. Se renueva para que nadie quede unido por accidente.
          const nuevo = quedan.length > 1 ? quedan[0].id : null;
          for (const u of quedan) bd.actualizar('usuarios', u.id, { hogar_id: nuevo });
          bd.actualizar('usuarios', yo.id, { hogar_id: null });
        });
        return {};
      }
      case 'GET dispositivos': return { dispositivos: bd.buscar('sesiones', { usuario_id: yo.id }).map(x => ({ id: x.id, nombre: x.nombre, alcance: x.alcance, usado: x.usado, este: x.id === s.id })) };
      case 'POST dispositivos/atajo': return { token: abrirSesion(yo.id, 'Atajo de Siri', 'siri') };
    }
    const d = /^dispositivos\/(\d+)$/.exec(ruta);
    if (metodo === 'DELETE' && d) { bd.borrar('sesiones', { id: +d[1], usuario_id: yo.id }); return {}; }
  }

  // ---------- recibos ----------
  function guardarRecibo(yo, bytes, nombre, pendiente) {
    const [tipo, ext] = tipoDeRecibo(bytes) ?? falla('Solo se aceptan fotos (JPG, PNG, WEBP, HEIC) o PDF', 415);
    const archivo = `${randomBytes(16).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(recibos, archivo), bytes);
    const limpio = nombre.replace(/[\u0000-\u001f<>:"/\\|?*]/g, '').slice(0, 120) || `recibo.${ext}`;
    const id = bd.insertar('recibos', { usuario_id: yo.id, nombre: limpio, tipo, tamano: bytes.length, archivo, pendiente: pendiente ? 1 : 0, creado: nucleo.sello() });
    return { id, nombre: limpio, tipo };
  }
  function enviarRecibo(resp, r) {
    const b = fs.readFileSync(path.join(recibos, r.archivo));
    resp.writeHead(200, {
      ...CABECERAS, 'Content-Type': r.tipo, 'Content-Length': b.length, 'Cache-Control': 'private, max-age=3600',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(r.nombre)}`, 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    }).end(b);
  }

  async function leer(pide, max) {
    if (Number(pide.headers['content-length']) > max) falla('El archivo es demasiado grande', 413);
    const partes = []; let n = 0;
    for await (const p of pide) { n += p.length; if (n > max) falla('El archivo es demasiado grande', 413); partes.push(p); }
    return Buffer.concat(partes);
  }
  const json = (resp, estado, o, extra = {}) => resp.writeHead(estado, { ...CABECERAS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }).end(JSON.stringify(o));

  async function api(pide, resp, url) {
    const ruta = url.pathname.slice(5), metodo = pide.method, de = origen(pide), ip = de.ip;
    const cambia = metodo !== 'GET';
    // Otra página web no puede mandar cambios en nombre de quien tiene la sesión abierta.
    if (cambia && pide.headers.origin && URL.parse(pide.headers.origin)?.host !== pide.headers.host) falla('Origen no permitido', 403);

    if (metodo === 'POST' && ruta === 'recibos') {
      const s = sesionDe(pide);
      if (s.alcance !== 'todo') falla('Esta llave solo sirve para Siri', 403);
      let nombre = ''; try { nombre = decodeURIComponent(pide.headers['x-nombre'] ?? ''); } catch { /* nombre ilegible */ }
      return json(resp, 201, guardarRecibo(s.yo, await leer(pide, MAX_RECIBO), nombre, pide.headers['x-pendiente'] === '1'));
    }
    let c = {};
    if (cambia) {
      const crudo = (await leer(pide, MAX_JSON)).toString('utf8');
      if (crudo) {
        if (!/^application\/json/.test(pide.headers['content-type'] ?? '')) falla('Se esperaba JSON', 415);
        try { c = JSON.parse(crudo); } catch { falla('JSON inválido'); }
        if (!c || typeof c !== 'object' || Array.isArray(c)) falla('Datos inválidos');
      }
    }
    const segura = pide.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    const p = await publica(metodo, ruta, c, de);
    if (p?.entrar) {
      const esApp = pide.headers['x-cliente'] === 'app';
      const token = abrirSesion(p.entrar, c.dispositivo || (esApp ? 'App' : 'Navegador'));
      return esApp ? json(resp, 200, { token }) : json(resp, 200, {}, { 'Set-Cookie': `sesion=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESION_DIAS * 86400}${segura}` });
    }
    if (p) return json(resp, 200, p);

    const s = sesionDe(pide);
    if (s.alcance === 'siri' && !ruta.startsWith('siri/')) falla('Esta llave solo sirve para Siri', 403);
    const r = /^recibos\/(\d+)$/.exec(ruta);
    if (r && metodo === 'GET') return enviarRecibo(resp, nucleo.puedeVerRecibo(s.yo, r[1]));
    const cta = deCuenta(metodo, ruta, s, c, ip);
    if (cta) return json(resp, 200, cta, cta.salir ? { 'Set-Cookie': 'sesion=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' } : {});
    json(resp, 200, nucleo.atender(metodo, ruta, s.yo, c, Object.fromEntries(url.searchParams)));
  }

  // ---------- archivos de la interfaz ----------
  const RAICES = [['/comun/', path.join(AQUI, 'comun')], ['/', path.join(AQUI, '..', 'web')]];
  function estatico(pide, resp, url) {
    const ruta = url.pathname === '/' ? '/index.html' : url.pathname;
    const [prefijo, raiz] = RAICES.find(([p]) => ruta.startsWith(p));
    const nombre = ruta.slice(prefijo.length);
    const archivo = path.join(raiz, nombre);
    if (!/^[\w.-]+$/.test(nombre) || !TIPOS[path.extname(nombre)] || !fs.existsSync(archivo)) return resp.writeHead(404, CABECERAS).end('No encontrado');
    resp.writeHead(200, { ...CABECERAS, 'Content-Type': TIPOS[path.extname(nombre)], 'Cache-Control': 'no-cache' }).end(fs.readFileSync(archivo));
  }

  const servidor = http.createServer(async (pide, resp) => {
    if (pide.headers['x-forwarded-proto'] === 'https') resp.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      const url = new URL(pide.url, 'http://local');
      // Por el túnel solo se entra cifrado. Una clave mandada por http no se acepta, y la página pasa a https.
      if (origen(pide).publico && pide.headers['x-forwarded-proto'] === 'http') {
        if (url.pathname.startsWith('/api/') || !/^[\w.:-]+$/.test(pide.headers.host ?? '')) falla('Use https:// en la dirección', 403);
        return resp.writeHead(308, { ...CABECERAS, Location: `https://${pide.headers.host}/` }).end();
      }
      if (url.pathname.startsWith('/api/')) await api(pide, resp, url);
      else if (pide.method === 'GET' || pide.method === 'HEAD') estatico(pide, resp, url);
      else falla('Método no permitido', 405);
    } catch (e) {
      if (!(e instanceof ErrorApp)) console.error(new Date().toISOString(), e);
      if (resp.headersSent) return resp.destroy();
      const estado = e instanceof ErrorApp ? e.estado : 500;
      json(resp, estado, { error: estado === 500 ? 'Algo falló en el servidor' : e.message }, estado === 413 ? { Connection: 'close' } : {});
    }
  });

  // Un respaldo por día de la base de datos; se guardan los últimos 14.
  function respaldar() {
    const carpeta = path.join(datos, 'respaldos'), destino = path.join(carpeta, `agenda-${nucleo.sello().slice(0, 10)}.db`);
    fs.mkdirSync(carpeta, { recursive: true });
    if (fs.existsSync(destino)) return;
    bd.respaldar(destino);
    for (const f of fs.readdirSync(carpeta).filter(f => /^agenda-.*\.db$/.test(f)).sort().slice(0, -14)) fs.unlinkSync(path.join(carpeta, f));
  }
  // Fotos y PDF que ya nadie usa (se borró el gasto o se cambió el recibo) se eliminan después de un día.
  function limpiarRecibos() {
    const usados = new Set([...bd.buscar('movimientos', {}), ...bd.buscar('negocio', {})].map(x => x.recibo_id));
    for (const r of bd.buscar('recibos', {})) {
      if (usados.has(r.id) || r.pendiente || reloj() - new Date(r.creado) < 864e5) continue;
      fs.rmSync(path.join(recibos, r.archivo), { force: true });
      bd.borrar('recibos', { id: r.id });
    }
  }
  const cuidar = f => () => { try { f(); } catch (e) { console.error(new Date().toISOString(), e); } };
  let cambioDel = null;
  async function actualizarCambio() {
    const hoy = ahoraEn('America/Costa_Rica', reloj()).slice(0, 10);
    if (!consultarCambio || cambioDel === hoy) return;
    try { const v = await consultarCambio(); if (servidor.listening) { nucleo.guardarCambio(hoy, v); cambioDel = hoy; } } catch (e) { console.error(new Date().toISOString(), 'Tipo de cambio:', e.message); }
  }
  servidor.on('listening', actualizarCambio);
  const olvidarFallos = () => { for (const k of [...fallos.keys()]) recientes(k); };
  const relojes = [setInterval(olvidarFallos, 9e5), setInterval(cuidar(nucleo.generarAvisos), 20_000), setInterval(cuidar(respaldar), 36e5), setInterval(actualizarCambio, 36e5), setInterval(cuidar(limpiarRecibos), 36e5)];
  cuidar(respaldar)();
  servidor.on('close', () => { relojes.forEach(clearInterval); bd.cerrar(); });
  return { servidor, nucleo };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const puerto = Number(process.env.PUERTO ?? 8377);
  const datos = path.resolve(process.env.DATOS ?? path.join(AQUI, '..', 'datos'));
  // Sin DIRECCION escucha en IPv4 e IPv6: Windows prueba primero localhost por IPv6.
  crearServidor({ datos, consultarCambio: cambioDeHacienda }).servidor.listen(puerto, process.env.DIRECCION, () => console.log(`Agenda Finanzas lista en http://localhost:${puerto}\nDatos en ${datos}`));
}
