# Senda

Senda (Proverbios 4:18) es una app web instalable (PWA). Su primera parte es el mapa de territorios de la congregación Ochagavía: con los 45 territorios de la congregación sobre las calles reales: ubicación en vivo, marcas de manzanas y casas NO PASAR. Calles © colaboradores de OpenStreetMap; huellas de edificios de Overture Maps.

Sin configurar Firebase funciona como siempre: las marcas quedan solo en el teléfono. Con Firebase configurado, las marcas se comparten en vivo con las personas aprobadas, según su rol.

## Roles

| Rol | Puede |
| --- | --- |
| Pendiente | Nada: ve "Esperando aprobación" hasta que un anciano lo acepte |
| Publicador | Ver territorios, manzanas, puntos y marcas en vivo |
| Capitán (`conductor`) | Además marcar manzanas, agregar puntos y casas NO PASAR |
| Anciano (`admin`) | Todo lo anterior y además invitar, aceptar solicitudes, cambiar niveles y expulsar (menú ☰ → Personas), y dibujar o cambiar territorios |
| Dev (`dev`) | Lo mismo que Anciano, pero nadie puede cambiarle el nivel ni expulsarlo desde la app. Se asigna solo desde la consola de Firebase. |

Invitaciones: el anciano crea un enlace con el nivel ya elegido (menú ☰ → Invitar a alguien). Quien lo abre y entra con Google envía su solicitud sola; el anciano la acepta con un toque. Sin enlace, la persona toca "Pedir acceso". Expulsar borra su ficha: pierde el acceso al instante y tiene que pedirlo de nuevo.

## Marcar manzanas

Al tocar una manzana (en el mapa o en el panel) aparece una cápsula flotante sobre el mapa, y en el teléfono el panel se baja para dejar la manzana a la vista. Ahí están ‹ › para pasar a la manzana vecina (o ← → en el teclado), los tres estados (Pendiente, A medias, Completa), la fecha (abre el calendario del teléfono) y la nota. Escape o × la cierra. «Marcar todo completo» y «Reiniciar» están en el ⋯ junto a «Manzanas». Quien solo ve (Publicador) ve el estado sin botones.

## Dibujar y editar territorios (solo Anciano y Dev)

Estilo de interfaz: *minimalista contextual* (componentes Material 3). Un solo botón principal por pantalla (✕ arriba a la izquierda, Guardar arriba a la derecha), las acciones poco frecuentes o peligrosas van en un menú, y abajo una cápsula muestra solo lo que sirve en ese momento.

