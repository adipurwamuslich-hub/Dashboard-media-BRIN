import {
  ChannelErBenchmark,
  DimensiCommentEntry,
  FollowerGranularity,
  LightweightTone,
  RawContentRow,
  SentimenPostRow,
  SocialChannelKey,
} from '../types/monitoring';
import {
  extractSpreadsheetGid,
  fetchSheetValues,
  fetchSpreadsheetMetadata,
  parseCsvMatrix,
} from './sheetsService';

export const BUNDLED_BAHAN_RAW_URL =
  '/assets/aistudio/Bahan_Dasbor_Medsos_BRIN_2026_8151665f';
export const BUNDLED_SENTIMEN_URL =
  '/assets/aistudio/Sentimen_Medsos_2026_f0418280';

export type PerformaYear = '2026' | '2025';

export const OFFICIAL_PERFORMA_SHEETS = {
  bahan: {
    id: '16TPa2iLXdLoCo6CL6LCn7Q_vwRPOXhvs1o_G7uZdKuQ',
    url: 'https://docs.google.com/spreadsheets/d/16TPa2iLXdLoCo6CL6LCn7Q_vwRPOXhvs1o_G7uZdKuQ/edit',
    title: 'Bahan Dasbor Medsos BRIN_2026',
  },
  sentimen: {
    id: '1UMBiBTmO-_Ygi2fgo5q4x4_KxfdYpK1UuvcoAW_ro4c',
    url: 'https://docs.google.com/spreadsheets/d/1UMBiBTmO-_Ygi2fgo5q4x4_KxfdYpK1UuvcoAW_ro4c/edit#gid=533533134',
    title: 'Sentimen Medsos 2026 (Tab Dimensi)',
  },
};

export const OFFICIAL_PERFORMA_2025_SHEET = {
  id: '1ikpQ__ro5IHWL257gVKvkFfggiR6c6h1LJzFTiU4UDU',
  url: 'https://docs.google.com/spreadsheets/d/1ikpQ__ro5IHWL257gVKvkFfggiR6c6h1LJzFTiU4UDU/edit',
  title: 'Performa Medsos BRIN 2025',
  rawTabName: 'Raw',
  rawTabGid: '129432117',
  sentimenTabName: 'Sentimen start Agt',
  sentimenTabGid: '683989268',
} as const;

export interface EngagementBaseline {
  year: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
}

export const BASELINE_2025_ENGAGEMENT: EngagementBaseline = {
  year: 2025,
  likes: 659407,
  comments: 13231,
  shares: 62386,
  saves: 44851,
};

export const computeEngagementBaselineFromRows = (
  rows: RawContentRow[],
  year = 2025
): EngagementBaseline => {
  if (rows.length === 0) {
    return { ...BASELINE_2025_ENGAGEMENT, year };
  }
  return rows.reduce<EngagementBaseline>(
    (acc, r) => {
      acc.likes += r.totalLikes || 0;
      acc.comments += r.totalComments || 0;
      acc.shares += r.totalShares || 0;
      acc.saves += r.totalSaves || 0;
      return acc;
    },
    { year, likes: 0, comments: 0, shares: 0, saves: 0 }
  );
};

export interface SummaryBaseline2025 {
  posts: number;
  followers: number;
  respon: number;
  views: number;
  sentimenPos: number;
  sentimenNet: number;
  sentimenNeg: number;
  sentimenTotal: number;
  posPct: number;
  netPct: number;
  negPct: number;
  posNetPct: number;
}

export const DEFAULT_2025_SUMMARY_BASELINE: SummaryBaseline2025 = {
  posts: 1584,
  followers: 3063107,
  respon: 779875,
  views: 30894094,
  sentimenPos: 925,
  sentimenNet: 4061,
  sentimenNeg: 317,
  sentimenTotal: 5303,
  posPct: (925 / 5303) * 100,
  netPct: (4061 / 5303) * 100,
  negPct: (317 / 5303) * 100,
  posNetPct: ((925 + 4061) / 5303) * 100,
};

export const computeSummaryBaseline2025 = (
  rawRows2025: RawContentRow[],
  sentimenRows2025: SentimenPostRow[]
): SummaryBaseline2025 => {
  const hasRaw = rawRows2025.length > 0;
  const posts = hasRaw
    ? rawRows2025.reduce((acc, r) => acc + (r.totalPost || 0), 0)
    : DEFAULT_2025_SUMMARY_BASELINE.posts;
  const followers = hasRaw
    ? computeLatestFollowersSnapshot(rawRows2025).total ||
      DEFAULT_2025_SUMMARY_BASELINE.followers
    : DEFAULT_2025_SUMMARY_BASELINE.followers;
  const respon = hasRaw
    ? rawRows2025.reduce((acc, r) => acc + (r.totalRespon || 0), 0)
    : DEFAULT_2025_SUMMARY_BASELINE.respon;
  const views = hasRaw
    ? rawRows2025.reduce((acc, r) => acc + (r.totalViews || 0), 0)
    : DEFAULT_2025_SUMMARY_BASELINE.views;

  if (sentimenRows2025.length > 0) {
    const s = computeSentimentSummary(sentimenRows2025, 'all');
    if (s.totalComments > 0) {
      return {
        posts,
        followers,
        respon,
        views,
        sentimenPos: s.totalPos,
        sentimenNet: s.totalNet,
        sentimenNeg: s.totalNeg,
        sentimenTotal: s.totalComments,
        posPct: s.posPct,
        netPct: s.netPct,
        negPct: s.negPct,
        posNetPct: s.posPct + s.netPct,
      };
    }
  }

  return {
    ...DEFAULT_2025_SUMMARY_BASELINE,
    posts,
    followers,
    respon,
    views,
  };
};

export interface SocialChannelBrandTheme {
  key: SocialChannelKey;
  label: string;
  short: string;
  tag: string;
  color: string;
  textColor: string;
  cssFill: string;
  cssGradientOrPattern: string;
  isMonochromeBW?: boolean;
  isGradient?: boolean;
}

export const SOCIAL_CHANNEL_BRANDS: Record<
  SocialChannelKey,
  SocialChannelBrandTheme
> = {
  ig: {
    key: 'ig',
    label: 'Instagram',
    short: 'Instagram',
    tag: 'IG',
    color: '#DD2A7B',
    textColor: '#C11B65',
    cssFill:
      'linear-gradient(135deg, #F58529 0%, #E1306C 35%, #DD2A7B 64%, #8134AF 100%)',
    cssGradientOrPattern:
      'linear-gradient(90deg, #F58529 0%, #E1306C 35%, #DD2A7B 64%, #8134AF 100%)',
    isGradient: true,
  },
  tiktok: {
    key: 'tiktok',
    label: 'TikTok',
    short: 'TikTok',
    tag: 'TT',
    color: '#27272A',
    textColor: '#18181B',
    cssFill: '#FFFFFF',
    cssGradientOrPattern:
      'linear-gradient(90deg, #18181B 0%, #3F3F46 70%, #52525B 100%)',
    isMonochromeBW: true,
  },
  x: {
    key: 'x',
    label: 'X (Twitter)',
    short: 'X (Twitter)',
    tag: 'X',
    color: '#000000',
    textColor: '#000000',
    cssFill: '#000000',
    cssGradientOrPattern: '#000000',
  },
  fb: {
    key: 'fb',
    label: 'Facebook BRIN',
    short: 'Facebook BRIN',
    tag: 'FB',
    color: '#1877F2',
    textColor: '#1877F2',
    cssFill: '#1877F2',
    cssGradientOrPattern: '#1877F2',
  },
};

const ID_MONTHS: Record<string, number> = {
  jan: 1,
  januari: 1,
  feb: 2,
  februari: 2,
  mar: 3,
  maret: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  jul: 7,
  juli: 7,
  agu: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oct: 10,
  oktober: 10,
  nov: 11,
  november: 11,
  des: 12,
  dec: 12,
  desember: 12,
};

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const FULL_MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const pad2 = (n: number): string => String(n).padStart(2, '0');

export const parseIndonesianDate = (
  raw: string
): { iso: string; monthKey: string; monthLabel: string; display: string } => {
  let s = (raw || '').trim();
  if (!s) {
    return { iso: '', monthKey: '', monthLabel: 'Tidak diketahui', display: '-' };
  }

  // Strip optional leading Indonesian day-of-week prefix e.g. "Sen, 03 Agu 2026" or "Kamis, 6 Agu 2026"
  s = s
    .replace(
      /^(?:sen(?:in)?|sel(?:asa)?|rab(?:u)?|kam(?:is)?|jum(?:at)?|sab(?:tu)?|min(?:ggu)?)\s*,?\s+/i,
      ''
    )
    .trim();

  // Match D-Mon-YYYY or D Mon YYYY (e.g. 1-Jan-2026, 29-Okt-2026, 03 Agu 2026)
  const dmyText = s.match(/^(\d{1,2})[-/\s]+([A-Za-z]+)[-/\s]+(\d{2,4})$/);
  if (dmyText) {
    const day = Number(dmyText[1]);
    const monKey = dmyText[2].toLowerCase();
    const month = ID_MONTHS[monKey];
    let year = Number(dmyText[3]);
    if (year < 100) year += 2000;
    if (month && day >= 1 && day <= 31) {
      const iso = `${year}-${pad2(month)}-${pad2(day)}`;
      return {
        iso,
        monthKey: `${year}-${pad2(month)}`,
        monthLabel: `${FULL_MONTH_NAMES[month - 1]} ${year}`,
        display: `${day} ${SHORT_MONTH_NAMES[month - 1]} ${year}`,
      };
    }
  }

  // Match YYYY-MM-DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const iso = `${year}-${pad2(month)}-${pad2(day)}`;
      return {
        iso,
        monthKey: `${year}-${pad2(month)}`,
        monthLabel: `${FULL_MONTH_NAMES[month - 1]} ${year}`,
        display: `${day} ${SHORT_MONTH_NAMES[month - 1]} ${year}`,
      };
    }
  }

  // Match DD/MM/YYYY or DD-MM-YYYY
  const dmyNum = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmyNum) {
    const day = Number(dmyNum[1]);
    const month = Number(dmyNum[2]);
    let year = Number(dmyNum[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const iso = `${year}-${pad2(month)}-${pad2(day)}`;
      return {
        iso,
        monthKey: `${year}-${pad2(month)}`,
        monthLabel: `${FULL_MONTH_NAMES[month - 1]} ${year}`,
        display: `${day} ${SHORT_MONTH_NAMES[month - 1]} ${year}`,
      };
    }
  }

  return { iso: '', monthKey: '', monthLabel: 'Lainnya', display: s };
};

