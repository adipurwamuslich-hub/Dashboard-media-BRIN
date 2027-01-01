import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Check,
  ChevronDown,
  Copy,
  Database,
  ExternalLink,
  Eye,
  FileText,
  Gauge,
  KeyRound,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  MessageSquareText,
  Newspaper,
  Pencil,
  PieChart,
  Printer,
  Radar,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Smile,
  X,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  doc,
  onSnapshot,
} from 'firebase/firestore';
import {
  auth,
  db,
  FIREBASE_PROJECT_ID,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './services/firebase';
import {
  configureOwnerPassword,
  disableOwnerPassword,
  fetchOwnerPasswordMeta,
  hashPasscode,
  isOwnerEmail,
  saveSharedDashboardState,
} from './services/accessService';
import {
  AccessRole,
  PasswordSlotConfigState,
  SharedDashboardStatePayload,
} from './types/access';
import { OwnerAccessManagerModal } from './components/OwnerAccessManagerModal';
import { OwnerUnlockModal } from './components/OwnerUnlockModal';
import {
  ChannelType,
  ColumnMapping,
  CrisisDismissalRecord,
  DailyNarrativeOverrideRecord,
  DateRangePreset,
  DimensiCommentEntry,
  LightweightTone,
  MediaItem,
  NavSection,
  PerformaSourceConfig,
  PerformaSubSection,
  RawContentRow,
  SentimenPostRow,
  SheetSourceConfig,
  SignalLevel,
  SyncIntervalMinutes,
  ToneOverrideRecord,
  TopMenuMode,
} from './types/monitoring';
import {
  applyCrisisDismissal,
  autoDetectMapping,
  classifyTopic,
  emptyMapping,
  evaluateDailySignal,
  extractSpreadsheetGid,
  extractSpreadsheetId,
  fetchSheetValues,
  fetchSpreadsheetMetadata,
  generateDailyBriefs,
  OFFICIAL_BRIN_SHEETS,
  parseCsvMatrix,
  parseRowsToMediaItems,
  SheetsApiError,
} from './services/sheetsService';
import {
  loadCrisisDismissalsFromIdb,
  loadCrisisDismissalsSync,
  loadNarrativeOverridesFromIdb,
  loadNarrativeOverridesSync,
  loadToneOverridesFromIdb,
  loadToneOverridesSync,
  normalizeCrisisDismissalsMap,
  normalizeNarrativeOverridesMap,
  normalizeToneOverridesMap,
  saveCrisisDismissals,
  saveNarrativeOverrides,
  saveToneOverrides,
} from './services/persistenceService';
import {
  loadBundledPerformaData,
  OFFICIAL_PERFORMA_SHEETS,
  parseDimensiMatrix,
  parseRawContentMatrix,
  parseSentimenMatrix,
  PerformaYear,
  SOCIAL_CHANNEL_BRANDS,
  syncBahan2025Spreadsheet,
  syncBahanSpreadsheet,
  syncDimensiSpreadsheet,
} from './services/contentPerformanceService';
import {
  DailyTrendChart,
  SourceLeaderboardChart,
  ToneComparisonChart,
} from './components/Charts';
import { MediaDataTable } from './components/MediaDataTable';
import { DailyAnalysisView } from './components/DailyAnalysisView';
import { SheetsConfigView } from './components/SheetsConfigView';
import { SocialPlatformBadge } from './components/PerformaCharts';
import { SignalParameterCard } from './components/SignalParameterCard';
import { PerformaKontenView } from './components/PerformaKontenView';
import {
  copyTextToClipboard,
  formatDailyAnalysisCopyText,
} from './utils/exportHelpers';

const STORAGE_KEY = 'brin_media_monitoring_sheet_prefs_v1';
const PERFORMA_STORAGE_KEY = 'brin_performa_konten_prefs_v1';

const createEmptyConfig = (channel: ChannelType): SheetSourceConfig => ({
  channel,
  rawInput: '',
  spreadsheetId: '',
  spreadsheetTitle: '',
  sheetName: '',
  availableTabs: [],
  tabGids: {},
  headers: [],
  mapping: emptyMapping(),
  lastSyncedAt: null,
  rowCount: 0,
  error: null,
});

const createDefaultConfig = (channel: ChannelType): SheetSourceConfig => {
  const official = OFFICIAL_BRIN_SHEETS[channel];
  return {
    channel,
    rawInput: official.url,
    spreadsheetId: official.id,
    spreadsheetTitle: official.description,
    sheetName: '',
    availableTabs: [],
    tabGids: {},
    headers: [],
    mapping: emptyMapping(),
    lastSyncedAt: null,
    rowCount: 0,
    error: null,
  };
};

interface PersistedPrefs {
  medsos?: Partial<SheetSourceConfig>;
  berita?: Partial<SheetSourceConfig>;
  syncInterval?: SyncIntervalMinutes;
}

const loadPersistedPrefs = (): PersistedPrefs => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedPrefs;
    // Auto-fix legacy typo ID for Medsos if previously saved
    if (
      parsed.medsos?.spreadsheetId ===
      '1_aqQ-QIwWc3B2uidwHDlL6uQRoAthTY9bXWlgcePkq0i'
    ) {
      parsed.medsos.spreadsheetId = OFFICIAL_BRIN_SHEETS.medsos.id;
      parsed.medsos.rawInput = OFFICIAL_BRIN_SHEETS.medsos.url;
    }
    return parsed;
  } catch {
    return {};
  }
};