- **Botón Editar:** en la ficha del territorio abre directo el modo edición. Se toca lo que se quiere cambiar: una **manzana** (mover sus puntos, «Manzana N ✎» para el número, 🗑 para quitarla) o el **territorio** (su línea, o su interior donde no hay manzanas, como un parque: mover sus puntos, 🗑 borra el territorio). **+** dibuja una manzana nueva. Con nada seleccionado, ⋯ tiene «Número, calles y color», «Pegar a bordes cercanos» y «Borrar territorio». Todo se guarda junto con un solo Guardar (`formas` si cambió el borde, `manzanas` si cambiaron las manzanas).
- **Territorio nuevo:** menú ☰ → Dibujar territorio nuevo. Se toca el mapa en cada esquina; para cerrar, se toca el primer punto o ✓ en la cápsula. Luego se elige número, calles y color.
- **Cambiar bordes:** Editar → tocar el borde. Se arrastran los puntos; un **+** a mitad de lado agrega una esquina; tocar un punto permite quitarlo. Hay Deshacer.
- Los puntos se pegan a las esquinas y bordes de los territorios vecinos para no dejar huecos (se puede apagar).
- Se guarda en Firestore (`formas`) y todos lo ven al instante. Un territorio nuevo se puede borrar. (Volver a la forma original ya no está en la app: se hace borrando `formas/{n}` en la consola.)
- **Manzanas:** Editar → tocar una manzana para mover sus puntos; «Manzana N ✎» en la cápsula cambia su número, 🗑 la quita (segundo toque; se puede deshacer hasta Guardar) y ⋯ permite dibujarla de nuevo; **+** dibuja otra. Los puntos se pegan al borde del territorio y a las otras manzanas.
- **Mapa de fondo:** calles, nombres, numeración, parques y lugares vienen de OpenFreeMap (datos de OpenStreetMap, sin clave, se actualiza cada semana), mapeados a los colores y anchos propios de Senda (`KR`, `KLU`, `KP` en index.html). Las casas siguen siendo las de Overture (`bld.json`) y la búsqueda sigue usando `base.json`. El service worker guarda en la caché `calles` solo los ~54 cuadritos de la zona de la congregación (z0-14, con margen); cuando OpenFreeMap publica una versión nueva los baja en silencio y recién entonces borra los viejos.
- **Calles propias:** cada noche (y al fusionar en main) `.github/workflows/publicar.yml` baja el extracto de Chile de Geofabrik, arma con Planetiler (esquema OpenMapTiles, el mismo de OpenFreeMap) los cuadritos z12-14 de la zona y publica el sitio con `calles/` incluido (`dev/calles.py`). La app los usa para la zona y OpenFreeMap para todo lo demás; si `calles/` falta o falla, todo viene de OpenFreeMap. Así una calle corregida en OpenStreetMap aparece en Senda al día siguiente. Pages debe tener como fuente «GitHub Actions». Ojo: GitHub apaga los trabajos programados de un repositorio sin actividad por 60 días (avisa por correo; se reactiva en la pestaña Actions).
- **Imán (editor):** botón en la cápsula, recuerda si está prendido (`localStorage` `senda-iman`). Al arrastrar o poner un punto: 1) vértice de un borde vecino (16 px), 2) esquina donde se cruzan las orillas de dos calles (18 px), 3) orilla de una calle o borde vecino, lo más cercano (12 px). Las orillas salen de las calles dibujadas (`rf-*`, ancho real según `W`), solo desde zoom 15, alrededor del dedo. Muestra guías, un anillo, el nombre del lugar y vibra al pegarse.
- **Mover números:** en el editor, con una manzana o el territorio seleccionado, su número se arrastra a donde se quiera (tocar el número de la manzana sin moverlo abre el cambio de número). ⋯ → «Centrar número» lo devuelve al medio de la figura. La manzana guarda `p` con `m:1` en `manzanas`; el territorio guarda `lp` dentro del texto GeoJSON `g` de `formas` (no requiere reglas nuevas).
- **Límites:** el número de una manzana no sale de su manzana y el del territorio no sale del territorio. Las esquinas de una manzana no salen del territorio, y las manzanas se recortan solas al borde del territorio (`clip.js` = polygon-clipping 0.15.7, MIT) cuando éste se achica; si una queda completamente fuera, se quita (con aviso; Deshacer la recupera). «Centrar» usa el centro real del área (no el promedio de las esquinas).
- **Selección múltiple (editor):** botón junto al imán, apagado cada vez que se abre el editor. Encendido, arrastrar sobre el mapa vacío dibuja un rectángulo que elige los puntos de la forma que se edita (dos dedos siguen moviendo el mapa; en PC, Shift/Ctrl suma a lo elegido). Tocar un punto lo suma o lo quita; arrastrar uno elegido mueve todos juntos (el imán actúa sobre el que tienes bajo el dedo); 🗑 o Supr los quita todos (siempre quedan al menos 3 esquinas); tocar el mapa vacío o Escape suelta la selección.
- **Manzana con un toque (editor):** botón de varita junto a la selección, apagado cada vez que se abre el editor. Encendido, tocar dentro de una manzana (desde zoom 15,5) recorta de la vista las calles dibujadas (cada una con su ancho, sin senderos de plaza ni pasajes de servicio) y la pieza bajo el dedo pasa a ser la manzana, con el borde en la orilla de las calles. Si la manzana ya existe, se ajusta (Deshacer la devuelve); si no, se crea con el primer número libre. Si la pieza toca el borde de la pantalla, avisa que no está cerrada. Tocar el número de la manzana seleccionada sigue abriendo el cambio de número.
- **Pedazos de manzana (editor):** con una manzana elegida, el botón «Sumar otro pedazo» de la cápsula deja dibujar con toques otro pedazo que lleva el mismo número (se guarda como MultiPolygon). Para quitarlo: Deshacer, o «Dibujar de nuevo».
- **Atajos de teclado (editor):** Ctrl+Z / ⌘Z = Deshacer. Tab abre el editor del territorio elegido y lo cierra; si hay cambios sin guardar pregunta «¿Guardar los cambios?» (Guardar / Seguir editando / Salir sin guardar). Con el mouse, clic en un punto elige solo ese, Shift (o Ctrl/⌘) + clic lo suma o lo quita, y clic en el mapa vacío suelta todo. En el teléfono, con la selección encendida, cada toque suma o quita.
- **Centrar número:** una sola opción en ⋯ que centra el número de lo que está elegido (manzana o borde del territorio); sin nada elegido pide tocar uno.
- **Enfoque que sigue a la pantalla:** mientras el dedo mueve el mapa, y al soltarlo, Senda mira cuánto de la vista ocupa cada territorio (grilla de 9×9 puntos dentro del área visible). Pasa a ser el enfocado, sin mover la cámara, el que está al centro cuando ya ocupa más que el actual, o el que ocupa claramente más (≥30 % y 15 puntos más; ≥45 % si no hay ninguno enfocado). Si al soltar el enfocado ocupa menos del 12 % y ninguno lo reemplaza, se vuelven a ver todos. Los movimientos que hace Senda sola (centrar una manzana, abrir el panel) llevan `calla` y no cambian el territorio.
- **Pasar al vecino:** con un territorio enfocado los demás siguen a la vista, más suaves (`vec`). Un gesto rápido hacia cualquier lado lleva al territorio que está de ese lado (`alLado`), no al número siguiente; si se desliza despacio, el vecino se ilumina. Las manzanas del nuevo aparecen una sola vez, cuando ya están listas (`showBn`). De cerca, o con una manzana elegida, el gesto solo mueve el mapa. Tocar un vecino lo abre directo. En el teléfono, el botón de cuatro cuadros vuelve a ver todos. Prueba: `npm run test:navegacion` en `dev/`.
- **Neblina de territorios editados:** cada anillo es un búfer real (esquinas redondas) de la unión de las partes del territorio, hecho con `offset.js` (Clipper 6.4.2, Boost). Antes cada parte se desplazaba por separado y en territorios de varias partes o esquinas cóncavas los anillos se pisaban, y el mapa los dibujaba como rectángulos claros y oscuros.
- **Número, calles y color:** Editar → ⋯ → «Número, calles y color». Si cambia el número, sus bordes, manzanas, marcas y puntos pasan al número nuevo.
- **Borrar territorio:** cualquier territorio, con confirmación. Uno original queda guardado como borrado (`formas/{n}` con `g: ''`) y se recupera desde la lista de territorios («Territorios borrados»). Sus marcas se borran.
- **Neblina:** al dibujar o editar se quita del mapa. Si se agregan territorios fuera de la zona original o se borra uno original, la neblina se recalcula alrededor de los territorios que quedan.
- **Bordes de manzana:** se dibujan 4 px hacia adentro (line-offset), así se ven aunque coincidan con el borde del territorio.
- **Validaciones:** no se puede guardar un número de territorio que ya existe, ni dos manzanas con el mismo número dentro de un territorio (número entre 1 y 999). Tampoco formas con bordes cruzados o con menos de 3 esquinas. Si una manzana queda fuera del territorio o pisa a otra, la app avisa y pregunta «¿Guardar igual?».
- Al cambiar el número de una manzana, sus marcas se van con ella; una manzana borrada pierde sus marcas. (Para volver a las manzanas originales se borra `manzanas/{t}` en la consola.)
- Un territorio nuevo parte sin números de manzana; las manzanas de los 45 siguen siendo las del mapa.