export const parseIdNumber = (raw: string | undefined): number | null => {
  if (!raw) return null;
  let s = raw.trim();
  if (!s || s === '-' || s.startsWith('#')) return null;

  const isPercent = s.endsWith('%');
  if (isPercent) s = s.slice(0, -1).trim();

  // Handle Indonesian thousands dots e.g. 732.218 or 1.690.292
  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/\./g, '').replace(/,/g, '.');
  } else if (s.includes(',')) {
    s = s.replace(/,/g, '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }

  const num = Number(s);
  return Number.isFinite(num) ? num : null;
};

const findHeaderIndex = (
  headers: string[],
  candidates: string[],
  fallbackIndex: number
): number => {
  const normalized = headers.map((h) => h.trim().toLowerCase());
  for (const cand of candidates) {
    const idx = normalized.indexOf(cand.toLowerCase());
    if (idx >= 0) return idx;
  }
  return fallbackIndex < headers.length ? fallbackIndex : -1;
};

export const parseRawContentMatrix = (matrix: string[][]): RawContentRow[] => {
  if (matrix.length < 2) return [];
  const headers = matrix[0];

  const colDate = findHeaderIndex(headers, ['Tanggal', 'Date'], 0);
  const colTopic = findHeaderIndex(headers, ['Topik', 'Judul', 'Judul Konten'], 1);
  const colCategory = findHeaderIndex(headers, ['Kategori', 'Category'], 2); // C
  const colHeuristic = findHeaderIndex(
    headers,
    ['Elemen Heuristik', 'Kemasan', 'Heuristik'],
    3
  ); // D

  const colIgPost = findHeaderIndex(headers, ['IG Post'], 4); // E
  const colIgFol = findHeaderIndex(headers, ['IG Follower', 'IG Followers'], 5); // F
  const colIgLike = findHeaderIndex(headers, ['IG Like', 'IG Likes'], 6); // G
  const colIgComment = findHeaderIndex(headers, ['IG Comment', 'IG Comments'], 7); // H
  const colIgShare = findHeaderIndex(headers, ['IG Share', 'IG Shares'], 8); // I
  const colIgSave = findHeaderIndex(headers, ['IG Save', 'IG Saves'], 9); // J
  const colIgView = findHeaderIndex(headers, ['IG View', 'IG Views'], 10); // K
  const colIgEr = findHeaderIndex(headers, ['IG ER'], 11); // L

  const colTikPost = findHeaderIndex(headers, ['Tik Post', 'TikTok Post'], 14); // O
  const colTikFol = findHeaderIndex(
    headers,
    ['Tik Follower', 'TikTok Follower', 'Tik Followers'],
    15
  ); // P
  const colTikLike = findHeaderIndex(
    headers,
    ['Tik Like', 'Tik Likes', 'TikTok Like', 'TikTok Likes'],
    16
  ); // Q
  const colTikComment = findHeaderIndex(
    headers,
    ['Tik Comment', 'Tik Comments', 'TikTok Comment', 'TikTok Comments'],
    17
  ); // R
  const colTikShare = findHeaderIndex(
    headers,
    ['Tik Share', 'Tik Shares', 'TikTok Share', 'TikTok Shares'],
    18
  ); // S
  const colTikSave = findHeaderIndex(
    headers,
    ['Tik Save', 'Tik Saves', 'TikTok Save', 'TikTok Saves'],
    19
  ); // T
  const colTikView = findHeaderIndex(
    headers,
    ['Tik View', 'Tik Views', 'TikTok View', 'TikTok Views'],
    20
  ); // U
  const colTikEr = findHeaderIndex(headers, ['Tik ER', 'TikTok ER'], 21); // V

  const colXPost = findHeaderIndex(headers, ['X Post'], 24); // Y
  const colXFol = findHeaderIndex(headers, ['X Follower', 'X Followers'], 25); // Z
  const colXLike = findHeaderIndex(headers, ['X Like', 'X Likes'], 26); // AA
  const colXComment = findHeaderIndex(headers, ['X Comment', 'X Comments'], 27); // AB
  const colXShare = findHeaderIndex(headers, ['X Share', 'X Shares'], 28); // AC
  const colXSave = findHeaderIndex(headers, ['X Save', 'X Saves'], 29); // AD
  const colXView = findHeaderIndex(headers, ['X View', 'X Views'], 30); // AE
  const colXEr = findHeaderIndex(headers, ['X ER'], 31); // AF

  const colFbPost = findHeaderIndex(headers, ['FB Post'], 34); // AI
  const colFbFol = findHeaderIndex(headers, ['FB Follower', 'FB Followers'], 35); // AJ
  const colFbLike = findHeaderIndex(headers, ['FB Like', 'FB Likes'], 36); // AK
  const colFbComment = findHeaderIndex(headers, ['FB Comment', 'FB Comments'], 37); // AL
  const colFbShare = findHeaderIndex(headers, ['FB Share', 'FB Shares'], 38); // AM
  const colFbSave = findHeaderIndex(headers, ['FB Save', 'FB Saves'], 39); // AN
  const colFbView = findHeaderIndex(headers, ['FB View', 'FB Views'], 40); // AO
  const colFbEr = findHeaderIndex(headers, ['FB ER'], 41); // AP

  const colTotalFol = findHeaderIndex(headers, ['Total Followers'], 44);
  const colTotalPost = findHeaderIndex(headers, ['Total Post'], 45);
  const colTotalViews = findHeaderIndex(headers, ['Total Views'], 46);
  const colTotalLikes = findHeaderIndex(headers, ['Total Likes', 'Total Like'], 47); // AV
  const colTotalComments = findHeaderIndex(
    headers,
    ['Total Comments', 'Total Comment'],
    48
  ); // AW
  const colTotalShares = findHeaderIndex(
    headers,
    ['Total Share', 'Total Shares'],
    49
  ); // AX
  const colTotalSaves = findHeaderIndex(headers, ['Total Saves', 'Total Save'], 50); // AY
  const colTotalRespon = findHeaderIndex(headers, ['Total Respon'], 51); // AZ
  const colProduksi = findHeaderIndex(headers, ['Produksi'], 56); // BE
  const colKawasan = findHeaderIndex(headers, ['Kawasan'], 57); // BF
  const colOr = findHeaderIndex(headers, ['OR', 'Organisasi Riset'], 58); // BG
  const colKedeputian = findHeaderIndex(headers, ['Kedeputian', 'Deputi'], 59); // BH

  const getCell = (row: string[], idx: number): string =>
    idx >= 0 && idx < row.length ? row[idx] || '' : '';

  const result: RawContentRow[] = [];

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    const dateRaw = getCell(row, colDate).trim();
    const topic = getCell(row, colTopic).trim();
    const category = getCell(row, colCategory).trim() || 'Tidak Dikategorikan';
    const heuristic = getCell(row, colHeuristic).trim() || 'Lainnya';

    if (!dateRaw && !topic) continue;

    const parsedDate = parseIndonesianDate(dateRaw);
    const igPost = parseIdNumber(getCell(row, colIgPost)) ?? 0;
    const tikPost = parseIdNumber(getCell(row, colTikPost)) ?? 0;
    const xPost = parseIdNumber(getCell(row, colXPost)) ?? 0;
    const fbPost = parseIdNumber(getCell(row, colFbPost)) ?? 0;

    const igFollower = parseIdNumber(getCell(row, colIgFol));
    const tikFollower = parseIdNumber(getCell(row, colTikFol));
    const xFollower = parseIdNumber(getCell(row, colXFol));
    const fbFollower = parseIdNumber(getCell(row, colFbFol));

    const igViews = parseIdNumber(getCell(row, colIgView)) ?? 0;
    const tikViews = parseIdNumber(getCell(row, colTikView)) ?? 0;
    const xViews = parseIdNumber(getCell(row, colXView)) ?? 0;
    const fbViews = parseIdNumber(getCell(row, colFbView)) ?? 0;

    const igEr = parseIdNumber(getCell(row, colIgEr));
    const tikEr = parseIdNumber(getCell(row, colTikEr));
    const xEr = parseIdNumber(getCell(row, colXEr));
    const fbEr = parseIdNumber(getCell(row, colFbEr));

    const igLikes = parseIdNumber(getCell(row, colIgLike)) ?? 0;
    const igComments = parseIdNumber(getCell(row, colIgComment)) ?? 0;
    const igShares = parseIdNumber(getCell(row, colIgShare)) ?? 0;
    const igSaves = parseIdNumber(getCell(row, colIgSave)) ?? 0;

    const tikLikes = parseIdNumber(getCell(row, colTikLike)) ?? 0;
    const tikComments = parseIdNumber(getCell(row, colTikComment)) ?? 0;
    const tikShares = parseIdNumber(getCell(row, colTikShare)) ?? 0;
    const tikSaves = parseIdNumber(getCell(row, colTikSave)) ?? 0;

    const xLikes = parseIdNumber(getCell(row, colXLike)) ?? 0;
    const xComments = parseIdNumber(getCell(row, colXComment)) ?? 0;
    const xShares = parseIdNumber(getCell(row, colXShare)) ?? 0;
    const xSaves = parseIdNumber(getCell(row, colXSave)) ?? 0;

    const fbLikes = parseIdNumber(getCell(row, colFbLike)) ?? 0;
    const fbComments = parseIdNumber(getCell(row, colFbComment)) ?? 0;
    const fbShares = parseIdNumber(getCell(row, colFbShare)) ?? 0;
    const fbSaves = parseIdNumber(getCell(row, colFbSave)) ?? 0;

    const chLikesSum = igLikes + tikLikes + xLikes + fbLikes;
    const chCommentsSum = igComments + tikComments + xComments + fbComments;
    const chSharesSum = igShares + tikShares + xShares + fbShares;
    const chSavesSum = igSaves + tikSaves + xSaves + fbSaves;

    const parsedTotalLikes = parseIdNumber(getCell(row, colTotalLikes));
    const parsedTotalComments = parseIdNumber(getCell(row, colTotalComments));
    const parsedTotalShares = parseIdNumber(getCell(row, colTotalShares));
    const parsedTotalSaves = parseIdNumber(getCell(row, colTotalSaves));

    const totalLikes =
      parsedTotalLikes !== null ? parsedTotalLikes : chLikesSum;
    const totalComments =
      parsedTotalComments !== null ? parsedTotalComments : chCommentsSum;
    const totalShares =
      parsedTotalShares !== null ? parsedTotalShares : chSharesSum;
    const totalSaves =
      parsedTotalSaves !== null ? parsedTotalSaves : chSavesSum;

    const totalRespon = parseIdNumber(getCell(row, colTotalRespon)) ?? 0;
    const totalPost =
      parseIdNumber(getCell(row, colTotalPost)) ??
      igPost + tikPost + xPost + fbPost;

    const cleanDimCell = (idx: number): string => {
      const val = getCell(row, idx).trim();
      return !val || val === '-' ? '' : val;
    };

    result.push({
      id: `raw-${i}`,
      rowIndex: i + 1,
      dateRaw,
      dateISO: parsedDate.iso,
      monthKey: parsedDate.monthKey,
      monthLabel: parsedDate.monthLabel,
      topic: topic || '(Tanpa Judul)',
      category,
      heuristic,
      igPost,
      igFollower,
      igLikes,
      igComments,
      igShares,
      igSaves,
      igViews,
      igEr,
      tikPost,
      tikFollower,
      tikLikes,
      tikComments,
      tikShares,
      tikSaves,
      tikViews,
      tikEr,
      xPost,
      xFollower,
      xLikes,
      xComments,
      xShares,
      xSaves,
      xViews,
      xEr,
      fbPost,
      fbFollower,
      fbLikes,
      fbComments,
      fbShares,
      fbSaves,
      fbViews,
      fbEr,
      totalFollowers: parseIdNumber(getCell(row, colTotalFol)),
      totalPost,
      totalViews: parseIdNumber(getCell(row, colTotalViews)) ?? 0,
      totalLikes,
      totalComments,
      totalShares,
      totalSaves,
      totalRespon,
      produksi: cleanDimCell(colProduksi),
      kawasan: cleanDimCell(colKawasan),
      organisasiRiset: cleanDimCell(colOr),
      kedeputian: cleanDimCell(colKedeputian),
    });
  }

  return result;
};

