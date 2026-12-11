// Configuración de Senda (proyecto Firebase senda-ochagavia).
// 1. Crea un proyecto en https://console.firebase.google.com (gratis, sin tarjeta).
// 2. En "Configuración del proyecto" > "Tus apps", agrega una app Web y copia aquí el objeto firebaseConfig.
// Mientras "firebase" sea null, la app funciona como antes: las marcas quedan solo en este dispositivo.
// Estos datos no son secretos: lo que protege la información son las reglas de seguridad (dev/firestore.rules).
window.TERR_CONFIG = {
  firebase: {
    apiKey: 'AIzaSyD0EWwpvE3FrUfXoagOtBaj6b9UDzRSG54',
    authDomain: 'senda-ochagavia.firebaseapp.com',
    projectId: 'senda-ochagavia',
    storageBucket: 'senda-ochagavia.firebasestorage.app',
    messagingSenderId: '14541772528',
    appId: '1:14541772528:web:319023a6608128f70b9435'
  },
  congregacion: 'ochagavia'
};

// Solo para pruebas en el computador con el emulador de Firebase (http://localhost:...?emu=1).
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emu')) {
  window.TERR_CONFIG.firebase = { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-territorios', appId: 'demo' };
  window.TERR_CONFIG.emulador = true;
}
