import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  enableIndexedDbPersistence,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  runTransaction,
  writeBatch,
  type Firestore,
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

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'public_status', 'connection-check'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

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

// Conexão com o banco nativo do AI Studio (firebase-applet-config.json)
const legacyApp = initializeApp(
  {
    apiKey: legacyAppletConfig.apiKey,
    authDomain: legacyAppletConfig.authDomain,
    projectId: legacyAppletConfig.projectId,
    appId: legacyAppletConfig.appId,
  },
  'legacy-vehicle-source'
);
export const aiStudioDb = getFirestore(legacyApp, legacyAppletConfig.firestoreDatabaseId);
export const aiStudioAuth = getAuth(legacyApp);
export const aiStudioDatabaseId = legacyAppletConfig.firestoreDatabaseId;

export function subscribeAiStudioAuth(cb: (user: User | null) => void) {
  return onAuthStateChanged(aiStudioAuth, cb);
}

export async function signInAiStudioGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(aiStudioAuth, provider);
  return result.user;
}

export async function signOutAiStudio(): Promise<void> {
  await signOut(aiStudioAuth);
}

export const ALL_SYNC_COLLECTIONS = [
  'vehicles',
  'products',
  'responsibles',
  'roles',
  'users',
  'public_status',
  'chat_messages',
  'system',
] as const;

export type SyncCollectionName = (typeof ALL_SYNC_COLLECTIONS)[number];

export interface CollectionSyncResult {
  collection: string;
  readCount: number;
  writtenCount: number;
  skippedCount: number;
}

function isPermissionDeniedError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '').toLowerCase();
  return code.includes('permission-denied') || msg.includes('missing or insufficient permissions');
}

function sanitizeRecordForRules(collectionName: string, rec: { id: string; data: Record<string, any> }) {
  const data = { ...rec.data };
  if (collectionName === 'vehicles') {
    data.plate = String(data.plate || 'SEM-PLACA').slice(0, 64);
    data.progress_status = String(data.progress_status || 'TRIAGEM').slice(0, 64);
    data.progress_percent = Number.isFinite(Number(data.progress_percent))
      ? Math.min(100, Math.max(0, Number(data.progress_percent)))
      : 10;
  } else if (collectionName === 'products') {
    data.code = String(data.code || rec.id || '0').slice(0, 128);
    data.description = String(data.description ?? '').slice(0, 1000);
  } else if (collectionName === 'users') {
    data.name = String(data.name || data.username || data.email || 'Usuário').slice(0, 200);
    data.role = String(data.role || 'empilhador').slice(0, 64);
    data.active = typeof data.active === 'boolean' ? data.active : true;
  } else if (collectionName === 'roles') {
    data.name = String(data.name || rec.id || 'Função').slice(0, 100);
    if (!Array.isArray(data.permissions)) {
      try {
        data.permissions = typeof data.permissions === 'string' ? JSON.parse(data.permissions) : [];
      } catch {
        data.permissions = [];
      }
    }
    data.permissions = data.permissions.map((p: any) => String(p)).slice(0, 50);
  } else if (collectionName === 'responsibles') {
    data.name = String(data.name || rec.id || 'Responsável').slice(0, 200);
  } else if (collectionName === 'chat_messages') {
    data.text = String(data.text || '-').slice(0, 4000);
    data.user_id = String(data.user_id || 'system').slice(0, 128);
    data.user_name = String(data.user_name || 'Usuário').slice(0, 200);
  } else if (collectionName === 'public_status') {
    data.plate = String(data.plate || 'SEM-PLACA').slice(0, 64);
    data.progress_status = String(data.progress_status || 'TRIAGEM').slice(0, 64);
    data.progress_percent = Number.isFinite(Number(data.progress_percent))
      ? Math.min(100, Math.max(0, Number(data.progress_percent)))
      : 10;
  }
  return { id: rec.id, data };
}

function assertAiStudioOwner() {
  const aiEmail = aiStudioAuth.currentUser?.email?.toLowerCase();
  if (!aiEmail) {
    throw new Error('Conecte sua conta Google (lucianovercosa@gmail.com) no AI Studio antes de continuar.');
  }
  if (aiEmail !== 'lucianovercosa@gmail.com') {
    throw new Error(
      `Conta Google conectada (${aiEmail}) não é a proprietária autorizada (lucianovercosa@gmail.com).`
    );
  }
}

