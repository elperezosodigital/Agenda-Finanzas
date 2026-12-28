// Junta la demostración en un solo archivo: npm i --no-save esbuild && node demo/armar.mjs
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const raiz = path.resolve(import.meta.dirname, '..'), leer = f => fs.readFileSync(path.join(raiz, f));
const { outputFiles } = await build({
  entryPoints: [path.join(raiz, 'demo/demo.js')], bundle: true, write: false, format: 'iife', charset: 'utf8', target: 'es2022',
  plugins: [{ name: 'comun', setup: b => b.onResolve({ filter: /^\/comun\// }, a => ({ path: path.join(raiz, 'servidor', a.path) })) }],
});
const estilo = leer('web/estilo.css').toString().replace('/nunito.woff2', `data:font/woff2;base64,${leer('web/nunito.woff2').toString('base64')}`);
fs.mkdirSync(path.join(raiz, 'demo/salida'), { recursive: true });
fs.writeFileSync(path.join(raiz, 'demo/salida/index.html'), `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>Demo de agenda y finanzas</title>
<meta name="claude:search" content="Demostración interactiva en español de una app de agenda y finanzas personales para dos personas: calendario, pagos por hacer, gastos e ingresos, entradas de un negocio, apuntes y recibos. Se puede cambiar entre dos usuarios inventados para ver qué se comparte. Verde oscuro, menta y crema.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${estilo}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
#demo{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;justify-content:center;padding:8px 16px;background:var(--cafe-luz);font-size:15px}#demo button{min-height:44px;padding:0 16px;border-radius:999px;font-weight:800}#demo [aria-pressed=true]{background:var(--cafe);color:var(--papel)}
</style></head><body>
<div id="demo"><span>Demo con datos inventados. Ver como:</span><span><button data-quien="diego" aria-pressed="true">Diego</button><button data-quien="ana" aria-pressed="false">Ana</button></span></div>
<div id="app"></div><script>${outputFiles[0].text.replaceAll('</script', '<\\/script')}</script></body></html>`);
