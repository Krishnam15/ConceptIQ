import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import {
  auth,
  formatFirestoreQuotaNotice,
  googleProvider,
  isQuotaExceededError,
} from '../lib/firebase';
import {
  deleteSavedAssessmentWithReports,
  subscribeToUserAssessments,
} from '../services/firestore.service';
import type { AssessmentEvaluation } from '../types/assessment';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  savedAssessments: AssessmentEvaluation[];
  savedAssessmentIds: ReadonlySet<string>;
  isLoadingHistory: boolean;
  historyError: string | null;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  deleteAssessmentFromHistory: (assessmentId: string) => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [savedAssessments, setSavedAssessments] = useState<AssessmentEvaluation[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Only attach Firestore listeners after auth is ready and a verified user is signed in.
  useEffect(() => {
    if (!authReady || !user) {
      setSavedAssessments([]);
      setIsLoadingHistory(false);
      setHistoryError(null);
      return;
    }

    setIsLoadingHistory(true);
    setHistoryError(null);

    const unsubscribe = subscribeToUserAssessments(
      user.uid,
      (items) => {
        setSavedAssessments(items);
        setIsLoadingHistory(false);
        setHistoryError(null);
      },
      (error) => {
        setIsLoadingHistory(false);
        if (isQuotaExceededError(error)) {
          setHistoryError(formatFirestoreQuotaNotice(error));
        } else {
          setHistoryError('Unable to sync saved assessments from Firestore right now.');
        }
      },
    );

    return unsubscribe;
  }, [authReady, user]);

  const savedAssessmentIds = useMemo(
    () => new Set(savedAssessments.map((item) => item.assessmentId)),
    [savedAssessments],
  );

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      return credential.user;
    } catch (error: unknown) {
      const errCode = (error as { code?: string })?.code;
      if (
        errCode === 'auth/popup-closed-by-user' ||
        errCode === 'auth/cancelled-popup-request'
      ) {
        return null;
      }
      if (errCode === 'auth/popup-blocked') {
        setAuthError(
          'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.',
        );
        return null;
      }
      setAuthError('Unable to complete Google sign-in. Please try again.');
      return null;
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async (): Promise<void> => {
    setAuthError(null);
    try {
      await signOut(auth);
    } catch {
      setAuthError('Unable to sign out right now. Please try again.');
    }
  }, []);

  const deleteAssessmentFromHistory = useCallback(
    async (assessmentId: string): Promise<void> => {
      if (!user) {
        return;
      }
      setHistoryError(null);
      try {
        await deleteSavedAssessmentWithReports(assessmentId, user.uid);
      } catch (error) {
        if (isQuotaExceededError(error)) {
          setHistoryError(formatFirestoreQuotaNotice(error));
        } else {
          setHistoryError('Unable to delete the saved assessment right now.');
        }
      }
    },
    [user],
  );

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const value = useMemo<FirebaseContextValue>(
    () => ({
      user,
      authReady,
      isSigningIn,
      authError,
      savedAssessments,
      savedAssessmentIds,
      isLoadingHistory,
      historyError,
      signInWithGoogle,
      signOutUser,
      deleteAssessmentFromHistory,
      clearAuthError,
    }),
    [
      user,
      authReady,
      isSigningIn,
      authError,
      savedAssessments,
      savedAssessmentIds,
      isLoadingHistory,
      historyError,
      signInWithGoogle,
      signOutUser,
      deleteAssessmentFromHistory,
      clearAuthError,
    ],
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used within a FirebaseProvider.');
  }
  return ctx;
}