export const parseSentimenMatrix = (matrix: string[][]): SentimenPostRow[] => {
  if (matrix.length < 2) return [];
  const headers = matrix[0];

  const colDate = findHeaderIndex(headers, ['Tanggal', 'Date'], 0);
  const colTitle = findHeaderIndex(headers, ['Judul', 'Topik', 'Konten'], 1);
  const colNegIg = findHeaderIndex(headers, ['Negatif IG'], 2);
  const colNetIg = findHeaderIndex(headers, ['Netral IG'], 3);
  const colPosIg = findHeaderIndex(headers, ['Positif IG'], 4);
  const colNegTik = findHeaderIndex(headers, ['Negatif Tik', 'Negatif TikTok'], 5);
  const colNetTik = findHeaderIndex(headers, ['Netral Tik', 'Netral TikTok'], 6);
  const colPosTik = findHeaderIndex(headers, ['Positif Tik', 'Positif TikTok'], 7);
  const colNegX = findHeaderIndex(headers, ['Negatif X'], 8);
  const colNetX = findHeaderIndex(headers, ['Netral X'], 9);
  const colPosX = findHeaderIndex(headers, ['Positif X'], 10);
  const colNegFb = findHeaderIndex(headers, ['Negatif FB'], 11);
  const colNetFb = findHeaderIndex(headers, ['Netral FB'], 12);
  const colPosFb = findHeaderIndex(headers, ['Positif FB'], 13);
  const colTotalNeg = findHeaderIndex(headers, ['Total Negatif', 'Total Neg'], 14);
  const colTotalNet = findHeaderIndex(headers, ['Total Netral', 'Total Net'], 15);
  const colTotalPos = findHeaderIndex(headers, ['Total Pos', 'Total Positif'], 16);
  const colTotalAll = findHeaderIndex(headers, ['Jumlah Sentimen', 'Total Sentimen'], 17);

  const getNum = (row: string[], idx: number): number =>
    idx >= 0 && idx < row.length ? parseIdNumber(row[idx]) ?? 0 : 0;

  const out: SentimenPostRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    const dateRaw = (row[colDate] || '').trim();
    const title = (row[colTitle] || '').trim();
    if (!dateRaw && !title) continue;

    const parsedDate = parseIndonesianDate(dateRaw);
    const ig = {
      neg: getNum(row, colNegIg),
      net: getNum(row, colNetIg),
      pos: getNum(row, colPosIg),
    };
    const tik = {
      neg: getNum(row, colNegTik),
      net: getNum(row, colNetTik),
      pos: getNum(row, colPosTik),
    };
    const x = {
      neg: getNum(row, colNegX),
      net: getNum(row, colNetX),
      pos: getNum(row, colPosX),
    };
    const fb = {
      neg: getNum(row, colNegFb),
      net: getNum(row, colNetFb),
      pos: getNum(row, colPosFb),
    };

    const totalNeg =
      colTotalNeg >= 0
        ? getNum(row, colTotalNeg)
        : ig.neg + tik.neg + x.neg + fb.neg;
    const totalNet =
      colTotalNet >= 0
        ? getNum(row, colTotalNet)
        : ig.net + tik.net + x.net + fb.net;
    const totalPos =
      colTotalPos >= 0
        ? getNum(row, colTotalPos)
        : ig.pos + tik.pos + x.pos + fb.pos;
    const sumParts = totalNeg + totalNet + totalPos;
    const totalAll =
      sumParts > 0
        ? sumParts
        : colTotalAll >= 0
          ? getNum(row, colTotalAll)
          : 0;

    out.push({
      id: `sent-${i}`,
      rowIndex: i + 1,
      dateRaw,
      dateISO: parsedDate.iso,
      monthKey: parsedDate.monthKey,
      monthLabel: parsedDate.monthLabel,
      title: title || '(Tanpa Judul)',
      ig,
      tik,
      x,
      fb,
      totalNeg,
      totalNet,
      totalPos,
      totalAll,
    });
  }

  return out;
};

const normalizeSentimentLabel = (raw: string): LightweightTone => {
  const s = (raw || '').trim().toLowerCase();
  if (s.includes('pos')) return 'Positif';
  if (s.includes('neg')) return 'Negatif';
  return 'Netral';
};

const classifyCommentDimension = (
  comment: string,
  sentiment: LightweightTone
): string => {
  const lower = comment.toLowerCase();

  if (
    /\b(anggaran|dana|biaya|korupsi|pajak|gaji|tunjangan|dpr|polit|mulyono|jokowi|pemerintah|rezim|jabat|pejabat|birokrasi|pns|asn|p3k|pppk|triliun|triliunan|apbn|ngabisin|mubazir|tupoksi|tata\s*kelola|sistem\s*komunikasi)\b/.test(
      lower
    )
  ) {
    return 'Tata Kelola, Kebijakan & Anggaran';
  }
  if (
    /\b(hilirisasi|implementasi|manfaat|realisasi|nyata|aplikasi|lapangan|warga|masyarakat|petani|nelayan|umkm|industri|industrialisasi|produksi\s+mas+al|komersialisasi|terjangkau|mahal|murah|pajangan|museum|diakses|keripik|kripik|genteng|sepatu|bawang|porang|pangan|banjir|bencana|solusi)\b/.test(
      lower
    )
  ) {
    return 'Relevansi & Manfaat Nyata Riset';
  }
  if (
    /\b(bangga|keren|mantap|hebat|luar biasa|salut|sukses|maju terus|semangat|terima kasih|makasih|informatif|edukatif|bermanfaat|bagus|top|clap|aamiin|amin|bravo)\b/.test(
      lower
    )
  ) {
    return 'Apresiasi & Kebanggaan Publik';
  }
  if (
    /\b(info|informasi|penjelasan|daftar|pendaftaran|syarat|jadwal|magang|beasiswa|link|akses|kurang jelas|hoax|hoaks|bohong|fakta|sumber|diksi|peringatan\s*dini|alarm|kominfo)\b/.test(
      lower
    )
  ) {
    return 'Kejelasan Informasi & Layanan';
  }
  if (
    /\b(riset|peneliti|penelitian|inovasi|teknologi|sains|ilmu|satelit|nuklir|reaktor|lab|laboratorium|alat|temuan|spesies|rudal|roket|drone|robot|panel\s*surya|kapal|patroli|iradiasi|kuno|jadul|ketinggalan|stagnan|out\s*of\s*the\s*box|discontinue|lambang\s*negara)\b/.test(
      lower
    )
  ) {
    return 'Kualitas Riset & Kapabilitas Iptek';
  }

  return sentiment === 'Positif'
    ? 'Dukungan & Respons Positif Umum'
    : sentiment === 'Negatif'
      ? 'Kritik & Skeptisisme Umum'
      : 'Tanggapan Netral';
};

const PLATFORM_MARKER_ONLY_REGEX =
  /^(?:(?:platform|kanal|media|dari|sumber)\s*[:\-]?\s*)?(?:ig|instagram|tik|tt|tik\s*tok|tiktok|fb|facebook|x|twitter|x\s*\/\s*twitter|all\s*platform)$/i;

const EMOJI_CORE_MAP: Record<string, string> = {
  clap: '👏',
  clapping: '👏',
  applause: '👏',
  love: '❤️',
  heart: '❤️',
  fire: '🔥',
  laugh: '😂',
  laughing: '😂',
  lol: '🤣',
  rofl: '🤣',
  lmao: '🤣',
  praise: '🙏',
  pray: '🙏',
  praying: '🙏',
  smile: '😊',
  smiling: '😊',
  sad: '😢',
  cry: '😭',
  crying: '😭',
  sob: '😭',
  thumb: '👍',
  thumbs: '👍',
  thumbsup: '👍',
  thumbsdown: '👎',
  flower: '🌸',
  rose: '🌹',
  shakehand: '🤝',
  handshake: '🤝',
  strong: '💪',
  muscle: '💪',
  happy: '😄',
  wow: '😮',
  shock: '😱',
  shocked: '😱',
};

const EMOJI_CONTEXT_MAP: Record<string, string> = {
  ...EMOJI_CORE_MAP,
  good: '👍',
  cool: '😎',
  nice: '👌',
  ok: '👌',
  okay: '👌',
  proud: '🥹',
  thank: '🙏',
  thanks: '🙏',
  earth: '🌍',
  star: '⭐',
  angry: '😠',
  mad: '😡',
  bad: '👎',
};

const ENGLISH_PRECEDING_WORDS = new Set([
  'i', 'we', 'you', 'they', 'he', 'she', 'it', 'my', 'our', 'your', 'his', 'her', 'their',
  'the', 'a', 'an', 'to', 'of', 'in', 'on', 'for', 'with', 'at', 'by', 'from', 'into', 'about',
  'so', 'very', 'too', 'really', 'always', 'never', 'just', 'much', 'more', 'less', 'still',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am', 'have', 'has', 'had', 'do', 'does', 'did',
  'dont', "don't", 'didnt', "didn't", 'cant', "can't", 'wont', "won't", 'not', 'no',
  'can', 'could', 'will', 'would', 'should', 'must', 'may', 'might',
  'make', 'makes', 'made', 'give', 'gives', 'gave', 'feel', 'feels', 'felt', 'keep', 'keeps',
  'that', 'this', 'these', 'those', 'what', 'why', 'how', 'who', 'if', 'when', 'while', 'than',
  'and', 'or', 'but', 'because', 'as', 'like', 'full', 'such', 'all', 'both', 'some', 'any', 'many', 'one', 'most',
]);

const ENGLISH_FOLLOWING_WORDS = new Set([
  'you', 'me', 'us', 'them', 'him', 'her', 'it', 'this', 'that', 'these', 'those',
  'is', 'are', 'was', 'were', 'for', 'to', 'of', 'in', 'on', 'with', 'at', 'by', 'from', 'about',
  'the', 'a', 'an', 'my', 'our', 'your', 'his', 'her', 'their', 'and', 'or', 'but', 'not', 'so', 'very',
  'job', 'work', 'luck', 'idea', 'info', 'news', 'video', 'post', 'content', 'story', 'vibe', 'vibes',
  'day', 'time', 'one', 'thing', 'way', 'point', 'question', 'answer', 'man', 'guy', 'bro',
  'people', 'nation', 'country', 'world', 'earth', 'life',
]);

const ALL_EMOJI_CHARS = new Set(Object.values(EMOJI_CONTEXT_MAP));
const isEmojiToken = (tok: string): boolean =>
  ALL_EMOJI_CHARS.has(tok) || /\p{Extended_Pictographic}/u.test(tok);

/**
 * Converts standalone/repeated English emoticon shortcode words copied from
 * social platforms (e.g. "( clap )", "Fire Fire", "Love", "Praise", "Sad",
 * "Laugh", "Thank s", "thumb thumb") into actual Unicode emojis while leaving
 * real English sentences (e.g. "So Proud of you", "good job", "Nice info") intact.
 */
