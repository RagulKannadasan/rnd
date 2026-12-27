import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import { getStorage } from "firebase/storage";

const REQUIRED_ENV = [
  ['REACT_APP_FIREBASE_API_KEY', process.env.REACT_APP_FIREBASE_API_KEY],
  ['REACT_APP_FIREBASE_AUTH_DOMAIN', process.env.REACT_APP_FIREBASE_AUTH_DOMAIN],
  ['REACT_APP_FIREBASE_PROJECT_ID', process.env.REACT_APP_FIREBASE_PROJECT_ID],
  ['REACT_APP_FIREBASE_STORAGE_BUCKET', process.env.REACT_APP_FIREBASE_STORAGE_BUCKET],
  ['REACT_APP_FIREBASE_MESSAGING_SENDER_ID', process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID],
  ['REACT_APP_FIREBASE_APP_ID', process.env.REACT_APP_FIREBASE_APP_ID],
];

const missingFirebaseEnvVars = REQUIRED_ENV.filter(([, val]) => !val).map(([key]) => key);

const firebaseConfig = {
  apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.REACT_APP_FIREBASE_APP_ID,
  measurementId: process.env.REACT_APP_FIREBASE_MEASUREMENT_ID,
};

let app = null;
let auth = null;
let db = null;
let storage = null;

if (missingFirebaseEnvVars.length === 0) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  try {
    // Persistent multi-tab IndexedDB cache drastically reduces repeat Firestore reads and speeds up navigation
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // Fallback cleanly in environments without IndexedDB (e.g. restricted private windows)
    db = getFirestore(app);
  }
  storage = getStorage(app);
} else {
  console.error('Missing required Firebase environment variables:', missingFirebaseEnvVars.join(', '));
}

export { app, auth, db, storage, missingFirebaseEnvVars };
