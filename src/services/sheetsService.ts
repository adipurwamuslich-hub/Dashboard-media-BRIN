import {
  ChannelType,
  ColumnMapping,
  CrisisDismissalRecord,
  DailyBrief,
  DailyBriefTopic,
  DailyNarrativeOverrideRecord,
  DailySignalStatus,
  LightweightTone,
  MediaItem,
  RapidMinerRuleResult,
  SignalLevel,
} from '../types/monitoring';
import { sanitizeHttpUrl } from '../utils/exportHelpers';

export const OFFICIAL_BRIN_SHEETS: Record<
  ChannelType,
  {
    order: number;
    id: string;
    url: string;
    targetLabel: string;
    description: string;
  }
> = {
  medsos: {
    order: 1,
    id: '1_aqQ-QIwWc3B2uidwHDlL6uQRoAthTY9bXWlgcePkq0',
    url: 'https://docs.google.com/spreadsheets/d/1_aqQ-QIwWc3B2uidwHDlL6uQRoAthTY9bXWlgcePkq0/edit',
    targetLabel: 'Sheet 1: Media Sosial',
    description: 'Spreadsheet Monitoring Medsos BRIN Harian',
  },
  berita: {
    order: 2,
    id: '1I9D8H47o90MNltglX9giY4rSyUPCoga6PNa6QeI_quM',
    url: 'https://docs.google.com/spreadsheets/d/1I9D8H47o90MNltglX9giY4rSyUPCoga6PNa6QeI_quM/edit',
    targetLabel: 'Sheet 2: Media Berita',
    description: 'Spreadsheet Crawling Berita BRIN',
  },
};

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  tabs: string[];
  tabGids: Record<string, string>;
}

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
  }
}

export const extractSpreadsheetId = (input: string): string | null => {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{15,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
};

export const extractSpreadsheetGid = (input: string): string | null => {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const gidMatch = trimmed.match(/[?#&]gid=(\d+)/);
  return gidMatch?.[1] || null;
};

export const parseCsvMatrix = (csvText: string): string[][] => {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];

    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (cleanText[i + 1] === '\n') {
        i++;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  // Filter out trailing completely empty rows
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
};

const decodeHtmlEntities = (text: string): string =>
  text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

export const fetchSpreadsheetMetadata = async (
  spreadsheetId: string,
  preferredGid?: string
): Promise<SpreadsheetMetadata> => {
  const fallbackTabName = 'Sheet Utama';
  const fallbackGid = preferredGid || '0';

  try {
    const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
      spreadsheetId
    )}/htmlview?_t=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });

    if (res.redirected && res.url.includes('accounts.google.com')) {
      throw new SheetsApiError(
        'Spreadsheet belum dibuka untuk publik. Atur Share Google Sheets ke "Anyone with the link can view" (Siapa saja yang memiliki link dapat melihat).',
        403
      );
    }

    if (res.status === 401 || res.status === 403) {
      throw new SheetsApiError(
        'Spreadsheet tidak dapat diakses publik. Atur Share Google Sheets ke "Anyone with the link can view".',
        res.status
      );
    }

    if (res.status === 404) {
      throw new SheetsApiError(
        'Spreadsheet tidak ditemukan. Periksa kembali URL atau ID spreadsheet.',
        404
      );
    }

    if (!res.ok) {
      return {
        spreadsheetId,
        title: `Google Sheet (${spreadsheetId.slice(0, 8)}...)`,
        tabs: [fallbackTabName],
        tabGids: { [fallbackTabName]: fallbackGid },
      };
    }

    const html = await res.text();
    if (
      html.includes('ServiceLogin') ||
      html.includes('accounts.google.com/v3/signin')
    ) {
      throw new SheetsApiError(
        'Spreadsheet meminta login Google. Pastikan pengaturan Share diatur ke "Anyone with the link can view".',
        403
      );
    }

    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    const rawTitle = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : '';
    const title =
      rawTitle.replace(/\s*-\s*Google (Drive|Sheets)$/i, '').trim() ||
      'Google Sheets BRIN';

    const tabs: string[] = [];
    const tabGids: Record<string, string> = {};
    const tabRegex =
      /items\.push\(\{name:\s*"((?:\\.|[^"\\])*)"[^}]*?gid:\s*"(\d+)"/g;
    let match: RegExpExecArray | null;
    while ((match = tabRegex.exec(html)) !== null) {
      const name = match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
      const gid = match[2];
      if (name && !tabGids[name]) {
        tabs.push(name);
        tabGids[name] = gid;
      }
    }

    if (tabs.length === 0) {
      tabs.push(fallbackTabName);
      tabGids[fallbackTabName] = fallbackGid;
    }

    return {
      spreadsheetId,
      title,
      tabs,
      tabGids,
    };
  } catch (err) {
    if (err instanceof SheetsApiError) {
      throw err;
    }
    return {
      spreadsheetId,
      title: `Google Sheet (${spreadsheetId.slice(0, 8)}...)`,
      tabs: [fallbackTabName],
      tabGids: { [fallbackTabName]: fallbackGid },
    };
  }
};

export const fetchSheetValues = async (
  spreadsheetId: string,
  sheetTitle: string,
  gid?: string
): Promise<string[][]> => {
  const gidParam = gid ? `&gid=${encodeURIComponent(gid)}` : '';
  const cacheBust = `&_t=${Date.now()}`;
  const exportUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId
  )}/export?format=csv${gidParam}${cacheBust}`;

  const res = await fetch(exportUrl, { cache: 'no-store' });

  if (res.redirected && res.url.includes('accounts.google.com')) {
    throw new SheetsApiError(
      'Spreadsheet meminta login Google. Pastikan Share diatur ke "Anyone with the link can view".',
      403
    );
  }

  if (res.status === 401 || res.status === 403) {
    throw new SheetsApiError(
      'Spreadsheet tidak dapat diakses publik. Atur Share Google Sheets ke "Anyone with the link can view".',
      res.status
    );
  }

  if (res.status === 404) {
    throw new SheetsApiError(
      'Spreadsheet tidak ditemukan. Periksa kembali URL atau ID spreadsheet.',
      404
    );
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (res.ok && !contentType.includes('text/html')) {
    const csvText = await res.text();
    if (!csvText.trimStart().startsWith('<!DOCTYPE') && !csvText.trimStart().startsWith('<html')) {
      return parseCsvMatrix(csvText);
    }
  }

  // Fallback to Google Visualization CSV endpoint if export endpoint returned HTML or non-OK
  const gvizUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId
  )}/gviz/tq?tqx=out:csv${
    sheetTitle && sheetTitle !== 'Sheet Utama'
      ? `&sheet=${encodeURIComponent(sheetTitle)}`
      : gidParam
  }${cacheBust}`;
  const gvizRes = await fetch(gvizUrl, { cache: 'no-store' });
  if (!gvizRes.ok) {
    throw new SheetsApiError(
      `Gagal membaca data Google Sheets (${gvizRes.status}). Pastikan akses Share diatur ke "Anyone with the link can view".`,
      gvizRes.status
    );
  }
  const gvizType = (gvizRes.headers.get('content-type') || '').toLowerCase();
  const gvizText = await gvizRes.text();
  if (
    gvizType.includes('text/html') ||
    gvizText.trimStart().startsWith('<!DOCTYPE') ||
    gvizText.trimStart().startsWith('<html')
  ) {
    throw new SheetsApiError(
      'Spreadsheet tidak dapat diakses publik. Atur Share Google Sheets ke "Anyone with the link can view".',
      403
    );
  }

  return parseCsvMatrix(gvizText);
};

export const emptyMapping = (): ColumnMapping => ({
  crawledAt: '',
  publishedAt: '',
  title: '',
  source: '',
  author: '',
  url: '',
  fallbackUrl: '',
  platformFlags: [],
});

const findBestHeader = (headers: string[], candidates: string[]): string => {
  const normalized = headers.map((h) => ({
    raw: h,
    clean: h.toLowerCase().trim().replace(/[^a-z0-9]/g, ''),
  }));

  for (const candidate of candidates) {
    const cleanCand = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exact = normalized.find((h) => h.clean === cleanCand);
    if (exact) return exact.raw;
  }

  for (const candidate of candidates) {
    const cleanCand = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
    const partial = normalized.find((h) => h.clean.includes(cleanCand));
    if (partial) return partial.raw;
  }

  return '';
};

const KNOWN_PLATFORM_FLAGS = ['instagram', 'tiktok', 'x', 'twitter', 'facebook', 'youtube', 'threads'];