function buildPublicStatusFromVehicle(id: string, data: Record<string, any>) {
  return {
    id: String(data.public_token),
    data: {
      vehicle_id: id,
      public_token: String(data.public_token),
      daily_sequence: data.daily_sequence ?? 0,
      plate: String(data.plate || 'SEM-PLACA').slice(0, 64),
      driver: String(data.driver || ''),
      supplier: String(data.supplier || ''),
      forklift_name: String(data.forklift_name || ''),
      invoice_number: String(data.invoice_number || ''),
      progress_status: String(data.progress_status || 'TRIAGEM').slice(0, 64),
      progress_percent: Number.isFinite(Number(data.progress_percent))
        ? Math.min(100, Math.max(0, Number(data.progress_percent)))
        : 10,
      attachments: Array.isArray(data.attachments) ? data.attachments : [],
      updated_at: String(data.updated_at || new Date().toISOString()),
    },
  };
}

async function readCollectionSafely(
  sourceDb: Firestore,
  collName: string,
  cachedVehicles: { id: string; data: Record<string, any> }[]
): Promise<{ id: string; data: Record<string, any> }[]> {
  try {
    const snap = await getDocs(collection(sourceDb, collName));
    return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  } catch (err) {
    if (!isPermissionDeniedError(err)) {
      throw err;
    }

    if (collName === 'system') {
      try {
        const bootSnap = await getDoc(doc(sourceDb, 'system', 'bootstrap'));
        return bootSnap.exists() ? [{ id: 'bootstrap', data: bootSnap.data() }] : [];
      } catch {
        return [];
      }
    }

    if (collName === 'public_status') {
      return cachedVehicles
        .filter((v) => v.data?.public_token)
        .map((v) => buildPublicStatusFromVehicle(v.id, v.data));
    }

    throw err;
  }
}

async function writeRecordsInBatches(
  targetDb: Firestore,
  collectionName: string,
  records: { id: string; data: Record<string, any> }[],
  overwriteExisting: boolean
): Promise<{ writtenCount: number; skippedCount: number }> {
  let existingIds = new Set<string>();
  if (!overwriteExisting) {
    try {
      const existingSnap = await getDocs(collection(targetDb, collectionName));
      existingIds = new Set(existingSnap.docs.map((d) => d.id));
    } catch (err) {
      if (!isPermissionDeniedError(err)) throw err;
    }
  }

  const sanitized = records.map((r) => sanitizeRecordForRules(collectionName, r));
  const toWrite = sanitized.filter((rec) => overwriteExisting || !existingIds.has(rec.id));
  const skippedCount = sanitized.length - toWrite.length;

  const CHUNK_SIZE = 350;
  for (let i = 0; i < toWrite.length; i += CHUNK_SIZE) {
    const chunk = toWrite.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(targetDb);
    chunk.forEach((rec) => {
      const ref = doc(targetDb, collectionName, rec.id);
      batch.set(ref, rec.data);
    });
    try {
      await batch.commit();
    } catch (err: any) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(`Permissão negada ou falha ao gravar na coleção "${collectionName}": ${detail}`);
    }
  }

  return { writtenCount: toWrite.length, skippedCount };
}

export async function cloneFullDatabase(
  direction: 'grade2_to_aistudio' | 'aistudio_to_grade2',
  options?: {
    collections?: readonly string[];
    overwriteExisting?: boolean;
    onProgress?: (msg: string) => void;
  }
): Promise<CollectionSyncResult[]> {
  assertAiStudioOwner();

  const sourceDb = direction === 'grade2_to_aistudio' ? db : aiStudioDb;
  const targetDb = direction === 'grade2_to_aistudio' ? aiStudioDb : db;
  const collectionsToSync = options?.collections || ALL_SYNC_COLLECTIONS;
  const overwriteExisting = options?.overwriteExisting ?? false;

  const results: CollectionSyncResult[] = [];
  let cachedVehicles: { id: string; data: Record<string, any> }[] = [];

  for (const collName of collectionsToSync) {
    options?.onProgress?.(`Lendo coleção "${collName}"...`);
    const records = await readCollectionSafely(sourceDb, collName, cachedVehicles);
    if (collName === 'vehicles') {
      cachedVehicles = records;
    }

    if (records.length === 0) {
      results.push({ collection: collName, readCount: 0, writtenCount: 0, skippedCount: 0 });
      continue;
    }

    options?.onProgress?.(`Gravando ${records.length} registro(s) em "${collName}"...`);
    const { writtenCount, skippedCount } = await writeRecordsInBatches(
      targetDb,
      collName,
      records,
      overwriteExisting
    );

    results.push({
      collection: collName,
      readCount: records.length,
      writtenCount,
      skippedCount,
    });
  }

  return results;
}