export const replaceEmoticonWordsWithEmoji = (input: string): string => {
  let s = input;

  // 1. Parenthesized emoticons: ( clap ) -> 👏, ( Fire ) -> 🔥
  s = s.replace(/\(\s*([a-zA-Z]+(?:\s+up|\s+down)?)\s*\)/g, (m, inner: string) => {
    const key = inner.trim().toLowerCase().replace(/\s+/g, '');
    return EMOJI_CONTEXT_MAP[key] ? ` ${EMOJI_CONTEXT_MAP[key]} ` : m;
  });

  // 2. Separate punctuation directly attached to capitalized emoticon word: "...?Laugh" -> "...? Laugh"
  s = s.replace(/([?.!,…:;])([A-Z][a-z]{2,12})\b/g, (m, p: string, w: string) => {
    return EMOJI_CORE_MAP[w.toLowerCase()] ? `${p} ${w}` : m;
  });

  // 3. "Thank s" artifact (from emoji alt label) & "thumbs up/down"
  s = s.replace(/\bThank\s+s\b/gi, ' 🙏 ');
  s = s
    .replace(/\bthumbs?\s+up\b/gi, ' 👍 ')
    .replace(/\bthumbs?\s+down\b/gi, ' 👎 ');

  const rawTokens = s.split(/\s+/).filter(Boolean);
  const parsed = rawTokens.map((t) => {
    const m = t.match(
      /^([^a-zA-Z0-9\p{Extended_Pictographic}]*)([a-zA-Z0-9\p{Extended_Pictographic}\uFE0F\u200D]+)([^a-zA-Z0-9\p{Extended_Pictographic}]*)$/u
    );
    if (!m) {
      return { orig: t, pre: '', core: t, post: '', lower: t.toLowerCase(), isAlpha: false };
    }
    return {
      orig: t,
      pre: m[1],
      core: m[2],
      post: m[3],
      lower: m[2].toLowerCase(),
      isAlpha: /^[a-z]+$/i.test(m[2]),
    };
  });

  const out = parsed.map((tk) => tk.orig);
  const converted = parsed.map((tk) => isEmojiToken(tk.core));

  // Pass A: high-confidence emoticon words outside English sentence structure
  for (let i = 0; i < parsed.length; i++) {
    const tk = parsed[i];
    if (!tk.isAlpha) continue;
    const emoji = EMOJI_CORE_MAP[tk.lower];
    if (!emoji) continue;
    const prev = parsed[i - 1];
    const next = parsed[i + 1];
    const isRepeated =
      (prev && prev.lower === tk.lower) || (next && next.lower === tk.lower);
    const inEnglish =
      !isRepeated &&
      ((prev && prev.isAlpha && !prev.post && ENGLISH_PRECEDING_WORDS.has(prev.lower)) ||
        (next && next.isAlpha && !tk.post && ENGLISH_FOLLOWING_WORDS.has(next.lower)));
    if (isRepeated || !inEnglish) {
      out[i] = `${tk.pre}${emoji}${tk.post}`;
      converted[i] = true;
    }
  }

  // Pass B: contextual words (good, proud, cool, thank, earth, etc.) only if
  // repeated or adjacent to an already-converted emoji token
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < parsed.length; i++) {
      if (converted[i]) continue;
      const tk = parsed[i];
      if (!tk.isAlpha) continue;
      const emoji = EMOJI_CONTEXT_MAP[tk.lower];
      if (!emoji) continue;
      const prev = parsed[i - 1];
      const next = parsed[i + 1];
      const isRepeated =
        (prev && prev.lower === tk.lower) || (next && next.lower === tk.lower);
      const nearEmoji = Boolean(converted[i - 1] || converted[i + 1]);
      const prevIsEng =
        prev && prev.isAlpha && !prev.post && ENGLISH_PRECEDING_WORDS.has(prev.lower);
      const nextIsEng =
        next && next.isAlpha && !tk.post && ENGLISH_FOLLOWING_WORDS.has(next.lower);
      if (isRepeated || (nearEmoji && !prevIsEng && !nextIsEng)) {
        out[i] = `${tk.pre}${emoji}${tk.post}`;
        converted[i] = true;
      }
    }
  }

  // Collapse redundant spaces between identical consecutive emojis
  const joined = out.join(' ');
  const sameEmojiGap =
    /(❤️|👏|🔥|😂|🤣|🙏|😊|😢|😭|👍|👎|🌸|🌹|🤝|💪|😄|😮|😱|😎|👌|🥹|🌍|⭐|😠|😡)\s+(?=\1)/g;
  return joined.replace(sameEmojiGap, '$1').replace(/\s+/g, ' ').trim();
};

export const cleanDimensiCommentText = (raw: string): string | null => {
  let text = (raw || '').replace(/\s+/g, ' ').trim();
  if (!text || text === '-') return null;

  // Strip leading platform markers like "IG:", "[FB]", "(TikTok) -", "IG ...", "FB ..."
  text = text
    .replace(
      /^(?:[\[(]\s*(?:ig|instagram|tik|tt|tik\s*tok|tiktok|fb|facebook|x|twitter)\s*[\])]\s*|(?:ig|instagram|tik|tt|tik\s*tok|tiktok|fb|facebook|x|twitter)\s*[:\-–—|]+\s*|(?:ig|instagram|tik|tt|tik\s*tok|tiktok|fb|facebook)\s+)/i,
      ''
    )
    .trim();

  // Strip leading list numbering like "1. ", "2) "
  text = text.replace(/^\d{1,2}[.)]\s+/, '').trim();

  // Strip trailing platform markers like "(IG)", "[FB]", "- X", "/ Tik", or standalone trailing marker
  text = text
    .replace(
      /(?:\s*[\[(]\s*(?:ig|instagram|tik|tt|tik\s*tok|tiktok|fb|facebook|x|twitter)\s*[\])]|\s*[-–—|/:]+\s*(?:ig|instagram|tik|tt|tik\s*tok|tiktok|fb|facebook|x|twitter)|\s+(?:ig|tik|tiktok|fb))$/i,
      ''
    )
    .trim();

  const bare = text.replace(/^[\s[\]()\-–—:*•.,/]+|[\s[\]()\-–—:*•.,/]+$/g, '').trim();
  if (!bare || /^\d+$/.test(bare) || PLATFORM_MARKER_ONLY_REGEX.test(bare)) {
    return null;
  }

  return replaceEmoticonWordsWithEmoji(text);
};

export const parseDimensiMatrix = (matrix: string[][]): DimensiCommentEntry[] => {
  if (matrix.length < 2) return [];
  const headers = matrix[0].map((h) => h.trim());
  const norm = headers.map((h) => h.toLowerCase());

  const findFlex = (patterns: string[]): number =>
    norm.findIndex((h) => patterns.some((p) => h === p || h.includes(p)));

  let colDate = findFlex(['tanggal', 'date', 'waktu', 'bulan']);
  const colChannel = findFlex(['kanal', 'platform', 'channel', 'media', 'sosmed']);
  const colTitle = findFlex(['judul', 'topik', 'konten', 'post', 'tema']);
  const colDimension = findFlex(['dimensi', 'aspek', 'kategori', 'indikator']);
  const colSentLabel = findFlex(['sentimen', 'sentiment', 'nada', 'label']);
  const colComment = findFlex(['isi komentar', 'komentar', 'comment', 'ulasan', 'tanggapan']);
  const colPosComment = findFlex(['komentar positif', 'positif', 'positive']);
  const colNegComment = findFlex(['komentar negatif', 'negatif', 'negative']);

  // Fallback when date column header is empty (e.g. A1="" in tab Dimensi) or uses another label
  if (colDate < 0) {
    const excluded = new Set(
      [
        colChannel,
        colTitle,
        colDimension,
        colSentLabel,
        colComment,
        colPosComment,
        colNegComment,
      ].filter((idx) => idx >= 0)
    );
    const maxCols = Math.max(
      headers.length,
      ...matrix.slice(1, 25).map((r) => r.length)
    );
    let bestCol = -1;
    let bestScore = 0;

    for (let c = 0; c < maxCols; c++) {
      if (excluded.has(c)) continue;
      let nonEmpty = 0;
      let dateHits = 0;
      for (let i = 1; i < matrix.length && nonEmpty < 40; i++) {
        const val = (matrix[i][c] || '').trim();
        if (!val) continue;
        nonEmpty++;
        if (parseIndonesianDate(val).monthKey) {
          dateHits++;
        }
      }
      if (dateHits > 0 && dateHits > bestScore && dateHits / Math.max(1, nonEmpty) >= 0.5) {
        bestScore = dateHits;
        bestCol = c;
      }
    }

    colDate = bestCol;
  }

  const entries: DimensiCommentEntry[] = [];
  let seq = 1;

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    const dateRaw = colDate >= 0 ? (row[colDate] || '').trim() : '';
    const parsedDate = parseIndonesianDate(dateRaw);
    const channel =
      colChannel >= 0 && row[colChannel]?.trim()
        ? row[colChannel].trim()
        : 'All Platform';
    const title = colTitle >= 0 ? (row[colTitle] || '').trim() : '';
    const explicitDimension =
      colDimension >= 0 && row[colDimension]?.trim()
        ? row[colDimension].trim()
        : '';

    // Mode A: Separate Positive & Negative comment columns (e.g. "Komentar Negatif (All Platform)" & "Komentar Positif (All Platform)")
    const hasSideBySide =
      colPosComment >= 0 &&
      colNegComment >= 0 &&
      colPosComment !== colNegComment;

    if (hasSideBySide) {
      const posCell = (row[colPosComment] || '').trim();
      const negCell = (row[colNegComment] || '').trim();

      const splitLines = (cell: string): string[] =>
        cell
          .split(/\r?\n+/)
          .map((l) => cleanDimensiCommentText(l))
          .filter((l): l is string => Boolean(l));

      for (const line of splitLines(posCell)) {
        entries.push({
          id: `dim-${seq++}`,
          dateRaw,
          dateISO: parsedDate.iso,
          monthKey: parsedDate.monthKey,
          channel,
          title,
          dimension:
            explicitDimension || classifyCommentDimension(line, 'Positif'),
          sentiment: 'Positif',
          comment: line,
        });
      }

      for (const line of splitLines(negCell)) {
        entries.push({
          id: `dim-${seq++}`,
          dateRaw,
          dateISO: parsedDate.iso,
          monthKey: parsedDate.monthKey,
          channel,
          title,
          dimension:
            explicitDimension || classifyCommentDimension(line, 'Negatif'),
          sentiment: 'Negatif',
          comment: line,
        });
      }
      continue;
    }

    // Mode B: Row-per-comment
    const rawCommentText =
      colComment >= 0
        ? (row[colComment] || '').trim()
        : row.find((c) => c.trim().length > 15)?.trim() || '';
    const commentText = cleanDimensiCommentText(rawCommentText);
    if (!commentText) continue;

    const sentimentRaw = colSentLabel >= 0 ? row[colSentLabel] || '' : '';
    const sentiment = normalizeSentimentLabel(sentimentRaw);

    entries.push({
      id: `dim-${seq++}`,
      dateRaw,
      dateISO: parsedDate.iso,
      monthKey: parsedDate.monthKey,
      channel,
      title,
      dimension:
        explicitDimension || classifyCommentDimension(commentText, sentiment),
      sentiment,
      comment: commentText,
    });
  }

  return entries;
};

export const loadBundledPerformaData = async (): Promise<{
  rawRows: RawContentRow[];
  sentimenRows: SentimenPostRow[];
}> => {
  const [rawRes, sentRes] = await Promise.all([
    fetch(BUNDLED_BAHAN_RAW_URL),
    fetch(BUNDLED_SENTIMEN_URL),
  ]);

  const rawText = rawRes.ok ? await rawRes.text() : '';
  const sentText = sentRes.ok ? await sentRes.text() : '';

  return {
    rawRows: rawText ? parseRawContentMatrix(parseCsvMatrix(rawText)) : [],
    sentimenRows: sentText ? parseSentimenMatrix(parseCsvMatrix(sentText)) : [],
  };
};

