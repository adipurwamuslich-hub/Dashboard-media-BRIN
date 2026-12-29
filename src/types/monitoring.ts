export type ChannelType = 'medsos' | 'berita';

export type LightweightTone = 'Positif' | 'Netral' | 'Negatif';

export type SignalLevel = 'Aman' | 'Waspada' | 'Peringatan' | 'Belum Ada Data';

export interface RapidMinerRuleResult {
  id: string;
  number: number;
  title: string;
  thresholdLabel: string;
  observedLabel: string;
  triggered: boolean;
  severityLabel: string;
  matchedItems: MediaItem[];
}

export interface DailySignalStatus {
  level: SignalLevel;
  total: number;
  beritaTotal: number;
  medsosTotal: number;
  positiveNeutralCount: number;
  negativeCount: number;
  positiveNeutralPct: number;
  negativePct: number;
  sentimentLevel: SignalLevel;
  rapidMinerTriggeredCount: number;
  rapidMinerRules: RapidMinerRuleResult[];
  ruleDescription: string;
  isCrisisDismissed?: boolean;
  originalLevel?: SignalLevel;
  dismissedAt?: string;
}

export interface ToneOverrideRecord {
  tone?: LightweightTone;
  updatedAt: string;
  relevanceStatus?: 'excluded' | 'restored';
}

export interface CrisisDismissalRecord {
  dateKey: string;
  dismissedAt: string;
  originalLevel: SignalLevel;
}

export interface DailyNarrativeOverrideRecord {
  dateISO: string;
  updatedAt: string;
  summarySentence?: string;
  prominentIssueDescription?: string;
  positiveBerita?: string;
  positiveMedsos?: string;
  negativeBerita?: string;
  negativeMedsos?: string;
  recommendations?: string[];
  reportSections?: Record<string, string>;
}

export interface ColumnMapping {
  crawledAt: string; // Tanggal crawling (Timestamp Tarik / Waktu Crawling)
  publishedAt: string; // Tanggal berita/konten rilis (Tanggal Publikasi / Tanggal Terbit)
  title: string; // Judul berita / Judul konten
  source: string; // Sumber Media atau Platform single column
  author: string; // Nama Akun / Penulis
  url: string; // URL Konten / Link Asli Berita
  fallbackUrl: string; // Link Berita (aggregator fallback)
  // Optional boolean-flag platform columns (e.g., Instagram, TikTok, X, Facebook = "1")
  platformFlags: string[];
}

export interface MediaItem {
  id: string;
  channel: ChannelType;
  crawledAtRaw: string;
  crawledDateISO: string; // YYYY-MM-DD
  crawledDisplay: string;
  publishedAtRaw: string;
  publishedDateISO: string; // YYYY-MM-DD (resolved from relative time against crawledAt when needed)
  publishedDisplay: string;
  source: string; // Instagram | TikTok | X | Facebook | Nama Media Berita
  author: string; // @handle or Nama Akun
  title: string; // Judul berita atau Judul/cuplikan konten
  url: string; // Primary URL (Link Asli Berita / URL Konten)
  secondaryUrl: string; // Link Berita jika berbeda dari Link Asli Berita
  isRelevantBrin: boolean; // False if detected as false-positive noise (e.g. Sergey Brin) or manually excluded
  noiseReason: string;
  autoIsRelevantBrin?: boolean; // Original automatic relevance classification before manual override
  autoNoiseReason?: string;
  relevanceOverride?: 'excluded' | 'restored';
  topic: string; // Auto-classified lightweight topic cluster
  tone: LightweightTone; // Lightweight keyword-based tone or manually verified tone
  isToneVerified?: boolean; // True when manually overridden by user
  verifiedAt?: string; // Timestamp string when manually verified
  overrideKey: string; // Primary legacy key across daily sheet syncs
  overrideKeys?: string[]; // Canonical multi-key aliases (URL, secondary URL, source+title, title)
  rawRowIndex: number;
}

export interface SheetSourceConfig {
  channel: ChannelType;
  rawInput: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  sheetName: string;
  availableTabs: string[];
  tabGids?: Record<string, string>;
  headers: string[];
  mapping: ColumnMapping;
  lastSyncedAt: string | null;
  rowCount: number;
  error: string | null;
}

export interface DailyBriefTopic {
  topic: string;
  scope?: string;
  count: number;
  beritaCount: number;
  medsosCount: number;
  uniqueMediaCount: number;
  uniqueBeritaMediaCount: number;
}

