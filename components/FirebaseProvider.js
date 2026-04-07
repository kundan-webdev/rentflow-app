"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut as firebaseSignOut,
} from "firebase/auth";
import { enableMultiTabIndexedDbPersistence } from "firebase/firestore";
import { auth, db, googleProvider } from "@/lib/firebase";

const FirebaseContext = createContext(null);

function toReadableAuthError(error) {
  const code = error?.code || "";

  if (code === "auth/configuration-not-found") {
    return "Firebase Auth configuration missing. Firebase Console > Authentication > Sign-in method me Google enable karo, phir Authorized domains me localhost add karo.";
  }

  if (code === "auth/unauthorized-domain") {
    return "Current domain authorized nahi hai. Firebase Console > Authentication > Settings > Authorized domains me is domain ko add karo.";
  }

  if (code === "auth/popup-blocked") {
    return "Popup blocked by browser. Popups allow karke dobara try karo.";
  }

  if (code === "auth/popup-closed-by-user") {
    return "Sign-in popup close ho gaya. Dobara try karo.";
  }

  return error?.message || "Authentication failed.";
}

export function FirebaseProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    async function setupPersistence() {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch (error) {
        console.warn("Auth persistence setup failed.", error);
      }

      try {
        await enableMultiTabIndexedDbPersistence(db);
      } catch (error) {
        const code = error?.code || "";
        if (code !== "failed-precondition" && code !== "unimplemented") {
          console.warn("Firestore offline cache setup failed.", error);
        }
      }
    }

    setupPersistence();
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError("");
    setActionLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(toReadableAuthError(error));
    } finally {
      setActionLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError("");
    setActionLoading(true);
    try {
      await firebaseSignOut(auth);
    } catch (error) {
      setAuthError(toReadableAuthError(error));
    } finally {
      setActionLoading(false);
    }
  }, []);

  const value = useMemo(
    () => ({
      currentUser,
      loading,
      actionLoading,
      authError,
      signInWithGoogle,
      signOut,
    }),
    [actionLoading, authError, currentUser, loading, signInWithGoogle, signOut],
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
}

export function useFirebase() {
  const context = useContext(FirebaseContext);
  if (!context) {
    throw new Error("useFirebase must be used inside FirebaseProvider.");
  }
  return context;
}