export const syncBahanSpreadsheet = async (
  spreadsheetId: string
): Promise<{
  title: string;
  rawTab: string;
  sentimenTab: string | null;
  rawRows: RawContentRow[];
  sentimenRows: SentimenPostRow[] | null;
}> => {
  const meta = await fetchSpreadsheetMetadata(spreadsheetId);
  const rawTab =
    meta.tabs.find((t) => t.trim().toLowerCase() === 'raw') ||
    meta.tabs.find((t) => t.toLowerCase().includes('raw')) ||
    meta.tabs[0];
  const sentimenTab =
    meta.tabs.find((t) => t.trim().toLowerCase() === 'sentimen') ||
    meta.tabs.find((t) => t.toLowerCase().includes('sentimen')) ||
    null;

  const rawValues = await fetchSheetValues(
    spreadsheetId,
    rawTab,
    meta.tabGids[rawTab]
  );
  const rawRows = parseRawContentMatrix(rawValues);

  let sentimenRows: SentimenPostRow[] | null = null;
  if (sentimenTab) {
    const sentValues = await fetchSheetValues(
      spreadsheetId,
      sentimenTab,
      meta.tabGids[sentimenTab]
    );
    sentimenRows = parseSentimenMatrix(sentValues);
  }

  return {
    title: meta.title,
    rawTab,
    sentimenTab,
    rawRows,
    sentimenRows,
  };
};

export const syncBahan2025Spreadsheet = async (): Promise<{
  title: string;
  rawTab: string;
  sentimenTab: string;
  rawRows: RawContentRow[];
  sentimenRows: SentimenPostRow[];
}> => {
  const cfg = OFFICIAL_PERFORMA_2025_SHEET;
  let title: string = cfg.title;
  let rawTab: string = cfg.rawTabName;
  let rawGid: string = cfg.rawTabGid;
  let sentimenTab: string = cfg.sentimenTabName;
  let sentimenGid: string = cfg.sentimenTabGid;

  try {
    const meta = await fetchSpreadsheetMetadata(cfg.id, cfg.rawTabGid);
    if (meta.title) title = meta.title;
    const foundRaw =
      meta.tabs.find((t) => t.trim().toLowerCase() === 'raw') ||
      meta.tabs.find((t) => t.toLowerCase().includes('raw'));
    if (foundRaw) {
      rawTab = foundRaw;
      rawGid = meta.tabGids[foundRaw] || cfg.rawTabGid;
    }
    const foundSent =
      meta.tabs.find((t) => t.trim().toLowerCase() === 'sentimen start agt') ||
      meta.tabs.find((t) => t.toLowerCase().includes('sentimen'));
    if (foundSent) {
      sentimenTab = foundSent;
      sentimenGid = meta.tabGids[foundSent] || cfg.sentimenTabGid;
    }
  } catch {
    // Fall back to verified GIDs directly if metadata discovery fails
  }

  const [rawValues, sentValues] = await Promise.all([
    fetchSheetValues(cfg.id, rawTab, rawGid),
    fetchSheetValues(cfg.id, sentimenTab, sentimenGid),
  ]);

  let rawRows = parseRawContentMatrix(rawValues);
  let sentimenRows = parseSentimenMatrix(sentValues);

  if (rawRows.length === 0 && rawGid !== cfg.rawTabGid) {
    rawRows = parseRawContentMatrix(
      await fetchSheetValues(cfg.id, cfg.rawTabName, cfg.rawTabGid)
    );
  }
  if (sentimenRows.length === 0 && sentimenGid !== cfg.sentimenTabGid) {
    sentimenRows = parseSentimenMatrix(
      await fetchSheetValues(cfg.id, cfg.sentimenTabName, cfg.sentimenTabGid)
    );
  }

  return {
    title,
    rawTab,
    sentimenTab,
    rawRows,
    sentimenRows,
  };
};

export const backfillDimensiMonths = (
  dimensiEntries: DimensiCommentEntry[],
  sentimenRows: SentimenPostRow[],
  rawRows: RawContentRow[]
): DimensiCommentEntry[] => {
  const normalizeKey = (s: string) =>
    (s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const titleMonthLookup = new Map<string, { monthKey: string; dateISO: string; dateRaw: string }>();

  for (const s of sentimenRows) {
    if (s.monthKey && s.title) {
      const key = normalizeKey(s.title);
      if (key && !titleMonthLookup.has(key)) {
        titleMonthLookup.set(key, {
          monthKey: s.monthKey,
          dateISO: s.dateISO,
          dateRaw: s.dateRaw,
        });
      }
    }
  }
  for (const r of rawRows) {
    if (r.monthKey && r.topic) {
      const key = normalizeKey(r.topic);
      if (key && !titleMonthLookup.has(key)) {
        titleMonthLookup.set(key, {
          monthKey: r.monthKey,
          dateISO: r.dateISO,
          dateRaw: r.dateRaw,
        });
      }
    }
  }

  return dimensiEntries.map((e) => {
    if (e.monthKey) return e;
    if (e.dateRaw) {
      const reparsed = parseIndonesianDate(e.dateRaw);
      if (reparsed.monthKey) {
        return { ...e, monthKey: reparsed.monthKey, dateISO: reparsed.iso || e.dateISO };
      }
    }
    if (!e.title) return e;
    const hit = titleMonthLookup.get(normalizeKey(e.title));
    return hit
      ? {
          ...e,
          monthKey: hit.monthKey,
          dateISO: hit.dateISO || e.dateISO,
          dateRaw: e.dateRaw || hit.dateRaw,
        }
      : e;
  });
};

export const syncDimensiSpreadsheet = async (
  spreadsheetId: string,
  preferredGid?: string
): Promise<{
  title: string;
  dimensiTab: string;
  entries: DimensiCommentEntry[];
}> => {
  const defaultOfficialGid =
    spreadsheetId === OFFICIAL_PERFORMA_SHEETS.sentimen.id
      ? extractSpreadsheetGid(OFFICIAL_PERFORMA_SHEETS.sentimen.url) || '533533134'
      : undefined;
  const targetGid = preferredGid || defaultOfficialGid;

  const meta = await fetchSpreadsheetMetadata(spreadsheetId, targetGid);
  const dimensiTab =
    meta.tabs.find((t) => t.trim().toLowerCase() === 'dimensi') ||
    meta.tabs.find((t) => t.toLowerCase().includes('dimensi')) ||
    (targetGid
      ? meta.tabs.find((t) => meta.tabGids[t] === targetGid)
      : undefined) ||
    meta.tabs[0];

  const resolvedGid =
    dimensiTab === 'Sheet Utama' && targetGid
      ? targetGid
      : meta.tabGids[dimensiTab] || targetGid;
  const resolvedTabName =
    dimensiTab === 'Sheet Utama' && targetGid ? 'Dimensi' : dimensiTab;

  let values = await fetchSheetValues(
    spreadsheetId,
    resolvedTabName,
    resolvedGid
  );
  let entries = parseDimensiMatrix(values);

  // Safety retry directly with targetGid if tab lookup returned zero entries
  if (entries.length === 0 && targetGid && resolvedGid !== targetGid) {
    values = await fetchSheetValues(spreadsheetId, 'Dimensi', targetGid);
    entries = parseDimensiMatrix(values);
  }

  return {
    title: meta.title,
    dimensiTab: resolvedTabName,
    entries,
  };
};

// ---------------------------------------------------------------------------
// Analytical aggregations for Performa Konten (Items 1-8)
// ---------------------------------------------------------------------------

export interface ChannelUploadShare {
  key: SocialChannelKey;
  label: string;
  posts: number;
  pct: number;
  color: string;
}

export const computeChannelPostShare = (
  rows: RawContentRow[]
): { items: ChannelUploadShare[]; totalPosts: number } => {
  let ig = 0;
  let tiktok = 0;
  let x = 0;
  let fb = 0;

  for (const r of rows) {
    ig += r.igPost;
    tiktok += r.tikPost;
    x += r.xPost;
    fb += r.fbPost;
  }

  const totalPosts = ig + tiktok + x + fb;
  const pct = (v: number) => (totalPosts > 0 ? (v / totalPosts) * 100 : 0);

  return {
    totalPosts,
    items: [
      { key: 'ig', label: 'Instagram', posts: ig, pct: pct(ig), color: SOCIAL_CHANNEL_BRANDS.ig.color },
      { key: 'tiktok', label: 'TikTok', posts: tiktok, pct: pct(tiktok), color: SOCIAL_CHANNEL_BRANDS.tiktok.color },
      { key: 'x', label: 'X (Twitter)', posts: x, pct: pct(x), color: SOCIAL_CHANNEL_BRANDS.x.color },
      { key: 'fb', label: 'Facebook BRIN', posts: fb, pct: pct(fb), color: SOCIAL_CHANNEL_BRANDS.fb.color },
    ],
  };
};

export interface FollowerTrendPoint {
  key: string;
  label: string;
  ig: number | null;
  tiktok: number | null;
  x: number | null;
  fb: number | null;
}

const getIsoWeekKey = (isoDate: string): { key: string; label: string } => {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { key: isoDate, label: isoDate };
  const day = d.getDay();
  const diffToMon = (day === 0 ? -6 : 1) - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMon);
  const mIso = monday.toISOString().slice(0, 10);
  const parsed = parseIndonesianDate(mIso);
  return {
    key: mIso,
    label: `Mg ${parsed.display.replace(/\s+\d{4}$/, '')}`,
  };
};

// Strictly NOT accumulated: takes the observed follower snapshot per date/week/month
export const computeFollowerSeries = (
  rows: RawContentRow[],
  granularity: FollowerGranularity
): FollowerTrendPoint[] => {
  const sorted = [...rows]
    .filter((r) => Boolean(r.dateISO))
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO) || a.rowIndex - b.rowIndex);

  const buckets = new Map<string, FollowerTrendPoint>();

  for (const r of sorted) {
    let key = r.dateISO;
    let label = r.dateRaw;

    if (granularity === 'daily') {
      const d = parseIndonesianDate(r.dateISO);
      label = d.display.replace(/\s+\d{4}$/, '');
    } else if (granularity === 'weekly') {
      const wk = getIsoWeekKey(r.dateISO);
      key = wk.key;
      label = wk.label;
    } else {
      key = r.monthKey || r.dateISO.slice(0, 7);
      const mIdx = Number(key.slice(5, 7)) - 1;
      label =
        mIdx >= 0 && mIdx < 12
          ? `${SHORT_MONTH_NAMES[mIdx]} ${key.slice(0, 4)}`
          : key;
    }

    const existing = buckets.get(key) || {
      key,
      label,
      ig: null,
      tiktok: null,
      x: null,
      fb: null,
    };

    // Overwrite with latest valid snapshot for that period (never accumulate)
    if (r.igFollower !== null && r.igFollower > 0) existing.ig = r.igFollower;
    if (r.tikFollower !== null && r.tikFollower > 0) existing.tiktok = r.tikFollower;
    if (r.xFollower !== null && r.xFollower > 0) existing.x = r.xFollower;
    if (r.fbFollower !== null && r.fbFollower > 0) existing.fb = r.fbFollower;

    buckets.set(key, existing);
  }

  return Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
};

export interface PostTrendPoint {
  key: string;
  label: string;
  ig: number;
  tiktok: number;
  x: number;
  fb: number;
  total: number;
}

