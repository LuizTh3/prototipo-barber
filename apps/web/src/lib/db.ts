// Firestore separado de lib/firebase.ts: só o painel importa este módulo,
// então a página pública não carrega o SDK do Firestore (bundle bem menor).
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { app, useEmulators } from './firebase';

export const db = getFirestore(app);

if (useEmulators) connectFirestoreEmulator(db, '127.0.0.1', 8080);