export const autoDetectMapping = (
  headers: string[],
  channel: ChannelType
): ColumnMapping => {
  const crawledAt = findBestHeader(headers, [
    'timestamptarik',
    'waktucrawling',
    'tanggalcrawling',
    'crawling',
    'crawl',
    'tarik',
    'timestamp',
  ]);

  const publishedAt = findBestHeader(headers, [
    'tanggalpublikasi',
    'tanggalterbit',
    'tanggalrilis',
    'publishedat',
    'publikasi',
    'terbit',
    'rilis',
    'tanggal',
    'date',
  ]);

  const title =
    channel === 'medsos'
      ? findBestHeader(headers, [
          'judulcuplikankontenlengkap',
          'judulkonten',
          'cuplikankonten',
          'konten',
          'caption',
          'judul',
          'title',
          'teks',
        ])
      : findBestHeader(headers, [
          'judulberita',
          'judul',
          'title',
          'headline',
        ]);

  const source =
    channel === 'berita'
      ? findBestHeader(headers, [
          'sumbermedia',
          'media',
          'outlet',
          'portal',
          'sumber',
          'source',
          'publisher',
        ])
      : findBestHeader(headers, [
          'platform',
          'kanal',
          'channel',
          'sumber',
          'media',
        ]);

  const author = findBestHeader(headers, [
    'namaakun',
    'akun',
    'username',
    'handle',
    'penulis',
    'author',
  ]);

  const url =
    channel === 'berita'
      ? findBestHeader(headers, [
          'linkasliberita',
          'urlasli',
          'urlberita',
          'linkberita',
          'url',
          'link',
        ])
      : findBestHeader(headers, [
          'urlkonten',
          'url',
          'link',
          'tautan',
          'permalink',
        ]);

  const fallbackUrl =
    channel === 'berita'
      ? findBestHeader(headers, ['linkberita', 'urlberita', 'link', 'url'])
      : '';

  const platformFlags = headers.filter((h) => {
    const clean = h.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    return KNOWN_PLATFORM_FLAGS.includes(clean);
  });

  return {
    crawledAt,
    publishedAt,
    title,
    source,
    author,
    url,
    fallbackUrl: fallbackUrl && fallbackUrl !== url ? fallbackUrl : '',
    platformFlags,
  };
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

const ID_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agt',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

export const formatDisplayDate = (iso: string): string => {
  if (!iso || iso === '1970-01-01') return '-';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const y = parts[0];
  const mIdx = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (mIdx < 0 || mIdx > 11 || Number.isNaN(d)) return iso;
  return `${d} ${ID_MONTHS_SHORT[mIdx]} ${y}`;
};

const formatShortDateNoYear = (iso: string): string => {
  if (!iso || iso === '1970-01-01') return '-';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const mIdx = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (mIdx < 0 || mIdx > 11 || Number.isNaN(d)) return iso;
  return `${d} ${ID_MONTHS_SHORT[mIdx]}`;
};

const toLocalISO = (dt: Date): string =>
  `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;

export const parseDateWithRelative = (
  raw: string | undefined,
  referenceDate?: Date
): { iso: string; display: string; dateObj: Date | null } => {
  const val = (raw || '').trim();
  if (!val) {
    return { iso: '1970-01-01', display: '-', dateObj: null };
  }

  // Handle relative Indonesian strings: "18 jam yang lalu", "2 hari yang lalu", "30 menit yang lalu"
  const relMatch = val
    .toLowerCase()
    .match(/(\d+)\s*(detik|menit|jam|hari|minggu|bulan)\s*(yang\s*lalu|lalu)/);
  if (relMatch) {
    const amount = parseInt(relMatch[1], 10);
    const unit = relMatch[2];
    const base = referenceDate ? new Date(referenceDate.getTime()) : new Date();
    if (unit === 'detik') base.setSeconds(base.getSeconds() - amount);
    else if (unit === 'menit') base.setMinutes(base.getMinutes() - amount);
    else if (unit === 'jam') base.setHours(base.getHours() - amount);
    else if (unit === 'hari') base.setDate(base.getDate() - amount);
    else if (unit === 'minggu') base.setDate(base.getDate() - amount * 7);
    else if (unit === 'bulan') base.setMonth(base.getMonth() - amount);

    const iso = toLocalISO(base);
    return {
      iso,
      display: `${formatDisplayDate(iso)} (${val})`,
      dateObj: base,
    };
  }

  // Handle relative English strings: "3 hours ago", "1 day ago"
  const relEnMatch = val
    .toLowerCase()
    .match(/(\d+)\s*(second|minute|hour|day|week|month)s?\s*ago/);
  if (relEnMatch) {
    const amount = parseInt(relEnMatch[1], 10);
    const unit = relEnMatch[2];
    const base = referenceDate ? new Date(referenceDate.getTime()) : new Date();
    if (unit === 'second') base.setSeconds(base.getSeconds() - amount);
    else if (unit === 'minute') base.setMinutes(base.getMinutes() - amount);
    else if (unit === 'hour') base.setHours(base.getHours() - amount);
    else if (unit === 'day') base.setDate(base.getDate() - amount);
    else if (unit === 'week') base.setDate(base.getDate() - amount * 7);
    else if (unit === 'month') base.setMonth(base.getMonth() - amount);

    const iso = toLocalISO(base);
    return {
      iso,
      display: `${formatDisplayDate(iso)} (${val})`,
      dateObj: base,
    };
  }

  // Handle YYYY-MM-DD HH:MM:SS or YYYY/MM/DD
  const isoMatch = val.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const hh = isoMatch[4] ? Number(isoMatch[4]) : 0;
    const mm = isoMatch[5] ? Number(isoMatch[5]) : 0;
    const ss = isoMatch[6] ? Number(isoMatch[6]) : 0;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const iso = `${y}-${pad2(m)}-${pad2(d)}`;
      const dt = new Date(y, m - 1, d, hh, mm, ss);
      const timeStr = isoMatch[4] ? ` ${pad2(hh)}:${pad2(mm)}` : '';
      return {
        iso,
        display: `${formatDisplayDate(iso)}${timeStr}`,
        dateObj: dt,
      };
    }
  }

  // Handle DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = val.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    let d = first;
    let m = second;
    if (second > 12 && first <= 12) {
      m = first;
      d = second;
    }
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const iso = `${y}-${pad2(m)}-${pad2(d)}`;
      const dt = new Date(y, m - 1, d);
      return { iso, display: formatDisplayDate(iso), dateObj: dt };
    }
  }

  // Handle DD MMM YYYY
  const textMatch = val.match(/(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})/);
  if (textMatch) {
    const d = Number(textMatch[1]);
    const mName = textMatch[2].toLowerCase();
    const y = Number(textMatch[3]);
    const m = MONTH_MAP[mName];
    if (m && d >= 1 && d <= 31) {
      const iso = `${y}-${pad2(m)}-${pad2(d)}`;
      return {
        iso,
        display: formatDisplayDate(iso),
        dateObj: new Date(y, m - 1, d),
      };
    }
  }

  const parsed = new Date(val);
  if (!Number.isNaN(parsed.getTime())) {
    const iso = toLocalISO(parsed);
    return { iso, display: formatDisplayDate(iso), dateObj: parsed };
  }

  return { iso: '1970-01-01', display: val, dateObj: null };
};

const NON_BRIN_NOISE_PHRASES = [
  'sergey brin',
  'google co-founder',
  'google cofounder',
  'co-founder of alphabet',
  'cofounder of alphabet',
  'alphabet shares',
  'larry page',
  'nicole shanahan',
  'anne wojcicki',
  "brin's fortune",
  "brin's status",
  'megayacht',
  'david brin',
  'stephanie brin',
  'brin opens',
  'happy hour',
  'hard.working.brin',
  'brinwright',
  'brinleemartin',
  'em.and.brin',
  'emmaandbrin',
  'brinley',
  'alchemillatears',
  'brin on x',
  'dj brin',
  'brin de falea',
  'faleaofficiel',
  'brin ciglene',
  'brin and chips',
  'brin & chips',
  'brin bistro',
  'brin cafe',
  'brin coffee',
  'brin restaurant',
  'brin yoga',
  'brin skincare',
  'brin jewelry',
  'brin store',
  'open graph title',
];

const OFFICIAL_BRIN_ACCOUNT_OR_URL =
  /(\bbrin_indonesia\b|brin\.go\.id|\bpreps_brin\b|\bdiri_brin\b|\borkesehatan_brin\b|\bdkp\.brin\b|\bbrin_sdmiptek\b|\bbrin\.risetagamakepercayaan\b|\blapanri\b|badan riset dan inovasi nasional)/i;

const STRICT_BRIN_INSTITUTION_PHRASES =
  /(badan riset dan inovasi nasional|kawan\s*brin|kepala brin|peneliti brin|periset brin|sivitas brin|civitas brin|asn brin|pegawai brin|brin ri|organisasi riset|pusat riset)/i;

const BRIN_DOMAIN_CONTEXT =
  /\b(riset|peneliti|penelitian|inovasi|teknologi|sains|ilmiah|iptek|nuklir|ketenaganukliran|radiasi|radionuklida|geologi|geopark|arkeologi|fosil|genomik|hayati|pangan|gizi|maritim|antariksa|penerbangan|energi|vaksin|bakohumas|kementerian|kemhan|pemerintah|pemda|pemkot|pemkab|bappeda|dpr|dprd|pilkada|bupati|gubernur|wali\s*kota|parlemen|pemilu|ruu|undang-undang|universitas|kampus|perguruan tinggi|mahasiswa|dosen|guru besar|indonesia|nasional|papua|jakarta|bandung|yogyakarta|jogja|bogor|serpong|cibinong|cikande|singkawang|prabowo|danantara|lapan|batan|lipi|bppt|puspiptek|iise|air tanah|gerhana|pasang laut|titanium|jantung|logam tanah jarang|orangutan|jerami|agrimarinova|arif satria|kompas|tempo|detik|aktual|inilah|metro|antara|rri|ugm)\b/i;

const BERITA_INDONESIAN_CUE =
  /\b(dan|yang|di|ke|dari|untuk|dengan|pada|dalam|sebagai|terhadap|oleh|bersama|usul|usulan|soroti|ungkap|dorong|kembangkan|kaji|sebut|nilai|gelar|buka|perkuat|luncurkan|sampaikan|terima|serahkan|garap|bahas|pembangunan|pengembangan|pengolahan)\b/i;

const FOREIGN_BRIN_PATTERNS = [
  /\b(un brin|brin de|vidéos de|j'aime|avec son)\b/i,
  /\bbrin's\b/i,
  /\b(mr|mrs|ms|dr|prof|chef|dj|coach|author|actor|actress|singer|model|athlete|pole vaulter)\s+brin\b/i,
  /\bbrin\s+(smith|lee|martin|jones|brown|taylor|miller|wilson|wright|ciglene|opens|says|said|wrote|is\s+a|was\s+born)\b/i,
  /(\d+\s+likes\.\s*\d+\s+followers|watch the latest video from brin|original sound\s*-\s*brin|cover photo of brin|profile photo of brin)/i,
];

// Detect false-positive "BRIN" matches (e.g., Sergey Brin, foreign names/brands, non-BRIN RI accounts)
export const detectBrinRelevance = (
  title: string,
  author: string,
  url: string,
  source: string = '',
  channel: ChannelType = 'medsos'
): { isRelevant: boolean; reason: string } => {
  const text = `${title} ${author}`.toLowerCase();
  const combined = `${title} ${author} ${url} ${source}`.toLowerCase();

  for (const phrase of NON_BRIN_NOISE_PHRASES) {
    if (combined.includes(phrase)) {
      return { isRelevant: false, reason: `Noise non-BRIN (${phrase})` };
    }
  }

  for (const rx of FOREIGN_BRIN_PATTERNS) {
    if (rx.test(text) && !STRICT_BRIN_INSTITUTION_PHRASES.test(text)) {
      return { isRelevant: false, reason: 'Kata kunci asing non-BRIN RI' };
    }
  }

  // Verified Badan Riset dan Inovasi Nasional institution / handle / URL
  if (
    STRICT_BRIN_INSTITUTION_PHRASES.test(text) ||
    OFFICIAL_BRIN_ACCOUNT_OR_URL.test(combined)
  ) {
    return { isRelevant: true, reason: '' };
  }

  const hasBrinWord = /\bbrin\b/i.test(text);
  const hasBrinInAccountOrUrl = /brin/i.test(author) || /brin/i.test(url);

  if (hasBrinWord || hasBrinInAccountOrUrl) {
    if (hasBrinWord && BRIN_DOMAIN_CONTEXT.test(text)) {
      return { isRelevant: true, reason: '' };
    }
    if (channel === 'berita') {
      if (hasBrinWord && BERITA_INDONESIAN_CUE.test(text)) {
        return { isRelevant: true, reason: '' };
      }
      if (
        /\bBRIN\b/.test(title) &&
        /\b(develops|boosts|launches|urges|research|innovation|technology|studies|study|indonesia|national)\b/i.test(
          title
        )
      ) {
        return { isRelevant: true, reason: '' };
      }
    }
    return {
      isRelevant: false,
      reason: 'Akun/kata kunci BRIN di luar konteks Badan Riset dan Inovasi Nasional',
    };
  }

  // Google News BRIN feed articles where BRIN is mentioned in article body rather than headline
  if (
    channel === 'berita' &&
    (BRIN_DOMAIN_CONTEXT.test(text) ||
      BERITA_INDONESIAN_CUE.test(text) ||
      /\b(research|innovation|technology|indonesia)\b/i.test(title))
  ) {
    return { isRelevant: true, reason: '' };
  }

  return {
    isRelevant: false,
    reason: 'Tidak terkait Badan Riset dan Inovasi Nasional (BRIN)',
  };
};

const PROFESSOR_INAUGURATION_REGEX =
  /\b(pengukuhan\s+(?:guru\s+besar|profesor|periset)|profesor\s+riset|guru\s+besar|orasi\s+ilmiah|profil\s+periset|sepak\s+terjang\s+periset)\b/i;

const SPECIES_DISCOVERY_REGEX =
  /\b(\d+\s+)?(spesies(?:\s+[a-zA-Z0-9-]+){0,4}\s+baru|spesies\s+baru|temu(?:an|kan)\s+spesies|menemukan\s+spesies|penemuan\s+spesies|new\s+species|takson\s+baru|fauna\s+baru|flora\s+baru|(?:kepiting|katak|kodok|ikan|burung|anggrek|tumbuhan|serangga|kupu|kumbang|kadal|ular|cicak|tokek|laba|siput|keong|udang|karang|jamur|lumut|bakteri|mikroba)\s+(?:jenis|spesies)\s+baru)\b/i;

const TECH_INNOVATION_REGEX =
  /\b(paten|invensi|purwarupa|prototipe|alat\s+deteksi|perangkat\s+inovatif|teknologi\s+tepat\s+guna|produk\s+inovasi|inovasi\s+teknologi|inovasi\s+material|inovasi\s+teknik|teknik\s+fluidisasi|spark\s+plasma\s+sintering|synthetic\s+pheromone|model\s+(?:3d|tumor|miniatur)|asisten\s+guru|studio\s+guru|mesin\s+sangrai|kukis\s+cokuker|platform\s+asisten|varietas\s+unggul|hak\s+kekayaan\s+intelektual|hki|kembangkan\s+(?:inovasi|alat|teknologi|aplikasi|sistem|kapal|implan|vaksin|varietas|model|mesin|platform|material|kukis|karbon\s+aktif|pelapis|feromon|baterai)|ciptakan\s+(?:inovasi|alat|teknologi|sistem|material)|inovasi\s+baru|teknologi\s+baru)\b/i;

const INSTITUTION_LEADERSHIP_REGEX =
  /\b(kepala\s+brin|pimpinan\s+brin|dewan\s+pengarah|ketua\s+dewan\s+pengarah|deputi\s+brin|sekretaris\s+utama|pejabat\s+brin|laksana\s+tri\s+handoko|arie?f\s+satria|megawati|citra\s+(?:brin|lembaga)|reputasi\s+brin|kredibilitas\s+brin|tata\s+kelola\s+brin|restrukturisasi|peleburan|birokrasi|integritas|kode\s+etik|pelanggaran\s+etik|sivitas\s+brin|civitas\s+brin|asn\s+brin|pegawai\s+brin|oknum\s+brin|oknum\s+peneliti|oknum\s+pegawai|anggaran\s+brin|dana\s+apbn|audit\s+bpk|kpk|dpr|komisi\s+vii|komisi\s+x|bea\s+masuk|pajak\s+impor|tukin|kritik|mengkritik|tuding|tudingan|tuduh|tuduhan|kecam|mengecam|skandal|korupsi|penyalahgunaan|penyelewengan|copot|pecat|mundur|evaluasi\s+brin|kebijakan\s+brin|polemik|capaian\s+lembaga|prestasi\s+(?:lembaga|brin)|peringkat\s+brin|brin\s+(?:raih|terima|dapat)\s+(?:penghargaan|apresiasi)|penghargaan\s+(?:kepada|untuk)\s+brin|apresiasi\s+(?:kepada|untuk)\s+brin|pengakuan\s+(?:kepada|untuk)\s+brin)\b/i;

const STATE_ENDORSEMENT_REGEX =
  /\b(?:presiden|prabowo|wapres|wantimpres|menteri|wakil\s+menteri|mendikdasmen)\b.*\b(?:brin|periset\s+brin|peneliti\s+brin)\b|\bbrin\b.*\b(?:presiden|prabowo|hormat|apresiasi\s+tinggi)\b/i;

const KOLABORASI_RISET_REGEX =
  /\b(kolaborasi|kerja\s*sama|kerjasama|kemitraan|sinergi|\bmou\b|\bmoa\b|\bpks\b|perjanjian\s+kerja\s+sama|nota\s+kesepakatan|konsorsium|lisensi\s+teknologi|gandeng\s+brin|brin\s+gandeng|bersama\s+brin|tangkas\s+dan\s+brin|brin\s+(?:dan|[-–—])\s+(?:koneksi|gppi|unair|pal|pt\s+pal|unpatti|ub|nus|wtjj|ugm|ui|itb|ipb|undip|australia|nasc|oceanx)|brin-australia|pendanaan|dana\s+riset|skema\s+pendanaan|hibah|\briim\b|lelang\s+hijau|\bbrida\b|brida\s+award|bapperida|bappeda|nasc)\b/i;

const PROGRAM_RISET_REGEX =
  /\b(fasilitasi\s+riset|\bumkm\b|bakti\s+teknologi|arsinum|beasiswa|degree\s+by\s+research|\bdbr\b|manajemen\s+talenta|jalur\s+s2|kuliah\s+s2|research\s+assistant|open\s+call|call\s+for|penerimaan\s+proposal|skema\s+riset|program\s+riset|program\s+penelitian|insentif\s+riset|mahasiswa|dosen|sosialisasi.*industri|goes\s+to\s+industry|dialog\s+inovasi|fgd.*industri|pertemukan\s+periset.*investor|tawarkan.*investor|ditawarkan\s+ke\s+investor|katalog\s+inovasi)\b/i;

const INFORMASI_PUBLIK_REGEX =
  /\b(magang|\bpkl\b|\bcpns\b|\bcasn\b|\bpppk\b|rekrutmen|lowongan|informasi\s+publik|layanan\s+publik|keterbukaan\s+informasi|\bppid\b|bakohumas|layanan\s+laboratorium|kunjungi\s+brin|siap\s+kunjungi\s+brin|kunjungan|siaran\s+pers|pameran|pamerkan|dipamerkan|\biise\b|indonesia\s+innovation\s+summit|ina-?ri|inari|\bexpo\b|ajak\s+masyarakat|tiket\s+gratis|gratis!|masyarakat\s+langsung|e-voting\s+pilkades)\b/i;

export const classifyTopic = (title: string): string => {
  // 1. Citra Lembaga dan Kepemimpinan (kepala BRIN, pujian/penghargaan kepada BRIN, capaian lembaga, tata kelola)
  if (
    !PROFESSOR_INAUGURATION_REGEX.test(title) &&
    (INSTITUTION_LEADERSHIP_REGEX.test(title) || STATE_ENDORSEMENT_REGEX.test(title))
  ) {
    return 'Citra Lembaga dan Kepemimpinan';
  }

  // 2. Penemuan spesies baru selalu masuk Inovasi dan Penemuan (kecuali murni berita pendanaan Lelang Hijau tanpa fokus spesies baru)
  if (SPECIES_DISCOVERY_REGEX.test(title) && !/\bbuka\s+pendanaan\b/i.test(title)) {
    return 'Inovasi dan Penemuan';
  }

  // 3. Kolaborasi Riset (MoU/PKS, kerja sama mitra/industri, pendanaan riset, kegiatan bersama BRIDA)
  if (KOLABORASI_RISET_REGEX.test(title)) {
    return 'Kolaborasi Riset';
  }

  // 4. Program Riset (fasilitasi UMKM/industri, beasiswa, open call, skema mahasiswa/dosen/peneliti, sosialisasi industri bukan MoU)
  if (PROGRAM_RISET_REGEX.test(title)) {
    return 'Program Riset';
  }

  // 5. Informasi Publik (magang/CPNS, layanan publik, pameran/expo BRIN, program/kebijakan untuk masyarakat langsung)
  if (INFORMASI_PUBLIK_REGEX.test(title)) {
    return 'Informasi Publik';
  }

  // 6. Inovasi dan Penemuan (inovasi teknologi baru / prototipe / paten / produk invensi baru karya BRIN)
  if (TECH_INNOVATION_REGEX.test(title)) {
    return 'Inovasi dan Penemuan';
  }

  // 7. Default: Edukasi Publik (riset terkini, sosialisasi hasil riset, teknologi BRIN, profil & sepak terjang periset)
  return 'Edukasi Publik';
};

export const TOPIC_CLUSTER_SCOPES: Record<string, string> = {
  'Edukasi Publik':
    'lingkup informasi sains, hasil riset, fenomena alam, profil periset, dan pengukuhan kepakaran',
  'Inovasi dan Penemuan':
    'lingkup temuan spesies baru, prototipe, paten, dan produk teknologi karya BRIN',
  'Kolaborasi Riset':
    'lingkup kerja sama, MoU/PKS, konsorsium mitra/industri, pendanaan riset, dan kemitraan BRIDA',
  'Program Riset':
    'lingkup fasilitasi riset UMKM/industri, beasiswa, manajemen talenta, dan open call proposal',
  'Informasi Publik':
    'lingkup layanan publik, magang, rekrutmen ASN, PPID, pameran, dan keterbukaan informasi',
  'Citra Lembaga dan Kepemimpinan':
    'lingkup pernyataan pimpinan, capaian/apresiasi lembaga, kebijakan, dan tata kelola',
};

export const getTopicClusterScope = (topic: string): string =>
  TOPIC_CLUSTER_SCOPES[topic] || '';

const POSITIVE_CUES =
  /\b(perkuat|terima|buka peluang|kolaborasi|potensi(?!\s+(?:bahaya|berbahaya|gas(?:\s+(?:berbahaya|beracun|alam))?|semburan|sumur|bencana|gempa|tsunami|racun|konflik|krisis|dampak\s+buruk|kerusakan))|inovatif|penghargaan|kerja sama|kerjasama|meningkat(?!.*(?:kerugian|bencana|korban|kasus|risiko|pengangguran|kemiskinan|pencemaran|polusi|emisi|sampah|penyakit|vape))|prestasi|luncurkan|dukung|apresiasi|hormat|targetkan|efektif|sukses|unggulan|solusi|kembangkan|raih|meraih|dana\s+riset|spesies(?:\s+[a-zA-Z0-9-]+){0,2}\s+baru|temu(?:an|kan)\s+spesies|penemuan\s+spesies)\b/i;
const ATTENTION_CUES =
  /\b(tagihan|pajak|bea masuk|keluhkan|kritik|mengkritik|evaluasi|belum adanya|masalah|kendala|terkendala|kontroversi|dugaan|gagal|menurun|protes|polemik|penurunan|tuding|tudingan|tuduh|tuduhan|kecam|korupsi|penyalahgunaan|penyelewengan|copot|pecat|mundur|skandal|sara|rasis|intoleran|diskriminasi)\b/i;
const ACADEMIC_DISCUSSION_CUES =
  /\b(bahas|membahas|kaji|mengkaji|kajian|riset|penelitian|meneliti|teliti|studi|diskusi|diskusi\s+buku|seminar|webinar|fgd|konferensi|simposium|bedah buku|pameran|workshop)\b/i;
const DIRECT_CRISIS_OR_ACCUSATION_CUES =
  /\b(tuding|menuding|tudingan|dituding|tuduh|menuduh|tuduhan|dituduh|kecam|mengecam|kecaman|dikecam|korupsi|penyalahgunaan|penyelewengan|skandal|pecat|dipecat|copot|dicopot|mundur|oknum|tersangka|terlibat\s+kasus|keluhkan|protes|polemik|tagihan|bea masuk|gagal|kritik|mengkritik)\b/i;
const TRIUMPH_OVERRIDE_CUES =
  /\b(\d+\s+kali\s+gagal|pernah\s+gagal|sempat\s+gagal|tak\s+patah\s+semangat)\b.*\b(raih|meraih|menang|lolos|berhasil|sukses|juara|dana\s+riset|penghargaan|prestasi)\b|\bakhirnya\s+(?:raih|meraih|menang|lolos|berhasil|sukses)\b/i;
const SOLUTION_OVERRIDE_CUES =
  /\b(jadi\s+solusi|sebagai\s+solusi|solusi\s+(?:untuk|bagi|mengatasi|atasi)|atasi\s+ketimpangan|mengatasi\s+(?:masalah|kendala)|mengurangi\s+risiko)\b/i;
const SCIENTIFIC_HYPOTHESIS_CUES =
  /\bdugaan\s+(?:gas|fenomena|asal|penyebab|sumber|mineral|fosil|spesies|termogenik|biogenik|geologi|tektonik|vulkanik|metana|hidrokarbon|mikroba|bakteri|anomali|radiasi)\b/i;
const SCANDAL_OR_CRIMINAL_CUES =
  /\b(korupsi|suap|gratifikasi|penyalahgunaan|penyelewengan|skandal|pelanggaran|etik|kriminal|pidana|pencurian|penipuan|pemalsuan|plagiarisme|intoleran|radikalisme|sara|oknum|tersangka|ditangkap|polisi|kpk)\b/i;

// Sentimen harus berfokus pada bobot citra BRIN; apresiasi/penghargaan kepada pihak lain (mis. BRIDA daerah/mitra) diklasifikasikan Netral
const NON_BRIN_RECIPIENT_AWARD_REGEX =
  /\b(brida\s+award|nurtanio\s+award|(?:pemkot|pemkab|pemprov|pemerintah\s+(?:kabupaten|kota|provinsi)|kota|kabupaten|provinsi|bupati|walikota|wali\s+kota|daerah|brida)\b.*\b(?:raih|terima|dapat|boyong|sabet)\b.*\b(?:penghargaan|award|apresiasi|prestasi)|(?:raih|terima)\s+penghargaan\s+(?:dari\s+)?brin|(?:brin|arif\s+satria|kepala\s+brin)\b.*\b(?:beri|anugerahkan|serahkan|menyerahkan)\s+penghargaan|penghargaan\s+(?:dari\s+brin|brin)\b)/i;
const NON_BRIN_LEAD_SUBJECT_REGEX =
  /^(?:pemkot|pemkab|pemprov|pemerintah\s+(?:kabupaten|kota|provinsi)|kota|kabupaten|provinsi|brida\s+[a-z]+|bupati|wali\s*kota|pmi|bps|dahana|unand|koopsudnas|bapenda|bpdp|prodi|universitas)\b/i;
const BRIN_DIRECT_POSITIVE_ACTION_REGEX =
  /\b(teken\s+kerja\s+sama|tandatangani\s+(?:perjanjian|mou|nota)|kolaborasi\s+(?:brin|penelitian)|brin\s+(?:kembangkan|temukan|ciptakan|luncurkan|raih|terima)|raih\s+dana\s+riset|penghargaan\s+(?:kepada|untuk)\s+brin|presiden|prabowo)\b/i;
const NEGATIVE_NATURAL_OR_SOCIAL_METRIC_REGEX =
  /\b(kerugian\s+ekonomi|akibat\s+bencana|risiko\s+banjir|kasus\s+dbd|pengangguran|kemiskinan|pengguna\s+vape)\b/i;

export const classifyLightweightTone = (title: string): LightweightTone => {
  let toneText = title;

  // Penghargaan/apresiasi untuk pihak lain (mis. Pemda penerima BRIDA Award atau periset penerima Nurtanio Award) -> Netral bagi citra BRIN
  if (
    NON_BRIN_RECIPIENT_AWARD_REGEX.test(toneText) &&
    !/\b(brin\s+(?:raih|terima)\s+(?:penghargaan|apresiasi)|penghargaan\s+(?:kepada|untuk)\s+brin)\b/i.test(
      toneText
    )
  ) {
    return 'Netral';
  }

  // Berita yang subyek utamanya pihak ketiga tanpa kerja sama/capaian langsung ke BRIN -> Netral
  if (
    NON_BRIN_LEAD_SUBJECT_REGEX.test(toneText.trim()) &&
    !BRIN_DIRECT_POSITIVE_ACTION_REGEX.test(toneText) &&
    !DIRECT_CRISIS_OR_ACCUSATION_CUES.test(toneText)
  ) {
    return 'Netral';
  }

  if (TRIUMPH_OVERRIDE_CUES.test(toneText)) {
    toneText = toneText.replace(/\bgagal\b/gi, 'perjuangan');
  }
  if (SOLUTION_OVERRIDE_CUES.test(toneText)) {
    toneText = toneText.replace(/\b(masalah|kendala|risiko)\b/gi, 'tantangan');
  }
  if (NEGATIVE_NATURAL_OR_SOCIAL_METRIC_REGEX.test(toneText)) {
    toneText = toneText.replace(/\bmeningkat\b/gi, 'bertambah');
  }
  if (SCIENTIFIC_HYPOTHESIS_CUES.test(toneText) && !SCANDAL_OR_CRIMINAL_CUES.test(toneText)) {
    toneText = toneText.replace(
      /\bdugaan(?=\s+(?:gas|fenomena|asal|penyebab|sumber|mineral|fosil|spesies|termogenik|biogenik|geologi|tektonik|vulkanik|metana|hidrokarbon|mikroba|bakteri|anomali|radiasi)\b)/gi,
      'indikasi'
    );
  }
  const isAcademicDiscussion =
    ACADEMIC_DISCUSSION_CUES.test(toneText) &&
    !DIRECT_CRISIS_OR_ACCUSATION_CUES.test(toneText);
  const hasAttention = !isAcademicDiscussion && ATTENTION_CUES.test(toneText);
  const hasPositive = POSITIVE_CUES.test(toneText);
  if (hasAttention) return 'Negatif';
  if (hasPositive) return 'Positif';
  return 'Netral';
};

// RapidMiner ML Decision Rules (Trained on 12,000 BRIN Digital News Articles, 2023)
const RM_SARA_REGEX =
  /\b(sara|rasis|rasial|diskriminasi|penistaan|intoleran|intoleransi|radikalisme|sektarian|ujaran kebencian|sentimen agama|sentimen suku|kafir)\b/i;

const RM_BRIN_SUBJECT_REGEX =
  /\b(brin|badan riset dan inovasi nasional|sivitas|civitas|asn brin|pegawai brin|peneliti brin|periset brin|pejabat brin|kepala brin|oknum peneliti|oknum pegawai|oknum asn|oknum brin)\b/i;

const RM_SARA_INVOLVEMENT_REGEX =
  /\b(tuding|menuding|tudingan|dituding|tuduh|menuduh|tuduhan|dituduh|terlibat|keterlibatan|libatkan|melibatkan|kasus|skandal|dugaan|diduga|tersangka|terjerat|pelaku|oknum|kecam|mengecam|kecaman|dikecam|lapor|laporkan|dilaporkan|polisi|pidana|pecat|dipecat|copot|dicopot|sanksi|pelanggaran|etik|diskriminatif|melakukan|lakukan)\b/i;

const RM_SARA_STRONG_ACCUSATION_REGEX =
  /\b(tuding|menuding|tudingan|dituding|tuduh|menuduh|tuduhan|dituduh|terlibat|keterlibatan|libatkan|melibatkan|oknum|tersangka|terjerat|skandal|pecat|dipecat|copot|dicopot|dikecam|dilaporkan|sanksi|pelanggaran|sivitas brin|civitas brin|pegawai brin|asn brin)\b/i;

const isBrinSaraAccusationItem = (item: MediaItem): boolean => {
  if (item.isToneVerified && item.tone !== 'Negatif') return false;
  const title = item.title || '';
  if (!RM_SARA_REGEX.test(title)) return false;
  if (!RM_BRIN_SUBJECT_REGEX.test(title)) return false;
  if (!RM_SARA_INVOLVEMENT_REGEX.test(title)) return false;
  if (
    ACADEMIC_DISCUSSION_CUES.test(title) &&
    !RM_SARA_STRONG_ACCUSATION_REGEX.test(title)
  ) {
    return false;
  }
  return true;
};

const RM_ACCUSATION_REGEX =
  /\b(tuding|menuding|tudingan|tuduh|menuduh|tuduhan|kecam|mengecam|kecaman|kritik|mengkritik|kritikan|desak|mendesak|desakan|sorot|soroti|menyoroti|somasi|laporkan|dilaporkan|gugat|protes|penyimpangan|curang|menyalahkan)\b/i;

const RM_LEADERSHIP_SUBJECT_REGEX =
  /\b(kepala brin|pimpinan brin|pimpinan|laksana tri handoko|handoko|deputi|pejabat brin|ketua dewan pengarah)\b/i;

const RM_LEADERSHIP_DOUBT_REGEX =
  /\b(kredibilitas|mundur|copot|dicopot|ganti|pecat|dipecat|gagal|tak layak|tidak layak|dipertanyakan|diragukan|kompetensi|evaluasi|desak|kritik|sorot|polemik|kontroversi|skandal|diduga|dinilai buruk|bobrok)\b/i;

const RM_CIVITAS_SUBJECT_REGEX =
  /\b(sivitas|civitas|asn brin|pegawai brin|peneliti brin|oknum peneliti|oknum pegawai|karyawan brin|staf brin|oknum)\b/i;

const RM_CIVITAS_PERSONAL_REGEX =
  /\b(kasus|personal|pribadi|selingkuh|perselingkuhan|asusila|pelecehan|kekerasan|kdrt|penipuan|viral|tersangka|ditangkap|polisi|pidana|etik|pelanggaran|ancaman|skandal|terjerat|hukum)\b/i;

const RM_POLICY_REGEX =
  /\b(kebijakan|aturan|peraturan|perpres|kepres|sk|surat keputusan|restrukturisasi|integrasi|peleburan|regulasi|tata kelola|manajemen|birokrasi|tunjangan|tukin|status pegawai|pppk|honorer|impor|bea masuk|pajak|pembubaran|sentralisasi)\b/i;

const RM_BUDGET_ABUSE_REGEX =
  /\b(anggaran|dana riset|korupsi|kpk|kejaksaan|kejagung|penyalahgunaan|mark\s*up|markup|fiktif|pengadaan|proyek|audit|bpk|suap|gratifikasi|penyelewengan|duit negara|apbn|kerugian negara|dana hibah)\b/i;

export const evaluateDailySignal = (items: MediaItem[]): DailySignalStatus => {
  const total = items.length;
  const beritaItems = items.filter((i) => i.channel === 'berita');
  const medsosItems = items.filter((i) => i.channel === 'medsos');

  if (total === 0) {
    return {
      level: 'Belum Ada Data',
      total: 0,
      beritaTotal: 0,
      medsosTotal: 0,
      positiveNeutralCount: 0,
      negativeCount: 0,
      positiveNeutralPct: 0,
      negativePct: 0,
      sentimentLevel: 'Belum Ada Data',
      rapidMinerTriggeredCount: 0,
      rapidMinerRules: [],
      ruleDescription:
        'Belum ada data berita atau media sosial pada hari yang dipilih.',
    };
  }

  // Evaluate 6 RapidMiner Crisis Decision Rules and preserve matched items
  const saraItems = beritaItems.filter(isBrinSaraAccusationItem);
  const saraCount = saraItems.length;

  const accusationItems = beritaItems.filter((b) =>
    RM_ACCUSATION_REGEX.test(b.title)
  );
  const accusationCount = accusationItems.length;

  const leadershipMedsosItems = medsosItems.filter(
    (m) =>
      RM_LEADERSHIP_SUBJECT_REGEX.test(m.title) &&
      RM_LEADERSHIP_DOUBT_REGEX.test(m.title)
  );
  const leadershipMedsosCount = leadershipMedsosItems.length;
  const leadershipMedsosPct =
    medsosItems.length > 0
      ? (leadershipMedsosCount / medsosItems.length) * 100
      : 0;

  const civitasMedsosItems = medsosItems.filter(
    (m) =>
      RM_CIVITAS_SUBJECT_REGEX.test(m.title) &&
      RM_CIVITAS_PERSONAL_REGEX.test(m.title)
  );
  const civitasMedsosCount = civitasMedsosItems.length;
  const civitasMedsosPct =
    medsosItems.length > 0
      ? (civitasMedsosCount / medsosItems.length) * 100
      : 0;

  const negativePolicyBeritaItems = beritaItems.filter(
    (b) =>
      b.tone === 'Negatif' &&
      (RM_POLICY_REGEX.test(b.title) || b.topic === 'Citra Lembaga dan Kepemimpinan')
  );
  const negativePolicyBeritaCount = negativePolicyBeritaItems.length;

  const budgetAbuseMedsosItems = medsosItems.filter((m) =>
    RM_BUDGET_ABUSE_REGEX.test(m.title)
  );
  const budgetAbuseMedsosCount = budgetAbuseMedsosItems.length;
  const budgetAbuseMedsosPct =
    medsosItems.length > 0
      ? (budgetAbuseMedsosCount / medsosItems.length) * 100
      : 0;

  const rapidMinerRules: RapidMinerRuleResult[] = [
    {
      id: 'rm-sara',
      number: 1,
      title: 'Tudingan BRIN/sivitas BRIN terlibat kasus SARA',
      thresholdLabel: '>= 1 berita (100% potensi krisis)',
      observedLabel: `${saraCount} berita`,
      triggered: saraCount >= 1,
      severityLabel: 'Potensi Krisis (100%)',
      matchedItems: saraItems,
    },
    {
      id: 'rm-tudingan',
      number: 2,
      title: 'Tudingan pihak lain kepada BRIN',
      thresholdLabel: '> 80 berita',
      observedLabel: `${accusationCount} berita`,
      triggered: accusationCount > 80,
      severityLabel: 'Potensi Krisis',
      matchedItems: accusationItems,
    },
    {
      id: 'rm-pimpinan',
      number: 3,
      title: 'Kredibilitas pimpinan dipertanyakan di medsos',
      thresholdLabel: '>= 60% konten medsos',
      observedLabel:
        medsosItems.length > 0
          ? `${leadershipMedsosPct.toFixed(1).replace('.', ',')}% (${leadershipMedsosCount}/${medsosItems.length})`
          : '0 konten medsos',
      triggered: medsosItems.length > 0 && leadershipMedsosPct >= 60,
      severityLabel: 'Potensi Krisis',
      matchedItems: leadershipMedsosItems,
    },
    {
      id: 'rm-sivitas',
      number: 4,
      title: 'Kasus personal sivitas ramai di medsos',
      thresholdLabel: '>= 60% konten medsos',
      observedLabel:
        medsosItems.length > 0
          ? `${civitasMedsosPct.toFixed(1).replace('.', ',')}% (${civitasMedsosCount}/${medsosItems.length})`
          : '0 konten medsos',
      triggered: medsosItems.length > 0 && civitasMedsosPct >= 60,
      severityLabel: 'Potensi Krisis',
      matchedItems: civitasMedsosItems,
    },
    {
      id: 'rm-kebijakan',
      number: 5,
      title: 'Berita kebijakan lembaga bersentimen negatif',
      thresholdLabel: '> 5 berita negatif',
      observedLabel: `${negativePolicyBeritaCount} berita negatif`,
      triggered: negativePolicyBeritaCount > 5,
      severityLabel: 'Potensi Krisis',
      matchedItems: negativePolicyBeritaItems,
    },
    {
      id: 'rm-anggaran',
      number: 6,
      title: 'Dugaan penyalahgunaan anggaran ramai di medsos',
      thresholdLabel: '>= 60% konten medsos',
      observedLabel:
        medsosItems.length > 0
          ? `${budgetAbuseMedsosPct.toFixed(1).replace('.', ',')}% (${budgetAbuseMedsosCount}/${medsosItems.length})`
          : '0 konten medsos',
      triggered: medsosItems.length > 0 && budgetAbuseMedsosPct >= 60,
      severityLabel: 'Potensi Ramai / Krisis',
      matchedItems: budgetAbuseMedsosItems,
    },
  ];

  const triggeredRules = rapidMinerRules.filter((r) => r.triggered);

  // Evaluate sentiment percentage thresholds
  const positiveNeutralCount = items.filter(
    (i) => i.tone === 'Positif' || i.tone === 'Netral'
  ).length;
  const negativeCount = items.filter((i) => i.tone === 'Negatif').length;
  const positiveNeutralPct = (positiveNeutralCount / total) * 100;
  const negativePct = (negativeCount / total) * 100;

  let sentimentLevel: SignalLevel = 'Aman';
  if (negativePct > 50) {
    sentimentLevel = 'Peringatan';
  } else if (negativePct >= 20) {
    sentimentLevel = 'Waspada';
  }

  // Combine RapidMiner ML rules + Sentiment Percentage Parameter
  let finalLevel: SignalLevel = sentimentLevel;

  if (negativePct > 50 || triggeredRules.length > 0) {
    finalLevel = 'Peringatan';
  }

  let ruleDescription =
    'Sentimen netral & positif di atas 80% serta seluruh indikator krisis RapidMiner dalam batas aman.';

  if (finalLevel === 'Peringatan') {
    if (triggeredRules.length > 0) {
      ruleDescription = `Potensi krisis terdeteksi (${triggeredRules.length} indikator RapidMiner terpicu: ${triggeredRules
        .map((r) => r.title)
        .join('; ')}).`;
    } else {
      ruleDescription =
        'Sentimen negatif melebihi 50% pada hari ini. Diperlukan respons atau eskalasi komunikasi segera.';
    }
  } else if (finalLevel === 'Waspada') {
    if (triggeredRules.length > 0) {
      ruleDescription = `Status Waspada: ${triggeredRules
        .map((r) => `${r.title} (${r.observedLabel})`)
        .join('; ')}. Pantau intensitas berita dan percakapan medsos.`;
    } else {
      ruleDescription =
        'Sentimen negatif mencapai 20%–50% pada hari ini. Pantau perkembangan isu terkait secara berkala.';
    }
  }

  return {
    level: finalLevel,
    total,
    beritaTotal: beritaItems.length,
    medsosTotal: medsosItems.length,
    positiveNeutralCount,
    negativeCount,
    positiveNeutralPct,
    negativePct,
    sentimentLevel,
    rapidMinerTriggeredCount: triggeredRules.length,
    rapidMinerRules,
    ruleDescription,
  };
};

export const applyCrisisDismissal = (
  signal: DailySignalStatus,
  dismissal?: CrisisDismissalRecord
): DailySignalStatus => {
  if (!dismissal) return signal;
  if (signal.level !== 'Peringatan' && signal.level !== 'Waspada') {
    return signal;
  }
  return {
    ...signal,
    originalLevel: signal.level,
    level: 'Aman',
    isCrisisDismissed: true,
    dismissedAt: dismissal.dismissedAt,
    ruleDescription: `Status ${signal.level.toLowerCase()} telah diverifikasi manual sebagai Aman (tidak terjadi krisis) pada ${dismissal.dismissedAt}.`,
  };
};

const TRACKING_PARAM_PREFIXES = ['utm_', 'fbclid', 'gclid', 'igsh', 'igshid', 'mc_cid', 'mc_eid', 'ref_src', 'si'];

export const canonicalizeUrlForKey = (rawUrl: string): string => {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.replace(/\/+$/, '') || '';
    const keptParams: string[] = [];
    parsed.searchParams.forEach((value, key) => {
      const k = key.toLowerCase();
      if (
        TRACKING_PARAM_PREFIXES.some((p) => k === p || k.startsWith(p)) ||
        k === 'ref'
      ) {
        return;
      }
      keptParams.push(`${k}=${value}`);
    });
    keptParams.sort();
    const qs = keptParams.length > 0 ? `?${keptParams.join('&')}` : '';
    return `${host}${pathname}${qs}`;
  } catch {
    return trimmed
      .toLowerCase()
      .replace(/^https?:\/\/(?:www\.)?/, '')
      .replace(/#.*$/, '')
      .replace(/\/+$/, '');
  }
};

const normalizeTextForKey = (raw: string): string =>
  (raw || '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export const buildOverrideKeys = (params: {
  channel: ChannelType;
  source: string;
  title: string;
  primaryUrl: string;
  secondaryUrl: string;
}): { overrideKey: string; overrideKeys: string[] } => {
  const { channel, source, title, primaryUrl, secondaryUrl } = params;
  const legacyBasis = (primaryUrl || `${source}::${title.slice(0, 120)}`)
    .trim()
    .toLowerCase();
  const overrideKey = `${channel}::${legacyBasis}`;

  const keys = new Set<string>([overrideKey]);
  const canonPrimary = canonicalizeUrlForKey(primaryUrl);
  if (canonPrimary) {
    keys.add(`${channel}::url::${canonPrimary}`);
  }
  const canonSecondary = canonicalizeUrlForKey(secondaryUrl);
  if (canonSecondary) {
    keys.add(`${channel}::url::${canonSecondary}`);
  }
  const normSource = normalizeTextForKey(source);
  const normTitle = normalizeTextForKey(title);
  if (normTitle) {
    keys.add(`${channel}::src-title::${normSource}::${normTitle.slice(0, 140)}`);
    if (normTitle.length >= 24) {
      keys.add(`${channel}::title::${normTitle.slice(0, 160)}`);
    }
  }

  return {
    overrideKey,
    overrideKeys: Array.from(keys),
  };
};

export const parseRowsToMediaItems = (
  values: string[][],
  channel: ChannelType,
  mapping: ColumnMapping
): MediaItem[] => {
  if (!values || values.length < 2) return [];

  const headers = values[0].map((h) => String(h || '').trim());
  const indexOf = (colName: string): number => {
    if (!colName) return -1;
    return headers.findIndex(
      (h) => h.toLowerCase() === colName.toLowerCase()
    );
  };

  const idx = {
    crawledAt: indexOf(mapping.crawledAt),
    publishedAt: indexOf(mapping.publishedAt),
    title: indexOf(mapping.title),
    source: indexOf(mapping.source),
    author: indexOf(mapping.author),
    url: indexOf(mapping.url),
    fallbackUrl: indexOf(mapping.fallbackUrl),
  };

  const flagCols = (mapping.platformFlags || [])
    .map((name) => ({ name, idx: indexOf(name) }))
    .filter((c) => c.idx >= 0);

  const items: MediaItem[] = [];

  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) {
      continue;
    }

    const getCell = (colIdx: number): string =>
      colIdx >= 0 && colIdx < row.length ? String(row[colIdx] || '').trim() : '';

    const crawledRaw = getCell(idx.crawledAt);
    const crawledParsed = parseDateWithRelative(crawledRaw);

    const publishedRaw = getCell(idx.publishedAt);
    const publishedParsed = parseDateWithRelative(
      publishedRaw || crawledRaw,
      crawledParsed.dateObj || undefined
    );

    // Determine source / platform (check platform flag columns first if medsos)
    let source = getCell(idx.source);
    if (!source && flagCols.length > 0) {
      const activeFlag = flagCols.find((fc) => {
        const val = getCell(fc.idx).toLowerCase();
        return val === '1' || val === 'true' || val === 'yes' || val === 'ya' || val === 'x';
      });
      if (activeFlag) {
        source = activeFlag.name;
      }
    }
    if (!source) {
      source = channel === 'medsos' ? 'Media Sosial' : 'Media Berita';
    }

    const rawAuthor = getCell(idx.author);
    const author =
      !rawAuthor || rawAuthor.toLowerCase() === 'tidak terdeteksi'
        ? '-'
        : rawAuthor;

    const title = getCell(idx.title) || `Entri #${i}`;
    const primaryUrl = sanitizeHttpUrl(getCell(idx.url));
    const fallbackUrl = sanitizeHttpUrl(getCell(idx.fallbackUrl));
    const finalUrl = primaryUrl || fallbackUrl;
    const secondaryUrl =
      primaryUrl && fallbackUrl && primaryUrl !== fallbackUrl ? fallbackUrl : '';

    const relevance = detectBrinRelevance(title, author, finalUrl, source, channel);
    const { overrideKey, overrideKeys } = buildOverrideKeys({
      channel,
      source,
      title,
      primaryUrl: finalUrl,
      secondaryUrl,
    });

    items.push({
      id: `${channel}-${i}-${crawledParsed.iso}-${source}`,
      channel,
      crawledAtRaw: crawledRaw || '-',
      crawledDateISO: crawledParsed.iso,
      crawledDisplay: crawledParsed.display,
      publishedAtRaw: publishedRaw || '-',
      publishedDateISO: publishedParsed.iso,
      publishedDisplay: publishedParsed.display,
      source,
      author,
      title,
      url: finalUrl,
      secondaryUrl,
      isRelevantBrin: relevance.isRelevant,
      noiseReason: relevance.reason,
      topic: relevance.isRelevant ? classifyTopic(title) : 'Non-BRIN (Noise)',
      tone: relevance.isRelevant ? classifyLightweightTone(title) : 'Netral',
      isToneVerified: false,
      overrideKey,
      overrideKeys,
      rawRowIndex: i + 1,
    });
  }

  return items.sort(
    (a, b) =>
      b.crawledDateISO.localeCompare(a.crawledDateISO) ||
      b.publishedDateISO.localeCompare(a.publishedDateISO) ||
      b.rawRowIndex - a.rawRowIndex
  );
};