export interface DailyBrief {
  dateISO: string;
  dateDisplay: string;
  totalAll: number;
  totalRelevant: number;
  totalNoise: number;
  beritaCount: number;
  medsosCount: number;
  platformCounts: Record<string, number>;
  topMedia: Array<{ name: string; count: number }>;
  topSocialPlatforms: Array<{ name: string; count: number }>;
  topSocialAccounts: Array<{ name: string; platform: string; count: number }>;
  prominentIssue: {
    topic: string;
    count: number;
    uniqueMediaCount: number;
    description: string;
  };
  topTopics: DailyBriefTopic[];
  topKeywords: Array<{ word: string; count: number }>;
  toneCounts: { Positif: number; Netral: number; Negatif: number };
  tonePercentages: { Positif: number; Netral: number; Negatif: number };
  positiveSummary: {
    berita: string;
    medsos: string;
    beritaCount: number;
    medsosCount: number;
  };
  negativeSummary: {
    berita: string;
    medsos: string;
    beritaCount: number;
    medsosCount: number;
  };
  signal: DailySignalStatus;
  highlightsBerita: MediaItem[];
  highlightsMedsos: MediaItem[];
  recommendations: string[];
  summarySentence: string;
  isNarrativeEdited?: boolean;
  narrativeUpdatedAt?: string;
}

export type SyncIntervalMinutes = 0 | 5 | 15 | 60;

export type DateRangePreset = 'today' | '7d' | '14d' | '30d' | 'all';

export type NavSection = 'overview' | 'medsos' | 'berita' | 'daily-analysis' | 'sources';

export type TopMenuMode = 'performa' | 'eksternal';

export type PerformaSubSection =
  | 'ringkasan'
  | 'proporsi-followers'
  | 'kategori-respon'
  | 'er-sentimen'
  | 'produksi-kawasan'
  | 'laporan'
  | 'sumber-performa';

export type SocialChannelKey = 'ig' | 'tiktok' | 'x' | 'fb';

export type FollowerGranularity = 'daily' | 'weekly' | 'monthly';

export interface RawContentRow {
  id: string;
  rowIndex: number;
  dateRaw: string;
  dateISO: string;
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. Jan 2026
  topic: string;
  category: string; // Col C
  heuristic: string; // Col D
  igPost: number; // Col E
  igFollower: number | null; // Col F
  igLikes: number; // Col G
  igComments: number; // Col H
  igShares: number; // Col I
  igSaves: number; // Col J
  igViews: number; // Col K
  igEr: number | null; // Col L
  tikPost: number; // Col O
  tikFollower: number | null; // Col P
  tikLikes: number; // Col Q
  tikComments: number; // Col R
  tikShares: number; // Col S
  tikSaves: number; // Col T
  tikViews: number; // Col U
  tikEr: number | null; // Col V
  xPost: number; // Col Y
  xFollower: number | null; // Col Z
  xLikes: number; // Col AA
  xComments: number; // Col AB
  xShares: number; // Col AC
  xSaves: number; // Col AD
  xViews: number; // Col AE
  xEr: number | null; // Col AF
  fbPost: number; // Col AI
  fbFollower: number | null; // Col AJ
  fbLikes: number; // Col AK
  fbComments: number; // Col AL
  fbShares: number; // Col AM
  fbSaves: number; // Col AN
  fbViews: number; // Col AO
  fbEr: number | null; // Col AP
  totalFollowers: number | null;
  totalPost: number;
  totalViews: number;
  totalLikes: number; // Col AV (fallback: sum of IG/Tik/X/FB Like)
  totalComments: number; // Col AW (fallback: sum of IG/Tik/X/FB Comment)
  totalShares: number; // Col AX (fallback: sum of IG/Tik/X/FB Share)
  totalSaves: number; // Col AY (fallback: sum of IG/Tik/X/FB Save)
  totalRespon: number; // Col AZ
  produksi: string; // Col BE
  kawasan: string; // Col BF
  organisasiRiset: string; // Col BG
  kedeputian: string; // Col BH
}

export interface SentimenPostRow {
  id: string;
  rowIndex: number;
  dateRaw: string;
  dateISO: string;
  monthKey: string; // YYYY-MM
  monthLabel: string;
  title: string;
  ig: { neg: number; net: number; pos: number };
  tik: { neg: number; net: number; pos: number };
  x: { neg: number; net: number; pos: number };
  fb: { neg: number; net: number; pos: number };
  totalNeg: number;
  totalNet: number;
  totalPos: number;
  totalAll: number;
}

export interface DimensiCommentEntry {
  id: string;
  dateRaw: string;
  dateISO: string;
  monthKey: string;
  channel: string;
  title: string;
  dimension: string;
  sentiment: LightweightTone;
  comment: string;
}

export interface ChannelErBenchmark {
  key: SocialChannelKey;
  label: string;
  color: string;
  idealMin: number;
  idealMax: number;
  idealLabel: string;
  avgEr: number | null;
  medianEr: number | null;
  postCount: number;
  validErCount: number;
  excludedAnomalyCount: number;
  status: 'Dalam Batas Ideal' | 'Di Atas Batas Ideal' | 'Di Bawah Batas Ideal' | 'Belum Ada Data';
}

export interface PerformaSourceConfig {
  bahanSheetUrl: string;
  bahanSpreadsheetId: string;
  bahanTitle: string;
  rawTabName: string;
  sentimenTabName: string;
  sentimenSheetUrl: string;
  sentimenSpreadsheetId: string;
  sentimenTitle: string;
  dimensiTabName: string;
  lastSyncedAt: string | null;
  error: string | null;
  rawSourceLabel: string;
  sentimenSourceLabel: string;
  dimensiSourceLabel: string;
}

