# Siri sin instalar la app

Funciona con la app **Atajos** del iPhone, usando una llave que solo puede leer el día y guardar apuntes.

1. En el navegador: inicial arriba a la derecha > *Crear llave para Siri*. Copie la llave.
2. En Atajos, cree uno llamado **Mi día**:
   - Acción *Obtener contenido de URL*: `http://DIRECCIÓN:8377/api/siri/hoy`
   - En *Cabeceras* agregue `Authorization` con el valor `Bearer SU-LLAVE`
   - Acción *Obtener valor del diccionario*: clave `texto`
   - Acción *Leer texto en voz alta*
3. Cree otro llamado **Apuntar algo**:
   - Acción *Solicitar entrada* de tipo texto: "¿Qué desea apuntar?"
   - Acción *Obtener contenido de URL*: `http://DIRECCIÓN:8377/api/siri/nota`, método POST, misma cabecera, cuerpo JSON con `texto` = *Entrada proporcionada*

Después diga: "Oye Siri, Mi día" u "Oye Siri, Apuntar algo". El iPhone debe alcanzar al servidor (misma red Wi-Fi). Los nombres de las acciones pueden variar un poco según la versión de iOS.

Si pierde el teléfono, quite la llave en *Ajustes > Dispositivos conectados*.

# Siri con la app instalada

- "Oye Siri, qué tengo hoy en Agenda Finanzas" (o "en Mi agenda")
- "Oye Siri, apuntar en Agenda Finanzas"
