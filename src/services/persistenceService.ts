import {
  CrisisDismissalRecord,
  DailyNarrativeOverrideRecord,
  LightweightTone,
  ToneOverrideRecord,
} from '../types/monitoring';

export const OVERRIDES_STORAGE_KEY = 'brin_media_tone_overrides_v1';
export const CRISIS_DISMISSALS_STORAGE_KEY = 'brin_crisis_dismissals_v1';
export const NARRATIVE_OVERRIDES_STORAGE_KEY = 'brin_daily_narrative_overrides_v1';

const IDB_NAME = 'brin_monitoring_persistence_v1';
const IDB_STORE = 'kv_store';

const openDb = (): Promise<IDBDatabase | null> => {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
};

const readIdbValue = async <T>(key: string): Promise<T | null> => {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
};

const writeIdbValue = async (key: string, value: unknown): Promise<void> => {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
};

const normalizeLegacyTone = (val: unknown): LightweightTone | null => {
  if (val === 'Perlu Perhatian' || val === 'Negatif') return 'Negatif';
  if (val === 'Positif' || val === 'Netral') return val;
  return null;
};

const isSafeMapKey = (key: string): boolean =>
  Boolean(key) &&
  key !== '__proto__' &&
  key !== 'constructor' &&
  key !== 'prototype';

export const normalizeToneOverridesMap = (
  raw: unknown
): Record<string, ToneOverrideRecord> => {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, ToneOverrideRecord> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isSafeMapKey(key)) continue;
    if (typeof val === 'string') {
      const tone = normalizeLegacyTone(val);
      if (tone) {
        out[key] = { tone, updatedAt: '' };
      }
    } else if (val && typeof val === 'object') {
      const rec = val as Partial<ToneOverrideRecord>;
      const tone = normalizeLegacyTone(rec.tone) ?? undefined;
      const relevanceStatus =
        rec.relevanceStatus === 'excluded' || rec.relevanceStatus === 'restored'
          ? rec.relevanceStatus
          : undefined;
      if (tone || relevanceStatus) {
        out[key] = {
          ...(tone ? { tone } : {}),
          ...(relevanceStatus ? { relevanceStatus } : {}),
          updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
        };
      }
    }
  }
  return out;
};

export const loadToneOverridesSync = (): Record<string, ToneOverrideRecord> => {
  try {
    const raw = localStorage.getItem(OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    return normalizeToneOverridesMap(JSON.parse(raw));
  } catch {
    return {};
  }
};

export const saveToneOverrides = (
  map: Record<string, ToneOverrideRecord>
): void => {
  try {
    localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
  void writeIdbValue(OVERRIDES_STORAGE_KEY, map);
};

export const loadToneOverridesFromIdb = async (): Promise<
  Record<string, ToneOverrideRecord>
> => {
  const val = await readIdbValue<unknown>(OVERRIDES_STORAGE_KEY);
  return normalizeToneOverridesMap(val);
};

export const normalizeCrisisDismissalsMap = (
  raw: unknown
): Record<string, CrisisDismissalRecord> => {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, CrisisDismissalRecord> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isSafeMapKey(key) || !val || typeof val !== 'object') continue;
    const rec = val as Partial<CrisisDismissalRecord>;
    if (
      typeof rec.dismissedAt === 'string' &&
      (rec.originalLevel === 'Peringatan' ||
        rec.originalLevel === 'Waspada' ||
        rec.originalLevel === 'Aman')
    ) {
      out[key] = {
        dateKey: typeof rec.dateKey === 'string' ? rec.dateKey : key,
        dismissedAt: rec.dismissedAt,
        originalLevel: rec.originalLevel,
      };
    }
  }
  return out;
};

export const loadCrisisDismissalsSync = (): Record<
  string,
  CrisisDismissalRecord
> => {
  try {
    const raw = localStorage.getItem(CRISIS_DISMISSALS_STORAGE_KEY);
    if (!raw) return {};
    return normalizeCrisisDismissalsMap(JSON.parse(raw));
  } catch {
    return {};
  }
};

export const saveCrisisDismissals = (
  map: Record<string, CrisisDismissalRecord>
): void => {
  try {
    localStorage.setItem(CRISIS_DISMISSALS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
  void writeIdbValue(CRISIS_DISMISSALS_STORAGE_KEY, map);
};

export const loadCrisisDismissalsFromIdb = async (): Promise<
  Record<string, CrisisDismissalRecord>
> => {
  const val = await readIdbValue<unknown>(CRISIS_DISMISSALS_STORAGE_KEY);
  return normalizeCrisisDismissalsMap(val);
};

export const normalizeNarrativeOverridesMap = (
  raw: unknown
): Record<string, DailyNarrativeOverrideRecord> => {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, DailyNarrativeOverrideRecord> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isSafeMapKey(key) || !val || typeof val !== 'object') continue;
    const rec = val as Partial<DailyNarrativeOverrideRecord>;
    const normalized: DailyNarrativeOverrideRecord = {
      dateISO: typeof rec.dateISO === 'string' ? rec.dateISO : key,
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
    };
    if (typeof rec.summarySentence === 'string') {
      normalized.summarySentence = rec.summarySentence;
    }
    if (typeof rec.prominentIssueDescription === 'string') {
      normalized.prominentIssueDescription = rec.prominentIssueDescription;
    }
    if (typeof rec.positiveBerita === 'string') {
      normalized.positiveBerita = rec.positiveBerita;
    }
    if (typeof rec.positiveMedsos === 'string') {
      normalized.positiveMedsos = rec.positiveMedsos;
    }
    if (typeof rec.negativeBerita === 'string') {
      normalized.negativeBerita = rec.negativeBerita;
    }
    if (typeof rec.negativeMedsos === 'string') {
      normalized.negativeMedsos = rec.negativeMedsos;
    }
    if (Array.isArray(rec.recommendations)) {
      normalized.recommendations = rec.recommendations.filter(
        (x): x is string => typeof x === 'string'
      );
    }
    if (rec.reportSections && typeof rec.reportSections === 'object') {
      const safeSections: Record<string, string> = {};
      for (const [secKey, secVal] of Object.entries(
        rec.reportSections as Record<string, unknown>
      )) {
        if (isSafeMapKey(secKey) && typeof secVal === 'string') {
          safeSections[secKey] = secVal;
        }
      }
      if (Object.keys(safeSections).length > 0) {
        normalized.reportSections = safeSections;
      }
    }
    out[key] = normalized;
  }
  return out;
};

export const loadNarrativeOverridesSync = (): Record<
  string,
  DailyNarrativeOverrideRecord
> => {
  try {
    const raw = localStorage.getItem(NARRATIVE_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    return normalizeNarrativeOverridesMap(JSON.parse(raw));
  } catch {
    return {};
  }
};

export const saveNarrativeOverrides = (
  map: Record<string, DailyNarrativeOverrideRecord>
): void => {
  try {
    localStorage.setItem(NARRATIVE_OVERRIDES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
  void writeIdbValue(NARRATIVE_OVERRIDES_STORAGE_KEY, map);
};

export const loadNarrativeOverridesFromIdb = async (): Promise<
  Record<string, DailyNarrativeOverrideRecord>
> => {
  const val = await readIdbValue<unknown>(NARRATIVE_OVERRIDES_STORAGE_KEY);
  return normalizeNarrativeOverridesMap(val);
};
