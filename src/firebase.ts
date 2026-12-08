import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  enableIndexedDbPersistence,
  getDocs,
  getFirestore,
  runTransaction,
} from 'firebase/firestore';
import legacyAppletConfig from '../firebase-applet-config.json';

export const gradeDescarrego2Config = {
  projectId: 'grade-descarrego-2',
  appId: '1:779328898750:web:05d30cb5c9c6f0445dc0ef',
  apiKey: 'AIzaSyCXqas8b9uQPxuip8An57ZAH3yCrg6iphM',
  authDomain: 'grade-descarrego-2.firebaseapp.com',
  storageBucket: 'grade-descarrego-2.firebasestorage.app',
};

const app = initializeApp(gradeDescarrego2Config);
export const db = getFirestore(app);
export const auth = getAuth(app);

const userManagementApp = initializeApp(gradeDescarrego2Config, 'user-management');
const userManagementAuth = getAuth(userManagementApp);

enableIndexedDbPersistence(db).catch((err) => {
  if (err.code === 'failed-precondition') {
    console.log('Multiple tabs open, persistence can only be enabled in one tab at a time.');
  } else if (err.code === 'unimplemented') {
    console.log('The current browser does not support all of the features required to enable persistence.');
  }
});

export async function createManagedAuthUser(email: string, password: string): Promise<string> {
  const credential = await createUserWithEmailAndPassword(userManagementAuth, email, password);
  await signOut(userManagementAuth);
  return credential.user.uid;
}

export async function bootstrapAdminProfile(uid: string, email: string, name: string): Promise<void> {
  const bootstrapRef = doc(db, 'system', 'bootstrap');
  const userRef = doc(db, 'users', uid);
  const adminPermissions = [
    'manage_vehicles',
    'manage_products',
    'manage_users',
    'manage_responsibles',
    'manage_roles',
    'view_dashboard',
    'view_tv',
  ];

  await runTransaction(db, async (tx) => {
    const [bootstrapSnap, userSnap] = await Promise.all([
      tx.get(bootstrapRef),
      tx.get(userRef),
    ]);
    if (bootstrapSnap.exists() || userSnap.exists()) {
      throw new Error('A configuração inicial já foi concluída ou este perfil já existe.');
    }
    const now = new Date().toISOString();
    tx.set(bootstrapRef, {
      admin_uid: uid,
      created_at: now,
    });
    tx.set(userRef, {
      email,
      name,
      role: 'admin',
      role_id: 'admin',
      permissions: adminPermissions,
      active: true,
      must_change_password: false,
      created_at: now,
    });
  });
}

// Conexão somente-leitura para restaurar veículos do sistema legado
const legacyApp = initializeApp(
  {
    apiKey: legacyAppletConfig.apiKey,
    authDomain: legacyAppletConfig.authDomain,
    projectId: legacyAppletConfig.projectId,
  },
  'legacy-vehicle-source'
);
const legacyDb = getFirestore(legacyApp, legacyAppletConfig.firestoreDatabaseId);

export async function fetchLegacyVehicles(): Promise<{ id: string; data: Record<string, any> }[]> {
  const snap = await getDocs(collection(legacyDb, 'vehicles'));
  return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
}
