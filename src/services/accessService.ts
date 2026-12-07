import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  PasswordSlotConfigState,
  SharedDashboardStatePayload,
} from '../types/access';
import {
  CrisisDismissalRecord,
  DailyNarrativeOverrideRecord,
  ToneOverrideRecord,
} from '../types/monitoring';
import { db, handleFirestoreError, OperationType, OWNER_EMAIL } from './firebase';

const PASSCODE_DOMAIN_PREFIX = 'brin-dasbor-v1:';
const NON_PII_OWNER_LABEL = 'Pemilik Dasbor BRIN';

export const isOwnerEmail = (email?: string | null): boolean =>
  typeof email === 'string' && email.trim().toLowerCase() === OWNER_EMAIL;

export async function hashPasscode(rawPassword: string): Promise<string> {
  const normalized = `${PASSCODE_DOMAIN_PREFIX}${rawPassword.trim()}`;
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function fetchOwnerPasswordMeta(): Promise<PasswordSlotConfigState> {
  const path = 'passwordMeta/owner';
  try {
    const ownerSnap = await getDoc(doc(db, 'passwordMeta', 'owner'));
    return {
      ownerEnabled: ownerSnap.exists() ? Boolean(ownerSnap.data().enabled) : false,
      ownerHash: ownerSnap.exists() ? String(ownerSnap.data().activeHash || '') : '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function configureOwnerPassword(
  rawPassword: string
): Promise<PasswordSlotConfigState> {
  const clean = rawPassword.trim();
  if (clean.length < 4 || clean.length > 64) {
    throw new Error('Password harus terdiri dari 4 hingga 64 karakter.');
  }

  const newHash = await hashPasscode(clean);
  const metaPath = 'passwordMeta/owner';

  try {
    const metaRef = doc(db, 'passwordMeta', 'owner');
    const metaSnap = await getDoc(metaRef);
    const oldHash = metaSnap.exists() ? String(metaSnap.data().activeHash || '') : '';

    let oldVaultExists = false;
    if (oldHash && oldHash !== newHash) {
      const oldVaultSnap = await getDoc(doc(db, 'passwordVault', oldHash));
      oldVaultExists = oldVaultSnap.exists();
    }

    const newVaultRef = doc(db, 'passwordVault', newHash);
    const newVaultSnap = await getDoc(newVaultRef);

    const batch = writeBatch(db);

    if (oldHash && oldHash !== newHash && oldVaultExists) {
      batch.update(doc(db, 'passwordVault', oldHash), {
        active: false,
        updatedAt: serverTimestamp(),
      });
    }

    const label = 'Password Pemilik (Full Akses)';

    if (newVaultSnap.exists()) {
      batch.update(newVaultRef, {
        role: 'full_access',
        active: true,
        label,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(newVaultRef, {
        role: 'full_access',
        active: true,
        label,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (metaSnap.exists()) {
      batch.update(metaRef, {
        enabled: true,
        activeHash: newHash,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(metaRef, {
        slot: 'owner',
        enabled: true,
        activeHash: newHash,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return await fetchOwnerPasswordMeta();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, metaPath);
  }
}

export async function disableOwnerPassword(): Promise<PasswordSlotConfigState> {
  const metaPath = 'passwordMeta/owner';
  try {
    const metaRef = doc(db, 'passwordMeta', 'owner');
    const metaSnap = await getDoc(metaRef);
    const oldHash = metaSnap.exists() ? String(metaSnap.data().activeHash || '') : '';

    let oldVaultExists = false;
    if (oldHash) {
      const oldSnap = await getDoc(doc(db, 'passwordVault', oldHash));
      oldVaultExists = oldSnap.exists();
    }

    const batch = writeBatch(db);
    if (oldHash && oldVaultExists) {
      batch.update(doc(db, 'passwordVault', oldHash), {
        active: false,
        updatedAt: serverTimestamp(),
      });
    }

    if (metaSnap.exists()) {
      batch.update(metaRef, {
        enabled: false,
        activeHash: '',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(metaRef, {
        slot: 'owner',
        enabled: false,
        activeHash: '',
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return await fetchOwnerPasswordMeta();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, metaPath);
  }
}

export async function verifyOwnerPassword(
  rawPassword: string
): Promise<{ ok: boolean; reason?: string }> {
  const clean = rawPassword.trim();
  if (!clean) {
    return { ok: false, reason: 'Masukkan password pemilik terlebih dahulu.' };
  }

  const hash = await hashPasscode(clean);
  const path = `passwordVault/${hash}`;

  try {
    const vaultSnap = await getDoc(doc(db, 'passwordVault', hash));
    if (
      !vaultSnap.exists() ||
      vaultSnap.data().active !== true ||
      vaultSnap.data().role !== 'full_access'
    ) {
      return {
        ok: false,
        reason: 'Password pemilik tidak cocok.',
      };
    }
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSharedDashboardState(state: {
  toneOverrides: Record<string, ToneOverrideRecord>;
  crisisDismissals: Record<string, CrisisDismissalRecord>;
  narrativeOverrides: Record<string, DailyNarrativeOverrideRecord>;
}): Promise<void> {
  const path = 'dashboardState/shared';
  try {
    const boundedTones = Object.fromEntries(
      Object.entries(state.toneOverrides).slice(0, 2000)
    );
    const boundedDismissals = Object.fromEntries(
      Object.entries(state.crisisDismissals).slice(0, 500)
    );
    const boundedNarratives = Object.fromEntries(
      Object.entries(state.narrativeOverrides).slice(0, 500)
    );

    const ref = doc(db, 'dashboardState', 'shared');
    const existingSnap = await getDoc(ref);
    const payload = {
      toneOverrides: boundedTones,
      crisisDismissals: boundedDismissals,
      narrativeOverrides: boundedNarratives,
      updatedBy: NON_PII_OWNER_LABEL,
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadSharedDashboardState(): Promise<SharedDashboardStatePayload | null> {
  const path = 'dashboardState/shared';
  try {
    const snap = await getDoc(doc(db, 'dashboardState', 'shared'));
    if (!snap.exists()) return null;
    return snap.data() as SharedDashboardStatePayload;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
