import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  deleteDoc,
  writeBatch,
  runTransaction,
} from 'firebase/firestore';

export const API_URL = '/api';

export function getToken() {
  return localStorage.getItem('token');
}
export function setToken(token: string) {
  localStorage.setItem('token', token);
}
export function clearToken() {
  localStorage.removeItem('token');
}

function getCollectionFromEndpoint(endpoint: string) {
  const parts = endpoint.split('/').filter(Boolean);
  if (parts.length === 1) return { coll: parts[0], id: null };
  if (parts.length === 2) return { coll: parts[0], id: parts[1] };
  return { coll: null, id: null };
}

function buildPublicStatusPayload(vehicle: any, vehicleId?: string) {
  return {
    vehicle_id: vehicleId || vehicle.id,
    public_token: vehicle.public_token,
    daily_sequence: vehicle.daily_sequence,
    plate: vehicle.plate,
    driver: vehicle.driver || '',
    supplier: vehicle.supplier || '',
    forklift_name: vehicle.forklift_name || '',
    invoice_number: vehicle.invoice_number || '',
    progress_status: vehicle.progress_status,
    progress_percent: vehicle.progress_percent,
    attachments: vehicle.attachments || [],
    updated_at: vehicle.updated_at || new Date().toISOString(),
  };
}

async function syncPublicStatus(vehicle: any, vehicleId?: string) {
  if (vehicle?.public_token) {
    try {
      await setDoc(doc(db, 'public_status', vehicle.public_token), buildPublicStatusPayload(vehicle, vehicleId));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `public_status/${vehicle.public_token}`);
    }
  }
}

export const api = {
  get: async (endpoint: string): Promise<any> => {
    if (endpoint.includes('/auth/')) {
      throw new Error('Use Firebase Authentication for sign-in.');
    }

    const { coll, id } = getCollectionFromEndpoint(endpoint);
    if (!coll) return [];

    if (id) {
      try {
        const d = await getDoc(doc(db, coll, id));
        return d.exists() ? { id: d.id, ...d.data() } : null;
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `${coll}/${id}`);
      }
    } else {
      try {
        const snap = await getDocs(collection(db, coll));
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, coll);
      }
    }
  },

  getPublicVehicle: async (token: string): Promise<any> => {
    try {
      const publicSnap = await getDoc(doc(db, 'public_status', token));
      if (publicSnap.exists()) {
        return publicSnap.data();
      }
      return null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `public_status/${token}`);
    }
  },

  post: async (endpoint: string, body: any): Promise<any> => {
    if (endpoint.includes('/auth/')) {
      throw new Error('Use Firebase Authentication for sign-in.');
    }

    if (endpoint === '/products/batch') {
      try {
        const batch = writeBatch(db);
        body.items.forEach((item: any) => {
          const docId = item.id ? String(item.id) : undefined;
          const ref = docId ? doc(db, 'products', docId) : doc(collection(db, 'products'));
          const { id, ...data } = item;
          batch.set(ref, data);
        });
        await batch.commit();
        return { success: true, count: body.items.length };
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'products');
      }
    }

    const { coll } = getCollectionFromEndpoint(endpoint);
    if (!coll) return null;

    const dataToSave = { ...body };
    const docId = body.id ? String(body.id) : null;
    const ref = docId ? doc(db, coll, docId) : doc(collection(db, coll));
    if (docId) {
      delete dataToSave.id;
    }

    try {
      await setDoc(ref, dataToSave);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `${coll}/${ref.id}`);
    }
    if (coll === 'vehicles') {
      await syncPublicStatus(dataToSave, ref.id);
    }
    return { id: ref.id, ...dataToSave };
  },

  put: async (endpoint: string, body: any) => {
    if (endpoint.includes('/auth/')) {
      throw new Error('Use Firebase Authentication for account changes.');
    }

    const { coll, id } = getCollectionFromEndpoint(endpoint);
    if (!coll || !id) return null;

    const ref = doc(db, coll, id);
    const dataToSave = { ...body };
    delete dataToSave.id;

    try {
      await setDoc(ref, dataToSave, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${coll}/${id}`);
    }
    if (coll === 'vehicles') {
      try {
        const updatedSnap = await getDoc(ref);
        if (updatedSnap.exists()) {
          await syncPublicStatus(updatedSnap.data(), id);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `${coll}/${id}`);
      }
    }
    return { id, ...dataToSave };
  },

  acceptUnload: async (vehicleId: string, operatorUid: string, operatorName: string): Promise<boolean> => {
    const ref = doc(db, 'vehicles', vehicleId);
    const now = new Date().toISOString();

    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return false;
        const current = snap.data();

        const canStartQueue = ['ANALISE CONCLUIDO', 'AGUARDO DESCARGA'].includes(current.progress_status);
        const canClaimOrphan = current.progress_status === 'EM DESCARREGO' && !current.forklift_user_id;
        if (!canStartQueue && !canClaimOrphan) {
          return false;
        }

        const stagePatch = canStartQueue
          ? {
              progress_status: 'EM DESCARREGO',
              progress_percent: 85,
              unload_started_at: now,
            }
          : {};

        tx.update(ref, {
          forklift_user_id: operatorUid,
          forklift_name: operatorName,
          ...stagePatch,
          updated_at: now,
        });

        if (current.public_token) {
          tx.set(
            doc(db, 'public_status', current.public_token),
            buildPublicStatusPayload(
              {
                ...current,
                ...stagePatch,
                forklift_name: operatorName,
                updated_at: now,
              },
              vehicleId
            )
          );
        }

        return true;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `vehicles/${vehicleId}`);
    }
  },

  finishUnload: async (vehicleId: string, operatorUid: string): Promise<boolean> => {
    const ref = doc(db, 'vehicles', vehicleId);
    const now = new Date().toISOString();

    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return false;
        const current = snap.data();

        if (current.progress_status !== 'EM DESCARREGO' || current.forklift_user_id !== operatorUid) {
          return false;
        }

        tx.update(ref, {
          progress_status: 'RECEBIDO',
          progress_percent: 100,
          finished_at: now,
          updated_at: now,
        });

        if (current.public_token) {
          tx.set(
            doc(db, 'public_status', current.public_token),
            buildPublicStatusPayload(
              {
                ...current,
                progress_status: 'RECEBIDO',
                progress_percent: 100,
                updated_at: now,
              },
              vehicleId
            )
          );
        }

        return true;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `vehicles/${vehicleId}`);
    }
  },

  delete: async (endpoint: string) => {
    const { coll, id } = getCollectionFromEndpoint(endpoint);
    if (!coll) return;

    try {
      if (id) {
        if (coll === 'vehicles') {
          const snap = await getDoc(doc(db, coll, id));
          const token = snap.exists() ? snap.data().public_token : null;
          if (token) {
            await deleteDoc(doc(db, 'public_status', token));
          }
        }
        await deleteDoc(doc(db, coll, id));
      } else {
        const snap = await getDocs(collection(db, coll));
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      return { success: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, id ? `${coll}/${id}` : coll);
    }
  },
};