Las reglas de seguridad (`dev/firestore.rules`) hacen cumplir esto en el servidor.

## Programa mensual

Menú ☰ → «Programa». Lo arman Anciano, Dev y quien tenga el permiso aparte «Organiza el programa» (`org: true` en su ficha; se da en Personas y no cambia su nivel).

- **Datos que se anotan una vez** (⋯ → Datos del programa): lugares de salida con dirección y punto en el mapa, capitanes (con o sin cuenta, días habituales y días que no pueden) y el horario de una semana normal. Se eligen al organizar; corregir un lugar corrige las salidas futuras y no toca las pasadas. Archivar no borra.
- **Armar el mes**: Senda sugiere los territorios que llevan más tiempo sin hacerse, reparte las salidas por cercanía y pone al capitán habitual. Lo cambiado a mano no se pisa al repartir de nuevo. Queda en borrador hasta «Publicar».
- **El día de la salida**: desde 1 hora antes y hasta 30 minutos después se enciende la casa en el mapa. Un capitán puede tocar «Yo dirijo hoy», cambiar el lugar o el territorio, o anotar que no se hizo. El plan no se borra: lo que pasó se guarda aparte.
- **Registro** (solo quienes organizan): lo planeado junto a lo que pasó, con exportación a CSV.
- **Vueltas**: un territorio termina cuando todas sus manzanas están completas. En su próxima salida (14 días después o más) empieza otra vuelta y las manzanas vuelven a pendiente sin borrar las marcas; queda el historial.

