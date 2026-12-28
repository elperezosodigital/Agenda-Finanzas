import { iniciar } from './app.js';

async function pedir(metodo, ruta, cuerpo) {
  let r;
  try {
    r = await fetch(`/api/${ruta}`, { method: metodo, headers: cuerpo ? { 'Content-Type': 'application/json' } : {}, body: cuerpo && JSON.stringify(cuerpo) });
  } catch { throw Object.assign(new Error('No hay conexión con el servidor'), { estado: 0 }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error ?? 'Algo falló'), { estado: r.status });
  return d;
}
async function subir(archivo, pendiente) {
  const r = await fetch('/api/recibos', { method: 'POST', headers: { 'X-Nombre': encodeURIComponent(archivo.name), 'X-Pendiente': pendiente ? '1' : '0' }, body: archivo }).catch(() => { throw new Error('No se pudo subir el recibo'); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? 'No se pudo subir el recibo');
  return d;
}
iniciar({ pedir, subir, verRecibo: id => `/api/recibos/${id}` });