const savePersistedPrefs = (
  medsos: SheetSourceConfig,
  berita: SheetSourceConfig,
  syncInterval: SyncIntervalMinutes
) => {
  try {
    const payload: PersistedPrefs = {
      medsos: {
        rawInput: medsos.rawInput,
        spreadsheetId: medsos.spreadsheetId,
        spreadsheetTitle: medsos.spreadsheetTitle,
        sheetName: medsos.sheetName,
        availableTabs: medsos.availableTabs,
        tabGids: medsos.tabGids,
        headers: medsos.headers,
        mapping: medsos.mapping,
      },
      berita: {
        rawInput: berita.rawInput,
        spreadsheetId: berita.spreadsheetId,
        spreadsheetTitle: berita.spreadsheetTitle,
        sheetName: berita.sheetName,
        availableTabs: berita.availableTabs,
        tabGids: berita.tabGids,
        headers: berita.headers,
        mapping: berita.mapping,
      },
      syncInterval,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
};

const formatSyncTimestamp = (): string => {
  const now = new Date();
  return now.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const loadPerformaSourcePrefs = (): Partial<PerformaSourceConfig> => {
  try {
    const raw = localStorage.getItem(PERFORMA_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<PerformaSourceConfig>) : {};
  } catch {
    return {};
  }
};

export default function App() {
  const initialPrefs = useMemo(() => loadPersistedPrefs(), []);
  const initialPerformaPrefs = useMemo(() => loadPerformaSourcePrefs(), []);

  const [menuMode, setMenuMode] = useState<TopMenuMode>('performa');
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [performaSub, setPerformaSub] = useState<PerformaSubSection>('ringkasan');
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);

  const [medsosConfig, setMedsosConfig] = useState<SheetSourceConfig>(() =>
    initialPrefs.medsos
      ? {
          ...createEmptyConfig('medsos'),
          ...initialPrefs.medsos,
          channel: 'medsos',
          error: null,
        }
      : createDefaultConfig('medsos')
  );
  const [beritaConfig, setBeritaConfig] = useState<SheetSourceConfig>(() =>
    initialPrefs.berita
      ? {
          ...createEmptyConfig('berita'),
          ...initialPrefs.berita,
          channel: 'berita',
          error: null,
        }
      : createDefaultConfig('berita')
  );

  const [medsosItems, setMedsosItems] = useState<MediaItem[]>([]);
  const [beritaItems, setBeritaItems] = useState<MediaItem[]>([]);

  const [rawValuesMap, setRawValuesMap] = useState<{
    medsos: string[][];
    berita: string[][];
  }>({ medsos: [], berita: [] });

  const [syncInterval, setSyncInterval] = useState<SyncIntervalMinutes>(
    initialPrefs.syncInterval ?? 15
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [dateRange, setDateRange] = useState<DateRangePreset>('all');
  const [hideNoise, setHideNoise] = useState<boolean>(true);
  const [copiedOverviewBrief, setCopiedOverviewBrief] = useState<boolean>(false);
  const [isEditingOverviewNarrative, setIsEditingOverviewNarrative] =
    useState<boolean>(false);
  const [overviewNarrativeDraft, setOverviewNarrativeDraft] =
    useState<string>('');
  const [justSavedOverviewNarrative, setJustSavedOverviewNarrative] =
    useState<boolean>(false);
  const [toneOverrides, setToneOverrides] = useState<
    Record<string, ToneOverrideRecord>
  >(() => loadToneOverridesSync());
  const [crisisDismissals, setCrisisDismissals] = useState<
    Record<string, CrisisDismissalRecord>
  >(() => loadCrisisDismissalsSync());
  const [narrativeOverrides, setNarrativeOverrides] = useState<
    Record<string, DailyNarrativeOverrideRecord>
  >(() => loadNarrativeOverridesSync());

  // Auth, Exclusive Owner Full Access & Login-Free Read-Only state
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedDomainHost, setUnauthorizedDomainHost] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState<boolean>(false);
  const [ownerMetaLoaded, setOwnerMetaLoaded] = useState<boolean>(false);
  const [ownerPasswordUnlocked, setOwnerPasswordUnlocked] = useState<boolean>(false);
  const [ownerUnlockDismissed, setOwnerUnlockDismissed] = useState<boolean>(false);
  const [passwordMeta, setPasswordMeta] = useState<PasswordSlotConfigState>({
    ownerEnabled: false,
    ownerHash: '',
  });
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState<boolean>(false);

  // Performa Konten state (Bahan Dasbor Medsos BRIN_2026 & Sentimen Medsos 2026)
  const [performaYear, setPerformaYear] = useState<PerformaYear>('2026');
  const [rawContentRows, setRawContentRows] = useState<RawContentRow[]>([]);
  const [sentimenPostRows, setSentimenPostRows] = useState<SentimenPostRow[]>([]);
  const [dimensiEntries, setDimensiEntries] = useState<DimensiCommentEntry[]>([]);
  const [isPerformaSyncing, setIsPerformaSyncing] = useState<boolean>(false);
  // Lazy-loaded 2025 Google Sheet state (fetched only when user toggles to 2025)
  const [rawContentRows2025, setRawContentRows2025] = useState<RawContentRow[]>([]);
  const [sentimenPostRows2025, setSentimenPostRows2025] = useState<SentimenPostRow[]>([]);
  const [is2025Loading, setIs2025Loading] = useState<boolean>(false);
  const [error2025, setError2025] = useState<string | null>(null);
  const loaded2025Ref = useRef<boolean>(false);
  const [performaSourceConfig, setPerformaSourceConfig] =
    useState<PerformaSourceConfig>(() => ({
      bahanSheetUrl:
        initialPerformaPrefs.bahanSheetUrl || OFFICIAL_PERFORMA_SHEETS.bahan.url,
      bahanSpreadsheetId:
        initialPerformaPrefs.bahanSpreadsheetId || OFFICIAL_PERFORMA_SHEETS.bahan.id,
      bahanTitle:
        initialPerformaPrefs.bahanTitle || OFFICIAL_PERFORMA_SHEETS.bahan.title,
      rawTabName: initialPerformaPrefs.rawTabName || 'Raw',
      sentimenTabName: initialPerformaPrefs.sentimenTabName || 'Sentimen',
      sentimenSheetUrl:
        initialPerformaPrefs.sentimenSheetUrl || OFFICIAL_PERFORMA_SHEETS.sentimen.url,
      sentimenSpreadsheetId:
        initialPerformaPrefs.sentimenSpreadsheetId ||
        OFFICIAL_PERFORMA_SHEETS.sentimen.id,
      sentimenTitle:
        initialPerformaPrefs.sentimenTitle ||
        OFFICIAL_PERFORMA_SHEETS.sentimen.title,
      dimensiTabName: initialPerformaPrefs.dimensiTabName || 'Dimensi',
      lastSyncedAt: null,
      error: null,
      rawSourceLabel: 'Google Sheet (Raw)',
      sentimenSourceLabel: 'Google Sheet (Sentimen)',
      dimensiSourceLabel: 'Google Sheet (Dimensi)',
    }));

  const medsosConfigRef = useRef(medsosConfig);
  const beritaConfigRef = useRef(beritaConfig);
  medsosConfigRef.current = medsosConfig;
  beritaConfigRef.current = beritaConfig;

  useEffect(() => {
    savePersistedPrefs(medsosConfig, beritaConfig, syncInterval);
  }, [medsosConfig, beritaConfig, syncInterval]);

  useEffect(() => {
    saveToneOverrides(toneOverrides);
  }, [toneOverrides]);

  useEffect(() => {
    saveCrisisDismissals(crisisDismissals);
  }, [crisisDismissals]);

  useEffect(() => {
    saveNarrativeOverrides(narrativeOverrides);
  }, [narrativeOverrides]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setCurrentUser(nextUser);
      setAuthReady(true);
      setAuthError(null);
      if (!nextUser) {
        setOwnerMetaLoaded(false);
        setOwnerPasswordUnlocked(false);
        setOwnerUnlockDismissed(false);
        setIsAdminPanelOpen(false);
      }
    });
    return unsubscribe;
  }, []);

  const isOwner = useMemo(
    () => Boolean(currentUser?.emailVerified && isOwnerEmail(currentUser?.email)),
    [currentUser]
  );

  // Load Owner optional password lock config when signed in as owner
  useEffect(() => {
    if (!authReady || !currentUser || !currentUser.emailVerified || !isOwner) {
      return;
    }

    let cancelled = false;
    setOwnerMetaLoaded(false);
    void (async () => {
      try {
        const meta = await fetchOwnerPasswordMeta();
        if (cancelled) return;
        setPasswordMeta(meta);
        setOwnerMetaLoaded(true);
      } catch (err) {
        if (!cancelled) {
          setOwnerMetaLoaded(true);
          setAuthError(
            err instanceof Error
              ? err.message
              : 'Gagal memuat konfigurasi akses pemilik.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, currentUser, isOwner]);

  const accessRole: AccessRole = useMemo(() => {
    if (
      authReady &&
      currentUser?.emailVerified &&
      isOwner &&
      ownerMetaLoaded &&
      (!passwordMeta.ownerEnabled || ownerPasswordUnlocked)
    ) {
      return 'full_access';
    }
    return 'viewer';
  }, [
    authReady,
    currentUser,
    isOwner,
    ownerMetaLoaded,
    passwordMeta.ownerEnabled,
    ownerPasswordUnlocked,
  ]);

  const canEdit = accessRole === 'full_access';
  const isReadOnly = !canEdit;

  // Hydrate backup overrides from IndexedDB on mount in case localStorage was cleared
  useEffect(() => {
    let active = true;
    void (async () => {
      const [idbTones, idbDismissals, idbNarratives] = await Promise.all([
        loadToneOverridesFromIdb(),
        loadCrisisDismissalsFromIdb(),
        loadNarrativeOverridesFromIdb(),
      ]);
      if (!active) return;
      if (Object.keys(idbTones).length > 0) {
        setToneOverrides((prev) => ({ ...idbTones, ...prev }));
      }
      if (Object.keys(idbDismissals).length > 0) {
        setCrisisDismissals((prev) => ({ ...idbDismissals, ...prev }));
      }
      if (Object.keys(idbNarratives).length > 0) {
        setNarrativeOverrides((prev) => ({ ...idbNarratives, ...prev }));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Keep refs of latest overrides for debounced cloud persistence
  const toneOverridesRef = useRef(toneOverrides);
  const crisisDismissalsRef = useRef(crisisDismissals);
  const narrativeOverridesRef = useRef(narrativeOverrides);
  toneOverridesRef.current = toneOverrides;
  crisisDismissalsRef.current = crisisDismissals;
  narrativeOverridesRef.current = narrativeOverrides;
  const cloudSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (cloudSaveTimerRef.current) {
        window.clearTimeout(cloudSaveTimerRef.current);
      }
    };
  }, []);

  const scheduleCloudOverridesSave = useCallback(
    (next: {
      toneOverrides?: Record<string, ToneOverrideRecord>;
      crisisDismissals?: Record<string, CrisisDismissalRecord>;
      narrativeOverrides?: Record<string, DailyNarrativeOverrideRecord>;
    }) => {
      if (!canEdit) return;
      if (cloudSaveTimerRef.current) {
        window.clearTimeout(cloudSaveTimerRef.current);
      }
      cloudSaveTimerRef.current = window.setTimeout(() => {
        void saveSharedDashboardState({
          toneOverrides: next.toneOverrides ?? toneOverridesRef.current,
          crisisDismissals:
            next.crisisDismissals ?? crisisDismissalsRef.current,
          narrativeOverrides:
            next.narrativeOverrides ?? narrativeOverridesRef.current,
        }).catch((err) => {
          console.error('Gagal menyimpan status bersama:', err);
        });
      }, 1000);
    },
    [canEdit]
  );

  // Sync shared manual overrides (verified tones, crisis dismissals, narratives) for all visitors (login-free read-only)
  useEffect(() => {
    const unsubShared = onSnapshot(
      doc(db, 'dashboardState', 'shared'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as SharedDashboardStatePayload;
        if (data.toneOverrides) {
          setToneOverrides(normalizeToneOverridesMap(data.toneOverrides));
        }
        if (data.crisisDismissals) {
          setCrisisDismissals(normalizeCrisisDismissalsMap(data.crisisDismissals));
        }
        if (data.narrativeOverrides) {
          setNarrativeOverrides(
            normalizeNarrativeOverridesMap(data.narrativeOverrides)
          );
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'dashboardState/shared');
      }
    );
    return unsubShared;
  }, []);

  const setChannelConfig = useCallback(
    (
      channel: ChannelType,
      updater: (prev: SheetSourceConfig) => SheetSourceConfig
    ) => {
      if (channel === 'medsos') {
        setMedsosConfig(updater);
      } else {
        setBeritaConfig(updater);
      }
    },
    []
  );

  const setChannelItems = useCallback(
    (channel: ChannelType, items: MediaItem[], values: string[][]) => {
      if (channel === 'medsos') {
        setMedsosItems(items);
        setRawValuesMap((prev) => ({ ...prev, medsos: values }));
      } else {
        setBeritaItems(items);
        setRawValuesMap((prev) => ({ ...prev, berita: values }));
      }
    },
    []
  );

  const syncSingleSheet = useCallback(
    async (config: SheetSourceConfig): Promise<void> => {
      if (!config.spreadsheetId) return;

      try {
        let sheetTitle = config.sheetName;
        let spreadsheetTitle = config.spreadsheetTitle;
        let availableTabs = config.availableTabs;
        let tabGids = config.tabGids || {};

        if (!sheetTitle || availableTabs.length === 0) {
          const preferredGid = extractSpreadsheetGid(config.rawInput) || undefined;
          const meta = await fetchSpreadsheetMetadata(
            config.spreadsheetId,
            preferredGid
          );
          spreadsheetTitle = meta.title;
          availableTabs = meta.tabs;
          tabGids = meta.tabGids;
          if (!sheetTitle || !availableTabs.includes(sheetTitle)) {
            if (preferredGid) {
              const matchedByGid = Object.entries(tabGids).find(
                ([, g]) => g === preferredGid
              )?.[0];
              sheetTitle = matchedByGid || availableTabs[0];
            } else {
              sheetTitle = availableTabs[0];
            }
          }
        }

        const gid = tabGids[sheetTitle] || extractSpreadsheetGid(config.rawInput) || undefined;
        const values = await fetchSheetValues(
          config.spreadsheetId,
          sheetTitle,
          gid
        );
        const headers =
          values.length > 0
            ? values[0].map((h) => String(h || '').trim()).filter(Boolean)
            : [];

        const hasValidMapping =
          config.mapping.title ||
          config.mapping.crawledAt ||
          config.mapping.publishedAt;

        const mapping = hasValidMapping
          ? config.mapping
          : autoDetectMapping(headers, config.channel);

        const parsed = parseRowsToMediaItems(values, config.channel, mapping);
        setChannelItems(config.channel, parsed, values);

        setChannelConfig(config.channel, (prev) => ({
          ...prev,
          spreadsheetTitle,
          sheetName: sheetTitle,
          availableTabs,
          tabGids,
          headers,
          mapping,
          lastSyncedAt: formatSyncTimestamp(),
          rowCount: parsed.length,
          error: null,
        }));
      } catch (err) {
        const message =
          err instanceof SheetsApiError || err instanceof Error
            ? err.message
            : 'Gagal membaca Google Sheet.';
        setChannelConfig(config.channel, (prev) => ({
          ...prev,
          error: message,
        }));
      }
    },
    [setChannelConfig, setChannelItems]
  );

  const syncAllSheets = useCallback(async () => {
    const mCfg = medsosConfigRef.current;
    const bCfg = beritaConfigRef.current;
    if (!mCfg.spreadsheetId && !bCfg.spreadsheetId) return;

    setIsSyncing(true);
    try {
      await Promise.all([
        mCfg.spreadsheetId ? syncSingleSheet(mCfg) : Promise.resolve(),
        bCfg.spreadsheetId ? syncSingleSheet(bCfg) : Promise.resolve(),
      ]);
    } finally {
      setIsSyncing(false);
    }
  }, [syncSingleSheet]);

  // Initial automatic sync on mount
  useEffect(() => {
    void syncAllSheets();
  }, [syncAllSheets]);

  // Persist Performa Konten Google Sheet URLs
  useEffect(() => {
    try {
      localStorage.setItem(
        PERFORMA_STORAGE_KEY,
        JSON.stringify({
          bahanSheetUrl: performaSourceConfig.bahanSheetUrl,
          bahanSpreadsheetId: performaSourceConfig.bahanSpreadsheetId,
          bahanTitle: performaSourceConfig.bahanTitle,
          rawTabName: performaSourceConfig.rawTabName,
          sentimenTabName: performaSourceConfig.sentimenTabName,
          sentimenSheetUrl: performaSourceConfig.sentimenSheetUrl,
          sentimenSpreadsheetId: performaSourceConfig.sentimenSpreadsheetId,
          sentimenTitle: performaSourceConfig.sentimenTitle,
          dimensiTabName: performaSourceConfig.dimensiTabName,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [performaSourceConfig]);

  // Load bundled Performa Konten CSVs and optionally sync connected Google Sheets
  const syncPerformaSources = useCallback(async () => {
    setIsPerformaSyncing(true);
    try {
      const bundled = await loadBundledPerformaData();
      let nextRaw = bundled.rawRows;
      let nextSentimen = bundled.sentimenRows;
      let nextDimensi: DimensiCommentEntry[] | null = null;

      let rawLabel = 'Lampiran Bahan_Dasbor_Medsos_BRIN_2026 (Raw)';
      let sentLabel = 'Lampiran Sentimen_Medsos_2026 (Sentimen)';
      let dimLabel = 'Belum terhubung (tab Dimensi)';
      let errMsg: string | null = null;

      if (performaSourceConfig.bahanSpreadsheetId) {
        try {
          const synced = await syncBahanSpreadsheet(
            performaSourceConfig.bahanSpreadsheetId
          );
          if (synced.rawRows.length > 0) {
            nextRaw = synced.rawRows;
            rawLabel = `Google Sheet (${synced.rawTab})`;
          }
          if (synced.sentimenRows && synced.sentimenRows.length > 0) {
            nextSentimen = synced.sentimenRows;
            sentLabel = `Google Sheet (${synced.sentimenTab})`;
          }
        } catch (err) {
          errMsg =
            err instanceof Error
              ? err.message
              : 'Gagal menyinkronkan Bahan Dasbor Medsos BRIN_2026.';
        }
      }

      if (performaSourceConfig.sentimenSpreadsheetId) {
        try {
          const preferredDimGid =
            extractSpreadsheetGid(performaSourceConfig.sentimenSheetUrl) ||
            undefined;
          const syncedDim = await syncDimensiSpreadsheet(
            performaSourceConfig.sentimenSpreadsheetId,
            preferredDimGid
          );
          nextDimensi = syncedDim.entries;
          dimLabel = `Google Sheet (${syncedDim.dimensiTab})`;
        } catch (err) {
          errMsg =
            err instanceof Error
              ? err.message
              : 'Gagal menyinkronkan tab Dimensi Sentimen Medsos 2026.';
        }
      }

      setRawContentRows(nextRaw);
      setSentimenPostRows(nextSentimen);
      if (nextDimensi !== null) {
        setDimensiEntries(nextDimensi);
      }
      setPerformaSourceConfig((prev) => ({
        ...prev,
        rawSourceLabel: rawLabel,
        sentimenSourceLabel: sentLabel,
        dimensiSourceLabel:
          nextDimensi !== null ? dimLabel : prev.dimensiSourceLabel,
        lastSyncedAt: formatSyncTimestamp(),
        error: errMsg,
      }));
    } finally {
      setIsPerformaSyncing(false);
    }
  }, [
    performaSourceConfig.bahanSpreadsheetId,
    performaSourceConfig.sentimenSpreadsheetId,
    performaSourceConfig.sentimenSheetUrl,
  ]);

  useEffect(() => {
    void syncPerformaSources();
  }, [syncPerformaSources]);

  const load2025PerformaData = useCallback(async (force = false) => {
    if (loaded2025Ref.current && !force) return;
    setIs2025Loading(true);
    setError2025(null);
    try {
      const synced = await syncBahan2025Spreadsheet();
      setRawContentRows2025(synced.rawRows);
      setSentimenPostRows2025(synced.sentimenRows);
      loaded2025Ref.current = true;
    } catch (err) {
      setError2025(
        err instanceof Error
          ? err.message
          : 'Gagal memuat data Google Sheets tahun 2025.'
      );
    } finally {
      setIs2025Loading(false);
    }
  }, []);

  useEffect(() => {
    void load2025PerformaData(false);
  }, [load2025PerformaData]);

  const handleChangePerformaYear = useCallback(
    (nextYear: PerformaYear) => {
      setPerformaYear(nextYear);
      if (nextYear === '2025') {
        void load2025PerformaData(false);
      }
    },
    [load2025PerformaData]
  );

  const handleConnectBahanSheet = async (urlInput: string) => {
    if (!canEdit) return;
    const id = extractSpreadsheetId(urlInput);
    if (!id) {
      setPerformaSourceConfig((prev) => ({
        ...prev,
        error: 'Format tautan Google Sheets Bahan Dasbor Medsos tidak valid.',
      }));
      return;
    }
    setIsPerformaSyncing(true);
    try {
      const synced = await syncBahanSpreadsheet(id);
      if (synced.rawRows.length > 0) setRawContentRows(synced.rawRows);
      if (synced.sentimenRows && synced.sentimenRows.length > 0) {
        setSentimenPostRows(synced.sentimenRows);
      }
      setPerformaSourceConfig((prev) => ({
        ...prev,
        bahanSheetUrl: urlInput,
        bahanSpreadsheetId: id,
        bahanTitle: synced.title,
        rawTabName: synced.rawTab,
        sentimenTabName: synced.sentimenTab || prev.sentimenTabName,
        rawSourceLabel: `Google Sheet (${synced.rawTab})`,
        sentimenSourceLabel: synced.sentimenTab
          ? `Google Sheet (${synced.sentimenTab})`
          : prev.sentimenSourceLabel,
        lastSyncedAt: formatSyncTimestamp(),
        error: null,
      }));
    } catch (err) {
      setPerformaSourceConfig((prev) => ({
        ...prev,
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menghubungkan Google Sheets Bahan Dasbor.',
      }));
    } finally {
      setIsPerformaSyncing(false);
    }
  };

  const handleConnectDimensiSheet = async (urlInput: string) => {
    if (!canEdit) return;
    const id = extractSpreadsheetId(urlInput);
    if (!id) {
      setPerformaSourceConfig((prev) => ({
        ...prev,
        error: 'Format tautan Google Sheets Sentimen Medsos 2026 tidak valid.',
      }));
      return;
    }
    setIsPerformaSyncing(true);
    try {
      const preferredDimGid = extractSpreadsheetGid(urlInput) || undefined;
      const synced = await syncDimensiSpreadsheet(id, preferredDimGid);
      setDimensiEntries(synced.entries);
      setPerformaSourceConfig((prev) => ({
        ...prev,
        sentimenSheetUrl: urlInput,
        sentimenSpreadsheetId: id,
        sentimenTitle: synced.title,
        dimensiTabName: synced.dimensiTab,
        dimensiSourceLabel: `Google Sheet (${synced.dimensiTab})`,
        lastSyncedAt: formatSyncTimestamp(),
        error: null,
      }));
    } catch (err) {
      setPerformaSourceConfig((prev) => ({
        ...prev,
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menghubungkan worksheet Dimensi.',
      }));
    } finally {
      setIsPerformaSyncing(false);
    }
  };

  const handleUploadPerformaCsv = async (
    target: 'raw' | 'sentimen' | 'dimensi',
    file: File
  ) => {
    if (!canEdit) return;
    const text = await file.text();
    const matrix = parseCsvMatrix(text);
    if (target === 'raw') {
      const parsed = parseRawContentMatrix(matrix);
      setRawContentRows(parsed);
      setPerformaSourceConfig((prev) => ({
        ...prev,
        rawSourceLabel: `CSV Lokal (${file.name})`,
        error: null,
      }));
    } else if (target === 'sentimen') {
      const parsed = parseSentimenMatrix(matrix);
      setSentimenPostRows(parsed);
      setPerformaSourceConfig((prev) => ({
        ...prev,
        sentimenSourceLabel: `CSV Lokal (${file.name})`,
        error: null,
      }));
    } else {
      const parsed = parseDimensiMatrix(matrix);
      setDimensiEntries(parsed);
      setPerformaSourceConfig((prev) => ({
        ...prev,
        dimensiSourceLabel: `CSV Lokal (${file.name})`,
        error: null,
      }));
    }
  };

  const handleResetPerformaToBundled = async () => {
    if (!canEdit) return;
    setPerformaSourceConfig((prev) => ({
      ...prev,
      bahanSheetUrl: OFFICIAL_PERFORMA_SHEETS.bahan.url,
      bahanSpreadsheetId: OFFICIAL_PERFORMA_SHEETS.bahan.id,
      sentimenSheetUrl: OFFICIAL_PERFORMA_SHEETS.sentimen.url,
      sentimenSpreadsheetId: OFFICIAL_PERFORMA_SHEETS.sentimen.id,
      error: null,
    }));
    await syncPerformaSources();
  };

  // Auto-refresh interval for daily updated sheets
  useEffect(() => {
    if (syncInterval <= 0) return;
    const ms = syncInterval * 60 * 1000;
    const id = window.setInterval(() => {
      void syncAllSheets();
      void syncPerformaSources();
    }, ms);
    return () => window.clearInterval(id);
  }, [syncInterval, syncAllSheets, syncPerformaSources]);

  const handleConnectSpreadsheet = async (
    channel: ChannelType,
    rawInput: string,
    preferredTab?: string
  ) => {
    if (!canEdit) return;
    const spreadsheetId = extractSpreadsheetId(rawInput);
    if (!spreadsheetId) {
      setChannelConfig(channel, (prev) => ({
        ...prev,
        rawInput,
        error:
          'Format URL atau ID Google Sheets tidak valid. Salin tautan lengkap dari browser Anda.',
      }));
      return;
    }

    const preferredGid = extractSpreadsheetGid(rawInput) || undefined;

    try {
      const meta = await fetchSpreadsheetMetadata(spreadsheetId, preferredGid);
      if (meta.tabs.length === 0) {
        setChannelConfig(channel, (prev) => ({
          ...prev,
          error: 'Spreadsheet tidak memiliki tab worksheet yang dapat dibaca.',
        }));
        return;
      }

      let selectedTab = meta.tabs[0];
      if (preferredTab && meta.tabs.includes(preferredTab)) {
        selectedTab = preferredTab;
      } else if (preferredGid) {
        const matched = Object.entries(meta.tabGids).find(
          ([, g]) => g === preferredGid
        )?.[0];
        if (matched) selectedTab = matched;
      }

      const gid = meta.tabGids[selectedTab] || preferredGid;
      const values = await fetchSheetValues(spreadsheetId, selectedTab, gid);
      const headers =
        values.length > 0
          ? values[0].map((h) => String(h || '').trim()).filter(Boolean)
          : [];
      const mapping = autoDetectMapping(headers, channel);
      const parsed = parseRowsToMediaItems(values, channel, mapping);

      setChannelItems(channel, parsed, values);
      setChannelConfig(channel, () => ({
        channel,
        rawInput,
        spreadsheetId,
        spreadsheetTitle: meta.title,
        sheetName: selectedTab,
        availableTabs: meta.tabs,
        tabGids: meta.tabGids,
        headers,
        mapping,
        lastSyncedAt: formatSyncTimestamp(),
        rowCount: parsed.length,
        error: null,
      }));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal menghubungkan spreadsheet.';
      setChannelConfig(channel, (prev) => ({
        ...prev,
        rawInput,
        error: message,
      }));
    }
  };

  const handleSelectTab = async (channel: ChannelType, tabName: string) => {
    if (!canEdit) return;
    const cfg = channel === 'medsos' ? medsosConfig : beritaConfig;
    if (!cfg.spreadsheetId) return;

    try {
      const gid = cfg.tabGids?.[tabName];
      const values = await fetchSheetValues(cfg.spreadsheetId, tabName, gid);
      const headers =
        values.length > 0
          ? values[0].map((h) => String(h || '').trim()).filter(Boolean)
          : [];
      const mapping = autoDetectMapping(headers, channel);
      const parsed = parseRowsToMediaItems(values, channel, mapping);

      setChannelItems(channel, parsed, values);
      setChannelConfig(channel, (prev) => ({
        ...prev,
        sheetName: tabName,
        headers,
        mapping,
        lastSyncedAt: formatSyncTimestamp(),
        rowCount: parsed.length,
        error: null,
      }));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal memuat tab worksheet.';
      setChannelConfig(channel, (prev) => ({ ...prev, error: message }));
    }
  };

  const handleUpdateMapping = async (
    channel: ChannelType,
    mapping: ColumnMapping
  ) => {
    if (!canEdit) return;
    const values = rawValuesMap[channel];
    const parsed = parseRowsToMediaItems(values, channel, mapping);
    setChannelItems(channel, parsed, values);
    setChannelConfig(channel, (prev) => ({
      ...prev,
      mapping,
      rowCount: parsed.length,
    }));
  };

  const handleDisconnectSheet = (channel: ChannelType) => {
    if (!canEdit) return;
    setChannelConfig(channel, () => createEmptyConfig(channel));
    setChannelItems(channel, [], []);
  };

  const handleUpdateTone = useCallback(
    (item: MediaItem, tone: LightweightTone) => {
      if (!canEdit) return;
      const updatedAt = formatSyncTimestamp();
      const allKeys =
        item.overrideKeys && item.overrideKeys.length > 0
          ? item.overrideKeys
          : [item.overrideKey];

      setToneOverrides((prev) => {
        const next = { ...prev };
        for (const k of allKeys) {
          if (!k) continue;
          const existing = next[k];
          next[k] = {
            ...(existing?.relevanceStatus
              ? { relevanceStatus: existing.relevanceStatus }
              : {}),
            tone,
            updatedAt,
          };
        }
        scheduleCloudOverridesSave({ toneOverrides: next });
        return next;
      });
    },
    [canEdit, scheduleCloudOverridesSave]
  );

  const handleResetTone = useCallback(
    (item: MediaItem) => {
      if (!canEdit) return;
      const allKeys =
        item.overrideKeys && item.overrideKeys.length > 0
          ? item.overrideKeys
          : [item.overrideKey];
      setToneOverrides((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const k of allKeys) {
          if (!(k in next)) continue;
          const existing = next[k];
          if (existing?.relevanceStatus) {
            if (existing.tone !== undefined) {
              next[k] = {
                relevanceStatus: existing.relevanceStatus,
                updatedAt: formatSyncTimestamp(),
              };
              changed = true;
            }
          } else {
            delete next[k];
            changed = true;
          }
        }
        if (changed) {
          scheduleCloudOverridesSave({ toneOverrides: next });
          return next;
        }
        return prev;
      });
    },
    [canEdit, scheduleCloudOverridesSave]
  );

  const handleExcludeItem = useCallback(
    (item: MediaItem) => {
      if (!canEdit) return;
      const updatedAt = formatSyncTimestamp();
      const allKeys =
        item.overrideKeys && item.overrideKeys.length > 0
          ? item.overrideKeys
          : [item.overrideKey];

      setToneOverrides((prev) => {
        const next = { ...prev };
        for (const k of allKeys) {
          if (!k) continue;
          const existing = next[k];
          next[k] = {
            ...(existing?.tone ? { tone: existing.tone } : {}),
            relevanceStatus: 'excluded',
            updatedAt,
          };
        }
        scheduleCloudOverridesSave({ toneOverrides: next });
        return next;
      });
    },
    [canEdit, scheduleCloudOverridesSave]
  );

  const handleRestoreItem = useCallback(
    (item: MediaItem) => {
      if (!canEdit) return;
      const updatedAt = formatSyncTimestamp();
      const isAutoNoise = item.autoIsRelevantBrin === false;
      const allKeys =
        item.overrideKeys && item.overrideKeys.length > 0
          ? item.overrideKeys
          : [item.overrideKey];

      setToneOverrides((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const k of allKeys) {
          if (!k) continue;
          const existing = next[k];
          if (isAutoNoise) {
            next[k] = {
              ...(existing?.tone ? { tone: existing.tone } : {}),
              relevanceStatus: 'restored',
              updatedAt,
            };
            changed = true;
          } else if (existing?.tone) {
            if (existing.relevanceStatus !== undefined) {
              next[k] = {
                tone: existing.tone,
                updatedAt,
              };
              changed = true;
            }
          } else if (k in next) {
            delete next[k];
            changed = true;
          }
        }
        if (changed) {
          scheduleCloudOverridesSave({ toneOverrides: next });
          return next;
        }
        return prev;
      });
    },
    [canEdit, scheduleCloudOverridesSave]
  );

  const handleDismissCrisis = useCallback(
    (dateKey: string, originalLevel: SignalLevel) => {
      if (!canEdit || !dateKey) return;
      setCrisisDismissals((prev) => {
        const next = {
          ...prev,
          [dateKey]: {
            dateKey,
            originalLevel,
            dismissedAt: formatSyncTimestamp(),
          },
        };
        scheduleCloudOverridesSave({ crisisDismissals: next });
        return next;
      });
    },
    [canEdit, scheduleCloudOverridesSave]
  );

  const handleRestoreCrisisCheck = useCallback(
    (dateKey: string) => {
      if (!canEdit || !dateKey) return;
      setCrisisDismissals((prev) => {
        if (!(dateKey in prev)) return prev;
        const next = { ...prev };
        delete next[dateKey];
        scheduleCloudOverridesSave({ crisisDismissals: next });
        return next;
      });
    },
    [canEdit, scheduleCloudOverridesSave]
  );

  const handleSaveNarrativeOverride = useCallback(
    (
      dateISO: string,
      patch: Omit<DailyNarrativeOverrideRecord, 'dateISO' | 'updatedAt'>
    ) => {
      if (!canEdit || !dateISO) return;
      setNarrativeOverrides((prev) => {
        const next = {
          ...prev,
          [dateISO]: {
            ...(prev[dateISO] || {}),
            ...patch,
            dateISO,
            updatedAt: formatSyncTimestamp(),
          },
        };
        scheduleCloudOverridesSave({ narrativeOverrides: next });
        return next;
      });
    },
    [canEdit, scheduleCloudOverridesSave]
  );

  const handleResetNarrativeOverride = useCallback(
    (dateISO: string) => {
      if (!canEdit || !dateISO) return;
      setNarrativeOverrides((prev) => {
        if (!(dateISO in prev)) return prev;
        const next = { ...prev };
        delete next[dateISO];
        scheduleCloudOverridesSave({ narrativeOverrides: next });
        return next;
      });
    },
    [canEdit, scheduleCloudOverridesSave]
  );

  const applyToneOverrides = useCallback(
    (list: MediaItem[]): MediaItem[] =>
      list.map((item) => {
        const keys =
          item.overrideKeys && item.overrideKeys.length > 0
            ? item.overrideKeys
            : [item.overrideKey];
        let matched: ToneOverrideRecord | undefined;
        for (const k of keys) {
          if (toneOverrides[k]) {
            matched = toneOverrides[k];
            break;
          }
        }
        const autoIsRelevantBrin =
          item.autoIsRelevantBrin ?? item.isRelevantBrin;
        const autoNoiseReason = item.autoNoiseReason ?? item.noiseReason;
        if (!matched) {
          return item.autoIsRelevantBrin !== undefined
            ? item
            : {
                ...item,
                autoIsRelevantBrin,
                autoNoiseReason,
              };
        }
        const updated: MediaItem = {
          ...item,
          autoIsRelevantBrin,
          autoNoiseReason,
        };
        if (matched.tone) {
          updated.tone = matched.tone;
          updated.isToneVerified = true;
          updated.verifiedAt = matched.updatedAt || undefined;
        }
        if (matched.relevanceStatus === 'excluded') {
          updated.isRelevantBrin = false;
          updated.noiseReason = 'Dihapus manual (validasi tidak sesuai)';
          updated.relevanceOverride = 'excluded';
        } else if (matched.relevanceStatus === 'restored') {
          updated.isRelevantBrin = true;
          updated.noiseReason = '';
          updated.relevanceOverride = 'restored';
          if (updated.topic === 'Non-BRIN (Noise)') {
            updated.topic = classifyTopic(updated.title);
          }
        }
        return updated;
      }),
    [toneOverrides]
  );

  const verifiedBeritaItems = useMemo(
    () => applyToneOverrides(beritaItems),
    [applyToneOverrides, beritaItems]
  );

  const verifiedMedsosItems = useMemo(
    () => applyToneOverrides(medsosItems),
    [applyToneOverrides, medsosItems]
  );

  // Apply date range filter (based on Tanggal Crawling or latest crawled date in dataset)
  const allCombinedRaw = useMemo(
    () => [...verifiedBeritaItems, ...verifiedMedsosItems],
    [verifiedBeritaItems, verifiedMedsosItems]
  );

  const latestCrawledISO = useMemo(() => {
    let max = '';
    for (const item of allCombinedRaw) {
      if (item.crawledDateISO && item.crawledDateISO !== '1970-01-01') {
        if (!max || item.crawledDateISO > max) max = item.crawledDateISO;
      }
    }
    return max;
  }, [allCombinedRaw]);

  const filterByDate = useCallback(
    (list: MediaItem[]): MediaItem[] => {
      if (dateRange === 'all' || !latestCrawledISO) return list;
      const parts = latestCrawledISO.split('-').map(Number);
      if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return list;
      const anchorUtcMs = Date.UTC(parts[0], parts[1] - 1, parts[2]);
      const days =
        dateRange === 'today'
          ? 0
          : dateRange === '7d'
            ? 6
            : dateRange === '14d'
              ? 13
              : 29;
      const cutoffUtc = new Date(anchorUtcMs - days * 24 * 60 * 60 * 1000);
      const cutoffISO = `${cutoffUtc.getUTCFullYear()}-${String(
        cutoffUtc.getUTCMonth() + 1
      ).padStart(2, '0')}-${String(cutoffUtc.getUTCDate()).padStart(2, '0')}`;
      return list.filter(
        (i) => i.crawledDateISO !== '1970-01-01' && i.crawledDateISO >= cutoffISO
      );
    },
    [dateRange, latestCrawledISO]
  );

  const rangedBerita = useMemo(
    () => filterByDate(verifiedBeritaItems),
    [filterByDate, verifiedBeritaItems]
  );
  const rangedMedsos = useMemo(
    () => filterByDate(verifiedMedsosItems),
    [filterByDate, verifiedMedsosItems]
  );
  const rangedCombined = useMemo(
    () =>
      [...rangedBerita, ...rangedMedsos].sort(
        (a, b) =>
          b.crawledDateISO.localeCompare(a.crawledDateISO) ||
          b.publishedDateISO.localeCompare(a.publishedDateISO)
      ),
    [rangedBerita, rangedMedsos]
  );

  const relevantBerita = useMemo(
    () => (hideNoise ? rangedBerita.filter((i) => i.isRelevantBrin) : rangedBerita),
    [rangedBerita, hideNoise]
  );
  const relevantMedsos = useMemo(
    () => (hideNoise ? rangedMedsos.filter((i) => i.isRelevantBrin) : rangedMedsos),
    [rangedMedsos, hideNoise]
  );
  const relevantCombined = useMemo(
    () =>
      hideNoise
        ? rangedCombined.filter((i) => i.isRelevantBrin)
        : rangedCombined,
    [rangedCombined, hideNoise]
  );

  const dailyBriefs = useMemo(
    () =>
      generateDailyBriefs(
        rangedCombined,
        'crawled',
        !hideNoise,
        crisisDismissals,
        narrativeOverrides
      ),
    [rangedCombined, hideNoise, crisisDismissals, narrativeOverrides]
  );
  const latestBrief = dailyBriefs[0] || null;

  const hasAnyConnectedSheet = Boolean(
    medsosConfig.spreadsheetId || beritaConfig.spreadsheetId
  );
  const hasAnyData = medsosItems.length > 0 || beritaItems.length > 0;

  const uniqueMediaCount = useMemo(() => {
    const s = new Set<string>();
    for (const b of relevantBerita) s.add(b.source);
    return s.size;
  }, [relevantBerita]);

  const positiveShare = useMemo(() => {
    if (relevantCombined.length === 0) return 0;
    const pos = relevantCombined.filter((i) => i.tone === 'Positif').length;
    return Math.round((pos / relevantCombined.length) * 100);
  }, [relevantCombined]);

  const eksternalToneStats = useMemo(() => {
    const total = relevantCombined.length;
    const pos = relevantCombined.filter((i) => i.tone === 'Positif').length;
    const neu = relevantCombined.filter((i) => i.tone === 'Netral').length;
    const neg = relevantCombined.filter((i) => i.tone === 'Negatif').length;
    const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
    return {
      total,
      pos,
      neu,
      neg,
      posPct: pct(pos),
      neuPct: pct(neu),
      negPct: pct(neg),
    };
  }, [relevantCombined]);

  const eksternalBeritaDailyBars = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of relevantBerita) {
      if (!b.crawledDateISO || b.crawledDateISO === '1970-01-01') continue;
      map.set(b.crawledDateISO, (map.get(b.crawledDateISO) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([iso, count]) => ({ iso, label: iso.slice(5), count }));
  }, [relevantBerita]);

  const eksternalMedsosChannelCounts = useMemo(() => {
    const counts = { ig: 0, tiktok: 0, x: 0, fb: 0 };
    for (const m of relevantMedsos) {
      const s = (m.source || '').toLowerCase();
      if (s.includes('instagram') || s === 'ig') counts.ig += 1;
      else if (s.includes('tiktok')) counts.tiktok += 1;
      else if (s === 'x' || s.includes('twitter')) counts.x += 1;
      else if (s.includes('facebook') || s === 'fb') counts.fb += 1;
    }
    return counts;
  }, [relevantMedsos]);

  const scrollToEksternalSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const eksternalNavItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'overview',
      label: 'Ringkasan',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      id: 'daily-analysis',
      label: 'Analisis Harian',
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      id: 'medsos',
      label: 'Media Sosial',
      icon: <MessageSquareText className="w-4 h-4" />,
    },
    {
      id: 'berita',
      label: 'Berita',
      icon: <FileText className="w-4 h-4" />,
    },
    {
      id: 'sources',
      label: 'Sumber Google Sheets',
      icon: <Database className="w-4 h-4" />,
    },
  ];

  const performaNavItems: Array<{
    id: PerformaSubSection;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'ringkasan',
      label: 'Ringkasan Lengkap (1–9)',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      id: 'proporsi-followers',
      label: 'Proporsi & Followers',
      icon: <PieChart className="w-4 h-4" />,
    },
    {
      id: 'kategori-respon',
      label: 'Kategori, Kemasan & Respon',
      icon: <Layers className="w-4 h-4" />,
    },
    {
      id: 'er-sentimen',
      label: 'ER Ideal & Komentar',
      icon: <Gauge className="w-4 h-4" />,
    },
    {
      id: 'produksi-kawasan',
      label: 'Produksi dan Kawasan',
      icon: <Building2 className="w-4 h-4" />,
    },
    {
      id: 'laporan',
      label: 'Laporan',
      icon: <FileText className="w-4 h-4" />,
    },
    {
      id: 'sumber-performa',
      label: 'Sumber Data Performa',
      icon: <Database className="w-4 h-4" />,
    },
  ];

  // Auth & Owner Password handlers
  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    setUnauthorizedDomainHost(null);
    setOwnerUnlockDismissed(false);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : '';
      if (
        code === 'auth/unauthorized-domain' ||
        msg.includes('auth/unauthorized-domain')
      ) {
        const host =
          typeof window !== 'undefined' ? window.location.hostname : '';
        setUnauthorizedDomainHost(host);
        setAuthError(
          `Domain ${host} belum didaftarkan di Authorized Domains Firebase Authentication.`
        );
      } else if (
        code === 'auth/popup-blocked' ||
        msg.includes('auth/popup-blocked')
      ) {
        setAuthError(
          'Pop-up login diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.'
        );
      } else if (
        code === 'auth/popup-closed-by-user' ||
        msg.includes('auth/popup-closed-by-user')
      ) {
        setAuthError('Jendela login Google ditutup sebelum proses selesai.');
      } else {
        setAuthError(
          msg || 'Gagal masuk dengan Google. Pastikan pop-up diizinkan.'
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    if (cloudSaveTimerRef.current) {
      window.clearTimeout(cloudSaveTimerRef.current);
      cloudSaveTimerRef.current = null;
    }
    setIsEditingOverviewNarrative(false);
    await signOut(auth);
    setOwnerPasswordUnlocked(false);
    setOwnerUnlockDismissed(false);
  };

  const handleUnlockOwnerWithPassword = async (
    rawPassword: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!isOwner) return { ok: false, error: 'Bukan akun pemilik.' };
    const hashed = await hashPasscode(rawPassword);
    if (hashed && hashed === passwordMeta.ownerHash) {
      setOwnerPasswordUnlocked(true);
      setOwnerUnlockDismissed(false);
      return { ok: true };
    }
    return { ok: false, error: 'Password pemilik tidak cocok.' };
  };

  const handleBypassOwnerLockWithGoogle = () => {
    if (!isOwner) return;
    setOwnerPasswordUnlocked(true);
    setOwnerUnlockDismissed(false);
  };

  const handleSaveOwnerPassword = async (newPassword: string) => {
    if (!isOwner) return;
    const updatedMeta = await configureOwnerPassword(newPassword);
    setPasswordMeta(updatedMeta);
    setOwnerPasswordUnlocked(true);
  };

  const handleDisableOwnerPassword = async () => {
    if (!isOwner) return;
    const updatedMeta = await disableOwnerPassword();
    setPasswordMeta(updatedMeta);
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* LEFT MENU SIDEBAR: Performa Konten (Desktop when Performa mode active) */}
      {menuMode === 'performa' && (
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200">
          <div className="h-[72px] px-5 flex items-center justify-between border-b border-slate-200 bg-blue-50/50">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-md bg-[#064CFA] text-white inline-flex items-center justify-center shrink-0">
                <PieChart className="w-4 h-4" />
              </span>
              <span className="font-display font-bold text-sm tracking-tight text-[#064CFA] whitespace-nowrap">
                Performa Konten
              </span>
            </div>
          </div>

          <nav className="flex-1 p-3 space-y-1" aria-label="Menu Performa Konten">
            {performaNavItems.map((item) => {
              const active = performaSub === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPerformaSub(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#064CFA] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-blue-50/70 hover:text-[#064CFA]'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-200 space-y-2 text-xs text-slate-500">
            <div className="flex items-center justify-between">
              <span>Sheet Raw</span>
              <span className="font-mono-tabular text-slate-800">
                {rawContentRows.length} baris
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Sheet Sentimen</span>
              <span className="font-mono-tabular text-slate-800">
                {sentimenPostRows.length} baris
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Sheet Dimensi</span>
              <span className="font-mono-tabular text-slate-800">
                {dimensiEntries.length > 0 ? `${dimensiEntries.length} entri` : 'Belum ada'}
              </span>
            </div>
          </div>
        </aside>
      )}

      {/* LEFT DRAWER: Performa Konten (Mobile & Quick Access) */}
      {leftDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40"
          onClick={() => setLeftDrawerOpen(false)}
        >
          <aside
            className="w-72 h-full bg-white border-r border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-[72px] px-5 flex items-center justify-between border-b border-slate-200 bg-blue-50/60">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-md bg-[#064CFA] text-white inline-flex items-center justify-center shrink-0">
                  <PieChart className="w-4 h-4" />
                </span>
                <span className="font-display font-bold text-sm text-[#064CFA]">
                  Performa Konten
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLeftDrawerOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
                aria-label="Tutup menu Performa Konten"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="p-3 space-y-1 flex-1">
              {performaNavItems.map((item) => {
                const active = menuMode === 'performa' && performaSub === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMenuMode('performa');
                      setPerformaSub(item.id);
                      setLeftDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium ${
                      active
                        ? 'bg-[#064CFA] text-white'
                        : 'text-slate-600 hover:bg-blue-50/70 hover:text-[#064CFA]'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Header: Menu Kiri — Logo & Judul Dashboard (Bold) + Pengembang — Menu Kanan */}
        <header
          className={`${
            menuMode === 'performa' && performaSub === 'laporan' ? 'no-print ' : ''
          }min-h-[74px] py-2.5 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0`}
        >
          {/* LEFT MENU: Performa Konten */}
          <button
            type="button"
            onClick={() => {
              if (menuMode === 'performa') {
                setLeftDrawerOpen(true);
              } else {
                setMenuMode('performa');
              }
            }}
            className={`no-print inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg font-display text-sm font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 ${
              menuMode === 'performa'
                ? 'bg-[#064CFA] text-white border-2 border-[#064CFA] shadow-sm shadow-blue-600/25 hover:bg-[#053FD1]'
                : 'bg-blue-50 text-[#064CFA] border-2 border-[#064CFA]/45 hover:bg-[#064CFA] hover:text-white hover:border-[#064CFA]'
            }`}
            aria-label="Buka atau pilih menu Performa Konten"
          >
            <PieChart className="w-4 h-4 shrink-0" />
            <span>Performa Konten</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-80 shrink-0" />
          </button>

          {/* CENTER BRAND LOCKUP: Logo + Bold Dashboard Title + Developer Credit */}
          <div className="flex items-center justify-center print:justify-start gap-3.5 min-w-0 flex-1 px-2 print:px-0">
            <img
              src="/logo-brin.svg"
              alt="Logo Resmi Badan Riset dan Inovasi Nasional (BRIN)"
              className="h-9 w-auto object-contain shrink-0"
              referrerPolicy="no-referrer"
            />
            <span
              aria-hidden="true"
              className="h-7 w-px bg-slate-200 shrink-0 hidden sm:inline-block print:inline-block"
            />
            <div className="min-w-0 hidden sm:flex print:flex flex-col">
              <h1 className="font-display font-extrabold text-base lg:text-xl tracking-tight text-slate-900 leading-tight truncate">
                Dasbor Media Sosial BRIN
              </h1>
              <p className="text-[11px] font-medium text-slate-500 leading-tight truncate mt-0.5">
                Dikembangkan oleh Tim Produksi Media Sosial BRIN
              </p>
            </div>
          </div>

          {/* RIGHT MENU: Monitor Eksternal (Garis Tiga) */}
          <button
            type="button"
            onClick={() => setRightDrawerOpen(true)}
            className={`no-print inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg font-display text-sm font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 ${
              menuMode === 'eksternal'
                ? 'bg-[#B91C1C] text-white border-2 border-[#B91C1C] shadow-sm shadow-red-700/25 hover:bg-[#991B1B]'
                : 'bg-red-50 text-[#B91C1C] border-2 border-[#B91C1C]/45 hover:bg-[#B91C1C] hover:text-white hover:border-[#B91C1C]'
            }`}
            aria-label="Buka menu Monitor Eksternal"
          >
            <Menu className="w-4 h-4 shrink-0" />
            <span>Monitor Eksternal</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-80 shrink-0" />
          </button>
        </header>

        {/* Mobile Title & Developer Subtitle */}
        <div className="no-print sm:hidden bg-white border-b border-slate-200 px-4 py-2 flex flex-col gap-0.5">
          <div className="font-display font-extrabold text-sm text-slate-900 truncate">
            Dasbor Media Sosial BRIN
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            Dikembangkan oleh Tim Produksi Media Sosial BRIN
          </div>
        </div>

        {/* Access Role & Owner Control Strip */}
        <div className="no-print bg-slate-50/90 border-b border-slate-200 px-4 lg:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-600">
            {canEdit ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>Mode Full Akses (Pemilik)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#064CFA]">
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span>Mode Hanya Lihat · Tanpa Login</span>
              </span>
            )}
            {currentUser?.email && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-slate-500 truncate max-w-[260px]">
                  {isOwner
                    ? currentUser.email
                    : `Masuk sebagai ${currentUser.email} (baca-saja)`}
                </span>
              </>
            )}
            {authError && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-red-700 font-medium">{authError}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOwner && canEdit && (
              <button
                type="button"
                onClick={() => setIsAdminPanelOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#B91C1C]" />
                <span>Password Pemilik</span>
              </button>
            )}

            {isOwner &&
              ownerMetaLoaded &&
              passwordMeta.ownerEnabled &&
              !ownerPasswordUnlocked && (
                <button
                  type="button"
                  onClick={() => setOwnerUnlockDismissed(false)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Buka Full Akses</span>
                </button>
              )}

            {currentUser ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:text-red-700 hover:border-red-200 hover:bg-red-50 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:border-slate-900 hover:text-slate-900 disabled:opacity-50 whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#B91C1C]" />
                <span>
                  {isSigningIn ? 'Membuka Google...' : 'Login Pemilik (Full Akses)'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Actionable Helper Banner for Firebase auth/unauthorized-domain */}
        {unauthorizedDomainHost && (
          <div className="no-print bg-amber-50 border-b border-amber-200 px-4 lg:px-6 py-3 text-xs text-amber-950 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="font-semibold flex items-center gap-1.5 text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Domain aplikasi belum masuk daftar Authorized Domains di Firebase Console
                </span>
              </div>
              <p className="text-amber-900/90 leading-relaxed">
                Tambahkan domain{' '}
                <code className="px-1.5 py-0.5 bg-white border border-amber-300 rounded font-mono-tabular text-[11px]">
                  {unauthorizedDomainHost}
                </code>{' '}
                ke menu{' '}
                <span className="font-semibold">
                  Authentication → Settings → Authorized domains
                </span>{' '}
                pada project Firebase{' '}
                <code className="font-mono-tabular font-semibold">
                  {FIREBASE_PROJECT_ID}
                </code>
                , lalu klik Login Pemilik kembali.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(unauthorizedDomainHost);
                  if (ok) {
                    setCopiedDomain(true);
                    window.setTimeout(() => setCopiedDomain(false), 2000);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 rounded-md hover:bg-amber-100 whitespace-nowrap"
              >
                {copiedDomain ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Domain Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Domain</span>
                  </>
                )}
              </button>
              <a
                href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-800 rounded-md hover:bg-amber-900 whitespace-nowrap"
              >
                <span>Buka Firebase Authorized Domains</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => {
                  setUnauthorizedDomainHost(null);
                  setAuthError(null);
                }}
                className="p-1 text-amber-700 hover:text-amber-950"
                aria-label="Tutup pemberitahuan domain"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Workspace Viewport */}
        <main className="flex-1 p-4 lg:p-8 print:p-0 max-w-[1440px] w-full mx-auto space-y-6 print:space-y-4">
          {/* PERFORMA KONTEN WORKSPACE */}
          {menuMode === 'performa' && (
            <PerformaKontenView
              activeSubSection={performaSub}
              onChangeSubSection={setPerformaSub}
              selectedYear={performaYear}
              onChangeYear={handleChangePerformaYear}
              isYearLoading={performaYear === '2025' && is2025Loading}
              yearError={performaYear === '2025' ? error2025 : null}
              onRetryYearLoad={() => load2025PerformaData(true)}
              rawRows={performaYear === '2025' ? rawContentRows2025 : rawContentRows}
              baselineRows2025={rawContentRows2025}
              baselineSentimenRows2025={sentimenPostRows2025}
              sentimenRows={
                performaYear === '2025' ? sentimenPostRows2025 : sentimenPostRows
              }
              dimensiEntries={performaYear === '2025' ? [] : dimensiEntries}
              eksternalItems={allCombinedRaw}
              narrativeOverrides={narrativeOverrides}
              onSaveNarrativeOverride={handleSaveNarrativeOverride}
              onResetNarrativeOverride={handleResetNarrativeOverride}
              sourceConfig={performaSourceConfig}
              isSyncing={performaYear === '2025' ? is2025Loading : isPerformaSyncing}
              onConnectBahanSheet={handleConnectBahanSheet}
              onConnectDimensiSheet={handleConnectDimensiSheet}
              onUploadCsv={handleUploadPerformaCsv}
              onResetToBundled={handleResetPerformaToBundled}
              onSyncPerforma={
                performaYear === '2025'
                  ? () => load2025PerformaData(true)
                  : syncPerformaSources
              }
              readOnly={isReadOnly}
            />
          )}

          {/* MONITOR EKSTERNAL WORKSPACE (Existing Monitoring Views) */}
          {menuMode === 'eksternal' && (
            <>
              {(medsosConfig.error || beritaConfig.error) && activeNav !== 'sources' && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <span>
                    {medsosConfig.error || beritaConfig.error}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveNav('sources')}
                    className="font-semibold underline whitespace-nowrap self-start sm:self-auto"
                  >
                    Periksa Sumber Google Sheets →
                  </button>
                </div>
              )}

              {/* Onboarding Banner when no sheets connected yet */}
              {!hasAnyConnectedSheet && activeNav !== 'sources' && (
                <div className="bg-white border border-slate-200 rounded-lg p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                  <div className="space-y-2 max-w-2xl">
                    <h1 className="text-xl font-semibold text-slate-900">
                      Tempel Tautan Google Sheets Media Sosial &amp; Berita
                    </h1>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Dashboard ini membaca langsung Google Sheets BRIN tanpa perlu login akun Google. Buka halaman Sumber Google Sheets untuk menyalin atau menghubungkan kedua link sheet resmi.
                    </p>
                  </div>
                  <div className="shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveNav('sources')}
                      className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
                    >
                      Buka Pengaturan 2 Sheets
                    </button>
                  </div>
                </div>
              )}

              {/* Global Date, Noise Filter & Workspace Actions Strip */}
              <div className="no-print flex flex-wrap items-center justify-between gap-3">
                {hasAnyData && activeNav !== 'sources' && activeNav !== 'daily-analysis' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-md"
                      role="group"
                      aria-label="Filter Rentang Waktu Crawling"
                    >
                      {(
                        [
                          { id: 'today', label: 'Hari Terakhir' },
                          { id: '7d', label: '7 Hari' },
                          { id: '14d', label: '14 Hari' },
                          { id: '30d', label: '30 Hari' },
                          { id: 'all', label: 'Semua' },
                        ] as const
                      ).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setDateRange(preset.id)}
                          className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                            dateRange === preset.id
                              ? 'bg-[#B91C1C] text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={hideNoise}
                        onChange={() => setHideNoise(!hideNoise)}
                        className="rounded border-slate-300 text-[#B91C1C] focus:ring-[#B91C1C]"
                      />
                      <span>Saring Noise Non-BRIN (Sergey Brin, dll.)</span>
                    </label>
                  </div>
                ) : (
                  <div />
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {(medsosConfig.lastSyncedAt || beritaConfig.lastSyncedAt) && (
                    <span className="text-xs text-slate-500 font-mono-tabular mr-1">
                      Sinkron terakhir:{' '}
                      {medsosConfig.lastSyncedAt || beritaConfig.lastSyncedAt}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (hasAnyConnectedSheet) {
                        void syncAllSheets();
                      } else {
                        setActiveNav('sources');
                      }
                    }}
                    disabled={isSyncing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                    />
                    <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                    title="Cetak dashboard atau simpan sebagai PDF"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak / PDF</span>
                  </button>
                </div>
              </div>

          {/* VIEW 1: RINGKASAN EKSEKUTIF */}
          {activeNav === 'overview' && (
            <div className="space-y-6">
              {/* 4-Column Dynamic Stack Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 print:grid-cols-2 gap-4 print:gap-3">
                {/* Card 1: Total Item Relevan BRIN */}
                <button
                  type="button"
                  onClick={() => scrollToEksternalSection('eksternal-tabel-gabungan')}
                  className="relative overflow-hidden text-left bg-white border border-slate-200 rounded-xl p-5 print:p-3.5 flex flex-col justify-between gap-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-300 cursor-pointer group print-avoid-break"
                  title="Klik untuk melihat Daftar Lengkap Hasil Crawling"
                >
                  <div className="absolute top-0 left-0 right-0 h-[3px] bg-slate-900" />
                  <div className="space-y-2 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Total Item Relevan BRIN
                      </span>
                      <span className="w-6 h-6 rounded-md bg-slate-900 text-white inline-flex items-center justify-center shrink-0">
                        <Radar className="w-3.5 h-3.5" />
                      </span>
                    </div>

                    <div className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 font-mono-tabular">
                      {relevantCombined.length}
                    </div>

                    <div className="text-xs text-slate-600 font-mono-tabular truncate">
                      {rangedCombined.length - relevantCombined.length} noise disaring
                    </div>
                  </div>

                  {/* Dynamic Relevan vs Noise ratio bar */}
                  {(() => {
                    const rawTot = Math.max(1, rangedCombined.length);
                    const noiseCount = Math.max(
                      0,
                      rangedCombined.length - relevantCombined.length
                    );
                    const relPct = Math.round((relevantCombined.length / rawTot) * 100);
                    return (
                      <div className="w-full pt-2 border-t border-slate-100 space-y-1.5">
                        <div className="w-full h-2 rounded-full overflow-hidden flex bg-slate-100 gap-px">
                          <div
                            className="h-full bg-slate-900"
                            style={{ width: `${relPct}%` }}
                          />
                          <div
                            className="h-full bg-slate-300"
                            style={{ width: `${Math.max(0, 100 - relPct)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono-tabular">
                          <span className="font-semibold text-slate-800">
                            Relevan {relPct}%
                          </span>
                          <span className="text-slate-400">
                            Noise {noiseCount} item
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </button>

                {/* Card 2: Pemberitaan Media (Sheet Berita) */}
                <button
                  type="button"
                  onClick={() => setActiveNav('berita')}
                  className="relative overflow-hidden text-left bg-white border border-slate-200 rounded-xl p-5 print:p-3.5 flex flex-col justify-between gap-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-red-200 cursor-pointer group print-avoid-break"
                  title="Klik untuk membuka halaman monitoring Berita"
                >
                  <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#B91C1C]" />
                  <div className="space-y-2 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Pemberitaan Media (Sheet Berita)
                      </span>
                      <span className="w-6 h-6 rounded-md bg-[#B91C1C] text-white inline-flex items-center justify-center shrink-0">
                        <Newspaper className="w-3.5 h-3.5" />
                      </span>
                    </div>

                    <div className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#B91C1C] font-mono-tabular">
                      {relevantBerita.length}
                    </div>

                    <div className="text-xs text-slate-600 font-mono-tabular truncate">
                      {uniqueMediaCount} sumber media unik
                    </div>
                  </div>

                  {/* Mini 7-day news pulse bars */}
                  <div className="w-full pt-2 border-t border-slate-100">
                    {eksternalBeritaDailyBars.length > 0 ? (
                      <div className="flex items-end gap-1 h-7">
                        {eksternalBeritaDailyBars.map((d) => {
                          const maxB = Math.max(
                            1,
                            ...eksternalBeritaDailyBars.map((x) => x.count)
                          );
                          const hPct = Math.max(18, Math.round((d.count / maxB) * 100));
                          return (
                            <div
                              key={d.iso}
                              className="flex-1 flex flex-col items-center gap-0.5 h-full justify-end"
                              title={`${d.label}: ${d.count} berita`}
                            >
                              <div
                                className="w-full bg-[#B91C1C]/85 rounded-t-xs transition-all duration-200"
                                style={{ height: `${hPct}%` }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400">
                        Belum ada data berita harian
                      </div>
                    )}
                    <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-tabular mt-1">
                      <span>Pulse 7 tanggal terakhir</span>
                      <span className="text-[#B91C1C] font-semibold">Detail →</span>
                    </div>
                  </div>
                </button>

                {/* Card 3: Konten Media Sosial (Sheet Medsos) */}
                <button
                  type="button"
                  onClick={() => setActiveNav('medsos')}
                  className="relative overflow-hidden text-left bg-white border border-slate-200 rounded-xl p-5 print:p-3.5 flex flex-col justify-between gap-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-blue-200 cursor-pointer group print-avoid-break"
                  title="Klik untuk membuka halaman monitoring Media Sosial"
                >
                  <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#064CFA]" />
                  <div className="space-y-2 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Konten Media Sosial (Sheet Medsos)
                      </span>
                      <span className="w-6 h-6 rounded-md bg-[#064CFA] text-white inline-flex items-center justify-center shrink-0">
                        <MessageSquareText className="w-3.5 h-3.5" />
                      </span>
                    </div>

                    <div className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#064CFA] font-mono-tabular">
                      {relevantMedsos.length}
                    </div>

                    <div className="text-xs text-slate-600 truncate">
                      Instagram · TikTok · X · Facebook
                    </div>
                  </div>

                  {/* 4 Authentic Channel Badges + live counts */}
                  <div className="w-full pt-2 border-t border-slate-100 grid grid-cols-4 gap-1">
                    {(
                      [
                        { key: 'ig', val: eksternalMedsosChannelCounts.ig },
                        { key: 'tiktok', val: eksternalMedsosChannelCounts.tiktok },
                        { key: 'x', val: eksternalMedsosChannelCounts.x },
                        { key: 'fb', val: eksternalMedsosChannelCounts.fb },
                      ] as const
                    ).map((item) => {
                      const brand = SOCIAL_CHANNEL_BRANDS[item.key];
                      return (
                        <div
                          key={item.key}
                          className="flex items-center gap-1 min-w-0"
                          title={`${brand.short}: ${item.val} konten`}
                        >
                          <SocialPlatformBadge
                            channel={item.key}
                            color={brand.color}
                            size="sm"
                          />
                          <span
                            className="text-[11px] font-mono-tabular font-semibold truncate"
                            style={{ color: brand.textColor }}
                          >
                            {item.val}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </button>

                {/* Card 4: Indikasi Nada Positif (Judul) */}
                <button
                  type="button"
                  onClick={() => scrollToEksternalSection('eksternal-nada-judul')}
                  className="relative overflow-hidden text-left bg-white border border-slate-200 rounded-xl p-5 print:p-3.5 flex flex-col justify-between gap-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-emerald-200 cursor-pointer group print-avoid-break"
                  title="Klik untuk melihat grafik Indikasi Nada Judul"
                >
                  <div className="absolute top-0 left-0 right-0 h-[3px] bg-emerald-600" />
                  <div className="space-y-2 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Indikasi Nada Positif (Judul)
                      </span>
                      <span className="w-6 h-6 rounded-md bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                        <Smile className="w-3.5 h-3.5" />
                      </span>
                    </div>

                    <div className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-emerald-700 font-mono-tabular">
                      {positiveShare}%
                    </div>

                    <div className="text-xs text-slate-600 truncate">
                      Analisis ringan judul berita &amp; konten
                    </div>
                  </div>

                  {/* Dynamic tri-color sentiment spectrum bar */}
                  <div className="w-full pt-2 border-t border-slate-100 space-y-1.5">
                    <div className="w-full h-2 rounded-full overflow-hidden flex bg-slate-100 gap-px">
                      <div
                        style={{ width: `${eksternalToneStats.posPct}%` }}
                        className="bg-emerald-600 h-full"
                      />
                      <div
                        style={{ width: `${eksternalToneStats.neuPct}%` }}
                        className="bg-slate-400 h-full"
                      />
                      <div
                        style={{ width: `${eksternalToneStats.negPct}%` }}
                        className="bg-red-600 h-full"
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono-tabular">
                      <span className="text-emerald-700 font-semibold">
                        +{eksternalToneStats.posPct}%
                      </span>
                      <span className="text-slate-500">
                        ={eksternalToneStats.neuPct}%
                      </span>
                      <span className="text-red-700 font-semibold">
                        -{eksternalToneStats.negPct}%
                      </span>
                    </div>
                  </div>
                </button>
              </div>

              {/* Analisis Ringan Harian Preview Card */}
              {latestBrief && (
                <div className="relative overflow-hidden bg-white border border-slate-200 rounded-xl p-6 space-y-4 print-avoid-break">
                  <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#B91C1C]" />
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3.5">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>Analisis Ringan Harian (Judul Berita &amp; Konten)</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        {latestBrief.signal.level === 'Aman' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>
                              Status Aman
                              {latestBrief.signal.isCrisisDismissed
                                ? ' (Terverifikasi Manual)'
                                : ''}
                            </span>
                          </span>
                        ) : latestBrief.signal.level === 'Waspada' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Status Waspada</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>Status Peringatan</span>
                          </span>
                        )}
                      </div>
                      <h2 className="text-base font-display font-bold text-slate-900">
                        Sorotan Tanggal Crawling {latestBrief.dateDisplay}
                      </h2>
                    </div>
                    <div className="no-print flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
                      {canEdit && (
                        !isEditingOverviewNarrative ? (
                          <button
                            type="button"
                            onClick={() => {
                              setOverviewNarrativeDraft(latestBrief.summarySentence);
                              setIsEditingOverviewNarrative(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                handleSaveNarrativeOverride(latestBrief.dateISO, {
                                  summarySentence: overviewNarrativeDraft.trim(),
                                });
                                setIsEditingOverviewNarrative(false);
                                setJustSavedOverviewNarrative(true);
                                window.setTimeout(
                                  () => setJustSavedOverviewNarrative(false),
                                  2200
                                );
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] whitespace-nowrap shrink-0"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>Save</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsEditingOverviewNarrative(false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Batal</span>
                            </button>
                          </>
                        )
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          const text = formatDailyAnalysisCopyText({
                            dateDisplay: latestBrief.dateDisplay,
                            signalLevel: latestBrief.signal.level,
                            positiveNeutralPct:
                              latestBrief.signal.positiveNeutralPct,
                            negativePct: latestBrief.signal.negativePct,
                            beritaCount: latestBrief.beritaCount,
                            medsosCount: latestBrief.medsosCount,
                            summarySentence: latestBrief.summarySentence,
                            prominentIssue: latestBrief.prominentIssue,
                            topMedia: latestBrief.topMedia,
                            topSocialPlatforms: latestBrief.topSocialPlatforms,
                            positiveSummary: latestBrief.positiveSummary,
                            negativeSummary: latestBrief.negativeSummary,
                            toneCounts: latestBrief.toneCounts,
                            tonePercentages: latestBrief.tonePercentages,
                            triggeredRuleTitles: latestBrief.signal.rapidMinerRules
                              .filter((r) => r.triggered)
                              .map((r) => `${r.title} (${r.observedLabel})`),
                            isCrisisDismissed: latestBrief.signal.isCrisisDismissed,
                            originalSignalLevel: latestBrief.signal.originalLevel,
                            topTopics: latestBrief.topTopics,
                            recommendations: latestBrief.recommendations,
                            highlightsBerita: latestBrief.highlightsBerita,
                            highlightsMedsos: latestBrief.highlightsMedsos,
                          });
                          const ok = await copyTextToClipboard(text);
                          if (ok) {
                            setCopiedOverviewBrief(true);
                            window.setTimeout(
                              () => setCopiedOverviewBrief(false),
                              2200
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        {copiedOverviewBrief ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            <span className="text-emerald-700">Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin Deskripsi</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveNav('daily-analysis')}
                        className="text-xs font-semibold text-[#B91C1C] hover:underline whitespace-nowrap shrink-0"
                      >
                        Lihat Analisis Harian Lengkap →
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-50/70 border border-slate-200/70 rounded-lg p-4 space-y-2">
                    {isEditingOverviewNarrative ? (
                      <>
                        <textarea
                          value={overviewNarrativeDraft}
                          onChange={(e) => setOverviewNarrativeDraft(e.target.value)}
                          rows={4}
                          aria-label="Edit narasi ringkasan harian"
                          className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md leading-relaxed focus:outline-none focus:border-slate-900"
                        />
                        {latestBrief.isNarrativeEdited && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                handleResetNarrativeOverride(latestBrief.dateISO);
                                setIsEditingOverviewNarrative(false);
                              }}
                              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 underline"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Kembalikan ke Narasi Otomatis</span>
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-slate-800 leading-relaxed max-w-4xl whitespace-pre-line">
                          {latestBrief.summarySentence}
                        </p>
                        {(latestBrief.isNarrativeEdited ||
                          justSavedOverviewNarrative) && (
                          <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 font-medium">
                            <Check className="w-3 h-3" />
                            <span>
                              {justSavedOverviewNarrative
                                ? 'Narasi berhasil disimpan permanen'
                                : `Narasi diedit manual${
                                    latestBrief.narrativeUpdatedAt
                                      ? ` (${latestBrief.narrativeUpdatedAt})`
                                      : ''
                                  }`}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Charts Grid (Combined in one card) */}
              <div
                id="eksternal-nada-judul"
                className="bg-white border border-slate-200 rounded-xl p-6 print:p-4 scroll-mt-4 print:overflow-visible"
              >
                <div className="grid grid-cols-1 xl:grid-cols-3 print:grid-cols-1 gap-6 xl:gap-8 print:gap-4 xl:divide-x print:divide-x-0 print:divide-y xl:divide-slate-100">
                  <div className="xl:col-span-2 min-w-0 print-avoid-break">
                    <div className="mb-4">
                      <h2 className="text-base font-semibold text-slate-900">
                        Tren Volume Harian (Medsos vs Berita)
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Berdasarkan tanggal crawling harian dari kedua Google Sheets · Klik tombol kanal untuk sorot kurva
                      </p>
                    </div>
                    <DailyTrendChart items={relevantCombined} dateBasis="crawled" />
                  </div>

                  <div className="min-w-0 space-y-4 pt-6 border-t border-slate-100 xl:pt-0 xl:border-t-0 xl:pl-8 print:pt-4 print:pl-0 print-avoid-break">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Indikasi Nada Judul
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Klasifikasi ringan kata kunci pada judul
                      </p>
                    </div>
                    <ToneComparisonChart
                      medsosItems={relevantMedsos}
                      beritaItems={relevantBerita}
                    />
                  </div>
                </div>
              </div>

              {/* Platform & Media Leaderboards (Combined in one card) */}
              <div
                id="eksternal-sebaran-sumber"
                className="bg-white border border-slate-200 rounded-xl p-6 print:p-4 scroll-mt-4 print:overflow-visible"
              >
                <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-1 gap-6 lg:gap-8 print:gap-4 lg:divide-x print:divide-x-0 print:divide-y lg:divide-slate-100">
                  <div className="space-y-4 min-w-0 print-avoid-break">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-md bg-[#064CFA] text-white inline-flex items-center justify-center shrink-0">
                          <MessageSquareText className="w-3.5 h-3.5" />
                        </span>
                        <h2 className="text-base font-semibold text-slate-900">
                          Sebaran Platform Media Sosial
                        </h2>
                      </div>
                      <span className="text-xs text-slate-500 font-mono-tabular">
                        {relevantMedsos.length} konten
                      </span>
                    </div>
                    <SourceLeaderboardChart
                      items={relevantMedsos}
                      chartTitle="Sebaran Platform Media Sosial BRIN"
                      emptyMessage="Hubungkan Sheet 1 (Media Sosial) untuk melihat sebaran Instagram, TikTok, X, dan Facebook."
                    />
                  </div>

                  <div className="space-y-4 pt-6 border-t border-slate-100 lg:pt-0 lg:border-t-0 lg:pl-8 print:pt-4 print:pl-0 min-w-0 print-avoid-break">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-md bg-[#B91C1C] text-white inline-flex items-center justify-center shrink-0">
                          <Newspaper className="w-3.5 h-3.5" />
                        </span>
                        <h2 className="text-base font-semibold text-slate-900">
                          Sumber Media Berita Teraktif
                        </h2>
                      </div>
                      <span className="text-xs text-slate-500 font-mono-tabular">
                        {relevantBerita.length} berita
                      </span>
                    </div>
                    <SourceLeaderboardChart
                      items={relevantBerita}
                      chartTitle="Sumber Media Berita Teraktif BRIN"
                      emptyMessage="Hubungkan Sheet 2 (Berita) untuk melihat media berita teraktif."
                    />
                  </div>
                </div>
              </div>

              {/* Combined Table */}
              <div id="eksternal-tabel-gabungan" className="scroll-mt-4">
                <MediaDataTable
                  items={rangedCombined}
                  title="Daftar Lengkap Hasil Crawling Media Sosial & Berita"
                  showChannelColumn
                  exportFilename="brin_monitoring_gabungan.csv"
                  hideNoise={hideNoise}
                  onToggleHideNoise={() => setHideNoise(!hideNoise)}
                  onUpdateTone={handleUpdateTone}
                  onResetTone={handleResetTone}
                  onExcludeItem={handleExcludeItem}
                  onRestoreItem={handleRestoreItem}
                  readOnly={isReadOnly}
                />
              </div>

              {/* Sinyal Parameter Harian & Keputusan Krisis (Bagian Paling Bawah) */}
              <SignalParameterCard
                signal={
                  latestBrief
                    ? latestBrief.signal
                    : applyCrisisDismissal(
                        evaluateDailySignal(relevantCombined),
                        crisisDismissals['overview-all']
                      )
                }
                dateLabel={latestBrief?.dateDisplay}
                dateKey={latestBrief?.dateISO || 'overview-all'}
                beritaCount={latestBrief?.beritaCount}
                medsosCount={latestBrief?.medsosCount}
                onDismissCrisis={canEdit ? handleDismissCrisis : undefined}
                onRestoreCrisisCheck={canEdit ? handleRestoreCrisisCheck : undefined}
                onUpdateTone={canEdit ? handleUpdateTone : undefined}
                readOnly={isReadOnly}
              />
            </div>
          )}

          {/* VIEW 2: ANALISIS HARIAN */}
          {activeNav === 'daily-analysis' && (
            <DailyAnalysisView
              items={allCombinedRaw}
              hideNoise={hideNoise}
              crisisDismissals={crisisDismissals}
              narrativeOverrides={narrativeOverrides}
              onToggleHideNoise={() => setHideNoise(!hideNoise)}
              onUpdateTone={handleUpdateTone}
              onDismissCrisis={handleDismissCrisis}
              onRestoreCrisisCheck={handleRestoreCrisisCheck}
              onSaveNarrativeOverride={handleSaveNarrativeOverride}
              onResetNarrativeOverride={handleResetNarrativeOverride}
              readOnly={isReadOnly}
            />
          )}

          {/* VIEW 3: MEDIA SOSIAL */}
          {activeNav === 'medsos' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 print:grid-cols-1 gap-6 print:gap-4">
                <div className="relative overflow-hidden print:overflow-visible lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 print:p-4 min-w-0 print-avoid-break">
                  <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#064CFA]" />
                  <div className="mb-4 flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-md bg-[#064CFA] text-white inline-flex items-center justify-center shrink-0">
                      <MessageSquareText className="w-4 h-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Tren Harian Konten Media Sosial
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Berdasarkan Timestamp Tarik &amp; Tanggal Publikasi
                      </p>
                    </div>
                  </div>
                  <DailyTrendChart
                    items={relevantMedsos}
                    showDualChannel={false}
                    singleChannelColor="#064CFA"
                    singleChannelLabel="Konten Media Sosial"
                    chartTitle="Tren Harian Konten Media Sosial BRIN"
                    chartSubtitle="Berdasarkan Timestamp Tarik & Tanggal Publikasi"
                  />
                </div>
                <div className="relative overflow-hidden print:overflow-visible bg-white border border-slate-200 rounded-xl p-6 print:p-4 space-y-4 min-w-0 print-avoid-break">
                  <div className="absolute top-0 left-0 right-0 h-[3px] bg-slate-900" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Distribusi Platform
                  </h2>
                  <SourceLeaderboardChart
                    items={relevantMedsos}
                    chartTitle="Distribusi Platform Media Sosial BRIN"
                    emptyMessage="Belum ada data dari Sheet Media Sosial."
                  />
                </div>
              </div>

              <MediaDataTable
                items={rangedMedsos}
                title="Data Monitoring Media Sosial (Sheet 1)"
                exportFilename="brin_monitoring_medsos.csv"
                hideNoise={hideNoise}
                onToggleHideNoise={() => setHideNoise(!hideNoise)}
                onUpdateTone={handleUpdateTone}
                onResetTone={handleResetTone}
                onExcludeItem={handleExcludeItem}
                onRestoreItem={handleRestoreItem}
                readOnly={isReadOnly}
              />
            </div>
          )}

          {/* VIEW 4: BERITA */}
          {activeNav === 'berita' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 print:grid-cols-1 gap-6 print:gap-4">
                <div className="relative overflow-hidden print:overflow-visible lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 print:p-4 min-w-0 print-avoid-break">
                  <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#B91C1C]" />
                  <div className="mb-4 flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-md bg-[#B91C1C] text-white inline-flex items-center justify-center shrink-0">
                      <Newspaper className="w-4 h-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Tren Harian Pemberitaan Media
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Berdasarkan Waktu Crawling &amp; Tanggal Terbit
                      </p>
                    </div>
                  </div>
                  <DailyTrendChart
                    items={relevantBerita}
                    showDualChannel={false}
                    singleChannelColor="#B91C1C"
                    singleChannelLabel="Berita BRIN"
                    chartTitle="Tren Harian Pemberitaan Media BRIN"
                    chartSubtitle="Berdasarkan Waktu Crawling & Tanggal Terbit"
                  />
                </div>
                <div className="relative overflow-hidden print:overflow-visible bg-white border border-slate-200 rounded-xl p-6 print:p-4 space-y-4 min-w-0 print-avoid-break">
                  <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#B91C1C]" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Media Berita Teratas
                  </h2>
                  <SourceLeaderboardChart
                    items={relevantBerita}
                    chartTitle="Media Berita Teratas BRIN"
                    emptyMessage="Belum ada data dari Sheet Berita."
                  />
                </div>
              </div>

              <MediaDataTable
                items={rangedBerita}
                title="Data Monitoring Berita (Sheet 2)"
                exportFilename="brin_monitoring_berita.csv"
                hideNoise={hideNoise}
                onToggleHideNoise={() => setHideNoise(!hideNoise)}
                onUpdateTone={handleUpdateTone}
                onResetTone={handleResetTone}
                onExcludeItem={handleExcludeItem}
                onRestoreItem={handleRestoreItem}
                readOnly={isReadOnly}
              />
            </div>
          )}

          {/* VIEW 5: SUMBER GOOGLE SHEETS */}
          {activeNav === 'sources' && (
            <SheetsConfigView
              medsosConfig={medsosConfig}
              beritaConfig={beritaConfig}
              syncInterval={syncInterval}
              isSyncing={isSyncing}
              onChangeSyncInterval={setSyncInterval}
              onConnectSpreadsheet={handleConnectSpreadsheet}
              onSelectTab={handleSelectTab}
              onUpdateMapping={handleUpdateMapping}
              onSyncAll={() => syncAllSheets()}
              onDisconnectSheet={handleDisconnectSheet}
              readOnly={isReadOnly}
            />
          )}
            </>
          )}
        </main>
      </div>

      {/* RIGHT MENU SIDEBAR: Monitor Eksternal (Desktop when Monitor Eksternal active) */}
      {menuMode === 'eksternal' && (
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-l border-slate-200">
          <div className="h-[72px] px-5 flex items-center justify-between border-b border-slate-200 bg-red-50/50">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-md bg-[#B91C1C] text-white inline-flex items-center justify-center shrink-0">
                <Menu className="w-4 h-4" />
              </span>
              <span className="font-display font-bold text-sm tracking-tight text-[#B91C1C] whitespace-nowrap">
                Monitor Eksternal
              </span>
            </div>
          </div>

          <nav className="flex-1 p-3 space-y-1" aria-label="Menu Monitor Eksternal">
            {eksternalNavItems.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNav(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#B91C1C] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-red-50/70 hover:text-[#B91C1C]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-200 space-y-2 text-xs text-slate-500">
            <div className="flex items-center justify-between">
              <span>Sheet Medsos</span>
              <span className="font-mono-tabular text-slate-800">
                {medsosConfig.spreadsheetId ? `${medsosItems.length} baris` : 'Belum ada'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Sheet Berita</span>
              <span className="font-mono-tabular text-slate-800">
                {beritaConfig.spreadsheetId ? `${beritaItems.length} baris` : 'Belum ada'}
              </span>
            </div>
          </div>
        </aside>
      )}

      {/* RIGHT DRAWER: Monitor Eksternal (Menu Garis Tiga sebelah kanan) */}
      {rightDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end"
          onClick={() => setRightDrawerOpen(false)}
        >
          <aside
            className="w-72 h-full bg-white border-l border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-[72px] px-5 flex items-center justify-between border-b border-slate-200 bg-red-50/60">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-md bg-[#B91C1C] text-white inline-flex items-center justify-center shrink-0">
                  <Menu className="w-4 h-4" />
                </span>
                <span className="font-display font-bold text-sm text-[#B91C1C]">
                  Monitor Eksternal
                </span>
              </div>
              <button
                type="button"
                onClick={() => setRightDrawerOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
                aria-label="Tutup menu Monitor Eksternal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="p-3 space-y-1 flex-1">
              {eksternalNavItems.map((item) => {
                const active = menuMode === 'eksternal' && activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMenuMode('eksternal');
                      setActiveNav(item.id);
                      setRightDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium ${
                      active
                        ? 'bg-[#B91C1C] text-white'
                        : 'text-slate-600 hover:bg-red-50/70 hover:text-[#B91C1C]'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-200 space-y-2 text-xs text-slate-500">
              <div className="flex items-center justify-between">
                <span>Sheet Medsos</span>
                <span className="font-mono-tabular text-slate-800">
                  {medsosConfig.spreadsheetId ? `${medsosItems.length} baris` : 'Belum ada'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Sheet Berita</span>
                <span className="font-mono-tabular text-slate-800">
                  {beritaConfig.spreadsheetId ? `${beritaItems.length} baris` : 'Belum ada'}
                </span>
              </div>
            </div>
          </aside>
        </div>
      )}
      {/* OWNER OPTIONAL PASSWORD SETTINGS MODAL */}
      {isOwner && canEdit && (
        <OwnerAccessManagerModal
          isOpen={isAdminPanelOpen}
          onClose={() => setIsAdminPanelOpen(false)}
          passwordMeta={passwordMeta}
          onSaveOwnerPassword={handleSaveOwnerPassword}
          onDisableOwnerPassword={handleDisableOwnerPassword}
        />
      )}

      {/* NON-BLOCKING OWNER PASSWORD VERIFICATION MODAL (WHEN OWNER PASSWORD LOCK ENABLED) */}
      {isOwner &&
        ownerMetaLoaded &&
        passwordMeta.ownerEnabled &&
        !ownerPasswordUnlocked && (
          <OwnerUnlockModal
            isOpen={!ownerUnlockDismissed}
            userEmail={currentUser?.email || ''}
            onUnlockWithPassword={handleUnlockOwnerWithPassword}
            onBypassWithGoogle={handleBypassOwnerLockWithGoogle}
            onStayReadOnly={() => setOwnerUnlockDismissed(true)}
          />
        )}
    </div>
  );
}
