# Apps de Apple

SwiftUI, sin dependencias. iOS y iPadOS 17, macOS 14, watchOS 10 o más nuevos.

1. Abra `AgendaFinanzas.xcodeproj` en Xcode.
2. En los objetivos **AgendaFinanzas** y **AgendaReloj**: *Signing & Capabilities > Team*, elija su cuenta de desarrollador.
3. Elija su iPhone, iPad o *My Mac* y presione *Run*. El reloj se instala junto con el iPhone; también puede correr el esquema **AgendaReloj**.
4. Escriba la dirección del servidor, su usuario y su clave. El primer usuario se crea en el navegador.

El reloj toma la conexión del iPhone: abra primero la app ahí.

`Compartido/` lo usan todas, `App/` es iPhone, iPad y Mac, `Reloj/` es el reloj. Si agrega archivos fuera de Xcode, `ruby armar_proyecto.rb` vuelve a crear el proyecto (borra el equipo de firma elegido).