// Sums upload counts per date/week/month bucket for each channel
export const computePostTrendSeries = (
  rows: RawContentRow[],
  granularity: FollowerGranularity
): PostTrendPoint[] => {
  const sorted = [...rows]
    .filter((r) => Boolean(r.dateISO))
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO) || a.rowIndex - b.rowIndex);

  const buckets = new Map<string, PostTrendPoint>();

  for (const r of sorted) {
    let key = r.dateISO;
    let label = r.dateRaw;

    if (granularity === 'daily') {
      const d = parseIndonesianDate(r.dateISO);
      label = d.display.replace(/\s+\d{4}$/, '');
    } else if (granularity === 'weekly') {
      const wk = getIsoWeekKey(r.dateISO);
      key = wk.key;
      label = wk.label;
    } else {
      key = r.monthKey || r.dateISO.slice(0, 7);
      const mIdx = Number(key.slice(5, 7)) - 1;
      label =
        mIdx >= 0 && mIdx < 12
          ? `${SHORT_MONTH_NAMES[mIdx]} ${key.slice(0, 4)}`
          : key;
    }

    const existing = buckets.get(key) || {
      key,
      label,
      ig: 0,
      tiktok: 0,
      x: 0,
      fb: 0,
      total: 0,
    };

    const ig = r.igPost || 0;
    const tiktok = r.tikPost || 0;
    const x = r.xPost || 0;
    const fb = r.fbPost || 0;

    existing.ig += ig;
    existing.tiktok += tiktok;
    existing.x += x;
    existing.fb += fb;
    existing.total += r.totalPost ?? ig + tiktok + x + fb;

    buckets.set(key, existing);
  }

  return Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
};

export interface LatestFollowersSnapshot {
  ig: number | null;
  tiktok: number | null;
  x: number | null;
  fb: number | null;
  total: number;
  latestDateLabel: string;
}

/**
 * Mengambil angka followers terbaru (non-kosong) masing-masing dari 4 kanal
 * lalu menjumlahkan keempat kanal tersebut (bukan akumulasi antar tanggal).
 */
export const computeLatestFollowersSnapshot = (
  rows: RawContentRow[]
): LatestFollowersSnapshot => {
  const sorted = [...rows].sort((a, b) => {
    if (a.dateISO && b.dateISO && a.dateISO !== b.dateISO) {
      return a.dateISO.localeCompare(b.dateISO);
    }
    return a.rowIndex - b.rowIndex;
  });

  let ig: number | null = null;
  let tiktok: number | null = null;
  let x: number | null = null;
  let fb: number | null = null;
  let latestDateISO = '';

  for (const r of sorted) {
    if (r.igFollower !== null && r.igFollower > 0) {
      ig = r.igFollower;
      if (r.dateISO && r.dateISO > latestDateISO) latestDateISO = r.dateISO;
    }
    if (r.tikFollower !== null && r.tikFollower > 0) {
      tiktok = r.tikFollower;
      if (r.dateISO && r.dateISO > latestDateISO) latestDateISO = r.dateISO;
    }
    if (r.xFollower !== null && r.xFollower > 0) {
      x = r.xFollower;
      if (r.dateISO && r.dateISO > latestDateISO) latestDateISO = r.dateISO;
    }
    if (r.fbFollower !== null && r.fbFollower > 0) {
      fb = r.fbFollower;
      if (r.dateISO && r.dateISO > latestDateISO) latestDateISO = r.dateISO;
    }
  }

  return {
    ig,
    tiktok,
    x,
    fb,
    total: (ig || 0) + (tiktok || 0) + (x || 0) + (fb || 0),
    latestDateLabel: latestDateISO ? parseIndonesianDate(latestDateISO).display : '-',
  };
};

export interface CategoryBreakdownItem {
  name: string;
  count: number;
  sharePct: number;
  totalRespon: number;
  avgRespon: number;
  responSharePct: number;
}

export const computeBreakdownStats = (
  rows: RawContentRow[],
  field: 'category' | 'heuristic'
): CategoryBreakdownItem[] => {
  const map = new Map<string, { count: number; totalRespon: number }>();
  let grandTotalRespon = 0;

  for (const r of rows) {
    const key = r[field] || 'Lainnya';
    const cur = map.get(key) || { count: 0, totalRespon: 0 };
    cur.count += 1;
    cur.totalRespon += r.totalRespon;
    grandTotalRespon += r.totalRespon;
    map.set(key, cur);
  }

  const totalRows = rows.length || 1;
  return Array.from(map.entries())
    .map(([name, val]) => ({
      name,
      count: val.count,
      sharePct: (val.count / totalRows) * 100,
      totalRespon: val.totalRespon,
      avgRespon: val.count > 0 ? val.totalRespon / val.count : 0,
      responSharePct:
        grandTotalRespon > 0 ? (val.totalRespon / grandTotalRespon) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);
};

export type ContentPillarKey =
  | 'edukasi_sains'
  | 'informasi'
  | 'reputasi'
  | 'afeksi'
  | 'lainnya';

export interface PillarCategoryMember extends CategoryBreakdownItem {
  shareOfPillarPct: number;
  subColor: string;
}

export interface PillarBreakdownItem {
  key: ContentPillarKey;
  order: number;
  name: string;
  color: string;
  count: number;
  sharePct: number;
  totalRespon: number;
  avgRespon: number;
  responSharePct: number;
  categories: PillarCategoryMember[];
}

const PILLAR_DEFS: Record<
  ContentPillarKey,
  { order: number; name: string; color: string; subColors: string[] }
> = {
  edukasi_sains: {
    order: 1,
    name: 'Edukasi Sains',
    color: '#064CFA',
    subColors: ['#064CFA', '#60A5FA', '#93C5FD'],
  },
  informasi: {
    order: 2,
    name: 'Informasi',
    color: '#0D9488',
    subColors: ['#0D9488', '#5EEAD4', '#99F6E4'],
  },
  reputasi: {
    order: 3,
    name: 'Reputasi',
    color: '#334155',
    subColors: ['#334155', '#94A3B8', '#CBD5E1'],
  },
  afeksi: {
    order: 4,
    name: 'Afeksi',
    color: '#D97706',
    subColors: ['#D97706', '#FBBF24', '#FDE68A'],
  },
  lainnya: {
    order: 5,
    name: 'Lainnya',
    color: '#64748B',
    subColors: ['#64748B', '#94A3B8', '#CBD5E1'],
  },
};

const mapCategoryToPillarKey = (categoryName: string): ContentPillarKey => {
  const lower = (categoryName || '').trim().toLowerCase();
  if (lower.includes('risnov') || lower.includes('penemuan')) {
    return 'edukasi_sains';
  }
  if (lower.includes('pengumuman') || lower.includes('informasi')) {
    return 'informasi';
  }
  if (
    lower.includes('kelembagaan') ||
    lower.includes('seremoni') ||
    lower.includes('ucapan') ||
    lower.includes('pimpinan')
  ) {
    return 'reputasi';
  }
  if (lower.includes('ringan') || lower.includes('afeksi')) {
    return 'afeksi';
  }
  return 'lainnya';
};

export const computePillarBreakdownStats = (
  categoryItems: CategoryBreakdownItem[]
): {
  pillars: PillarBreakdownItem[];
  totalCount: number;
  totalRespon: number;
  overallAvgRespon: number;
} => {
  const grandTotalCount = categoryItems.reduce((acc, c) => acc + c.count, 0);
  const grandTotalRespon = categoryItems.reduce((acc, c) => acc + c.totalRespon, 0);

  const grouped = new Map<ContentPillarKey, CategoryBreakdownItem[]>();
  for (const item of categoryItems) {
    if (item.count <= 0) continue;
    const key = mapCategoryToPillarKey(item.name);
    const list = grouped.get(key) || [];
    list.push(item);
    grouped.set(key, list);
  }

  const orderedKeys: ContentPillarKey[] = [
    'edukasi_sains',
    'informasi',
    'reputasi',
    'afeksi',
    'lainnya',
  ];

  const pillars: PillarBreakdownItem[] = [];
  for (const key of orderedKeys) {
    const members = grouped.get(key);
    if (!members || members.length === 0) continue;
    const def = PILLAR_DEFS[key];
    const sortedMembers = [...members].sort(
      (a, b) => b.count - a.count || b.avgRespon - a.avgRespon
    );
    const count = sortedMembers.reduce((acc, m) => acc + m.count, 0);
    const totalRespon = sortedMembers.reduce((acc, m) => acc + m.totalRespon, 0);

    const categories: PillarCategoryMember[] = sortedMembers.map((m, idx) => ({
      ...m,
      sharePct: grandTotalCount > 0 ? (m.count / grandTotalCount) * 100 : 0,
      shareOfPillarPct: count > 0 ? (m.count / count) * 100 : 0,
      subColor: def.subColors[idx % def.subColors.length],
    }));

    pillars.push({
      key,
      order: def.order,
      name: def.name,
      color: def.color,
      count,
      sharePct: grandTotalCount > 0 ? (count / grandTotalCount) * 100 : 0,
      totalRespon,
      avgRespon: count > 0 ? totalRespon / count : 0,
      responSharePct:
        grandTotalRespon > 0 ? (totalRespon / grandTotalRespon) * 100 : 0,
      categories,
    });
  }

  return {
    pillars,
    totalCount: grandTotalCount,
    totalRespon: grandTotalRespon,
    overallAvgRespon: grandTotalCount > 0 ? grandTotalRespon / grandTotalCount : 0,
  };
};

export interface TopViewEntry {
  rank: number;
  id: string;
  dateRaw: string;
  topic: string;
  category: string;
  heuristic: string;
  views: number;
  shareOfMaxPct: number;
  totalRespon: number;
}

export interface ChannelTopViewsGroup {
  key: SocialChannelKey;
  label: string;
  color: string;
  textColor: string;
  totalChannelViews: number;
  rankedPostCount: number;
  items: TopViewEntry[];
}

export const computeTopViewsByChannel = (
  rows: RawContentRow[],
  topN = 3
): ChannelTopViewsGroup[] => {
  const channelExtractors: Array<{
    key: SocialChannelKey;
    getViews: (r: RawContentRow) => number;
  }> = [
    { key: 'ig', getViews: (r) => r.igViews },
    { key: 'tiktok', getViews: (r) => r.tikViews },
    { key: 'x', getViews: (r) => r.xViews },
    { key: 'fb', getViews: (r) => r.fbViews },
  ];

  return channelExtractors.map(({ key, getViews }) => {
    const brand = SOCIAL_CHANNEL_BRANDS[key];
    let totalChannelViews = 0;
    const candidates: Array<{ row: RawContentRow; views: number }> = [];

    for (const r of rows) {
      const v = getViews(r);
      if (v > 0) {
        totalChannelViews += v;
        candidates.push({ row: r, views: v });
      }
    }

    candidates.sort((a, b) =>
      b.views !== a.views
        ? b.views - a.views
        : b.row.totalRespon - a.row.totalRespon
    );

    const topSlice = candidates.slice(0, topN);
    const maxViews = topSlice[0]?.views || 0;

    return {
      key,
      label: brand.label,
      color: brand.color,
      textColor: brand.textColor,
      totalChannelViews,
      rankedPostCount: candidates.length,
      items: topSlice.map((entry, idx) => ({
        rank: idx + 1,
        id: `${key}-${entry.row.id}`,
        dateRaw: entry.row.dateRaw || parseIndonesianDate(entry.row.dateISO).display,
        topic: entry.row.topic.replace(/\s+/g, ' ').trim(),
        category: entry.row.category,
        heuristic: entry.row.heuristic,
        views: entry.views,
        shareOfMaxPct: maxViews > 0 ? (entry.views / maxViews) * 100 : 0,
        totalRespon: entry.row.totalRespon,
      })),
    };
  });
};

export type ProduksiSchemeKey = 'Internal' | 'Kolaborasi' | 'Eksternal';

export interface ProduksiSchemeItem {
  key: ProduksiSchemeKey;
  label: string;
  description: string;
  count: number;
  pct: number;
  color: string;
}

export interface KawasanContributionItem {
  name: string;
  pct: number;
}

export interface UnitOrKedeputianItem {
  name: string;
  group: 'OR' | 'Kedeputian';
  sharePct: number;
  avgRespon: number;
  totalRespon: number;
}

export interface ProduksiKawasanStats {
  produksiItems: ProduksiSchemeItem[];
  produksiRecordedTotal: number;
  kawasanItems: KawasanContributionItem[];
  kawasanRecordedTotal: number;
  unitItems: UnitOrKedeputianItem[];
  unitByAvgRespon: UnitOrKedeputianItem[];
  unitRecordedTotal: number;
  orSharePct: number;
  kedeputianSharePct: number;
}

const splitMultiLabels = (raw: string): string[] => {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,;/]+/)) {
    const clean = part.replace(/\s+/g, ' ').trim();
    if (!clean || clean === '-') continue;
    const norm = clean.toLowerCase();
    if (!seen.has(norm)) {
      seen.add(norm);
      out.push(clean);
    }
  }
  return out;
};

