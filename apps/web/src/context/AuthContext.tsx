import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { FirebaseError } from 'firebase/app';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  type User as FirebaseUser
} from 'firebase/auth';
import { ApiError, api } from '../lib/api';
import { firebaseAuth } from '../lib/firebase';
import { OWNER_EMAIL, STAFF_ROLES, type Role, type User } from '../lib/types';

interface AuthValue {
  user: User | null;
  loading: boolean;
  refresh: () => Promise<User | null>;
  login: (email: string, password: string) => Promise<User>;
  register: (input: { fullName: string; email: string; password: string; phone?: string }) => Promise<User>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
}

function friendlyFirebaseError(error: unknown): string | null {
  if (!(error instanceof FirebaseError)) return null;
  switch (error.code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email or password is incorrect.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact the atelier.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Choose a stronger password — at least 10 characters.';
    case 'auth/network-request-failed':
      return 'Network error reaching the sign-in service. Check your connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email sign-in is not enabled for this store yet. Contact the atelier.';
    case 'auth/requires-recent-login':
      return 'Please sign in again before changing your password.';
    default:
      return 'Sign-in failed. Please try again.';
  }
}

// Static Hosting rewrites unknown paths to index.html, so a missing API
// answers 200 HTML (invalid_response) or a 404/405/501. Those, and a network
// failure, mean "no backend here" rather than "credentials rejected".
function apiUnavailable(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  return (
    error instanceof ApiError &&
    (error.code === 'invalid_response' || [404, 405, 501].includes(error.status))
  );
}

// The signed token's role claim is issued and signed server-side, so it is
// safe to gate the console UI on it when no API session exists. Firestore
// rules remain the data-level guard.
async function claimsUser(fbUser: FirebaseUser): Promise<User> {
  let token;
  try {
    token = await fbUser.getIdTokenResult(true);
  } catch {
    token = await fbUser.getIdTokenResult();
  }
  const claimed = token.claims.role;
  const email = fbUser.email ?? '';
  const role: Role =
    typeof claimed === 'string' && (STAFF_ROLES as string[]).includes(claimed)
      ? (claimed as Role)
      : email.toLowerCase() === OWNER_EMAIL
        ? 'super_admin'
        : 'customer';
  return {
    id: fbUser.uid,
    email,
    fullName: fbUser.displayName || email.split('@')[0] || 'Staff member',
    phone: fbUser.phoneNumber,
    role
  };
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ user: User | null }>('/api/auth/me');
      setUser(data.user);
      return data.user;
    } catch (error) {
      if (apiUnavailable(error) && firebaseAuth.currentUser) {
        const fallback = await claimsUser(firebaseAuth.currentUser);
        setUser(fallback);
        return fallback;
      }
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, (fbUser) => {
      void (async () => {
        if (!fbUser) {
          setUser(null);
          return;
        }
        try {
          const data = await api<{ user: User | null }>('/api/auth/me');
          if (data.user) {
            setUser(data.user);
            return;
          }
        } catch (error) {
          if (!apiUnavailable(error)) {
            setUser(null);
            return;
          }
        }
        setUser(await claimsUser(fbUser));
      })().finally(() => setLoading(false));
    });
    return unsubscribe;
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      try {
        const idToken = await credential.user.getIdToken();
        const data = await api<{ user: User }>('/api/auth/firebase', { method: 'POST', body: { idToken } });
        setUser(data.user);
        return data.user;
      } catch (error) {
        if (apiUnavailable(error)) {
          const fallback = await claimsUser(credential.user);
          setUser(fallback);
          return fallback;
        }
        throw error;
      }
    } catch (error) {
      await signOut(firebaseAuth).catch(() => undefined);
      const friendly = friendlyFirebaseError(error);
      throw friendly ? new Error(friendly) : error;
    }
  }, []);

  const register = useCallback(
    async (input: { fullName: string; email: string; password: string; phone?: string }) => {
      let credential;
      try {
        credential = await createUserWithEmailAndPassword(firebaseAuth, input.email.trim(), input.password);
      } catch (error) {
        const friendly = friendlyFirebaseError(error);
        throw friendly ? new Error(friendly) : error;
      }
      try {
        const idToken = await credential.user.getIdToken();
        const data = await api<{ user: User }>('/api/auth/register', {
          method: 'POST',
          body: { idToken, fullName: input.fullName, phone: input.phone }
        });
        setUser(data.user);
        return data.user;
      } catch (error) {
        await deleteUser(credential.user).catch(() => undefined);
        await signOut(firebaseAuth).catch(() => undefined);
        throw error;
      }
    },
    []
  );

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const current = firebaseAuth.currentUser;
    if (!current?.email) throw new Error('Sign in again to change your password.');
    try {
      await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, currentPassword));
      await updatePassword(current, newPassword);
    } catch (error) {
      const friendly = friendlyFirebaseError(error);
      throw friendly ? new Error(friendly) : error;
    }
  }, []);

  const logout = useCallback(async () => {
    await Promise.allSettled([signOut(firebaseAuth), api('/api/auth/logout', { method: 'POST' })]);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, refresh, login, register, changePassword, logout }),
    [user, loading, refresh, login, register, changePassword, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}