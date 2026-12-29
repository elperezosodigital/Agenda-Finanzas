// Recorre la interfaz real en un navegador. Necesita Playwright: node servidor/pruebas/pantalla.cjs [carpeta de capturas]
const { chromium, devices } = require('playwright');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
(async () => {
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'agenda-')), capturas = process.argv[2];
  const s = spawn(process.execPath, [path.join(__dirname, '..', 'servidor.js')], { env: { ...process.env, PUERTO: '8399', DATOS: datos, DIRECCION: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => s.stdout.once('data', r));
  const nav = await chromium.launch(), errores = [];
  const abrir = async (op) => { const c = await nav.newContext({ timezoneId: 'America/Costa_Rica', locale: 'es-CR', ...op }), p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errores.push(e.message)); await p.goto('http://127.0.0.1:8399/'); return p; };
  const foto = (p, n) => capturas && p.screenshot({ path: path.join(capturas, `${n}.png`) });
  const nuevo = async (p, k) => { await p.click('.nuevo'); await p.click(`dialog [data-a=nuevo-${k}]`); await p.waitForSelector('dialog form'); };
  const guardar = async p => { await p.click('dialog footer .boton'); await p.waitForSelector('dialog', { state: 'detached' }); };
  try {
    const a = await abrir({ viewport: { width: 1360, height: 900 } });
    await a.fill('[name=nombre]', 'Diego'); await a.fill('[name=usuario]', 'diego'); await a.fill('[name=clave]', 'una-clave-larga'); await a.click('.caja .boton');
    await a.waitForSelector('.tira');
    await a.click('[data-a=ajustes]'); await a.click('[data-k=hogar]');
    const codigo = await a.textContent('#codigo .codigo'); await a.click('[data-a=cerrar]');

    const b = await abrir(devices['iPhone 13']);
    await b.click('[data-a=ver-crear]'); await b.fill('[name=codigo]', codigo); await b.fill('[name=nombre]', 'Ana <b>'); await b.fill('[name=usuario]', 'ana'); await b.fill('[name=clave]', 'otra-clave-larga'); await b.click('.caja .boton');
    await b.waitForSelector('.tira'); assert.equal(await b.textContent('#titulo'), 'Hola, Ana <b>');

    await a.reload(); await a.waitForSelector('.tira');
    await nuevo(a, 'evento'); await a.fill('[name=titulo]', 'Dentista'); await a.check('[name=compartido]'); await guardar(a);
    await nuevo(a, 'pago'); await a.fill('[name=nombre]', 'Internet'); await a.fill('[name=monto]', '26.900'); await a.check('[name=compartido]'); await guardar(a);
    await nuevo(a, 'gasto'); await a.fill('[name=monto]', '12500'); await a.fill('[name=detalle]', 'Almuerzo');
    await a.locator('[data-recibo]').nth(1).setInputFiles(path.join(__dirname, '..', '..', 'web', 'icono-180.png'));
    await a.waitForFunction(() => document.querySelector('[data-estado]').textContent.startsWith('Recibo listo')); await guardar(a);
    await a.click('.nuevo'); await a.click('[data-a=nuevo-recibo]'); await a.locator('[data-recibo]').nth(1).setInputFiles(path.join(__dirname, '..', '..', 'web', 'icono-192.png')); await a.waitForSelector('dialog', { state: 'detached' });
    await a.click('[data-v=finanzas]'); await a.click('[data-a=completar]'); await a.fill('[name=monto]', '900'); await guardar(a); await a.waitForSelector('.revisar', { state: 'detached' });
    await a.click('[data-v=inicio]'); await a.waitForSelector('.tira');
    await nuevo(a, 'negocio'); await a.fill('[name=monto]', '500'); await a.selectOption('[name=moneda]', 'USD'); await a.fill('[name=cliente]', 'Cliente uno'); await guardar(a);
    await nuevo(a, 'nota'); await a.fill('dialog [name=texto]', 'Comprar café'); await guardar(a);
    await a.click('[data-v=finanzas]'); await a.locator('.item', { hasText: 'Almuerzo' }).locator('[data-a=recibo]').click();
    await a.waitForFunction(() => document.querySelector('.ver img')?.naturalWidth === 180); await a.click('[data-a=cerrar]');

    await b.reload(); await b.waitForSelector('.item.pago');
    assert.equal(await b.locator('.item.evento', { hasText: 'Dentista' }).count(), 1);
    await b.click('[data-a=pagar]'); await b.waitForSelector('.item.pago.pagado');
    await b.click('[data-v=finanzas]'); await b.click('[data-k=compartidas]'); await b.waitForSelector('.barras');
    assert.match(await b.textContent('#vista'), /26.900/); assert.doesNotMatch(await b.textContent('#vista'), /Almuerzo/);
    await b.click('[data-v=negocio]'); await b.waitForSelector('.columnas'); assert.doesNotMatch(await b.textContent('#vista'), /Cliente uno/);

    // editar un pago sin tocar la fecha no mueve su fecha base; borrar pide confirmar
    await a.click('[data-v=agenda]'); await a.waitForSelector('.item.pago'); await a.click('[data-a=abrir-pago]'); await a.waitForSelector('dialog form'); await a.fill('[name=monto]', '27000'); await a.check('[name=variable]'); await guardar(a);
    await a.waitForFunction(() => /27.000/.test(document.querySelector('#vista').textContent)); await foto(a, 'servidor-agenda');
    await a.waitForSelector('.item.pago.pagado');
    await a.click('[data-a=abrir-evento]'); await a.click('[data-a=borrar]'); await a.click('[data-a=borrar]'); await a.waitForSelector('dialog', { state: 'detached' });
    await a.waitForFunction(() => !document.querySelector('.item.evento'));
    await a.click('[data-a=ajustes]'); await a.click('[data-a=llave-siri]'); await a.waitForSelector('#llave .codigo'); await a.click('[data-a=salir]'); await a.waitForSelector('[data-form=entrar]');
    await a.fill('[name=usuario]', 'diego'); await a.fill('[name=clave]', 'mala'); await a.click('.caja .boton'); await a.waitForSelector('.mensaje.mal');
    await a.fill('[name=clave]', 'una-clave-larga'); await a.click('.caja .boton'); await a.waitForSelector('.tira');
    // comprobante al pagar, saltar un pago, quitar un solo día, ocupado, privacidad y recibo leído
    const manana = await a.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return new Intl.DateTimeFormat('en-CA').format(d); });
    await nuevo(a, 'pago'); await a.fill('[name=nombre]', 'Gimnasio'); await a.fill('[name=monto]', '18000'); await guardar(a);
    await a.locator('.item', { hasText: 'Gimnasio' }).locator('[data-a=pagar]').click(); await a.click('.mensaje [data-a=comprobante]');
    await a.locator('dialog [data-recibo]').nth(1).setInputFiles(path.join(__dirname, '..', '..', 'web', 'icono-180.png')); await a.waitForFunction(() => document.querySelector('[data-estado]').textContent.startsWith('Recibo listo')); await guardar(a);
    await nuevo(a, 'pago'); await a.fill('[name=nombre]', 'Curso'); await a.fill('[name=monto]', '20'); await a.selectOption('[name=moneda]', 'USD'); await a.selectOption('[name=repeticion]', 'semanal'); await a.fill('[name=vence]', manana); await guardar(a);
    await a.locator('.item', { hasText: 'Curso' }).first().locator('.abre').click(); await a.click('[data-a=saltar]'); await a.waitForSelector('dialog', { state: 'detached' }); await a.locator('.item.pagado', { hasText: 'Este se saltó' }).waitFor();
    await nuevo(a, 'evento'); await a.fill('[name=titulo]', 'Yoga'); await a.selectOption('[name=repeticion]', 'diario'); await a.check('[name=ocupado]'); await guardar(a);
    assert.equal(await a.locator('.item', { hasText: 'Yoga' }).count(), 8);
    await a.locator('.item', { hasText: 'Yoga' }).nth(1).locator('.abre').click(); await a.click('[data-a=borrar-uno]'); await a.click('[data-a=borrar-uno]'); await a.waitForSelector('dialog', { state: 'detached' });
    await a.waitForFunction(() => [...document.querySelectorAll('.item')].filter(x => /Yoga/.test(x.textContent)).length === 7);
    await nuevo(a, 'gasto'); await a.fill('[name=monto]', '10'); await a.selectOption('[name=moneda]', 'USD'); await a.fill('[name=detalle]', 'Suscripción'); await guardar(a);
    await a.click('[data-a=ajustes]'); await a.fill('[name=tipo_cambio]', '505,30'); await a.selectOption('[name=privacidad]', 'todo'); await a.check('[name=negocio_en_casa]'); await a.click('[data-form=perfil] .boton'); await a.waitForSelector('dialog', { state: 'detached' });
    await a.waitForSelector('.todo-en'); await foto(a, 'inicio');
    await a.click('.nuevo'); await a.click('[data-a=nuevo-recibo]'); await a.locator('[data-recibo]').nth(1).setInputFiles(path.join(__dirname, '..', '..', 'web', 'icono-192.png')); await a.waitForSelector('dialog', { state: 'detached' });
    await a.click('[data-v=finanzas]'); await a.waitForSelector('.revisar');
    await a.evaluate(async () => { const { por_revisar: [r] } = await (await fetch('/api/finanzas?mes=2027-01&ambito=mias')).json(); await fetch(`/api/recibos/${r.id}/texto`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto: 'SODA TAPIA\nTotal ₡12.500' }) }); });
    await a.click('[data-k=mias]'); await a.locator('.revisar', { hasText: 'SODA TAPIA' }).waitFor(); await foto(a, 'finanzas');
    await a.click('[data-a=completar]'); assert.equal(await a.inputValue('dialog [name=monto]'), '12500'); assert.equal(await a.inputValue('dialog [name=detalle]'), 'SODA TAPIA'); await guardar(a);
    await a.click('[data-v=negocio]'); await a.waitForSelector('.anio p'); await foto(a, 'negocio');
    await b.reload(); await b.waitForSelector('.tira'); await b.locator('.item', { hasText: 'Diego: ocupado' }).first().waitFor(); assert.doesNotMatch(await b.textContent('#vista'), /Yoga/); await foto(b, 'inicio-ana');
    await b.click('[data-a=avisos]'); await b.locator('dialog .item', { hasText: 'Diego borró: Dentista' }).waitFor(); await b.click('[data-a=cerrar]');
    await b.click('[data-v=finanzas]'); await b.click('[data-k=pareja]'); await b.locator('.item', { hasText: 'Almuerzo' }).waitFor(); await foto(b, 'finanzas-ana');
    await nuevo(b, 'evento'); await b.check('[name=compartido]'); await foto(b, 'evento-ana');
    assert.deepEqual(errores, []);
    console.log('Recorrido completo sin errores');
  } finally { await nav.close(); s.kill(); await new Promise(r => s.once('exit', r)); fs.rmSync(datos, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