export async function exportFullDatabaseSnapshot(): Promise<{
  exportedAt: string;
  sourceProject: string;
  collections: Record<string, { id: string; data: Record<string, any> }[]>;
}> {
  const collectionsData: Record<string, { id: string; data: Record<string, any> }[]> = {};
  let cachedVehicles: { id: string; data: Record<string, any> }[] = [];
  for (const collName of ALL_SYNC_COLLECTIONS) {
    const records = await readCollectionSafely(db, collName, cachedVehicles);
    if (collName === 'vehicles') cachedVehicles = records;
    collectionsData[collName] = records;
  }

  return {
    exportedAt: new Date().toISOString(),
    sourceProject: gradeDescarrego2Config.projectId,
    collections: collectionsData,
  };
}

export async function importDatabaseFromJson(
  payload: any,
  target: 'grade2' | 'aistudio',
  overwriteExisting: boolean,
  onProgress?: (msg: string) => void
): Promise<CollectionSyncResult[]> {
  if (target === 'aistudio') {
    assertAiStudioOwner();
  }

  const targetDb = target === 'aistudio' ? aiStudioDb : db;
  const results: CollectionSyncResult[] = [];

  if (Array.isArray(payload)) {
    const vehicleRecords = payload
      .filter((v) => v && typeof v === 'object')
      .map((v) => {
        const { id, ...rest } = v;
        const docId = String(
          id || v.public_token || `${v.plate || 'veh'}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        );
        return { id: docId, data: rest };
      });

    onProgress?.(`Importando ${vehicleRecords.length} veículo(s) para "vehicles"...`);
    const vRes = await writeRecordsInBatches(targetDb, 'vehicles', vehicleRecords, overwriteExisting);
    results.push({
      collection: 'vehicles',
      readCount: vehicleRecords.length,
      writtenCount: vRes.writtenCount,
      skippedCount: vRes.skippedCount,
    });

    const publicRecords = vehicleRecords
      .filter((r) => r.data.public_token)
      .map((r) => buildPublicStatusFromVehicle(r.id, r.data));

    if (publicRecords.length > 0) {
      onProgress?.(`Sincronizando ${publicRecords.length} registro(s) de monitoramento...`);
      const pRes = await writeRecordsInBatches(targetDb, 'public_status', publicRecords, overwriteExisting);
      results.push({
        collection: 'public_status',
        readCount: publicRecords.length,
        writtenCount: pRes.writtenCount,
        skippedCount: pRes.skippedCount,
      });
    }

    return results;
  }

  if (payload && typeof payload === 'object' && payload.collections && typeof payload.collections === 'object') {
    for (const [collName, docs] of Object.entries(payload.collections)) {
      if (!Array.isArray(docs)) continue;
      const records = docs
        .filter((d: any) => d && d.id && d.data && typeof d.data === 'object')
        .map((d: any) => ({ id: String(d.id), data: d.data }));

      onProgress?.(`Importando ${records.length} registro(s) em "${collName}"...`);
      const res = await writeRecordsInBatches(targetDb, collName, records, overwriteExisting);
      results.push({
        collection: collName,
        readCount: records.length,
        writtenCount: res.writtenCount,
        skippedCount: res.skippedCount,
      });
    }
    return results;
  }

  throw new Error('Formato de arquivo JSON inválido. Use o Backup JSON do sistema ou o Backup Completo.');
}

export async function fetchLegacyVehicles(): Promise<{ id: string; data: Record<string, any> }[]> {
  try {
    const snap = await getDocs(collection(aiStudioDb, 'vehicles'));
    return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'vehicles');
  }
}
