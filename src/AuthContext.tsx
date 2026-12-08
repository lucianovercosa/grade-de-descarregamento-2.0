import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, bootstrapAdminProfile, db } from './firebase';

export type UserRole = 'admin' | 'empilhador' | 'mro' | 'tv';

export interface UserData {
  uid: string;
  email: string;
  role: string;
  name: string;
  must_change_password?: boolean;
  permissions?: string[];
}

interface AuthContextType {
  user: UserData | null;
  loading: boolean;
  bootstrapRequired: boolean;
  hasPermission: (perm: string) => boolean;
  login: (emailOrUsername: string, password: string) => Promise<void>;
  logout: () => void;
  bootstrapAdmin: (name: string) => Promise<void>;
}

const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: [
    'manage_vehicles',
    'manage_products',
    'manage_users',
    'manage_responsibles',
    'manage_roles',
    'view_dashboard',
    'view_tv',
  ],
  empilhador: ['manage_vehicles', 'view_dashboard'],
  mro: ['manage_vehicles', 'view_dashboard'],
  tv: ['view_tv'],
};

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  bootstrapRequired: false,
  hasPermission: () => false,
  login: async () => {},
  logout: () => {},
  bootstrapAdmin: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserData | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootstrapRequired, setBootstrapRequired] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUser(null);
        setLoading(false);
        return;
      }

      try {
        const userSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (!userSnap.exists()) {
          const bootstrapSnap = await getDoc(doc(db, 'system', 'bootstrap'));
          if (!bootstrapSnap.exists()) {
            setBootstrapRequired(true);
            setUser(null);
            setLoading(false);
            return;
          }
          setUser(null);
          await signOut(auth);
          setLoading(false);
          return;
        }

        const profile = userSnap.data();
        if (profile.active !== true) {
          setUser(null);
          await signOut(auth);
          setLoading(false);
          return;
        }

        setBootstrapRequired(false);
        const role = String(profile.role || '').toLowerCase();
        const roleId = String(profile.role_id || role.replace(/\s+/g, '-'));
        let roleData: any = null;
        if (roleId) {
          try {
            const roleSnap = await getDoc(doc(db, 'roles', roleId));
            roleData = roleSnap.exists() ? roleSnap.data() : null;
          } catch {
            roleData = null;
          }
        }

        let permissions: string[] = [];
        if (Array.isArray(profile.permissions)) {
          permissions = profile.permissions;
        } else if (Array.isArray(roleData?.permissions)) {
          permissions = roleData.permissions;
        } else if (typeof roleData?.permissions === 'string') {
          try {
            permissions = JSON.parse(roleData.permissions);
          } catch {
            permissions = DEFAULT_ROLE_PERMISSIONS[role] || [];
          }
        } else {
          permissions = DEFAULT_ROLE_PERMISSIONS[role] || [];
        }

        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email || profile.email || '',
          role,
          name: profile.name || firebaseUser.displayName || firebaseUser.email || 'Usuário',
          must_change_password: !!profile.must_change_password,
          permissions,
        });
      } catch (err) {
        console.error('Não foi possível carregar o perfil do usuário:', err);
        setUser(null);
        await signOut(auth);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const login = async (emailOrUsername: string, password: string) => {
    const email = emailOrUsername.includes('@')
      ? emailOrUsername.trim()
      : `${emailOrUsername.replace(/\s/g, '').toLowerCase()}@local.com`;
    await signInWithEmailAndPassword(auth, email, password);
  };

  const bootstrapAdmin = async (name: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser?.email) {
      throw new Error('Sessão expirada. Entre novamente.');
    }
    await bootstrapAdminProfile(currentUser.uid, currentUser.email, name);
    setBootstrapRequired(false);
    setUser({
      uid: currentUser.uid,
      email: currentUser.email,
      role: 'admin',
      name,
      permissions: DEFAULT_ROLE_PERMISSIONS.admin,
    });
  };

  const logout = () => {
    signOut(auth);
    setUser(null);
    setBootstrapRequired(false);
  };

  const hasPermission = (perm: string) => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    return !!(user.permissions && user.permissions.includes(perm));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        bootstrapRequired,
        hasPermission,
        login,
        logout,
        bootstrapAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
