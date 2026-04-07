import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore, initializeFirestore } from "firebase/firestore";

export const firebaseConfig = {
  apiKey: "AIzaSyD7cyUvQf-Rt_YN92fdlq4Nl28i9DrohvI",
  authDomain: "rentflow-af632.firebaseapp.com",
  projectId: "rentflow-af632",
  storageBucket: "rentflow-af632.firebasestorage.app",
  messagingSenderId: "652623853973",
  appId: "1:652623853973:web:ab6a59f425fb9a8a661e9c",
  measurementId: "G-6G4FFG9FBP",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
let db;
try {
  db = initializeFirestore(app, {
    experimentalAutoDetectLongPolling: true,
    useFetchStreams: false,
  });
} catch (_error) {
  db = getFirestore(app);
}
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export { app, db, auth, googleProvider };