export const computeProduksiKawasanStats = (
  rows: RawContentRow[]
): ProduksiKawasanStats => {
  // 1. Proporsi Produksi (Kolom BE): Internal, Kolaborasi, Eksternal
  const schemeCounts: Record<ProduksiSchemeKey, number> = {
    Internal: 0,
    Kolaborasi: 0,
    Eksternal: 0,
  };

  for (const r of rows) {
    const p = (r.produksi || '').trim().toLowerCase();
    if (!p || p === '-') continue;
    if (p.includes('internal')) {
      schemeCounts.Internal += 1;
    } else if (p.includes('kolab')) {
      schemeCounts.Kolaborasi += 1;
    } else if (p.includes('ekstern') || p.includes('extern')) {
      schemeCounts.Eksternal += 1;
    }
  }

  const produksiRecordedTotal =
    schemeCounts.Internal + schemeCounts.Kolaborasi + schemeCounts.Eksternal;
  const pctOfProd = (n: number) =>
    produksiRecordedTotal > 0 ? (n / produksiRecordedTotal) * 100 : 0;

  const produksiItems: ProduksiSchemeItem[] = [
    {
      key: 'Internal',
      label: 'Internal',
      description: 'Diproduksi oleh BKPUK dan Humas di bawah BKPUK',
      count: schemeCounts.Internal,
      pct: pctOfProd(schemeCounts.Internal),
      color: '#064CFA',
    },
    {
      key: 'Kolaborasi',
      label: 'Kolaborasi',
      description: 'Diproduksi bersama dengan unit lain di luar BKPUK',
      count: schemeCounts.Kolaborasi,
      pct: pctOfProd(schemeCounts.Kolaborasi),
      color: '#0D9488',
    },
    {
      key: 'Eksternal',
      label: 'Eksternal',
      description: 'Diproduksi oleh eksternal BRIN',
      count: schemeCounts.Eksternal,
      pct: pctOfProd(schemeCounts.Eksternal),
      color: '#D97706',
    },
  ];

  // 2. Kontribusi Humas Kawasan (Kolom BF) — Proporsi % saja
  const kawasanMap = new Map<string, number>();
  let kawasanMentions = 0;
  for (const r of rows) {
    const labels = splitMultiLabels(r.kawasan);
    for (const lbl of labels) {
      kawasanMap.set(lbl, (kawasanMap.get(lbl) || 0) + 1);
      kawasanMentions += 1;
    }
  }

  const kawasanItems: KawasanContributionItem[] = Array.from(kawasanMap.entries())
    .map(([name, count]) => ({
      name,
      pct: kawasanMentions > 0 ? (count / kawasanMentions) * 100 : 0,
    }))
    .sort((a, b) => b.pct - a.pct);

  // 3. Organisasi Riset (BG) & Kedeputian (BH) vs Jumlah Konten (%) & Rata-Rata Respon (AZ)
  const unitMap = new Map<
    string,
    { name: string; group: 'OR' | 'Kedeputian'; count: number; totalRespon: number }
  >();
  let unitMentions = 0;
  let orMentions = 0;
  let kedeputianMentions = 0;

  for (const r of rows) {
    const orLabels = splitMultiLabels(r.organisasiRiset);
    const kdLabels = splitMultiLabels(r.kedeputian);
    const rowUnits: Array<{ name: string; group: 'OR' | 'Kedeputian' }> = [
      ...orLabels.map((name) => ({ name, group: 'OR' as const })),
      ...kdLabels.map((name) => ({ name, group: 'Kedeputian' as const })),
    ];
    for (const u of rowUnits) {
      const key = `${u.group}::${u.name.toLowerCase()}`;
      const cur = unitMap.get(key) || {
        name: u.name,
        group: u.group,
        count: 0,
        totalRespon: 0,
      };
      cur.count += 1;
      cur.totalRespon += r.totalRespon;
      unitMap.set(key, cur);
      unitMentions += 1;
      if (u.group === 'OR') orMentions += 1;
      else kedeputianMentions += 1;
    }
  }

  const unitItems: UnitOrKedeputianItem[] = Array.from(unitMap.values())
    .map((u) => ({
      name: u.name,
      group: u.group,
      sharePct: unitMentions > 0 ? (u.count / unitMentions) * 100 : 0,
      avgRespon: u.count > 0 ? u.totalRespon / u.count : 0,
      totalRespon: u.totalRespon,
    }))
    .sort((a, b) => b.sharePct - a.sharePct || b.avgRespon - a.avgRespon);

  const unitByAvgRespon = [...unitItems].sort(
    (a, b) => b.avgRespon - a.avgRespon || b.sharePct - a.sharePct
  );

  return {
    produksiItems,
    produksiRecordedTotal,
    kawasanItems,
    kawasanRecordedTotal: kawasanMentions,
    unitItems,
    unitByAvgRespon,
    unitRecordedTotal: unitMentions,
    orSharePct: unitMentions > 0 ? (orMentions / unitMentions) * 100 : 0,
    kedeputianSharePct: unitMentions > 0 ? (kedeputianMentions / unitMentions) * 100 : 0,
  };
};

export const computeErBenchmarks = (
  rows: RawContentRow[]
): ChannelErBenchmark[] => {
  const configs: Array<{
    key: SocialChannelKey;
    label: string;
    color: string;
    idealMin: number;
    idealMax: number;
    idealLabel: string;
    getPost: (r: RawContentRow) => number;
    getEr: (r: RawContentRow) => number | null;
  }> = [
    {
      key: 'ig',
      label: 'Instagram',
      color: SOCIAL_CHANNEL_BRANDS.ig.color,
      idealMin: 1.5,
      idealMax: 4.0,
      idealLabel: '1,5% – 4,0%',
      getPost: (r) => r.igPost,
      getEr: (r) => r.igEr,
    },
    {
      key: 'tiktok',
      label: 'TikTok',
      color: SOCIAL_CHANNEL_BRANDS.tiktok.color,
      idealMin: 5.0,
      idealMax: 15.0,
      idealLabel: '5,0% – 15,0%',
      getPost: (r) => r.tikPost,
      getEr: (r) => r.tikEr,
    },
    {
      key: 'x',
      label: 'X (Twitter)',
      color: SOCIAL_CHANNEL_BRANDS.x.color,
      idealMin: 1.0,
      idealMax: 2.5,
      idealLabel: '1,0% – 2,5%',
      getPost: (r) => r.xPost,
      getEr: (r) => r.xEr,
    },
    {
      key: 'fb',
      label: 'Facebook BRIN',
      color: SOCIAL_CHANNEL_BRANDS.fb.color,
      idealMin: 0.5,
      idealMax: 1.5,
      idealLabel: '0,5% – 1,5%',
      getPost: (r) => r.fbPost,
      getEr: (r) => r.fbEr,
    },
  ];

  return configs.map((cfg) => {
    let postCount = 0;
    const validVals: number[] = [];
    let excludedAnomalyCount = 0;

    for (const r of rows) {
      const p = cfg.getPost(r);
      if (p > 0) postCount += p;
      const er = cfg.getEr(r);
      if (p > 0 && er !== null) {
        // Exclude extreme input anomalies > 1000% (e.g. 170000,00% Reach typo)
        if (er > 1000) {
          excludedAnomalyCount += 1;
        } else {
          validVals.push(er);
        }
      }
    }

    if (validVals.length === 0) {
      return {
        key: cfg.key,
        label: cfg.label,
        color: cfg.color,
        idealMin: cfg.idealMin,
        idealMax: cfg.idealMax,
        idealLabel: cfg.idealLabel,
        avgEr: null,
        medianEr: null,
        postCount,
        validErCount: 0,
        excludedAnomalyCount,
        status: 'Belum Ada Data',
      };
    }

    const sum = validVals.reduce((acc, v) => acc + v, 0);
    const avgEr = sum / validVals.length;
    const sorted = [...validVals].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const medianEr =
      sorted.length % 2 === 0
        ? (sorted[mid - 1] + sorted[mid]) / 2
        : sorted[mid];

    const status =
      avgEr < cfg.idealMin
        ? 'Di Bawah Batas Ideal'
        : avgEr > cfg.idealMax
          ? 'Di Atas Batas Ideal'
          : 'Dalam Batas Ideal';

    return {
      key: cfg.key,
      label: cfg.label,
      color: cfg.color,
      idealMin: cfg.idealMin,
      idealMax: cfg.idealMax,
      idealLabel: cfg.idealLabel,
      avgEr,
      medianEr,
      postCount,
      validErCount: validVals.length,
      excludedAnomalyCount,
      status,
    };
  });
};

export interface SentimentSummaryResult {
  postCount: number;
  totalComments: number;
  totalPos: number;
  totalNet: number;
  totalNeg: number;
  posPct: number;
  netPct: number;
  negPct: number;
  byChannel: Array<{
    label: string;
    pos: number;
    net: number;
    neg: number;
    total: number;
    posPct: number;
    netPct: number;
    negPct: number;
  }>;
  monthlyTrend: Array<{
    monthKey: string;
    label: string;
    pos: number;
    net: number;
    neg: number;
    total: number;
    posPct: number;
    netPct: number;
    negPct: number;
  }>;
}

export const matchesPeriodFilter = (
  monthKey: string,
  periodKey: string
): boolean => {
  if (!periodKey || periodKey === 'all') return true;
  if (!monthKey) return false;
  if (periodKey.startsWith('year:')) {
    const year = periodKey.slice(5);
    return monthKey.startsWith(`${year}-`);
  }
  if (periodKey.startsWith('quarter:')) {
    const qSpec = periodKey.slice(8); // YYYY-Qn
    const [year, qPart] = qSpec.split('-Q');
    if (!year || !qPart || !monthKey.startsWith(`${year}-`)) return false;
    const m = Number(monthKey.slice(5, 7));
    const q = Number(qPart);
    if (!m || !q) return false;
    return Math.ceil(m / 3) === q;
  }
  return monthKey === periodKey;
};

const QUARTER_ROMAN = ['I', 'II', 'III', 'IV'] as const;
const QUARTER_RANGE_LABELS = [
  'Jan–Mar',
  'Apr–Jun',
  'Jul–Sep',
  'Okt–Des',
] as const;