El código está en `programa.js` y `programa.css`; los colores salen de las variables del tema. Prueba: `npm run test:programa` en `dev/`. **Nombres y direcciones van solo en Firestore, nunca en este repositorio.**

## Jornada en curso (ubicación del capitán)

Mientras dura una salida, todos ven en el mapa dónde está su capitán (bandera magenta con su nombre) y qué territorio se trabaja (borde magenta).

- **Empieza y termina a mano.** El capitán toca «Empezar jornada» (cápsula de su salida, ficha de la salida o menú ☰) y ve el aviso de qué se comparte antes de confirmar. Termina con «Terminar», al confirmar cómo salió, al salir de la cuenta, o sola a las 3 horas. Un publicador no puede empezar una.
- **Datos:** `jornadas/{uid}`, un documento por capitán que se pisa con la última ubicación y se borra al terminar; no queda recorrido. Las reglas dejan leerlo solo hasta su hora de término (con 15 minutos de margen).
- **Envíos:** si se movió 15 m o más, como mucho cada 20 s; quieto, cada 2 minutos. Con más de 5 minutos sin noticias, la bandera se ve gris y dice hace cuánto es.
- **Límite de las apps web:** el teléfono solo entrega la ubicación con Senda a la vista. Por eso la opción «Mantener la pantalla encendida» (`localStorage` `senda-jornada-luz`).
- Sin permiso de ubicación se muestra solo el territorio. Prueba: `npm run test:jornada` en `dev/`.

## Ubicación al abrir

Al entrar, con el mapa listo, Senda muestra dónde está la persona (`autoLoc` en index.html). La ubicación se usa solo en el teléfono; no se envía a Firestore (la única excepción es la jornada en curso de un capitán, arriba).

- **Primera vez:** una ventana explica para qué es y recién al tocar «Activar ubicación» el navegador pide el permiso. «Ahora no» no vuelve a preguntar; queda el botón de ubicación.
- **Con permiso:** el punto aparece solo al abrir. El mapa va hacia la persona si está en la zona (con ~400 m de margen) y todavía no ha movido el mapa ni abierto un territorio; lejos de la zona, el mapa no se mueve.
- **Permiso bloqueado:** no insiste al abrir. El botón de ubicación muestra los pasos para activarlo en iPhone, Android o computador.
- **Dirección (haz o flecha):** `lookAt` suma hacia dónde apuntan el borde de arriba de la pantalla (teléfono plano) y la espalda del teléfono (levantado). Usar solo `alpha` se desvía mucho con el teléfono levantado: a 80°, ladearlo 10° giraba el haz 45°. En iPhone se usa el rumbo que entrega el sistema. En Android la brújula sola puede venir corrida (fierros, imanes): los giros salen del giroscopio (`deviceorientation` relativo), la brújula solo dice dónde está el norte y, al caminar unos segundos, lo corrige el rumbo del GPS (`onWalk`).
- **Precisión:** `steady` suaviza el punto según el margen de cada lectura y descarta saltos. No se dibuja el círculo de margen. Con más de 35 m de margen el punto se pone gris y, si no mejora en 8 s, sale un aviso (`setLow`). Una página web no puede exigir la ubicación precisa: se elige en el teléfono.
- **Girar el mapa:** con dos dedos. La brújula (`#north`) aparece solo con el mapa girado y vuelve a poner el norte arriba. Toda cámara con `fitBounds`/`cameraForBounds` lleva `bearing:map.getBearing()`; sin eso, MapLibre endereza el mapa.
- `localStorage` `senda-ubic`: `1` = mostrar al abrir, `0` = apagada con el botón o «Ahora no». En iPhone el navegador olvida el permiso en cada apertura y lo vuelve a pedir; por eso manda lo guardado aquí.
- Prueba: `npm run test:ubicacion` en `dev/`.

## Soporte (qué falló y dónde)