const STOPWORDS_ID = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada', 'dalam', 'adalah',
  'ini', 'itu', 'sebagai', 'oleh', 'atau', 'akan', 'telah', 'juga', 'secara',
  'atas', 'tentang', 'menjadi', 'dapat', 'bisa', 'saat', 'para', 'lebih', 'tidak',
  'belum', 'sudah', 'ada', 'bagi', 'terhadap', 'melalui', 'antara', 'sehingga',
  'hingga', 'serta', 'karena', 'agar', 'bahwa', 'bersama', 'sejumlah', 'menyebut',
  'menggelar', 'menghadiri', 'menerima', 'melaksanakan', 'setidaknya', 'memiliki',
  'brin', 'badan', 'riset', 'inovasi', 'nasional', 'indonesia', 'tidak', 'terdeteksi',
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'are', 'was', 'has', 'have',
  'com', 'http', 'https', 'www', 'post', 'video', 'photo', 'status', 'open', 'app',
]);

export const isInternalBrinSource = (item: MediaItem): boolean => {
  const source = (item.source || '').trim();
  const author = (item.author || '').trim();
  const url = (item.url || '').trim();
  const secondaryUrl = (item.secondaryUrl || '').trim();

  if (item.channel === 'berita') {
    if (
      /\bbrin\b/i.test(source) ||
      /brin\.go\.id/i.test(source) ||
      /badan riset dan inovasi nasional/i.test(source)
    ) {
      return true;
    }
    if (/brin\.go\.id/i.test(url) || /brin\.go\.id/i.test(secondaryUrl)) {
      return true;
    }
    if (/\bbrin\b/i.test(author) || /badan riset dan inovasi nasional/i.test(author)) {
      return true;
    }
    return false;
  }

  // Media Sosial: kecualikan akun medsos yang mengandung nama "brin" atau URL akun/web BRIN
  if (/brin/i.test(author)) {
    return true;
  }
  if (/brin/i.test(source)) {
    return true;
  }
  if (
    /brin\.go\.id/i.test(url) ||
    /^https?:\/\/(?:www\.)?[^/]+\/(?:@)?[^/?#]*brin[^/?#]*/i.test(url)
  ) {
    return true;
  }

  return false;
};

const cleanHeadlineSnippet = (raw: string, maxLen = 105): string => {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  // Remove trailing " - Nama Media" or " | Nama Media" when headline remains descriptive
  const withoutOutlet = collapsed.replace(/\s[-–|]\s[^-–|]{2,40}$/, '').trim();
  const base = withoutOutlet.length >= 24 ? withoutOutlet : collapsed;
  if (base.length <= maxLen) return base;
  return `${base.slice(0, maxLen - 1).trimEnd()}…`;
};

const EXPLICIT_BRIN_HEADLINE_REGEX =
  /(\bbrin\b|badan riset dan inovasi nasional|kepala brin|periset brin|peneliti brin|sivitas brin|civitas brin|asn brin|kawan\s*brin|\bbatan\b|\blapan\b|\blipi\b|\bbppt\b|\bpuspiptek\b)/i;

const IPTEK_RESEARCH_HEADLINE_REGEX =
  /\b(riset|penelitian|peneliti|periset|inovasi|inovatif|iptek|teknologi|sains|ilmiah|rekayasa|laboratorium|paten|temuan|invensi|prototipe|purwarupa|nuklir|ketenaganukliran|reaktor|radiasi|radionuklida|antariksa|satelit|roket|penerbangan|genomik|bioteknologi|hayati|vaksin|arkeologi|fosil|geologi|geopark|kebumian|iklim|karbon|maritim|oseanografi|kapal riset|energi terbarukan|ebt|surya|baterai|kecerdasan buatan|semikonduktor)\b/i;

const POLICY_SDM_HEADLINE_REGEX =
  /\b(kebijakan|regulasi|tata kelola|strategi nasional|undang-undang|ruu|anggaran|hibah|pendanaan|kolaborasi|kerja sama|kerjasama|sdm|sumber daya manusia|talenta|manajemen talenta|sivitas|civitas|asn|beasiswa|doktor|profesor|guru besar|kaderisasi|kepala|deputi|kementerian|dpr|pemerintah)\b/i;

export const hasExplicitBrinOrIptekHeadline = (item: MediaItem): boolean => {
  const title = (item.title || '').trim();
  return (
    EXPLICIT_BRIN_HEADLINE_REGEX.test(title) ||
    IPTEK_RESEARCH_HEADLINE_REGEX.test(title) ||
    POLICY_SDM_HEADLINE_REGEX.test(title)
  );
};

export const scoreEditorialRelevance = (item: MediaItem): number => {
  const title = (item.title || '').trim();
  const isExternal = !isInternalBrinSource(item);
  const hasExplicitBrin = EXPLICIT_BRIN_HEADLINE_REGEX.test(title);

  const iptekMatches = new Set(
    (title.match(new RegExp(IPTEK_RESEARCH_HEADLINE_REGEX.source, 'gi')) || []).map((w) =>
      w.toLowerCase()
    )
  );
  const policyMatches = new Set(
    (title.match(new RegExp(POLICY_SDM_HEADLINE_REGEX.source, 'gi')) || []).map((w) =>
      w.toLowerCase()
    )
  );

  let score = 0;
  // External media / non-BRIN accounts must rank strictly ahead of internal BRIN outlets
  if (isExternal) score += 200;
  // Explicit institutional mention of BRIN in headline
  if (hasExplicitBrin) score += 120;
  // Research, innovation, & science/tech relevance
  if (iptekMatches.size > 0) {
    score += 50 + Math.min(30, iptekMatches.size * 10);
  }
  // Policy, governance, & SDM iptek relevance
  if (policyMatches.size > 0) {
    score += 35 + Math.min(20, policyMatches.size * 10);
  }

  // Demote headlines that do not explicitly relate to BRIN, riset, inovasi, kebijakan, SDM, or iptek
  if (!hasExplicitBrin && iptekMatches.size === 0 && policyMatches.size === 0) {
    score -= 140;
  }

  // Slightly prefer news articles over social snippets when mixed across channels
  if (item.channel === 'berita' && isExternal) {
    score += 15;
  }

  // Demote very short captions or raw-URL-only titles
  const cleanLen = cleanHeadlineSnippet(title, 180).length;
  if (cleanLen < 22 || /^https?:\/\//i.test(title)) {
    score -= 80;
  }

  // Mild directional tone tie-breaker
  if (item.tone === 'Negatif') score += 12;
  else if (item.tone === 'Positif') score += 8;

  return score;
};

const sortByEditorialPriority = (
  list: MediaItem[],
  focusDateISO?: string
): MediaItem[] =>
  [...list].sort((a, b) => {
    const aSameDay =
      focusDateISO && a.publishedDateISO === focusDateISO ? 1 : 0;
    const bSameDay =
      focusDateISO && b.publishedDateISO === focusDateISO ? 1 : 0;
    return (
      bSameDay - aSameDay ||
      scoreEditorialRelevance(b) - scoreEditorialRelevance(a) ||
      b.publishedDateISO.localeCompare(a.publishedDateISO) ||
      b.crawledDateISO.localeCompare(a.crawledDateISO)
    );
  });

const pickDistinctHighlights = (
  list: MediaItem[],
  limit = 5,
  focusDateISO?: string
): MediaItem[] => {
  // Always rank external sources first, prioritizing items from the exact selected date
  // and explicit BRIN/riset/inovasi/kebijakan/SDM/iptek relevance
  const externalSorted = sortByEditorialPriority(
    list.filter((i) => !isInternalBrinSource(i)),
    focusDateISO
  );
  const internalFallback = sortByEditorialPriority(
    list.filter((i) => isInternalBrinSource(i)),
    focusDateISO
  );
  const ordered = [...externalSorted, ...internalFallback];

  const selected: MediaItem[] = [];
  const usedIds = new Set<string>();
  const seenTitles = new Set<string>();

  for (const item of ordered) {
    if (selected.length >= limit) break;
    const normTitle = cleanHeadlineSnippet(item.title, 180).toLowerCase();
    if (!seenTitles.has(normTitle)) {
      seenTitles.add(normTitle);
      selected.push(item);
      usedIds.add(item.id);
    }
  }

  if (selected.length < limit) {
    for (const item of ordered) {
      if (selected.length >= limit) break;
      if (!usedIds.has(item.id)) {
        selected.push(item);
        usedIds.add(item.id);
      }
    }
  }

  return selected;
};

const formatListId = (items: string[]): string => {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} serta ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, serta ${items[items.length - 1]}`;
};

const CLUSTER_ANGLE_SUBRULES: Record<
  string,
  Array<{ label: string; regex: RegExp }>
> = {
  'Kolaborasi Riset': [
    {
      label: 'penandatanganan kerja sama serta lisensi teknologi bersama industri dan perguruan tinggi',
      regex: /\b(lisensi|pt\s+pal|unair|mou|moa|pks|perjanjian|kerja\s*sama|kerjasama|tangkas|wtjj|gppi)\b/i,
    },
    {
      label: 'kolaborasi riset internasional dan konsorsium pendanaan riset strategis',
      regex: /\b(australia|koneksi|nasc|lelang\s+hijau|pendanaan|hibah|riim|dana\s+riset|unpatti|ub)\b/i,
    },
    {
      label: 'penguatan ekosistem riset daerah bersama BRIDA',
      regex: /\b(brida|bapperida|bappeda|pemkab|pemkot|pemprov)\b/i,
    },
  ],
  'Program Riset': [
    {
      label: 'fasilitasi riset dan skema pendampingan teknologi untuk UMKM, industri, serta masyarakat',
      regex: /\b(fasilitasi|umkm|bakti\s+teknologi|arsinum|industri|investor|goes\s+to\s+industry|dialog\s+inovasi)\b/i,
    },
    {
      label: 'program beasiswa, riset talenta muda, dan open call bagi mahasiswa maupun dosen',
      regex: /\b(beasiswa|dbr|degree\s+by\s+research|mahasiswa|dosen|open\s+call|manajemen\s+talenta|research\s+assistant)\b/i,
    },
  ],
  'Informasi Publik': [
    {
      label: 'penyelenggaraan pameran teknologi dan temu publik',
      regex: /\b(iise|expo|pameran|pamerkan|dipamerkan|inari|gratis|ajak\s+masyarakat)\b/i,
    },
    {
      label: 'informasi layanan publik, magang, rekrutmen ASN, dan keterbukaan akses lembaga',
      regex: /\b(magang|pkl|cpns|casn|pppk|rekrutmen|layanan\s+publik|ppid|kunjungan|e-voting)\b/i,
    },
  ],
  'Edukasi Publik': [
    {
      label: 'eksplorasi fenomena alam, kelautan, antariksa, dan mitigasi kebencanaan bagi masyarakat',
      regex: /\b(arus\s+laut|antartika|bulan|banjir|bangkalan|sumur|gas|bahaya|gempa|tsunami|mitigasi|radiasi)\b/i,
    },
    {
      label: 'riset terapan kesehatan, pangan, energi, dan teknologi BRIN',
      regex: /\b(anggur\s+laut|diabetes|vape|sawit|pltn|nuklir|karbon|ranting\s+teh|teknologi|bioekonomi)\b/i,
    },
    {
      label: 'edukasi sains, pengukuhan guru besar/profesor riset, serta profil periset',
      regex: /\b(pengukuhan|guru\s+besar|profesor|orasi\s+ilmiah|edukasi|buku|kota|sekolah\s+rakyat|nurtanio)\b/i,
    },
  ],
  'Citra Lembaga dan Kepemimpinan': [
    {
      label: 'arahan strategis Kepala BRIN mengenai transformasi digital, teknologi masa depan, dan riset berdampak',
      regex: /\b(kepala\s+brin|arie?f\s+satria|transformasi\s+digital|empat\s+pilar|kuadran\s+tiga|sekolah\s+rakyat|petasol)\b/i,
    },
    {
      label: 'dukungan Presiden, kementerian, serta pengakuan eksternal atas peran lembaga',
      regex: /\b(presiden|prabowo|wantimpres|mendikdasmen|menteri|penghargaan|apresiasi|prestasi)\b/i,
    },
    {
      label: 'sorotan kebijakan, anggaran, dan tata kelola kelembagaan',
      regex: /\b(kritik|tuding|kecam|polemik|anggaran|bea\s+masuk|pajak|tata\s+kelola|oknum|evaluasi)\b/i,
    },
  ],
  'Inovasi dan Penemuan': [
    {
      label: 'peluncuran inovasi teknologi dan material terapan baru karya periset BRIN',
      regex: /\b(inovasi|kembangkan|ciptakan|purwarupa|prototipe|paten|mesin\s+sangrai|material\s+beton|kukis\s+cokuker|spark\s+plasma|model\s+3d|asisten\s+guru|feromon)\b/i,
    },
    {
      label: 'penemuan spesies baru keanekaragaman hayati Indonesia',
      regex: /\b(\d+\s+)?(spesies(?:\s+[a-zA-Z0-9-]+){0,4}\s+baru|temu(?:an|kan)\s+spesies|penemuan\s+spesies|new\s+species|takson\s+baru)\b/i,
    },
  ],
};

const detectDominantAngles = (
  list: MediaItem[],
  rules: Array<{ label: string; regex: RegExp }>,
  maxAngles = 3
): string[] => {
  const scored = rules
    .map((rule) => {
      let hits = 0;
      for (const item of list) {
        if (rule.regex.test(item.title)) {
          hits += !isInternalBrinSource(item) && hasExplicitBrinOrIptekHeadline(item) ? 2 : 1;
        }
      }
      return { label: rule.label, hits };
    })
    .filter((entry) => entry.hits > 0)
    .sort((a, b) => b.hits - a.hits);

  return scored.slice(0, maxAngles).map((entry) => entry.label);
};

const buildClusterAlignedAngleSummary = (
  mainTopic: string,
  mainTopicItems: MediaItem[],
  maxAngles = 3
): string[] => {
  const explicitPool = mainTopicItems.filter((i) => hasExplicitBrinOrIptekHeadline(i));
  const pool = explicitPool.length > 0 ? explicitPool : mainTopicItems;
  const subRules = CLUSTER_ANGLE_SUBRULES[mainTopic] || CLUSTER_ANGLE_SUBRULES['Edukasi Publik'];
  const matched = detectDominantAngles(pool, subRules, maxAngles);
  if (matched.length > 0) return matched;
  return [`perkembangan isu utama dalam klaster ${mainTopic}`];
};

const hashDateSeed = (dateISO: string, salt = 0): number => {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < dateISO.length; i++) {
    h ^= dateISO.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
};

const FEAR_OR_NEGATIVE_CONNOTATION_REGEX =
  /\b(bahaya|berbahaya|racun|beracun|keracunan|toksik|musibah|bencana|peringatkan|memperingatkan|peringatan|ancaman|mengancam|terancam|waspada|kewaspadaan|darurat|krisis|gempa|tsunami|megathrust|erupsi|banjir|longsor|radiasi|radioaktif|tercemar|pencemaran|limbah|kebocoran|bocor|meledak|ledakan|korban|tewas|meninggal|wabah|virus|kontroversi|polemik|mematikan|ambruk|terancam\s+punah|kerusakan|kegagalan|konflik|gejolak|dampak\s+buruk)\b/i;

// Public POV controversy domains: kondisi sosial, kebutuhan publik, dan SARA
const PUBLIC_SOCIAL_RISK_REGEX =
  /\b(warga|masyarakat|publik|penduduk|sumur|air\s+minum|sungai|udara|lingkungan|permukiman|gempa|tsunami|megathrust|banjir|longsor|erupsi|karhutla|racun|beracun|toksik|radiasi|radioaktif|tercemar|pencemaran|limbah|kebocoran|wabah|keracunan|kelaparan|kemiskinan|pengangguran|phk|konflik\s+sosial|kerusuhan|perundungan|bullying|kekerasan|santri|pesantren|sekolah|anak|perempuan|korban|tewas)\b/i;

const PUBLIC_NEEDS_IMPACT_REGEX =
  /\b(pangan|beras|sembako|harga|mahal|langka|kelangkaan|bbm|listrik|energi|tarif|pajak|bea\s+masuk|subsidi|bpjs|obat|vaksin|layanan\s+publik|air\s+bersih|pupuk|petani|nelayan|umkm|gaji|tunjangan|upah|anggaran|apbn|korupsi|dana\s+publik|kesehatan\s+publik)\b/i;

const PUBLIC_SARA_RISK_REGEX =
  /\b(sara|agama|umat|ibadah|masjid|gereja|pesantren|ulama|kyai|ustaz|suku|etnis|ras|rasis|rasial|diskriminasi|intoleran|intoleransi|penistaan|sektarian|minoritas|mayoritas|radikalisme|ujaran\s+kebencian)\b/i;

type PublicPovDomain = 'isu SARA' | 'kebutuhan publik' | 'kondisi sosial masyarakat';

const inferPublicPovDomain = (text: string): PublicPovDomain | null => {
  if (PUBLIC_SARA_RISK_REGEX.test(text)) return 'isu SARA';
  if (PUBLIC_NEEDS_IMPACT_REGEX.test(text)) return 'kebutuhan publik';
  if (PUBLIC_SOCIAL_RISK_REGEX.test(text)) return 'kondisi sosial masyarakat';
  return null;
};

interface HeadlineClusterRisk {
  headline: string;
  count: number;
  beritaCount: number;
  medsosCount: number;
  uniqueSources: number;
  negativeCount: number;
  isFearConnotation: boolean;
  publicPovDomain: PublicPovDomain | null;
  matchedTerms: string[];
}

interface DayRiskSignals {
  repeatedRiskHeadline: HeadlineClusterRisk | null;
  topRepeatedNegativeHeadline: HeadlineClusterRisk | null;
  topNegativeItemTitle: string | null;
  partialRmHints: Array<{ title: string; count: number; sampleTitle: string }>;
}

const extractRiskTermsFromText = (text: string): string[] => {
  const terms = new Set<string>();
  const fearMatches =
    text.match(new RegExp(FEAR_OR_NEGATIVE_CONNOTATION_REGEX.source, 'gi')) || [];
  const attnMatches = text.match(new RegExp(ATTENTION_CUES.source, 'gi')) || [];
  for (const m of [...fearMatches, ...attnMatches]) {
    const clean = m.toLowerCase().trim();
    if (clean && !['peringatkan', 'memperingatkan'].includes(clean)) {
      terms.add(clean);
    }
  }
  return Array.from(terms).slice(0, 4);
};

const CLUSTER_BOILERPLATE_TOKENS = new Set([
  'brin',
  'peneliti',
  'periset',
  'pakar',
  'ahli',
  'kepala',
  'ingatkan',
  'mengingatkan',
  'peringatkan',
  'memperingatkan',
  'ungkap',
  'mengungkap',
  'jelaskan',
  'menjelaskan',
  'sebut',
  'menyebut',
  'duga',
  'menduga',
  'dugaan',
  'temukan',
  'menemukan',
  'kembangkan',
  'mengembangkan',
  'picu',
  'memicu',
  'terus',
  'menyala',
  'sekitar',
  'potensi',
  'penyebab',
  'keluarkan',
  'mengeluarkan',
  'semburkan',
  'menyemburkan',
  'baru',
  'indonesia',
  'nasional',
  'jakarta',
  'tahun',
  '2025',
  '2026',
  'kini',
  'saat',
  'kata',
  'buat',
  'bisa',
  'jadi',
  'akan',
  'masih',
  'telah',
  'sudah',
  'juga',
  'hanya',
  'lebih',
  'agar',
  'dalam',
  'oleh',
  'sebagai',
  'terkait',
  'soal',
  'atas',
  'hingga',
  'sampai',
  'antara',
  'atau',
  'serta',
  'tersebut',
]);

const clusterHeadlinesForRisk = (list: MediaItem[]): HeadlineClusterRisk[] => {
  interface InternalCluster {
    normKey: string;
    tokens: Set<string>;
    titleCounts: Map<string, number>;
    sources: Set<string>;
    count: number;
    beritaCount: number;
    medsosCount: number;
    negativeCount: number;
  }

  const clusters: InternalCluster[] = [];
  const exactMap = new Map<string, InternalCluster>();

  for (const item of list) {
    const cleaned = cleanHeadlineSnippet(item.title || '', 210);
    if (!cleaned || cleaned.length < 16) continue;
    const normKey = cleaned
      .toLowerCase()
      .replace(/₂/g, '2')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!normKey) continue;

    const tokens = new Set(
      normKey
        .split(' ')
        .filter(
          (w) =>
            w.length >= 3 &&
            !STOPWORDS_ID.has(w) &&
            !CLUSTER_BOILERPLATE_TOKENS.has(w) &&
            !/^\d+$/.test(w)
        )
    );

    let target = exactMap.get(normKey);
    if (!target && tokens.size >= 3) {
      let bestMatch: { cluster: InternalCluster; score: number } | null = null;
      for (const existing of clusters) {
        if (existing.tokens.size < 3) continue;
        let overlap = 0;
        for (const t of tokens) {
          if (existing.tokens.has(t)) overlap++;
        }
        if (overlap < 3) continue;
        const union = existing.tokens.size + tokens.size - overlap;
        const jaccard = union > 0 ? overlap / union : 0;
        const minSize = Math.min(existing.tokens.size, tokens.size);
        const containment = minSize > 0 ? overlap / minSize : 0;
        if (
          (overlap >= 4 && jaccard >= 0.44) ||
          (overlap >= 3 && (jaccard >= 0.42 || containment >= 0.6))
        ) {
          const score = jaccard + containment * 0.5;
          if (!bestMatch || score > bestMatch.score) {
            bestMatch = { cluster: existing, score };
          }
        }
      }
      if (bestMatch) {
        target = bestMatch.cluster;
      }
    }

    if (!target) {
      target = {
        normKey,
        tokens,
        titleCounts: new Map<string, number>(),
        sources: new Set<string>(),
        count: 0,
        beritaCount: 0,
        medsosCount: 0,
        negativeCount: 0,
      };
      clusters.push(target);
      exactMap.set(normKey, target);
    }

    target.count += 1;
    if (item.channel === 'berita') target.beritaCount += 1;
    else target.medsosCount += 1;
    if (item.tone === 'Negatif') target.negativeCount += 1;
    target.sources.add(`${item.channel}:${item.source}`);
    target.titleCounts.set(cleaned, (target.titleCounts.get(cleaned) || 0) + 1);
  }

  return clusters
    .map((c) => {
      const sortedTitles = Array.from(c.titleCounts.entries()).sort(
        (a, b) => b[1] - a[1]
      );
      const fearTitles = sortedTitles.filter(
        ([t]) =>
          FEAR_OR_NEGATIVE_CONNOTATION_REGEX.test(t) ||
          ATTENTION_CUES.test(t)
      );
      const fearHeadlineCount = fearTitles.reduce((sum, [, n]) => sum + n, 0);
      const repTitle =
        (fearTitles.length > 0 ? fearTitles[0][0] : sortedTitles[0]?.[0]) ||
        c.normKey;
      const combinedText = `${repTitle} ${sortedTitles
        .slice(0, 5)
        .map(([t]) => t)
        .join(' ')}`;
      const isFearConnotation =
        c.count >= 5
          ? fearHeadlineCount >= 4 || fearHeadlineCount / c.count >= 0.4
          : fearHeadlineCount > 0;
      return {
        headline: repTitle,
        count: c.count,
        beritaCount: c.beritaCount,
        medsosCount: c.medsosCount,
        uniqueSources: c.sources.size,
        negativeCount: c.negativeCount,
        isFearConnotation,
        publicPovDomain: inferPublicPovDomain(combinedText),
        matchedTerms: extractRiskTermsFromText(combinedText),
      };
    })
    .sort((a, b) => b.count - a.count || b.uniqueSources - a.uniqueSources);
};

const detectDayRiskSignals = (
  items: MediaItem[],
  signal: DailySignalStatus
): DayRiskSignals => {
  const clusters = clusterHeadlinesForRisk(items);
  const totalItems = items.length;

  // Require substantial publication volume (not just "segelintir") AND alignment with Public POV (kondisi sosial, kebutuhan publik, SARA)
  const isSubstantialVolume = (c: HeadlineClusterRisk): boolean =>
    c.count >= 5 &&
    (c.count >= 7 || (totalItems > 0 && c.count / totalItems >= 0.1));

  const repeatedRiskHeadline =
    clusters.find(
      (c) =>
        isSubstantialVolume(c) &&
        (c.isFearConnotation || c.negativeCount > 0) &&
        c.publicPovDomain !== null
    ) || null;

  const topRepeatedNegativeHeadline =
    clusters.find((c) => c.negativeCount >= 3 && isSubstantialVolume(c)) || null;

  const negSorted = sortByEditorialPriority(items.filter((i) => i.tone === 'Negatif'));
  const topNegativeItemTitle =
    negSorted.length > 0 ? cleanHeadlineSnippet(negSorted[0].title, 180) : null;

  const partialRmHints = signal.isCrisisDismissed
    ? []
    : signal.rapidMinerRules
        .map((r) => {
          const validMatches = r.matchedItems.filter(
            (m) => !(m.isToneVerified && m.tone !== 'Negatif')
          );
          const negMatches = validMatches.filter((m) => m.tone === 'Negatif');
          if (r.triggered || validMatches.length === 0) return null;
          // Ignore isolated "segelintir" items; only flag meaningful multi-item accumulation
          if (r.id === 'rm-tudingan' && negMatches.length < 4 && validMatches.length < 15) {
            return null;
          }
          if (
            r.id !== 'rm-tudingan' &&
            negMatches.length < 3 &&
            (validMatches.length < 3 || (totalItems > 0 && validMatches.length / totalItems < 0.08))
          ) {
            return null;
          }
          const sample = negMatches[0] || validMatches[0];
          return {
            title: r.title,
            count: validMatches.length,
            sampleTitle: cleanHeadlineSnippet(sample.title, 160),
          };
        })
        .filter((x): x is { title: string; count: number; sampleTitle: string } => x !== null);

  return {
    repeatedRiskHeadline,
    topRepeatedNegativeHeadline,
    topNegativeItemTitle,
    partialRmHints,
  };
};

interface StoryClusterSummary {
  key: string;
  anchorLabel: string | null;
  repTitle: string;
  phrase: string;
  count: number;
  externalCount: number;
  uniqueSources: number;
  items: MediaItem[];
}

const STORY_EVENT_ANCHORS: Array<{
  key: string;
  regex: RegExp;
  label: (items: MediaItem[]) => string;
}> = [
  {
    key: 'brida-award-2026',
    regex: /\bbrida\s+award\b/i,
    label: (items) => {
      const regions: string[] = [];
      const regMatches = [
        { name: 'Pemprov Bali', re: /\bbali\b/i },
        { name: 'Pemkot Surakarta', re: /\b(solo|surakarta)\b/i },
        { name: 'Pemkab Sragen', re: /\bsragen\b/i },
        { name: 'Pemkab Pati', re: /\bpati\b/i },
        { name: 'Pemkab Kudus', re: /\bkudus\b/i },
        { name: 'Pemkab HSS', re: /\bhss\b/i },
        { name: 'Kota Tanjungbalai', re: /\btanjungbalai\b/i },
        { name: 'Minahasa Utara', re: /\bminahasa\s+utara\b/i },
      ];
      for (const rm of regMatches) {
        if (items.some((i) => rm.re.test(i.title)) && !regions.includes(rm.name)) {
          regions.push(rm.name);
        }
      }
      const regionNote =
        regions.length > 0 ? ` (antara lain ${regions.slice(0, 3).join(', ')})` : '';
      return `pemberian penghargaan BRIDA Award 2026 bagi pengembangan inovasi daerah${regionNote}`;
    },
  },
  {
    key: 'iise-2026',
    regex: /\biise\b|\bindonesia\s+innovation\s+summit/i,
    label: () =>
      'penyelenggaraan pameran inovasi dan temu industri Pameran IISE 2026 di ICE BSD',
  },
  {
    key: 'material-beton-wtjj',
    regex: /\b(material\s+beton|lumpur.*beton|waste\s+sludge)\b/i,
    label: () =>
      'pengembangan inovasi material beton berkelanjutan dari limbah pengolahan air bersama WTJJ',
  },
  {
    key: 'tangkas-x7',
    regex: /\b(tangkas.*x7|tangkas\s+gandeng|tangkas\s+motor\s+listrik)\b/i,
    label: () =>
      'peluncuran dan pengembangan motor listrik Tangkas X7 generasi ketiga bersama BRIN',
  },
  {
    key: 'sawit-hulu-iporice',
    regex: /\b(hulu\s+sawit|limbah\s+kelapa\s+sawit|iporice|inovasi\s+sawit)\b/i,
    label: () =>
      'penguatan riset hulu dan inovasi industri kelapa sawit untuk daya saing global',
  },
  {
    key: 'nurtanio-satelit',
    regex: /\b(nurtanio\s+award|peneliti\s+data\s+satelit|satelit\s+lampung)\b/i,
    label: () =>
      'penganugerahan Nurtanio Award dan apresiasi peneliti pengembang sistem pemantauan satelit',
  },
  {
    key: 'sumur-bor-bangkalan',
    regex: /\bbangkalan\b.*\b(sumur|gas|api|h2s|h₂s)\b|\b(sumur|gas)\b.*\bbangkalan\b/i,
    label: () =>
      'peringatan potensi bahaya gas beracun (H₂S dan CO₂) pada sumur bor di Bangkalan',
  },
  {
    key: 'ranting-teh-co2',
    regex: /\b(ranting\s+teh|karbon\s+aktif.*teh)\b/i,
    label: () =>
      'pengembangan karbon aktif berbahan limbah ranting teh sebagai penyerap emisi CO₂',
  },
  {
    key: 'mesin-sangrai-temanggung',
    regex: /\b(mesin\s+sangrai|petani.*temanggung)\b/i,
    label: () =>
      'pengembangan mesin sangrai kopi fluidisasi bersama petani kopi di Temanggung',
  },
  {
    key: 'spesies-kepiting-atambua',
    regex: /\b(spesies\s+baru.*kepiting|kepiting.*atambua)\b/i,
    label: () => 'penemuan spesies baru kepiting oleh peneliti BRIN di Atambua',
  },
  {
    key: 'fwis-dana-riset',
    regex: /\b(fwis|dana\s+riset.*100\s+juta|3\s+kali\s+gagal)\b/i,
    label: () => 'perolehan hibah dana riset FWIS Rp100 juta oleh peneliti BRIN',
  },
  {
    key: 'kolaborasi-unpatti',
    regex: /\bunpatti\b/i,
    label: () =>
      'penguatan kolaborasi riset potensi kemaritiman antara BRIN dan Universitas Pattimura',
  },
  {
    key: 'sekolah-rakyat-kuadran',
    regex: /\b(kuadran\s+tiga|sekolah\s+rakyat)\b/i,
    label: () =>
      'gagasan Kepala BRIN mengenai Sekolah Rakyat sebagai solusi ketimpangan pendidikan siswa kuadran tiga',
  },
  {
    key: 'pltn-nuklir',
    regex: /\b(pltn|listrik\s+nuklir)\b/i,
    label: () =>
      'sorotan percepatan pembangunan pembangkit listrik tenaga nuklir (PLTN) nasional',
  },
  {
    key: 'vape-remaja',
    regex: /\bvape\b/i,
    label: () => 'hasil riset BRIN terkait dampak toksik cairan vape dan prevalensi penggunaannya di kalangan pelajar',
  },
  {
    key: 'ekspedisi-antartika-nasc',
    regex: /\b(nasc|ukraina|antarctic)\b/i,
    label: () => 'kolaborasi riset Antartika bersama National Antarctic Scientific Center (NASC) Ukraina',
  },
  {
    key: 'arus-laut-antartika',
    regex: /\b(arus\s+laut.*antartika|arus\s+lintas.*antartika|kutub\s+selatan.*arus\s+laut)\b/i,
    label: () => 'riset keterhubungan arus laut Indonesia dengan dinamika iklim Antartika',
  },
  {
    key: 'pt-pal-propeller',
    regex: /\b(pt\s+pal|propeller\s+kapal)\b/i,
    label: () => 'kerja sama lisensi teknologi propeller kapal antara PT PAL dan BRIN',
  },
  {
    key: 'lelang-hijau-spesies',
    regex: /\b(lelang\s+hijau|26\s+spesies\s+baru|pendanaan\s+alternatif\s+riset\s+biodiversitas)\b/i,
    label: () => 'program Lelang Hijau untuk pendanaan riset biodiversitas dan 26 spesies baru Indonesia',
  },
  {
    key: 'koneksi-bioekonomi',
    regex: /\b(koneksi|bioekonomi|anggur\s+laut.*diabetes|11\s+(?:riset|proyek))\b/i,
    label: () => 'kolaborasi riset bioekonomi BRIN-Australia/KONEKSI termasuk pengembangan riset anggur laut untuk diabetes',
  },
  {
    key: 'fkh-unair-kesehatan',
    regex: /\b(fkh\s+unair|unair.*brin)\b/i,
    label: () => 'penandatanganan perjanjian kerja sama riset kesehatan antara FKH UNAIR dan BRIN',
  },
  {
    key: 'model-tumor-3d',
    regex: /\bmodel\s+(?:tumor\s+)?3d|model\s+3d\s+tumor\b/i,
    label: () => 'pengembangan model tumor 3D oleh peneliti BRIN untuk pengujian obat kanker',
  },
  {
    key: 'arahan-arif-satria-solusi',
    regex: /\barif\s+satria\b.*\b(?:hasil\s+(?:riset|penelitian)|solusi\s+nyata)\b/i,
    label: () => 'arahan Kepala BRIN Arif Satria agar hasil riset dikembangkan menjadi solusi nyata bagi publik',
  },
];

const ACRONYM_TOKENS = new Set([
  'BRIN',
  'IISE',
  'BRIDA',
  'WTJJ',
  'PLN',
  'EPI',
  'AI',
  'PLTN',
  'FWIS',
  'UNAND',
  'UGM',
  'UI',
  'ITB',
  'UB',
  'PMI',
  'SIDONI',
  'NASC',
  'OTDA',
  'IKOD',
  'BPS',
  'RI',
  'TNI',
  'AU',
  'UMKM',
  'HSS',
  'SPS',
  'BBM',
  'SDM',
  'ICE',
  'BSD',
  'GPPI',
  'IPORICE',
  'NUS',
  'CNCS',
  'PPID',
  'CPNS',
  'PPPK',
  'PKL',
  'FGD',
  'PKS',
  'MOU',
  'MOA',
  'CO2',
  'H2S',
  '3D',
  'X7',
  'PRMB',
]);

const humanizeHeadlineToTopicPhrase = (headline: string): string => {
  let text = cleanHeadlineSnippet(headline, 240)
    .replace(/\s*[-–|]\s*(?:Halaman\s+\d+|Kompas\.com|detikcom|ANTARA.*|Kabarindo\.com|Green)$/i, '')
    .replace(/^[^-]{8,85}(?:\.\.\.|…)\s*-\s+/i, '')
    .replace(/^(?:Gratis!|Wajib Hadiri!?|Catat Tanggalnya!?|Halo #KawanBRIN[^-]*-\s*|ASIK\s*-\s*)/i, '')
    .replace(/\s*Gedung BJ Habibie.*$/i, '')
    .replace(/\s*\S*(?:\.\.\.|…)\s*$/, '')
    .trim();

  // Strip repeated social post author prefixes like "Author - Body..."
  const dashSplit = text.split(/\s+-\s+/);
  if (dashSplit.length >= 2 && dashSplit[0].length <= 45) {
    text = dashSplit.slice(1).join(' - ').trim();
  }
  text = text
    .replace(/^["“]?(?:Jakarta|Tangerang|Surabaya|Semarang|Bandung),\s+/i, '')
    .replace(/^(?:Dalam\s+sambutannya|Sementara\s+itu|Pada\s+kesempatan\s+tersebut),\s+/i, '')
    .replace(/^Badan Riset dan Inovasi Nasional \(BRIN\)\s+(?:membuka\s+)?/i, '')
    .replace(/[,:;–-]+$/g, '')
    .trim();

  // Strip trailing incomplete connector/filler words caused by social truncation
  while (
    /\s+(?:untuk|yang|dengan|melalui|dalam|serta|dan|di|ke|dari|atas|agar|bahwa|hasil|sebagai|pada|bagi|oleh|hingga|tentang|mengenai|perlu|harus|dapat|bisa|akan)$/i.test(
      text
    )
  ) {
    text = text
      .replace(
        /\s+(?:untuk|yang|dengan|melalui|dalam|serta|dan|di|ke|dari|atas|agar|bahwa|hasil|sebagai|pada|bagi|oleh|hingga|tentang|mengenai|perlu|harus|dapat|bisa|akan)$/i,
        ''
      )
      .replace(/[,:;–-]+$/g, '')
      .trim();
  }

  const words = text.split(/\s+/).filter(Boolean);
  const formatted = words
    .map((w, idx) => {
      const bare = w.replace(/[^a-zA-Z0-9₂]/g, '');
      if (!bare) return w;
      if (ACRONYM_TOKENS.has(bare.toUpperCase())) return w.replace(bare, bare.toUpperCase());
      if (idx === 0) {
        const lower = bare.toLowerCase();
        if (
          /^(peneliti|pakar|kepala|perkuat|kembangkan|dorong|luncurkan|raih|hadirkan|pamerkan|ajak|ungkap|soroti|waspadai|tegaskan|targetkan|kolaborasi|buka|ubah|gelar|tinjau|anugerahkan|pertemukan|terima|ikuti|bawa|siapkan|peluang|saatnya|ujian)/.test(
            lower
          )
        ) {
          return w.toLowerCase();
        }
      }
      return w;
    })
    .join(' ');

  if (formatted.length <= 105) return formatted;
  const cut = formatted.slice(0, 102);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 45 ? cut.slice(0, lastSpace) : cut).trim();
};

const clusterItemsForNarrative = (list: MediaItem[]): StoryClusterSummary[] => {
  interface InternalNarrativeCluster {
    key: string;
    anchorLabel: string | null;
    tokens: Set<string>;
    titleCounts: Map<string, number>;
    sources: Set<string>;
    items: MediaItem[];
    externalCount: number;
  }

  const clusters: InternalNarrativeCluster[] = [];
  const anchorMap = new Map<string, InternalNarrativeCluster>();

  for (const item of list) {
    const cleaned = cleanHeadlineSnippet(item.title || '', 200);
    if (!cleaned || cleaned.length < 10) continue;

    const anchor = STORY_EVENT_ANCHORS.find((a) => a.regex.test(cleaned));
    let target: InternalNarrativeCluster | undefined = anchor
      ? anchorMap.get(anchor.key)
      : undefined;

    const normKey = cleaned
      .toLowerCase()
      .replace(/₂/g, '2')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const tokens = new Set(
      normKey
        .split(' ')
        .filter(
          (w) =>
            w.length >= 3 &&
            !STOPWORDS_ID.has(w) &&
            !CLUSTER_BOILERPLATE_TOKENS.has(w) &&
            !/^\d+$/.test(w)
        )
    );

    if (!target && !anchor && tokens.size >= 3) {
      let best: { c: InternalNarrativeCluster; score: number } | null = null;
      for (const existing of clusters) {
        if (existing.anchorLabel || existing.tokens.size < 3) continue;
        let overlap = 0;
        for (const t of tokens) {
          if (existing.tokens.has(t)) overlap++;
        }
        if (overlap < 3) continue;
        const union = existing.tokens.size + tokens.size - overlap;
        const jaccard = union > 0 ? overlap / union : 0;
        const minSize = Math.min(existing.tokens.size, tokens.size);
        const containment = minSize > 0 ? overlap / minSize : 0;
        if (jaccard >= 0.42 || containment >= 0.6) {
          const score = jaccard + containment * 0.5;
          if (!best || score > best.score) best = { c: existing, score };
        }
      }
      if (best) target = best.c;
    }

    if (!target) {
      target = {
        key: anchor ? anchor.key : normKey,
        anchorLabel: anchor ? anchor.key : null,
        tokens,
        titleCounts: new Map<string, number>(),
        sources: new Set<string>(),
        items: [],
        externalCount: 0,
      };
      clusters.push(target);
      if (anchor) anchorMap.set(anchor.key, target);
    }

    target.items.push(item);
    if (!isInternalBrinSource(item)) target.externalCount += 1;
    target.sources.add(`${item.channel}:${item.source}`);
    target.titleCounts.set(cleaned, (target.titleCounts.get(cleaned) || 0) + 1);
  }

  return clusters
    .map((c) => {
      const sortedTitles = Array.from(c.titleCounts.entries()).sort((a, b) => b[1] - a[1]);
      // Prefer clean news/article headline over raw truncated social snippet if available
      const repTitle =
        sortedTitles.find(([t]) => !t.includes('Gedung BJ Habibie') && t.length >= 20)?.[0] ||
        sortedTitles[0]?.[0] ||
        c.key;
      const anchorDef = c.anchorLabel
        ? STORY_EVENT_ANCHORS.find((a) => a.key === c.anchorLabel)
        : undefined;
      const phrase = anchorDef
        ? anchorDef.label(c.items)
        : humanizeHeadlineToTopicPhrase(repTitle);
      return {
        key: c.key,
        anchorLabel: c.anchorLabel,
        repTitle,
        phrase,
        count: c.items.length,
        externalCount: c.externalCount,
        uniqueSources: c.sources.size,
        items: c.items,
      };
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.externalCount - a.externalCount ||
        b.uniqueSources - a.uniqueSources
    );
};

const buildToneNarrative = (
  list: MediaItem[],
  channel: ChannelType,
  tone: 'Positif' | 'Negatif',
  dateISO: string,
  repeatedRiskHeadline?: HeadlineClusterRisk | null
): string => {
  const filtered = list.filter((i) => i.tone === tone);
  const totalChannel = list.length;
  const seedBase = (channel === 'berita' ? 10 : 20) + (tone === 'Positif' ? 1 : 2);
  const unitLabel = channel === 'berita' ? 'berita' : 'konten';

  if (filtered.length === 0) {
    if (tone === 'Negatif' && repeatedRiskHeadline) {
      const targetNorm = cleanHeadlineSnippet(repeatedRiskHeadline.headline, 180).toLowerCase();
      const targetTokens = targetNorm
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOPWORDS_ID.has(w));
      const matchedRepItems = list.filter((i) => {
        const t = cleanHeadlineSnippet(i.title, 180).toLowerCase();
        if (t === targetNorm) return true;
        if (targetTokens.length === 0) return false;
        const overlap = targetTokens.filter((w) => t.includes(w)).length;
        return overlap >= Math.min(2, targetTokens.length);
      });
      const repClusters = clusterItemsForNarrative(
        matchedRepItems.length > 0 ? matchedRepItems : list
      );
      const explicitTopic =
        repClusters[0]?.phrase || humanizeHeadlineToTopicPhrase(repeatedRiskHeadline.headline);
      return `Tidak ditemukan ${
        channel === 'berita' ? 'pemberitaan media' : 'konten media sosial'
      } bernada negatif secara langsung terhadap BRIN pada tanggal ini. Namun perlu dicermati munculnya ${repeatedRiskHeadline.count} ${unitLabel} mengenai ${explicitTopic} karena memuat diksi risiko yang berpotensi memancing kekhawatiran warga.`;
    }
    const emptyVariants =
      tone === 'Positif'
        ? channel === 'berita'
          ? [
              'Belum terdeteksi pemberitaan media bernada positif pada tanggal ini; eksposur cenderung bersifat informatif-netral.',
              'Nihil pemberitaan media bernada positif sepanjang pantauan tanggal ini dengan arus liputan yang didominasi informasi netral.',
              'Belum ditemukan liputan media massa bernada positif pada tanggal ini; narasi pemberitaan bergerak pada spektrum netral.',
            ]
          : [
              'Belum terdeteksi konten media sosial bernada positif pada tanggal ini; eksposur cenderung bersifat informatif-netral.',
              'Nihil unggahan media sosial bernada positif pada tanggal ini dengan percakapan publik yang berlangsung netral.',
              'Belum ditemukan konten media sosial bernada positif sepanjang pantauan tanggal ini.',
            ]
        : channel === 'berita'
          ? [
              'Tidak terdeteksi pemberitaan media bernada negatif pada tanggal ini sehingga kondisi reputasi tetap terjaga.',
              'Nihil pemberitaan media massa bernada negatif pada tanggal ini; seluruh liputan bergerak pada spektrum netral hingga positif.',
              'Belum ditemukan berita bernada kritis atau negatif pada pantauan tanggal ini.',
            ]
          : [
              'Tidak terdeteksi konten media sosial bernada negatif pada tanggal ini sehingga dinamika percakapan publik tetap kondusif.',
              'Nihil unggahan media sosial bernada negatif sepanjang pantauan tanggal ini.',
              'Belum ditemukan konten media sosial bernada kritis pada tanggal ini.',
            ];
    return emptyVariants[hashDateSeed(dateISO, seedBase + 50) % emptyVariants.length];
  }

  const sharePct = totalChannel > 0 ? Math.round((filtered.length / totalChannel) * 100) : 0;
  const externalItems = filtered.filter((i) => !isInternalBrinSource(i));
  const externalCount = externalItems.length;
  const uniqueSources = new Set(filtered.map((i) => i.source)).size;
  const externalUniqueSources = new Set(externalItems.map((i) => i.source)).size;

  const topClusters = clusterItemsForNarrative(filtered).slice(0, 2);
  const explicitTopics = topClusters.map((c) =>
    c.count >= 2 ? `${c.phrase} (${c.count} ${unitLabel})` : c.phrase
  );

  const angleLeadVariants =
    tone === 'Positif'
      ? channel === 'berita'
        ? [
            'Narasi sentimen terutama menekankan',
            'Muatan pemberitaan positif paling banyak mengangkat',
            'Sorotan berita positif terutama berpusat pada',
          ]
        : [
            'Narasi konstruktif di media sosial terutama mengangkat',
            'Konten positif paling banyak menyoroti',
            'Percakapan positif terutama tertuju pada',
          ]
      : [
          'Sorotan negatif paling sering muncul pada isu',
          'Nada kritis terutama dipicu oleh pembahasan',
          'Konteks sentimen negatif paling menonjol menyentuh',
        ];
  const angleLead =
    angleLeadVariants[hashDateSeed(dateISO, seedBase + 60) % angleLeadVariants.length];
  const angleSentence =
    explicitTopics.length > 0 ? `${angleLead} ${formatListId(explicitTopics)}.` : '';

  if (tone === 'Positif') {
    const s1Variants =
      channel === 'berita'
        ? [
            externalCount > 0
              ? `Terhimpun ${sharePct}% berita positif di ${uniqueSources} media (${externalCount} unggahan media eksternal).`
              : `Terhimpun ${sharePct}% berita positif di ${uniqueSources} media.`,
            externalUniqueSources > 0
              ? `Tercatat ${sharePct}% berita positif di ${externalUniqueSources} media eksternal (${filtered.length} pemberitaan).`
              : `Tercatat ${sharePct}% berita positif di ${uniqueSources} media.`,
            `Sebanyak ${sharePct}% pemberitaan tampil positif tersebar di ${uniqueSources} media massa.`,
          ]
        : [
            externalCount > 0
              ? `Tercatat ${sharePct}% konten positif di ${uniqueSources} platform (${externalCount} unggahan akun eksternal BRIN).`
              : `Tercatat ${sharePct}% konten positif di ${uniqueSources} platform.`,
            externalCount > 0
              ? `Teridentifikasi ${filtered.length} konten positif (${sharePct}%) dengan ${externalCount} unggahan dari akun eksternal BRIN.`
              : `Teridentifikasi ${filtered.length} konten positif (${sharePct}%) di ${uniqueSources} platform.`,
          ];
    const s1 = s1Variants[hashDateSeed(dateISO, seedBase + 70) % s1Variants.length];
    return [s1, angleSentence].filter(Boolean).join(' ');
  }

  const negS1Variants =
    channel === 'berita'
      ? [
          `Terdeteksi ${filtered.length} berita bernada negatif (${sharePct}%) di ${uniqueSources} media.`,
          `Tercatat ${sharePct}% pemberitaan bernada kritis di ${uniqueSources} media massa.`,
        ]
      : [
          externalCount > 0
            ? `Terdeteksi ${filtered.length} konten medsos bernada negatif (${sharePct}%) dengan ${externalCount} unggahan akun eksternal.`
            : `Terdeteksi ${filtered.length} konten medsos bernada negatif (${sharePct}%) di ${uniqueSources} platform.`,
          `Tercatat ${sharePct}% percakapan bernada kritis di ${uniqueSources} platform.`,
        ];
  const s1 = negS1Variants[hashDateSeed(dateISO, seedBase + 80) % negS1Variants.length];

  const s3Variants =
    sharePct >= 15 || filtered.length >= 4
      ? [
          'Frekuensi isu ini perlu segera diimbangi klarifikasi terbuka agar persepsi publik tidak bergeser ke arah krisis.',
          'Intensitas sorotan kritis tersebut memerlukan penyiapan pesan korektif secara cepat di kanal resmi maupun media utama.',
        ]
      : [
          'Secara volume masih terisolasi dan belum membentuk eskalasi krisis lintas kanal.',
          'Jumlahnya masih terbatas sehingga cukup dipantau sambil memastikan data klarifikasi tersedia.',
        ];
  const s3 = s3Variants[hashDateSeed(dateISO, seedBase + 90) % s3Variants.length];
  return [s1, angleSentence, s3].filter(Boolean).join(' ');
};

const buildDailyRecommendations = (params: {
  dateISO: string;
  beritaList: MediaItem[];
  medsosList: MediaItem[];
  mainTopic: string;
  externalSharePct: number;
  toneCounts: { Positif: number; Netral: number; Negatif: number };
  tonePercentages: { Positif: number; Netral: number; Negatif: number };
  signal: DailySignalStatus;
  triggeredRmTitles: string[];
  riskSignals: DayRiskSignals;
  topMedia: Array<{ name: string; count: number }>;
  topSocialPlatforms: Array<{ name: string; count: number }>;
}): string[] => {
  const {
    dateISO,
    beritaList,
    medsosList,
    mainTopic,
    externalSharePct,
    toneCounts,
    signal,
    triggeredRmTitles,
    riskSignals,
    topMedia,
    topSocialPlatforms,
  } = params;

  const allItems = [...beritaList, ...medsosList];
  const negItems = allItems.filter((i) => i.tone === 'Negatif');
  const posBerita = beritaList.filter((i) => i.tone === 'Positif');
  const posMedsos = medsosList.filter((i) => i.tone === 'Positif');

  const negClusters = clusterItemsForNarrative(negItems);
  const posClusters = clusterItemsForNarrative([...posBerita, ...posMedsos]);
  const allClusters = clusterItemsForNarrative(allItems);

  const topNeg = negClusters[0];
  const topPos = posClusters[0];
  const secondPos = posClusters[1];
  const topOverall = allClusters[0];
  const secondOverall = allClusters[1];

  const activePlatforms = topSocialPlatforms.slice(0, 2).map((p) => p.name);
  const platformLabel =
    activePlatforms.length > 0 ? formatListId(activePlatforms) : 'kanal media sosial resmi BRIN';
  const topMediaName = topMedia[0]?.name || 'media massa utama';
  const secondMediaName = topMedia[1]?.name || 'jaringan media nasional';

  const collabStory = allClusters.find((c) =>
    c.items.some((i) => i.topic === 'Kolaborasi Riset')
  );
  const innovationStory = allClusters.find((c) =>
    c.items.some((i) => i.topic === 'Inovasi dan Penemuan')
  );
  const infoOrProgramStory = allClusters.find((c) =>
    c.items.some((i) => i.topic === 'Informasi Publik' || i.topic === 'Program Riset')
  );
  const eduStory = allClusters.find((c) =>
    c.items.some((i) => i.topic === 'Edukasi Publik')
  );

  const isSignificantNegativeVolume =
    toneCounts.Negatif >= 4 ||
    (allItems.length > 0 && (toneCounts.Negatif / allItems.length) * 100 >= 10);

  const paragraphs: string[] = [];
  const isoMatch = dateISO.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dayIndex = isoMatch
    ? Math.floor(
        Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])) / 86400000
      )
    : hashDateSeed(dateISO, 41);
  const styleMode = Math.abs(dayIndex) % 6;

  // Paragraph 1: Strategic Core Direction (Risk/Clarity OR Framing/Positioning tailored to today's actual dynamics)
  if (signal.level === 'Peringatan' || triggeredRmTitles.length > 0 || isSignificantNegativeVolume) {
    const issuePhrase = topNeg
      ? topNeg.phrase
      : riskSignals.topNegativeItemTitle
        ? humanizeHeadlineToTopicPhrase(riskSignals.topNegativeItemTitle)
        : topOverall?.phrase || 'isu prioritas hari ini';
    const isPublicInfoAmbiguity =
      topNeg?.items.some((i) =>
        /\b(informasi|magang|cpns|pppk|beasiswa|pajak|bea\s+masuk|tagihan|aturan|kebijakan|kuadran|syarat|jadwal|layanan|belum\s+adanya|pltn)\b/i.test(
          i.title
        )
      ) ?? false;

    if (isPublicInfoAmbiguity) {
      const clarityAngles = [
        `Prioritas komunikasi hari ini adalah menutup celah tafsir publik atas ${issuePhrase} (${toneCounts.Negatif} item bernada kritis). Tim komunikasi perlu segera meninjau ulang teks panduan layanan, alur persyaratan, serta dasar kebijakannya dalam format tanya-jawab resmi agar informasi tidak lagi memicu bias di ruang publik.`,
        `Tekanan kritik seputar ${issuePhrase} mengindikasikan adanya informasi publik yang belum terbaca utuh oleh audiens. Segera perbaiki redaksi pengumuman resmi dengan menyertakan kejelasan prosedur dan ruang konsultasi aktif supaya diskursus kembali terarah.`,
      ];
      paragraphs.push(clarityAngles[Math.abs(dayIndex) % clarityAngles.length]);
    } else {
      const crisisAngles = [
        `Menghadapi ${toneCounts.Negatif} sorotan kritis terkait ${issuePhrase}, juru bicara BRIN bersama unit teknis sebaiknya langsung menyiapkan narasi penyeimbang berbasis fakta lapangan dan menyalurkannya ke meja redaksi ${topMediaName} sebelum persepsi negatif meluas.`,
        `Arus sentimen kritis pada ${issuePhrase} perlu ditangani dengan komunikasi proaktif yang terbuka namun tenang; hadirkan data verifikasi dari pimpinan unit terkait sekaligus buka ruang konfirmasi langsung bagi wartawan yang mengangkat isu tersebut.`,
      ];
      paragraphs.push(crisisAngles[Math.abs(dayIndex) % crisisAngles.length]);
    }
  } else if (riskSignals.repeatedRiskHeadline) {
    const rep = riskSignals.repeatedRiskHeadline;
    const repAnchor = STORY_EVENT_ANCHORS.find((a) => a.regex.test(rep.headline));
    const repTopic = repAnchor
      ? repAnchor.label(allItems)
      : humanizeHeadlineToTopicPhrase(rep.headline);
    const shortDateRec = formatShortDateNoYear(dateISO);
    const hazardAngles = [
      `Tingginya pengulangan pemberitaan mengenai ${repTopic} (${rep.count} kali pada tanggal ${shortDateRec}) menuntut strategi pre-bunking yang menenangkan: gandeng pemerintah daerah setempat untuk merilis penjelasan ringkas mengenai zona aman dan langkah mitigasi warga agar temuan ilmiah tidak dibaca sebagai ancaman langsung.`,
      `Sebagai langkah antisipasi psikologi publik atas ${repTopic} yang muncul ${rep.count} kali pada tanggal ${shortDateRec}, siapkan paket kutipan penjelas peneliti dengan bahasa awam yang menekankan batas aman serta prosedur penanganan di lapangan daripada sekadar mengulang istilah bahaya.`,
    ];
    paragraphs.push(hazardAngles[Math.abs(dayIndex) % hazardAngles.length]);
  } else {
    // Normal / constructive days: rotate cleanly across 6 consecutive-day distinct consultant lenses
    const anchorA = (topPos || topOverall)?.phrase || `topik ${mainTopic}`;
    const anchorB = (secondPos || secondOverall || collabStory || eduStory)?.phrase;
    const bridgePhrase = anchorB ? ` maupun ${anchorB}` : '';

    const strategicOpeningPool = [
      `Sorotan media hari ini sangat kuat mengarah pada ${anchorA}. Dari kacamata konsultan komunikasi publik, momentum ini paling efektif dijaga bila narasi tidak berhenti pada laporan kegiatan semata, melainkan diterjemahkan ke dalam dampak ekonomi atau manfaat langsung yang dirasakan warga dan pelaku industri.`,
      `Dominasi klaster ${mainTopic} lewat isu ${anchorA}${bridgePhrase} memberi ruang strategis untuk memperkuat posisi BRIN sebagai motor solusi nasional. Arahkan pesan lanjutan pada pembuktian hasil di lapangan—siapa penerimanya, apa masalah yang terpecahkan, dan bagaimana kelanjutan penerapannya.`,
      `Peta pemberitaan menunjukkan publik dan redaksi sedang menaruh perhatian pada ${anchorA}. Untuk memperpanjang umur isu secara organik, hubungkan topik tersebut dengan kisah kolaborasi atau kesiapan infrastruktur riset sehingga audiens menangkap gambaran ekosistem inovasi BRIN secara utuh.`,
      `Secara keseluruhan iklim komunikasi bergerak kondusif dengan pijakan kuat pada ${anchorA}. Tantangan komunikasinya sekarang adalah mengubah liputan informatif yang mayoritas masih netral menjadi cerita berdampak yang dekat dengan kebutuhan keseharian masyarakat.`,
      `Melihat komposisi pemberitaan yang didominasi ${mainTopic} khususnya seputar ${anchorA}, strategi komunikasi sebaiknya bergeser dari sekadar publikasi seremonial menuju pengemasan data capaian dan profil kepakaran periset agar kredibilitas lembaga menguat secara alami.`,
      `Arus eksposur pada ${anchorA}${bridgePhrase} menunjukkan tingkat keterbukaan media eksternal yang tinggi. Manfaatkan fase tenang ini untuk membangun narasi jangka panjang yang konsisten mengenai kontribusi nyata riset BRIN terhadap kemandirian teknologi dan keberlanjutan lingkungan.`,
    ];
    paragraphs.push(strategicOpeningPool[styleMode]);
  }

  // Paragraph 2: Imaginative Cross-Channel / Creative Storytelling Execution (guaranteed distinct across consecutive days & different angle from P1)
  const primaryAnchorCluster = topPos || topOverall;
  const pickDistinct = (candidates: Array<StoryClusterSummary | undefined>) =>
    candidates.find((c) => c && c.key !== primaryAnchorCluster?.key) ||
    candidates.find(Boolean);

  const creativeSubject = pickDistinct([
    eduStory && styleMode % 2 === 1 ? eduStory : undefined,
    innovationStory,
    secondOverall,
    topPos,
    topOverall,
  ]);
  const creativeTopic = creativeSubject?.phrase || `capaian klaster ${mainTopic}`;

  const altCollabStory =
    allClusters.find(
      (c) =>
        c.key !== primaryAnchorCluster?.key &&
        c.items.some((i) => i.topic === 'Kolaborasi Riset')
    ) || collabStory;

  const secondarySubject = pickDistinct([
    altCollabStory && altCollabStory.key !== creativeSubject?.key ? altCollabStory : undefined,
    infoOrProgramStory && infoOrProgramStory.key !== creativeSubject?.key
      ? infoOrProgramStory
      : undefined,
    secondPos,
    secondOverall,
    creativeSubject,
  ]);
  const secondaryTopic = secondarySubject?.phrase || creativeTopic;

  const executionAngles = [
    `Di ranah digital, ubah pemberitaan mengenai ${creativeTopic} menjadi video pendek langsung dari laboratorium atau lokasi riset untuk ${platformLabel}. Perspektif di balik layar semacam ini memantik rasa ingin tahu publik jauh lebih kuat daripada unggahan kutipan rilis pers yang kaku.`,
    `Untuk mengimbangi dominasi media arus utama seperti ${topMediaName}, tim produksi dapat merancang konten seri "Mengapa Riset Ini Berdampak" di ${platformLabel} yang membedah ${creativeTopic} dalam format visual ringkas beserta tautan tindak lanjut yang mudah diakses audiens.`,
    `Dari sisi aktivasi pemangku kepentingan, dorong co-publishing bersama mitra yang terlibat dalam ${secondaryTopic}—baik melalui unggahan kolaborasi di ${platformLabel} maupun siaran bersama—sehingga jangkauan pesan menembus komunitas mitra di luar pengikut organik BRIN.`,
    `Kesenjangan antara ramainya liputan media berita dan rendahnya percakapan media sosial dapat dijembatani lewat sesi tanya-jawab singkat atau infografis interaktif mengenai ${creativeTopic} di ${platformLabel}, memberi ruang bagi periset menjelaskan sisi praktis temuannya dengan bahasa awam.`,
    `Pertimbangkan untuk menawarkan sudut liputan human-interest atau lembar latar berbasis data (backgrounder) kepada redaksi ${topMediaName} dan ${secondMediaName} terkait ${secondaryTopic}. Konteks lapangan yang kaya mendorong pemberitaan lanjutan lebih mendalam dan bernilai positif bagi reputasi lembaga.`,
    `Agar publik tidak hanya mengingat seremoninya, susun peta alur tindak lanjut dari ${secondaryTopic}—mulai dari kesiapan uji coba, skema kemitraan, hingga peluang pemanfaatan oleh pelaku usaha—lalu sematkan di ${platformLabel} sebagai rujukan utama pembaca.`,
    `Optimalkan momentum ${creativeTopic} dengan menyiapkan wawancara singkat bergaya dokumenter bersama peneliti utama dan mitra pengguna hasilnya; testimoni pengguna nyata sering kali lebih meyakinkan publik dibanding klaim keberhasilan sepihak dari lembaga.`,
    `Padukan pemberitaan ${secondaryTopic} dengan format cerita perbandingan "sebelum dan sesudah" di ${platformLabel} agar publik cepat menangkap nilai tambah konkret yang dihasilkan kolaborasi maupun program riset BRIN tersebut.`,
  ];
  const p2Idx = Math.abs(dayIndex * 5 + 2) % executionAngles.length;
  paragraphs.push(executionAngles[p2Idx]);

  // Paragraph 3: Varied 3rd Strategic / Operational Consultant Note
  const needsExternalPush = externalSharePct < 55;
  const hasMinorNegNote = negItems.length > 0 && !isSignificantNegativeVolume && signal.level === 'Aman';
  const hasPublicInfoTopic = Boolean(infoOrProgramStory);
  const addThirdParagraph =
    needsExternalPush ||
    hasMinorNegNote ||
    hasPublicInfoTopic ||
    Math.abs(dayIndex) % 4 !== 0;

  const p3CollabStory =
    allClusters.find(
      (c) =>
        c.key !== primaryAnchorCluster?.key &&
        c.key !== secondarySubject?.key &&
        c.items.some((i) => i.topic === 'Kolaborasi Riset')
    ) ||
    altCollabStory;

  if (addThirdParagraph) {
    if (needsExternalPush && topOverall) {
      paragraphs.push(
        `Karena porsi eksposur masih cukup bertumpu pada kanal internal (${externalSharePct}% eksternal), perlu langkah jemput bola ke desk iptek dan ekonomi media eksternal lewat pengiriman materi foto berkualitas tinggi serta kutipan ringkas narasumber mengenai ${topOverall.phrase}.`
      );
    } else if (hasMinorNegNote && topNeg) {
      paragraphs.push(
        `Sementara itu, adanya ${negItems.length} pemberitaan bernada kritis terkait ${topNeg.phrase} cukup ditangani melalui koordinasi senyap dengan unit humas teknis guna memastikan kejelasan data apabila sewaktu-waktu ditanyakan media, tanpa perlu memancing perhatian baru lewat klarifikasi berlebihan.`
      );
    } else {
      const thirdPool = [
        infoOrProgramStory
          ? `Khusus untuk agenda layanan maupun kegiatan terbuka seperti ${infoOrProgramStory.phrase}, audit berkala kejelasan syarat, jadwal, dan tautan pendaftaran publik di seluruh kanal resmi tetap krusial supaya tidak muncul kebingungan atau keluhan peserta di kemudian hari.`
          : `Audit berkala atas kejelasan informasi layanan publik dan program terbuka BRIN di seluruh kanal resmi tetap perlu dijaga agar akses masyarakat berlangsung mulus tanpa multi-tafsir.`,
        p3CollabStory
          ? `Untuk menjaga akuntabilitas narasi pada ${p3CollabStory.phrase}, dokumentasikan perkembangan pasca-kesepakatan secara berkala dalam bentuk pembaruan singkat agar publik melihat konsistensi realisasi kerja sama riset BRIN.`
          : `Untuk menjaga kepercayaan mitra, biasakan merilis pembaruan progres riset secara berkala agar publik melihat kesinambungan dampak setelah kegiatan peluncuran usai.`,
        `Sebagai langkah penguatan jangka menengah, selaraskan bank kutipan pimpinan dan peneliti lapangan agar pesan sains tetap presisi secara ilmiah sekaligus mudah dicerna oleh audiens non-akademik.`,
        `Lakukan juga pemantauan komentar audiens pada unggahan bertema ${creativeTopic} selama 48 jam ke depan guna menangkap pertanyaan berulang yang bisa segera dijawab lewat materi lanjutan atau FAQ singkat.`,
        `Menjelang siklus peliputan berikutnya, persiapkan ringkasan data capaian terbaru dari klaster ${mainTopic} dalam format siap kutip (media fact sheet) agar jurnalis memiliki rujukan angka yang seragam dan akurat.`,
      ];
      const p3Idx = Math.abs(dayIndex * 3 + 1) % thirdPool.length;
      paragraphs.push(thirdPool[p3Idx]);
    }
  }

  return paragraphs;
};

export const generateDailyBriefs = (
  items: MediaItem[],
  groupBy: 'crawled' | 'published' = 'crawled',
  includeNoise: boolean = false,
  crisisDismissals?: Record<string, CrisisDismissalRecord>,
  narrativeOverrides?: Record<string, DailyNarrativeOverrideRecord>
): DailyBrief[] => {
  const byDate = new Map<string, MediaItem[]>();

  for (const item of items) {
    const iso = groupBy === 'crawled' ? item.crawledDateISO : item.publishedDateISO;
    if (!iso || iso === '1970-01-01') continue;
    const arr = byDate.get(iso) || [];
    arr.push(item);
    byDate.set(iso, arr);
  }

  const briefs: DailyBrief[] = [];

  for (const [dateISO, dayItems] of byDate.entries()) {
    const relevantItems = includeNoise
      ? dayItems
      : dayItems.filter((i) => i.isRelevantBrin);
    const noiseCount = dayItems.filter((i) => !i.isRelevantBrin).length;

    const beritaList = relevantItems.filter((i) => i.channel === 'berita');
    const medsosList = relevantItems.filter((i) => i.channel === 'medsos');

    const platformCounts: Record<string, number> = {};
    for (const m of medsosList) {
      platformCounts[m.source] = (platformCounts[m.source] || 0) + 1;
    }

    const topSocialPlatforms = Object.entries(platformCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    const socialAccountMap = new Map<
      string,
      { name: string; platform: string; count: number }
    >();
    for (const m of medsosList) {
      const acct = (m.author || '').trim();
      if (!acct || acct === '-' || acct.toLowerCase() === 'tidak terdeteksi') {
        continue;
      }
      const key = `${m.source}::${acct.toLowerCase()}`;
      const existing = socialAccountMap.get(key) || {
        name: acct,
        platform: m.source,
        count: 0,
      };
      existing.count += 1;
      socialAccountMap.set(key, existing);
    }
    const topSocialAccounts = Array.from(socialAccountMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const mediaMap = new Map<string, number>();
    for (const b of beritaList) {
      mediaMap.set(b.source, (mediaMap.get(b.source) || 0) + 1);
    }
    const topMedia = Array.from(mediaMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const topicAccMap = new Map<
      string,
      {
        count: number;
        beritaCount: number;
        medsosCount: number;
        beritaMediaSet: Set<string>;
        allSourceSet: Set<string>;
      }
    >();
    for (const it of relevantItems) {
      const acc = topicAccMap.get(it.topic) || {
        count: 0,
        beritaCount: 0,
        medsosCount: 0,
        beritaMediaSet: new Set<string>(),
        allSourceSet: new Set<string>(),
      };
      acc.count += 1;
      if (it.channel === 'berita') {
        acc.beritaCount += 1;
        acc.beritaMediaSet.add(it.source);
      } else {
        acc.medsosCount += 1;
      }
      acc.allSourceSet.add(`${it.channel}:${it.source}`);
      topicAccMap.set(it.topic, acc);
    }

    const topTopics: DailyBriefTopic[] = Array.from(topicAccMap.entries())
      .map(([topic, acc]) => ({
        topic,
        scope: getTopicClusterScope(topic),
        count: acc.count,
        beritaCount: acc.beritaCount,
        medsosCount: acc.medsosCount,
        uniqueMediaCount: acc.allSourceSet.size,
        uniqueBeritaMediaCount: acc.beritaMediaSet.size,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const wordMap = new Map<string, number>();
    for (const it of relevantItems) {
      const words = it.title
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOPWORDS_ID.has(w) && !/^\d+$/.test(w));
      const uniqueInTitle = new Set(words);
      for (const w of uniqueInTitle) {
        wordMap.set(w, (wordMap.get(w) || 0) + 1);
      }
    }
    const topKeywords = Array.from(wordMap.entries())
      .map(([word, count]) => ({ word, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const toneCounts = {
      Positif: relevantItems.filter((i) => i.tone === 'Positif').length,
      Netral: relevantItems.filter((i) => i.tone === 'Netral').length,
      Negatif: relevantItems.filter((i) => i.tone === 'Negatif').length,
    };

    const totalRel = relevantItems.length;
    const tonePercentages = {
      Positif: totalRel > 0 ? (toneCounts.Positif / totalRel) * 100 : 0,
      Netral: totalRel > 0 ? (toneCounts.Netral / totalRel) * 100 : 0,
      Negatif: totalRel > 0 ? (toneCounts.Negatif / totalRel) * 100 : 0,
    };

    const rawSignal = evaluateDailySignal(relevantItems);
    const signal = applyCrisisDismissal(rawSignal, crisisDismissals?.[dateISO]);
    const activeTriggeredRm = signal.isCrisisDismissed
      ? []
      : signal.rapidMinerRules.filter((r) => r.triggered);

    const riskSignals = detectDayRiskSignals(relevantItems, signal);
    const beritaRiskSignals = detectDayRiskSignals(beritaList, signal);
    const medsosRiskSignals = detectDayRiskSignals(medsosList, signal);

    const dominantTopicObj = topTopics[0];
    const mainTopic = dominantTopicObj?.topic || 'Edukasi Publik';
    const mainTopicScope = getTopicClusterScope(mainTopic);
    const mainTopicWithScope = mainTopicScope
      ? `klaster ${mainTopic} (${mainTopicScope})`
      : `klaster ${mainTopic}`;
    const mainTopicItems = relevantItems.filter((i) => i.topic === mainTopic);
    const shortDate = formatShortDateNoYear(dateISO);

    const prominentMediaCount =
      dominantTopicObj?.uniqueBeritaMediaCount && dominantTopicObj.uniqueBeritaMediaCount > 0
        ? dominantTopicObj.uniqueBeritaMediaCount
        : dominantTopicObj?.uniqueMediaCount || 0;

    let prominentIssueDescription =
      'Belum ada item relevan yang cukup untuk menyusun sintesis isu paling menonjol pada tanggal ini.';

    if (mainTopicItems.length > 0) {
      const topicSharePct =
        totalRel > 0 ? Math.round((mainTopicItems.length / totalRel) * 100) : 0;
      const mainBeritaCount = dominantTopicObj?.beritaCount || 0;
      const mainMedsosCount = dominantTopicObj?.medsosCount || 0;

      const isBeritaDominant = mainBeritaCount > mainMedsosCount * 1.5;
      const isMedsosDominant = mainMedsosCount > mainBeritaCount * 1.5;

      const channelScopeLabel = isBeritaDominant
        ? 'pemberitaan media massa'
        : isMedsosDominant
          ? 'percakapan media sosial'
          : 'pemberitaan dan konten';

      const dominantAngles = buildClusterAlignedAngleSummary(
        mainTopic,
        mainTopicItems,
        3
      );

      const angleLeads = [
        'Pokok bahasan dalam klaster dominan mengangkat',
        'Substansi isu utama berfokus pada',
        'Diskursus yang berkembang menyoroti',
        'Sudut pandang pemberitaan menggarisbawahi',
      ];
      const selectedLead = angleLeads[hashDateSeed(dateISO, 2) % angleLeads.length];
      const angleSentence =
        dominantAngles.length > 0
          ? `${selectedLead} ${formatListId(dominantAngles)}.`
          : `Pembahasan berkembang pada spektrum klaster ${mainTopic}.`;

      const overallExternalCount = relevantItems.filter((i) => !isInternalBrinSource(i)).length;
      const overallExternalPct =
        totalRel > 0 ? Math.round((overallExternalCount / totalRel) * 100) : 0;

      const posCount = toneCounts.Positif;
      const netCount = toneCounts.Netral;
      const negCount = toneCounts.Negatif;
      const rmNames = activeTriggeredRm.map((r) => r.title).join(', ');

      const hasImmediateCrisisOrHighNeg =
        activeTriggeredRm.length > 0 ||
        signal.level !== 'Aman' ||
        negCount >= 4 ||
        tonePercentages.Negatif >= 10;
      const hasMinorNegOnly = !hasImmediateCrisisOrHighNeg && negCount > 0;

      // Paragraph 1: Exposure dominance + immediate candid landscape/tension assessment
      const p1CalmStatusVariants = [
        'Kondisi lanskap media tetap terkendali tanpa eskalasi negatif.',
        'Secara umum, kondisi lanskap pemberitaan masih terkendali tanpa eskalasi kritis.',
      ];
      const p1CalmStatus =
        p1CalmStatusVariants[hashDateSeed(dateISO, 13) % p1CalmStatusVariants.length];

      let paragraph1 = '';
      if (activeTriggeredRm.length > 0) {
        const crisisP1Variants = [
          `Pada tanggal ${shortDate}, ${channelScopeLabel} mengenai BRIN mengemuka pada ${mainTopicWithScope} dengan kontribusi ${topicSharePct}% dari keseluruhan eksposur hari tersebut. Kewaspadaan perlu diangkat sejak awal karena terdeteksi potensi krisis pada indikator ${rmNames}.`,
          `Dalam pantauan khusus tanggal ${shortDate}, eksposur BRIN paling banyak berada di ${mainTopicWithScope} sebesar ${topicSharePct}% dari total liputan dan percakapan hari ini. Perlu respons segera sejak awal mengingat indikator kewaspadaan krisis (${rmNames}) telah terpicu.`,
        ];
        paragraph1 = crisisP1Variants[hashDateSeed(dateISO, 1) % crisisP1Variants.length];
      } else if (hasImmediateCrisisOrHighNeg) {
        const negP1Variants = [
          `Pada tanggal ${shortDate}, ${channelScopeLabel} mengenai BRIN mengemuka pada ${mainTopicWithScope} dengan kontribusi ${topicSharePct}% dari keseluruhan eksposur hari tersebut. Perlu perhatian sejak awal karena terpantau ${negCount} item bernada negatif (status ${signal.level}) yang cukup signifikan dan berpotensi menekan persepsi publik.`,
          `Pada pemantauan khusus tanggal ${shortDate}, arus isu BRIN mengarah ke ${mainTopicWithScope} (${topicSharePct}% dari total eksposur hari ini), namun diwarnai tekanan ${negCount} temuan bernada negatif dengan status kewaspadaan ${signal.level}.`,
        ];
        paragraph1 = negP1Variants[hashDateSeed(dateISO, 1) % negP1Variants.length];
      } else {
        const calmP1Variants = [
          `Pada tanggal ${shortDate}, ${channelScopeLabel} mengenai BRIN mengemuka pada ${mainTopicWithScope} dengan kontribusi ${topicSharePct}% dari keseluruhan eksposur hari tersebut. ${p1CalmStatus}`,
          `Dinamika eksposur khusus tanggal ${shortDate} mengemuka pada ${mainTopicWithScope} sebesar ${topicSharePct}% dari total pemberitaan dan konten tentang BRIN pada hari tersebut. ${p1CalmStatus}`,
          `Dalam pantauan tanggal ${shortDate}, perhatian media dan publik paling banyak tertuju pada ${mainTopicWithScope} dengan kontribusi ${topicSharePct}% dari keseluruhan eksposur hari tersebut. ${p1CalmStatus}`,
        ];
        paragraph1 = calmP1Variants[hashDateSeed(dateISO, 1) % calmP1Variants.length];
      }

      // Paragraph 2: Volume-aware & Public-POV risk/repetition analysis (strictly selected date)
      let paragraph2 = '';
      const repRisk = riskSignals.repeatedRiskHeadline;

      if (activeTriggeredRm.length > 0) {
        const topTriggerItem = activeTriggeredRm[0]?.matchedItems?.[0]
          ? cleanHeadlineSnippet(activeTriggeredRm[0].matchedItems[0].title, 180)
          : riskSignals.topNegativeItemTitle;
        const repInfo = repRisk
          ? ` Khususnya tajuk "${repRisk.headline}" tercatat muncul sebanyak ${repRisk.count} kali pada tanggal ${shortDate}.`
          : topTriggerItem
            ? ` Pemicu utamanya antara lain bersumber dari konten bertajuk "${topTriggerItem}".`
            : '';
        paragraph2 = `Secara lugas perlu diantisipasi bahwa eskalasi pada indikator ${rmNames} berpotensi meluas menjadi krisis reputasi apabila tidak segera diimbangi klarifikasi berbasis data.${repInfo} ${angleSentence}`;
      } else if (repRisk) {
        const termsNote =
          repRisk.matchedTerms.length > 0
            ? ` (seperti: ${repRisk.matchedTerms.slice(0, 3).join(', ')})`
            : '';
        const povReason = repRisk.publicPovDomain || 'kondisi sosial masyarakat';
        const repeatedVariants = [
          `Akan tetapi, perlu diperhatikan bahwa tajuk "${repRisk.headline}" muncul sebanyak ${repRisk.count} kali pada pemberitaan tanggal ${shortDate}. Dilihat dari sudut pandang publik, berita/konten yang mengandung nada negatif${termsNote} dan bersinggungan langsung dengan ${povReason} dapat memancing kontroversi maupun rasa takut publik.`,
          `Meskipun demikian, patut dicermati bahwa tajuk "${repRisk.headline}" teramplifikasi sebanyak ${repRisk.count} kali pada tanggal ${shortDate}. Dari perspektif publik, pemberitaan bermuatan diksi negatif${termsNote} yang menyentuh ${povReason} berpotensi memicu kecemasan serta kontroversi di masyarakat.`,
          `Namun demikian, perlu kewaspadaan terhadap kemunculan tajuk "${repRisk.headline}" sebanyak ${repRisk.count} kali pada pantauan tanggal ${shortDate}. Dalam sudut pandang audiens, konten bernada negatif${termsNote} yang berkaitan dengan ${povReason} rentan menimbulkan kekhawatiran dan perdebatan publik.`,
        ];
        paragraph2 = repeatedVariants[hashDateSeed(dateISO, 2) % repeatedVariants.length];
      } else if (hasImmediateCrisisOrHighNeg) {
        const sampleNeg = riskSignals.topNegativeItemTitle
          ? ` antara lain melalui tajuk "${riskSignals.topNegativeItemTitle}"`
          : '';
        paragraph2 = `Akan tetapi, perlu diperhatikan sejak awal adanya ${negCount} item bernada negatif pada tanggal ${shortDate}${sampleNeg} yang berpotensi menekan persepsi publik. ${angleSentence}`;
      } else if (riskSignals.partialRmHints.length > 0) {
        const hint = riskSignals.partialRmHints[0];
        paragraph2 = `Meskipun kondisi masih aman, perlu pencermatan dini terhadap ${hint.count} item terkait "${hint.title}" pada tanggal ${shortDate} (misalnya tajuk "${hint.sampleTitle}") agar potensi kontroversi dapat diantisipasi lebih awal. ${angleSentence}`;
      } else if (hasMinorNegOnly) {
        paragraph2 = `${angleSentence} Meski terdapat ${negCount} item bernada negatif pada tanggal ini, jumlahnya masih terbatas sehingga belum membentuk arus isu yang berisiko.`;
      } else {
        const cleanCheckVariants = [
          `${angleSentence} Tidak ditemukan pengulangan tajuk bernada negatif dalam jumlah signifikan maupun isu yang berisiko.`,
          `${angleSentence} Sejauh ini belum ada akumulasi pemberitaan bermuatan emosi negatif dalam volume besar yang berisiko.`,
        ];
        paragraph2 = cleanCheckVariants[hashDateSeed(dateISO, 2) % cleanCheckVariants.length];
      }

      // Paragraph 3: Current sentiment tendency + external contribution (clean, without RapidMiner boilerplate)
      const tendencyPhrase =
        negCount > posCount && hasImmediateCrisisOrHighNeg
          ? 'tertekan oleh sentimen kritis'
          : posCount > negCount
            ? 'cenderung positif'
            : 'relatif netral-kondusif';

      const p3Variants = [
        `Sementara ini, sentimen pemberitaan ${tendencyPhrase} (${posCount} positif, ${netCount} netral, ${negCount} negatif) dengan ${overallExternalPct}% kontribusi sumber eksternal BRIN.`,
        `Saat ini, arus sentimen secara keseluruhan ${tendencyPhrase} (${posCount} positif, ${netCount} netral, ${negCount} negatif) dan ${overallExternalPct}% berasal dari media/akun eksternal BRIN.`,
      ];
      const paragraph3 = p3Variants[hashDateSeed(dateISO, 3) % p3Variants.length];

      prominentIssueDescription = `${paragraph1}\n${paragraph2}\n${paragraph3}`;
    }

    const topPlatformEntry = topSocialPlatforms[0];
    const externalTotalCount = relevantItems.filter((i) => !isInternalBrinSource(i)).length;
    const externalSharePct =
      relevantItems.length > 0
        ? Math.round((externalTotalCount / relevantItems.length) * 100)
        : 0;
    const overviewAngles = buildClusterAlignedAngleSummary(mainTopic, mainTopicItems, 2);

    const activeChannelVariants = topMedia[0] && topPlatformEntry
      ? [
          ` Media berita teraktif adalah ${topMedia[0].name} (${topMedia[0].count} berita) dan kanal media sosial teraktif adalah ${topPlatformEntry.name} (${topPlatformEntry.count} konten).`,
          ` Kanal berita terproduktif adalah ${topMedia[0].name} (${topMedia[0].count} berita), sementara platform medsos teraktif adalah ${topPlatformEntry.name} (${topPlatformEntry.count} konten).`,
          ` Sumber berita paling aktif tercatat ${topMedia[0].name} (${topMedia[0].count} berita) dengan kanal media sosial terkemuka ${topPlatformEntry.name} (${topPlatformEntry.count} konten).`,
        ]
      : topMedia[0]
        ? [
            ` Media berita teraktif adalah ${topMedia[0].name} (${topMedia[0].count} berita).`,
            ` Kanal berita paling aktif tercatat ${topMedia[0].name} (${topMedia[0].count} berita).`,
          ]
        : topPlatformEntry
          ? [
              ` Kanal media sosial teraktif adalah ${topPlatformEntry.name} (${topPlatformEntry.count} konten).`,
              ` Platform medsos paling aktif adalah ${topPlatformEntry.name} (${topPlatformEntry.count} konten).`,
            ]
          : [''];
    const activeChannelText =
      activeChannelVariants[hashDateSeed(dateISO, 6) % activeChannelVariants.length];

    const overviewAngleLeads = [
      'Substansi utama klaster ini menyoroti',
      'Pokok bahasan utama mengulas',
      'Materi liputan dominan menekankan',
      'Diskursus publik berfokus pada',
    ];
    const overviewAngleLead =
      overviewAngleLeads[hashDateSeed(dateISO, 7) % overviewAngleLeads.length];
    const angleOverviewText =
      overviewAngles.length > 0
        ? ` ${overviewAngleLead} ${formatListId(overviewAngles)}.`
        : '';

    const posNetRounded = Math.round(signal.positiveNeutralPct);

    // Surface negative / crisis / repeated-risk headlines candidly RIGHT AFTER the opening sentence,
    // while ignoring minor ("segelintir") negative items unless threshold or Public-POV impact is met
    let earlyRiskCallout = '';
    const isMeaningfulNegativeCount =
      toneCounts.Negatif >= 4 || tonePercentages.Negatif >= 10;

    if (activeTriggeredRm.length > 0) {
      const rmNames = activeTriggeredRm.map((r) => r.title).join(', ');
      earlyRiskCallout = ` Peringatan dini sejak awal: terdeteksi potensi krisis (${rmNames})${
        riskSignals.repeatedRiskHeadline
          ? `, dengan tajuk "${riskSignals.repeatedRiskHeadline.headline}" muncul ${riskSignals.repeatedRiskHeadline.count} kali`
          : riskSignals.topNegativeItemTitle
            ? `, antara lain dipicu oleh "${riskSignals.topNegativeItemTitle}"`
            : ''
      }.`;
    } else if (isMeaningfulNegativeCount || signal.level !== 'Aman') {
      earlyRiskCallout = ` Perlu perhatian sejak awal: tercatat ${toneCounts.Negatif} item bernada negatif (status ${signal.level})${
        riskSignals.topNegativeItemTitle
          ? `, terutama terkait "${riskSignals.topNegativeItemTitle}"`
          : ''
      }${
        riskSignals.repeatedRiskHeadline
          ? ` serta amplifikasi tajuk "${riskSignals.repeatedRiskHeadline.headline}" sebanyak ${riskSignals.repeatedRiskHeadline.count} kali`
          : ''
      }.`;
    } else if (riskSignals.repeatedRiskHeadline) {
      const rep = riskSignals.repeatedRiskHeadline;
      const povNote = rep.publicPovDomain || 'kondisi sosial dan kepentingan publik';
      earlyRiskCallout = ` Akan tetapi, perlu dicermati sejak awal kemunculan tajuk "${rep.headline}" sebanyak ${rep.count} kali karena memuat diksi bernada negatif terkait ${povNote} yang berpotensi memancing kontroversi publik.`;
    } else if (riskSignals.partialRmHints.length > 0) {
      const h = riskSignals.partialRmHints[0];
      earlyRiskCallout = ` Catatan kewaspadaan awal: ditemukan ${h.count} item pada indikator "${h.title}" yang perlu dipantau.`;
    }

    const attentionNoteVariants = signal.isCrisisDismissed
      ? [
          ` Status komunikasi dinyatakan Aman (terverifikasi manual) dengan ${posNetRounded}% sentimen positif-netral.`,
          ` Postur komunikasi terverifikasi Aman secara manual (${posNetRounded}% positif-netral).`,
        ]
      : isMeaningfulNegativeCount || signal.level !== 'Aman'
        ? ['']
        : [
            ` Sentimen keseluruhan berada pada status ${signal.level} (${posNetRounded}% positif-netral).`,
            ` Iklim sentimen tercatat ${signal.level} dengan proporsi ${posNetRounded}% positif-netral.`,
          ];
    const attentionNote =
      attentionNoteVariants[hashDateSeed(dateISO, 8) % attentionNoteVariants.length];

    const noiseNote =
      noiseCount > 0 && !includeNoise
        ? ` (${noiseCount} entri noise non-BRIN otomatis disaring.)`
        : '';

    const externalHighlightsBerita = pickDistinctHighlights(beritaList, 5, dateISO);
    const externalHighlightsMedsos = pickDistinctHighlights(medsosList, 5, dateISO);

    const overviewOpeningVariants = [
      `Fokus pantauan khusus tanggal ${shortDate} merangkum ${relevantItems.length} item relevan BRIN (${beritaList.length} berita, ${medsosList.length} konten medsos; ${externalSharePct}% sumber eksternal) yang berpusat pada ${mainTopicWithScope}.`,
      `Sorotan tanggal ${shortDate} mencatat ${relevantItems.length} eksposur relevan BRIN (${beritaList.length} berita, ${medsosList.length} konten medsos; ${externalSharePct}% media/akun eksternal) dengan dominasi ${mainTopicWithScope}.`,
      `Perhatian penting tanggal ${shortDate} mengidentifikasi ${relevantItems.length} eksposur BRIN (${beritaList.length} berita, ${medsosList.length} konten medsos; ${externalSharePct}% media/akun eksternal) pada ${mainTopicWithScope}.`,
      `Rekap pantauan tanggal ${shortDate} menghimpun ${relevantItems.length} konten relevan BRIN (${beritaList.length} berita, ${medsosList.length} konten medsos; ${externalSharePct}% sumber eksternal) yang mengerucut pada ${mainTopicWithScope}.`,
    ];
    const overviewLead =
      overviewOpeningVariants[hashDateSeed(dateISO, 5) % overviewOpeningVariants.length];

    const summarySentence = `${overviewLead}${earlyRiskCallout}${activeChannelText}${angleOverviewText}${attentionNote}${noiseNote}`;

    const recommendations = buildDailyRecommendations({
      dateISO,
      beritaList,
      medsosList,
      mainTopic,
      externalSharePct,
      toneCounts,
      tonePercentages,
      signal,
      triggeredRmTitles: activeTriggeredRm.map((r) => r.title),
      riskSignals,
      topMedia,
      topSocialPlatforms,
    });

    const positiveSummary = {
      berita: buildToneNarrative(beritaList, 'berita', 'Positif', dateISO),
      medsos: buildToneNarrative(medsosList, 'medsos', 'Positif', dateISO),
      beritaCount: beritaList.filter((i) => i.tone === 'Positif').length,
      medsosCount: medsosList.filter((i) => i.tone === 'Positif').length,
    };

    const negativeSummary = {
      berita: buildToneNarrative(
        beritaList,
        'berita',
        'Negatif',
        dateISO,
        beritaRiskSignals.repeatedRiskHeadline
      ),
      medsos: buildToneNarrative(
        medsosList,
        'medsos',
        'Negatif',
        dateISO,
        medsosRiskSignals.repeatedRiskHeadline
      ),
      beritaCount: beritaList.filter((i) => i.tone === 'Negatif').length,
      medsosCount: medsosList.filter((i) => i.tone === 'Negatif').length,
    };

    const narrativeOverride = narrativeOverrides?.[dateISO];
    const hasCustomNarrative = Boolean(
      narrativeOverride &&
        (narrativeOverride.summarySentence !== undefined ||
          narrativeOverride.prominentIssueDescription !== undefined ||
          narrativeOverride.positiveBerita !== undefined ||
          narrativeOverride.positiveMedsos !== undefined ||
          narrativeOverride.negativeBerita !== undefined ||
          narrativeOverride.negativeMedsos !== undefined ||
          narrativeOverride.recommendations !== undefined)
    );

    briefs.push({
      dateISO,
      dateDisplay: formatDisplayDate(dateISO),
      totalAll: dayItems.length,
      totalRelevant: relevantItems.length,
      totalNoise: noiseCount,
      beritaCount: beritaList.length,
      medsosCount: medsosList.length,
      platformCounts,
      topMedia,
      topSocialPlatforms,
      topSocialAccounts,
      prominentIssue: {
        topic: mainTopic,
        count: mainTopicItems.length,
        uniqueMediaCount: prominentMediaCount,
        description:
          narrativeOverride?.prominentIssueDescription !== undefined
            ? narrativeOverride.prominentIssueDescription
            : prominentIssueDescription,
      },
      topTopics,
      topKeywords,
      toneCounts,
      tonePercentages,
      positiveSummary: {
        ...positiveSummary,
        berita:
          narrativeOverride?.positiveBerita !== undefined
            ? narrativeOverride.positiveBerita
            : positiveSummary.berita,
        medsos:
          narrativeOverride?.positiveMedsos !== undefined
            ? narrativeOverride.positiveMedsos
            : positiveSummary.medsos,
      },
      negativeSummary: {
        ...negativeSummary,
        berita:
          narrativeOverride?.negativeBerita !== undefined
            ? narrativeOverride.negativeBerita
            : negativeSummary.berita,
        medsos:
          narrativeOverride?.negativeMedsos !== undefined
            ? narrativeOverride.negativeMedsos
            : negativeSummary.medsos,
      },
      signal,
      highlightsBerita: externalHighlightsBerita,
      highlightsMedsos: externalHighlightsMedsos,
      recommendations:
        narrativeOverride?.recommendations !== undefined
          ? narrativeOverride.recommendations
          : recommendations,
      summarySentence:
        narrativeOverride?.summarySentence !== undefined
          ? narrativeOverride.summarySentence
          : summarySentence,
      isNarrativeEdited: hasCustomNarrative,
      narrativeUpdatedAt: narrativeOverride?.updatedAt || undefined,
    });
  }

  return briefs.sort((a, b) => b.dateISO.localeCompare(a.dateISO));
};

export const formatFullNumber = (num: number): string => {
  return new Intl.NumberFormat('id-ID').format(num);
};

export const downloadCsvTemplate = (channel: ChannelType): void => {
  const csv =
    channel === 'medsos'
      ? [
          'Timestamp Tarik,Tanggal Publikasi,Instagram,TikTok,X,Facebook,Nama Akun,Judul/Cuplikan Konten Lengkap,URL Konten',
          '2026-12-02 11:09:33,18 jam yang lalu,1,,,,Tidak terdeteksi,"Perkuat Infrastruktur Riset Ketenaganukliran, BRIN Terima Serah Terima Gedung",https://www.instagram.com/p/contoh1',
          '2026-12-02 11:09:33,2026-12-02 11:09:33,,1,,,@mongabayindonesia,"Badan Riset dan Inovasi Nasional (BRIN) menyebut Indonesia memiliki 110 kawasan warisan geologi.",https://www.tiktok.com/@mongabayindonesia/photo/contoh2',
        ].join('\n')
      : [
          'Waktu Crawling,Tanggal Terbit,Judul Berita,Sumber Media,Link Berita,Link Asli Berita',
          '2026-12-02 11:10:00,2026-12-02 09:30:00,"BRIN Perkuat Riset Infrastruktur Nuklir Bersama Industri Nasional",Kompas.com,https://news.google.com/articles/contoh1,https://www.kompas.com/read/contoh1',
          '2026-12-02 11:10:00,2026-12-02 08:15:00,"BRIN Dorong Pengembangan 110 Kawasan Warisan Geologi Jadi Geopark",Antara News,https://news.google.com/articles/contoh2,https://www.antaranews.com/berita/contoh2',
        ].join('\n');

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download =
    channel === 'medsos'
      ? 'template_sheet_medsos_brin.csv'
      : 'template_sheet_berita_brin.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
};

export const exportItemsToCsv = (items: MediaItem[], filename: string): void => {
  const escapeCsv = (val: string | number): string => {
    let str = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (
      str.includes(',') ||
      str.includes('"') ||
      str.includes('\n') ||
      str.includes('\r')
    ) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const header = [
    'Kanal',
    'Tanggal Crawling',
    'Tanggal Rilis',
    'Platform / Sumber Media',
    'Akun / Penulis',
    'Judul Berita / Konten',
    'Relevansi BRIN',
    'Topik Ringan',
    'Sentimen',
    'Status Verifikasi Sentimen',
    'URL Utama',
    'URL Sekunder',
  ].join(',');

  const rows = items.map((item) =>
    [
      item.channel === 'medsos' ? 'Media Sosial' : 'Berita',
      item.crawledAtRaw,
      item.publishedAtRaw,
      item.source,
      item.author,
      item.title,
      item.isRelevantBrin ? 'Relevan BRIN' : `Noise (${item.noiseReason})`,
      item.topic,
      item.tone,
      item.isToneVerified ? 'Terverifikasi Manual' : 'Otomatis',
      item.url,
      item.secondaryUrl,
    ]
      .map(escapeCsv)
      .join(',')
  );

  const blob = new Blob(['\uFEFF' + [header, ...rows].join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
};
