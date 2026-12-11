# Senda

Senda (Proverbios 4:18) es una app web instalable (PWA). Su primera parte es el mapa de territorios de la congregación Ochagavía: con los 45 territorios de la congregación sobre las calles reales: ubicación en vivo, marcas de manzanas y casas NO PASAR. Calles © colaboradores de OpenStreetMap; huellas de edificios de Overture Maps.

Sin configurar Firebase funciona como siempre: las marcas quedan solo en el teléfono. Con Firebase configurado, las marcas se comparten en vivo con las personas aprobadas, según su rol.

## Roles

| Rol | Puede |
| --- | --- |
| Pendiente | Nada: ve "Esperando aprobación" hasta que un anciano lo acepte |
| Publicador | Ver territorios, manzanas, puntos y marcas en vivo |
| Capitán (`conductor`) | Además marcar manzanas, agregar puntos y casas NO PASAR |
| Anciano (`admin`) | Todo lo anterior y además invitar, aceptar solicitudes, cambiar niveles y expulsar (menú ☰ → Personas) |
| Dev (`dev`) | Lo mismo que Anciano, pero nadie puede cambiarle el nivel ni expulsarlo desde la app. Se asigna solo desde la consola de Firebase. |

Invitaciones: el anciano crea un enlace con el nivel ya elegido (menú ☰ → Invitar a alguien). Quien lo abre y entra con Google envía su solicitud sola; el anciano la acepta con un toque. Sin enlace, la persona toca "Pedir acceso". Expulsar borra su ficha: pierde el acceso al instante y tiene que pedirlo de nuevo.

Las reglas de seguridad (`dev/firestore.rules`) hacen cumplir esto en el servidor.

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
```

En el computador, `http://localhost:8000/?emu=1` usa el emulador en vez del proyecto real.

## Datos

- `congregaciones/{id}/miembros/{uid}`: nombre, correo, rol.
- `congregaciones/{id}/territorios/{n}`: un documento por territorio con el mapa `m` de marcas (`b-{t}-{n}` manzanas, `p-…` puntos). El territorio 0 guarda los puntos fuera de los territorios.
- `config/app`: `minBuild`.

Las formas de los territorios y calles (`*.json`) están en este repositorio, que es público. Las marcas y las casas NO PASAR solo viven en Firestore, detrás del inicio de sesión.