- **«¿Algo falla?»** (menú ☰, para todos; también desde la pantalla de entrada y si la carga pasa de 12 segundos): revisa internet, servidor, marcas en vivo, cuenta, versión, mapa, uso sin internet y ubicación, y deja enviar un reporte. Sin cuenta solo se puede copiar.
- **Diario del equipo** (`DIA`, primer script de index.html): las últimas 200 cosas que pasaron, en `localStorage` `senda-diario`. Toda lectura y escritura a Firestore pasa por `DIA.fbx`, así que ninguna falla en silencio. Al agregar código, anotar lo importante con `DIA('e'|'a'|'i', qué, detalle)`; **nunca** ubicaciones, notas, direcciones ni nombres.
- **Avisos automáticos:** un error de verdad (`e`) se envía solo, una vez al día por falla y tres al día como máximo.
- **«Soporte»** (solo Dev): cada informe con su causa probable, el estado del equipo y el diario; «Copiar para Claude» y «Marcar resuelto». Colección `soporte`; se borran a los 30 días cuando el Dev abre Senda.
- El código está en `soporte.js`. Prueba: `npm run test:soporte` en `dev/`.

## Copia de seguridad (solo Anciano y Dev)

Menú ☰ → «Copia de seguridad». Muestra la última copia (fecha, quién la guardó, cuántos territorios y manzanas) y un mapa aparte con solo la copia, porque el mapa principal puede tener cambios hechos después. El botón «Guardar copia del mapa actual» guarda el mapa tal como se ve (bordes, colores, calles, números y manzanas), después de un aviso que dice qué copia se reemplaza.

- Hay una sola copia (`copia/actual`); guardar otra reemplaza la anterior. Guardarla no cambia el mapa que usan todos.
- Si existe, la copia es la base de Senda en vez del mapa del PDF (`terr.json`/`mz.json`): los cambios de `formas` y `manzanas` van encima de ella, y borrar uno de esos documentos en la consola vuelve a lo que dice la copia. Sin copia, la base es el PDF.
- Solo se guarda con internet y con los cambios del mapa ya bajados del servidor.
- **Volver a la copia:** en Editar → ⋯ → «Volver a la copia» (aparece si hay copia y el territorio está en ella). El borde, el número y las manzanas quedan como en la copia, como un cambio más del editor: Deshacer lo revierte, ✕ sale sin guardar y Guardar lo publica para todos. Las marcas de las manzanas que siguen existiendo se conservan.

## Registro de entradas (solo Dev)

Menú ☰ → «Registro de entradas»: quién abrió Senda, qué día y a qué hora, por día o por persona. Los demás roles no ven
la opción y las reglas no los dejan leerlo.

- Se anota al abrir la app y al volver a ella después de 30 minutos o más; antes de eso cuenta como la misma entrada.
- La hora la pone el servidor. Si la persona entró sin internet, se usa la hora de su teléfono y llega al reconectarse.
- Solo guarda la persona, la fecha y la hora (`congregaciones/{id}/entradas`). Nadie puede cambiar una entrada.
- Las de más de 30 días se borran solas cuando el Dev abre Senda. Hacerlo desde Firebase (TTL) exige facturación.
- Prueba: `npm run test:registro` en `dev/`.

## Puesta en marcha (una vez)

El proyecto Firebase `senda-ochagavia` ya está creado (pasos 1 a 6 hechos el 11 dic 2026). Referencia por si hay que repetirlo:

1. Entra a <https://console.firebase.google.com> con tu cuenta de Google y crea un proyecto (plan Spark, gratis). Google Analytics no hace falta.
2. **Authentication** → Comenzar → Método de acceso → **Google** → Habilitar.
3. Authentication → Configuración → **Dominios autorizados** → agrega `fmelladoiturriaga.github.io`.
4. **Firestore Database** → Crear base de datos → ubicación `southamerica-west1` (Santiago) → modo producción.
5. Firestore → **Reglas** → pega el contenido de `dev/firestore.rules` → Publicar.
6. Configuración del proyecto (engranaje) → Tus apps → ícono Web `</>` → registra la app → copia el objeto `firebaseConfig` y pégalo en `firebase-config.js` en lugar de `null`.
7. Publica (commit + push a `main`). Abre la app, toca **Entrar con Google**: quedarás como Pendiente.
8. En la consola: Firestore → `congregaciones` → `ochagavia` → `miembros` → tu documento → cambia `rol` de `pendiente` a `admin`. La app se abre sola. Desde ahí invitas y aceptas a los demás en el menú ☰ → **Personas**.

## Publicar una versión nueva

```
node dev/version.mjs          # sube la versión (agrega --datos si cambiaste algún .json del mapa)
git commit -am "..." && git push
```

