// Firebase SDK empaquetado para la app (se genera fb.js con: npm run build)
export { initializeApp } from 'firebase/app';
export { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signInWithCredential, onAuthStateChanged, signOut, connectAuthEmulator, browserLocalPersistence, setPersistence, indexedDBLocalPersistence, initializeAuth, browserPopupRedirectResolver } from 'firebase/auth';
export { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, doc, collection, onSnapshot, setDoc, updateDoc, deleteDoc, deleteField, getDocs, query, where, orderBy, limit, FieldPath, serverTimestamp, waitForPendingWrites } from 'firebase/firestore';