export const buildAvailablePeriodOptions = (
  availableMonths: Array<{ key: string; label: string }>
): {
  years: Array<{ key: string; label: string }>;
  quarters: Array<{ key: string; label: string }>;
} => {
  const yearSet = new Set<string>();
  const quarterSet = new Set<string>();

  for (const m of availableMonths) {
    if (!/^\d{4}-\d{2}$/.test(m.key)) continue;
    const year = m.key.slice(0, 4);
    const monthNum = Number(m.key.slice(5, 7));
    yearSet.add(year);
    if (monthNum >= 1 && monthNum <= 12) {
      const q = Math.ceil(monthNum / 3);
      quarterSet.add(`${year}-Q${q}`);
    }
  }

  const years = Array.from(yearSet)
    .sort()
    .map((y) => ({ key: `year:${y}`, label: `Tahun ${y}` }));

  const quarters = Array.from(quarterSet)
    .sort()
    .map((qk) => {
      const [y, qStr] = qk.split('-Q');
      const qIdx = Number(qStr) - 1;
      const roman = QUARTER_ROMAN[qIdx] || qStr;
      const span = QUARTER_RANGE_LABELS[qIdx] || '';
      return {
        key: `quarter:${qk}`,
        label: `Triwulan ${roman} ${y}${span ? ` (${span})` : ''}`,
      };
    });

  return { years, quarters };
};

export interface PreviousPeriodInfo {
  key: string;
  label: string;
  shortLabel: string;
  followerLabel: string;
  mode: 'bulanan' | 'triwulan' | 'tahunan';
}

export const getPreviousPeriodInfo = (
  periodKey: string,
  activeYear: PerformaYear
): PreviousPeriodInfo | null => {
  if (!periodKey || periodKey === 'all') {
    const prevY = Number(activeYear) - 1;
    if (!Number.isFinite(prevY)) return null;
    return {
      key: `year:${prevY}`,
      label: `Tahun ${prevY}`,
      shortLabel: String(prevY),
      followerLabel: `Akhir ${prevY}`,
      mode: 'tahunan',
    };
  }

  if (periodKey.startsWith('year:')) {
    const y = Number(periodKey.slice(5));
    if (!Number.isFinite(y)) return null;
    const prevY = y - 1;
    return {
      key: `year:${prevY}`,
      label: `Tahun ${prevY}`,
      shortLabel: String(prevY),
      followerLabel: `Akhir ${prevY}`,
      mode: 'tahunan',
    };
  }

  if (periodKey.startsWith('quarter:')) {
    const match = periodKey.slice(8).match(/^(\d{4})-Q([1-4])$/);
    if (!match) return null;
    const y = Number(match[1]);
    const q = Number(match[2]);
    const prevY = q === 1 ? y - 1 : y;
    const prevQ = q === 1 ? 4 : q - 1;
    const roman = QUARTER_ROMAN[prevQ - 1] || String(prevQ);
    const span = QUARTER_RANGE_LABELS[prevQ - 1] || '';
    return {
      key: `quarter:${prevY}-Q${prevQ}`,
      label: `Triwulan ${roman} ${prevY}${span ? ` (${span})` : ''}`,
      shortLabel: `TW ${roman} ${prevY}`,
      followerLabel: `Akhir TW ${roman} ${prevY}`,
      mode: 'triwulan',
    };
  }

  const mMatch = periodKey.match(/^(\d{4})-(\d{2})$/);
  if (mMatch) {
    const y = Number(mMatch[1]);
    const m = Number(mMatch[2]);
    if (m < 1 || m > 12) return null;
    const prevY = m === 1 ? y - 1 : y;
    const prevM = m === 1 ? 12 : m - 1;
    const prevMStr = String(prevM).padStart(2, '0');
    const full = FULL_MONTH_NAMES[prevM - 1] || prevMStr;
    const short = SHORT_MONTH_NAMES[prevM - 1] || prevMStr;
    return {
      key: `${prevY}-${prevMStr}`,
      label: `${full} ${prevY}`,
      shortLabel: `${short} ${prevY}`,
      followerLabel: `Akhir ${short} ${prevY}`,
      mode: 'bulanan',
    };
  }

  return null;
};

export const getRowsForPeriod = (
  periodKey: string,
  activeRows: RawContentRow[],
  baselineRows2025: RawContentRow[] = []
): RawContentRow[] => {
  if (!periodKey) return [];
  let targetYear = '';
  if (periodKey.startsWith('year:')) {
    targetYear = periodKey.slice(5);
  } else if (periodKey.startsWith('quarter:')) {
    targetYear = periodKey.slice(8, 12);
  } else if (/^\d{4}-\d{2}$/.test(periodKey)) {
    targetYear = periodKey.slice(0, 4);
  }

  // Strictly avoid double-counting when activeRows IS baselineRows2025
  const pool =
    targetYear === '2025'
      ? baselineRows2025.length > 0
        ? baselineRows2025
        : activeRows
      : activeRows;

  return pool.filter((r) => matchesPeriodFilter(r.monthKey, periodKey));
};

export const computeSentimentSummary = (
  allRows: SentimenPostRow[],
  selectedMonthKey: string
): SentimentSummaryResult => {
  const filtered =
    selectedMonthKey === 'all'
      ? allRows
      : allRows.filter((r) => matchesPeriodFilter(r.monthKey, selectedMonthKey));

  let totalPos = 0;
  let totalNet = 0;
  let totalNeg = 0;

  const chTotals = {
    Instagram: { pos: 0, net: 0, neg: 0 },
    TikTok: { pos: 0, net: 0, neg: 0 },
    'X (Twitter)': { pos: 0, net: 0, neg: 0 },
    'Facebook BRIN': { pos: 0, net: 0, neg: 0 },
  };

  for (const r of filtered) {
    totalPos += r.totalPos;
    totalNet += r.totalNet;
    totalNeg += r.totalNeg;

    chTotals.Instagram.pos += r.ig.pos;
    chTotals.Instagram.net += r.ig.net;
    chTotals.Instagram.neg += r.ig.neg;

    chTotals.TikTok.pos += r.tik.pos;
    chTotals.TikTok.net += r.tik.net;
    chTotals.TikTok.neg += r.tik.neg;

    chTotals['X (Twitter)'].pos += r.x.pos;
    chTotals['X (Twitter)'].net += r.x.net;
    chTotals['X (Twitter)'].neg += r.x.neg;

    chTotals['Facebook BRIN'].pos += r.fb.pos;
    chTotals['Facebook BRIN'].net += r.fb.net;
    chTotals['Facebook BRIN'].neg += r.fb.neg;
  }

  const totalComments = totalPos + totalNet + totalNeg;
  const pct = (v: number, denom: number) => (denom > 0 ? (v / denom) * 100 : 0);

  const byChannel = Object.entries(chTotals).map(([label, c]) => {
    const t = c.pos + c.net + c.neg;
    return {
      label,
      pos: c.pos,
      net: c.net,
      neg: c.neg,
      total: t,
      posPct: pct(c.pos, t),
      netPct: pct(c.net, t),
      negPct: pct(c.neg, t),
    };
  });

  // Always compute full monthly trend across allRows so user can compare months
  const monthMap = new Map<
    string,
    { label: string; pos: number; net: number; neg: number }
  >();
  for (const r of allRows) {
    if (!r.monthKey) continue;
    const mIdx = Number(r.monthKey.slice(5, 7)) - 1;
    const label =
      mIdx >= 0 && mIdx < 12 ? SHORT_MONTH_NAMES[mIdx] : r.monthKey;
    const cur = monthMap.get(r.monthKey) || { label, pos: 0, net: 0, neg: 0 };
    cur.pos += r.totalPos;
    cur.net += r.totalNet;
    cur.neg += r.totalNeg;
    monthMap.set(r.monthKey, cur);
  }

  const monthlyTrend = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, m]) => {
      const t = m.pos + m.net + m.neg;
      return {
        monthKey,
        label: m.label,
        pos: m.pos,
        net: m.net,
        neg: m.neg,
        total: t,
        posPct: pct(m.pos, t),
        netPct: pct(m.net, t),
        negPct: pct(m.neg, t),
      };
    });

  return {
    postCount: filtered.length,
    totalComments,
    totalPos,
    totalNet,
    totalNeg,
    posPct: pct(totalPos, totalComments),
    netPct: pct(totalNet, totalComments),
    negPct: pct(totalNeg, totalComments),
    byChannel,
    monthlyTrend,
  };
};

const COMMENT_STOPWORDS = new Set([
  'yang',
  'dan',
  'di',
  'ke',
  'dari',
  'untuk',
  'ini',
  'itu',
  'ada',
  'tidak',
  'yg',
  'nya',
  'dengan',
  'saya',
  'kami',
  'kita',
  'bisa',
  'juga',
  'sudah',
  'belum',
  'akan',
  'atau',
  'kalau',
  'karena',
  'pada',
  'lebih',
  'sangat',
  'masih',
  'jadi',
  'lagi',
  'brin',
  'aja',
  'ga',
  'gak',
  'enggak',
  'sama',
  'apa',
  'dalam',
  'terima',
  'kasih',
  'ig',
  'instagram',
  'tik',
  'tiktok',
  'fb',
  'facebook',
  'twitter',
]);

export const analyzeDimensiEntries = (entries: DimensiCommentEntry[]) => {
  const cleanedEntries = entries
    .map((e) => {
      const cleaned = cleanDimensiCommentText(e.comment);
      return cleaned ? { ...e, comment: cleaned } : null;
    })
    .filter((e): e is DimensiCommentEntry => e !== null);

  const byDimensi = new Map<
    string,
    { pos: number; net: number; neg: number; total: number }
  >();
  const posWords = new Map<string, number>();
  const negWords = new Map<string, number>();

  let posCount = 0;
  let netCount = 0;
  let negCount = 0;

  for (const e of cleanedEntries) {
    const dim = e.dimension || 'Umum';
    const cur = byDimensi.get(dim) || { pos: 0, net: 0, neg: 0, total: 0 };
    if (e.sentiment === 'Positif') {
      cur.pos += 1;
      posCount += 1;
    } else if (e.sentiment === 'Negatif') {
      cur.neg += 1;
      negCount += 1;
    } else {
      cur.net += 1;
      netCount += 1;
    }
    cur.total += 1;
    byDimensi.set(dim, cur);

    const words = e.comment
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !COMMENT_STOPWORDS.has(w));
    const targetMap =
      e.sentiment === 'Positif'
        ? posWords
        : e.sentiment === 'Negatif'
          ? negWords
          : null;
    if (targetMap) {
      for (const w of words) {
        targetMap.set(w, (targetMap.get(w) || 0) + 1);
      }
    }
  }

  const total = cleanedEntries.length || 1;
  const dimensionBreakdown = Array.from(byDimensi.entries())
    .map(([dimension, val]) => ({
      dimension,
      ...val,
      posPct: val.total > 0 ? (val.pos / val.total) * 100 : 0,
      netPct: val.total > 0 ? (val.net / val.total) * 100 : 0,
      negPct: val.total > 0 ? (val.neg / val.total) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const topPositiveThemes = Array.from(posWords.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word, count]) => ({ word, count }));

  const topNegativeThemes = Array.from(negWords.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word, count]) => ({ word, count }));

  const topPositiveWords = Array.from(posWords.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([word, count]) => ({ word, count }));

  const topNegativeWords = Array.from(negWords.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([word, count]) => ({ word, count }));

  return {
    total: cleanedEntries.length,
    posCount,
    netCount,
    negCount,
    posPct: cleanedEntries.length > 0 ? (posCount / total) * 100 : 0,
    netPct: cleanedEntries.length > 0 ? (netCount / total) * 100 : 0,
    negPct: cleanedEntries.length > 0 ? (negCount / total) * 100 : 0,
    dimensionBreakdown,
    topPositiveThemes,
    topNegativeThemes,
    topPositiveWords,
    topNegativeWords,
  };
};