Quien tenga la app abierta verá "Hay una actualización" y no podrá seguir sin actualizar. Sin internet sigue con su versión y se le pide al reconectar. Para bloquear versiones viejas desde el servidor: en Firestore crea `config/app` con el campo numérico `minBuild`.

## Desarrollo y pruebas

```
cd dev && npm install
npm run build        # regenera fb.js (Firebase empaquetado) si cambias fb.src.js
npm run test:rules   # pruebas de las reglas de seguridad con el emulador
python3 -m http.server 8000 --directory ..   # en otra terminal
npm run test:e2e     # dos navegadores: login, aprobación, marcas en vivo, sin conexión, actualización
npm run test:programa  # programa mensual con tres personas (todo inventado)
npm run test:jornada   # el capitán comparte su ubicación mientras dura la salida
npm run test:navegacion # pasar de un territorio a otro (no usa el emulador)
npm run test:soporte   # revisión, reportes y avisos automáticos de fallas
npm run test:expulsado # expulsados, rechazados y quien no pidió acceso pueden volver a pedirlo
npm run test:errores   # errores encontrados al revisar la app, uno por caso (se puede correr uno: node e2e-errores.mjs notas)
```

En el computador, `http://localhost:8000/?emu=1` usa el emulador en vez del proyecto real.

## Datos

- `congregaciones/{id}/miembros/{uid}`: nombre, correo, rol.
- `congregaciones/{id}/territorios/{n}`: un documento por territorio con el mapa `m` de marcas (`b-{t}-{n}` manzanas, `p-…` puntos). El territorio 0 guarda los puntos fuera de los territorios.
- `congregaciones/{id}/formas/{n}`: bordes dibujados o cambiados en la app (`g` = geometría GeoJSON como texto, `c`/`r` colores, `s` calles, `por`, `ts`). Si no existe, se usa la forma de `terr.json`.
- `congregaciones/{id}/manzanas/{n}`: manzanas del territorio cambiadas en la app. `b` es un mapa con el número de manzana como clave (así no se puede repetir) y `{g: geometría como texto, p: [lng, lat] del número}` como valor; `por`, `ts`. Si no existe, se usan `mz.json` y los números de `terr.json`.
- `congregaciones/{id}/copia/actual`: la copia de seguridad. `terr` (FeatureCollection de territorios como texto, con `n`, `c`, `r`, `s` y `lp`), `mz` (manzanas por territorio como texto: `{n, g, p, m}`), `nt`, `nm`, `por`, `ts`.
- `congregaciones/{id}/datos/{lugares|capitanes|horario|ausencias}`: datos del programa, cada uno un mapa `m`.
- `congregaciones/{id}/programa/{AAAA-MM}`: `est` (borrador o publicado), `terr` (territorios del mes) y `s` (salidas por id: `f` fecha, `h` hora, `t` territorios, `l`/`ln`/`ld`/`lp` lugar, `c`/`cn` capitán, `x` suspendida). El nombre y la dirección se copian en la salida para que el pasado no cambie.
- `congregaciones/{id}/realidad/{salida}`: lo que pasó (quién dirigió, desde dónde, qué territorio, manzanas, si no se hizo). `notas/{salida}` es para quienes organizan y `avisos/{salida}` es el «No puedo ir».
- `congregaciones/{id}/vueltas/{n}`: `fin` e `ini` de la vuelta actual del territorio y su historial `h`.
- `config/app`: `minBuild`.

Las formas de los territorios y calles (`*.json`) están en este repositorio, que es público. Las marcas y las casas NO PASAR solo viven en Firestore, detrás del inicio de sesión.

## Temas

Menú ☰ → Temas. **Oscuro** es el tema por defecto; los demás son **Claro**, **Radar** (negros y grises, como el mapa de un videojuego), **Amanecer** (de violeta en el oeste a dorado en el este, por Proverbios 4:18), **Neón**, **Plano** (de arquitecto), **Papel** (mapa antiguo) y **Alto contraste** (letras más grandes, para el sol). Cada persona elige el suyo: se guarda en el equipo (`localStorage` `senda-tema`) y se aplica antes de pintar la página.

Para agregar un tema: su paleta del mapa en `PAL`, sus variables en `:root[data-theme=…]`, su nombre en `TEMAS` y el color de la barra del teléfono en `TCOL`, en el `<head>` (todo en index.html). Prueba: `npm run test:temas` en `dev/`.
