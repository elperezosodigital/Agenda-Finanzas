# Agenda Finanzas

Agenda y finanzas personales para dos o más personas. Un servidor en una PC con Windows guarda todo; se usa desde el navegador o desde las apps de Mac, iPhone, iPad y Apple Watch.

**Es un prototipo.** Este repositorio es público: aquí va el código, nunca los datos. Los datos quedan en la PC del servidor.

## Instalar el servidor en Windows

1. En GitHub: *Code > Download ZIP*. Descomprima la carpeta.
2. Abra `windows` y, sobre `Instalar.ps1`, clic derecho > *Ejecutar con PowerShell*. Si falta Node.js, lo instala.
3. Se abre `http://localhost:8377`. La primera persona que entra crea su usuario. Hágalo de inmediato.
4. La ventana muestra la dirección para el teléfono, por ejemplo `http://192.168.1.20:8377`.

Para actualizar, repita los pasos con el ZIP nuevo; los datos no se tocan. Para probar sin instalar: doble clic en `windows/Probar.bat`.

**Conectar a su pareja:** inicial arriba a la derecha > *Código para mi pareja*. Con ese código crea su propio usuario. Cada quien ve solo lo suyo y lo que el otro marque como compartido.

## Qué hace

| | Navegador | Apps de Apple |
|---|---|---|
| Inicio con los próximos 8 días, pagos atrasados y total por pagar | Sí | Sí |
| Eventos y pagos, únicos o repetidos, en cuotas o de monto variable | Sí | Crear, pagar y borrar; editar en el navegador |
| Marcar pagado crea el gasto | Sí | Sí |
| Finanzas propias y compartidas, colones y dólares | Sí | Sí |
| Ingresos del negocio (solo entradas, privado) | Sí | Sí |
| Recibos: foto, captura, PDF y bandeja por revisar | Sí | Sí, con el escáner de Apple |
| Recordatorios | Con la página abierta | Notificaciones del aparato |
| Siri | Con Atajos, ver [docs/siri.md](docs/siri.md) | Sí |
| Reloj | | Ver los próximos días y apuntar por voz |

## Lo que todavía no hace

- No lee solo los datos del recibo ni el XML de factura electrónica: guarda el archivo y usted escribe el monto.
- No convierte entre colones y dólares: muestra un total por moneda.
- No lleva cuentas de quién le debe a quién.
- Un evento repetido se cambia o se borra completo, no una sola fecha.
- Las apps necesitan llegar al servidor; no trabajan sin conexión, salvo los recordatorios ya programados.
- Si otra persona cambia algo, el aviso en el teléfono se actualiza al abrir la app o cuando iOS le da un repaso. El aviso inmediato necesita el servicio de notificaciones de Apple (APNs), pendiente.

## Seguridad

- Dentro de la casa la conexión es `http`, sin cifrar. **No abra el puerto en el router.** Para usarlo fuera de la casa, cree en Cloudflare un túnel que apunte a `http://localhost:8377` y ejecute `windows\Tunel.ps1` como administrador: la conexión va cifrada y no se abre nada en el router.
- Por el túnel nadie puede crear el primer usuario; los demás necesitan un código de invitación. Quien falla la clave 8 veces espera 15 minutos.
- Las claves se guardan cifradas con scrypt y los recibos solo los abre quien tiene permiso.
- La base de datos se respalda cada día en `ProgramData\AgendaFinanzas\datos\respaldos` (14 días). Está en el mismo disco y **no incluye los recibos**: copie de vez en cuando toda la carpeta `datos` a otro lugar.

## Para desarrollar

Sin dependencias. `cd servidor && npm test` prueba el servidor, `node servidor/servidor.js` lo enciende. `servidor/comun` tiene las reglas, que comparten el servidor y la demostración (`demo/`). Las apps están en [apple/](apple/README.md).
