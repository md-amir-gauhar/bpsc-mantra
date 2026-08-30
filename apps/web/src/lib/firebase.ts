import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
    GoogleAuthProvider,
    browserLocalPersistence,
    getAuth,
    setPersistence,
    signInWithPopup,
    signOut,
    type Auth,
} from 'firebase/auth';

const config = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

/** Lets the app boot (and use the dev token) before Firebase is configured. */
export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

export function getFirebaseAuth(): Auth {
    if (!firebaseConfigured) {
        throw new Error('Firebase is not configured — set VITE_FIREBASE_* in apps/web/.env');
    }
    if (!auth) {
        app = initializeApp(config);
        auth = getAuth(app);
        void setPersistence(auth, browserLocalPersistence);
    }
    return auth;
}

export async function signInWithGoogle() {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return signInWithPopup(getFirebaseAuth(), provider);
}

export async function firebaseSignOut() {
    if (!firebaseConfigured) return;
    await signOut(getFirebaseAuth());
}
