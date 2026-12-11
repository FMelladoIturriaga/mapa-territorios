// Configuración de la app de territorios.
// 1. Crea un proyecto en https://console.firebase.google.com (gratis, sin tarjeta).
// 2. En "Configuración del proyecto" > "Tus apps", agrega una app Web y copia aquí el objeto firebaseConfig.
// Mientras "firebase" sea null, la app funciona como antes: las marcas quedan solo en este dispositivo.
// Estos datos no son secretos: lo que protege la información son las reglas de seguridad (dev/firestore.rules).
window.TERR_CONFIG = {
  firebase: null,
  congregacion: 'ochagavia'
};

// Solo para pruebas en el computador con el emulador de Firebase (http://localhost:...?emu=1).
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emu')) {
  window.TERR_CONFIG.firebase = { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-territorios', appId: 'demo' };
  window.TERR_CONFIG.emulador = true;
}
