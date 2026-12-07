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
    )}/htmlview`;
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
      /items\.push\(\{name:\s*"((?:\\.|[^"])*)"[^}]*?gid:\s*"(\d+)"/g;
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
  const exportUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId
  )}/export?format=csv${gidParam}`;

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
  }`;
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

const TOPIC_RULES: Array<{ topic: string; keywords: RegExp }> = [
  {
    topic: 'Inovasi dan Penemuan Spesies Baru',
    keywords: /\b(spesies(?:\s+[a-zA-Z0-9-]+){0,3}\s+baru|spesies\s+baru|temuan\s+spesies|temukan\s+spesies|menemukan\s+spesies|penemuan\s+spesies|new\s+species|takson\s+baru|fauna\s+baru|flora\s+baru|(?:kepiting|katak|kodok|ikan|burung|anggrek|tumbuhan|serangga|kupu|kumbang|kadal|ular|cicak|tokek|laba|siput|keong|udang|karang|jamur|lumut)\s+(?:jenis|spesies)\s+baru)\b/i,
  },
  {
    topic: 'Nuklir & Energi',
    keywords: /\b(nuklir|ketenaganukliran|inuki|reaktor|energi|surya|listrik|ebt|baterai)\b/i,
  },
  {
    topic: 'Kebumian, Geopark & Lingkungan',
    keywords: /\b(geologi|geopark|air tanah|iklim|lingkungan|bencana|gempa|hutan|karbon|konservasi|laut|maritim|kapal)\b/i,
  },
  {
    topic: 'Hayati, Pangan & Kesehatan',
    keywords: /\b(pangan|pertanian|genomik|hayati|kesehatan|vaksin|obat|bioteknologi|tanaman)\b/i,
  },
  {
    topic: 'Arkeologi, Sejarah & Sosial',
    keywords: /\b(arkeologi|sejarah|fosil|situs|budaya|partai|politik|sosial|ekonomi|hukum|dpr|kebijakan)\b/i,
  },
  {
    topic: 'Kolaborasi, Riset & Pendanaan',
    keywords: /\b(kolaborasi|pendanaan|beasiswa|hibah|universitas|mahasiswa|dosen|kampus|kunjungan|kerjasama|kerja sama|seminar|diskusi|bakohumas|forum|penghargaan|paten)\b/i,
  },
  {
    topic: 'Tata Kelola & SDM Peneliti',
    keywords: /\b(peneliti|bea masuk|pajak|impor|anggaran|laboratorium|gedung|infrastruktur|manajemen|kepala brin|prabowo|presiden)\b/i,
  },
];

export const classifyTopic = (title: string): string => {
  for (const rule of TOPIC_RULES) {
    if (rule.keywords.test(title)) {
      return rule.topic;
    }
  }
  return 'Riset & Inovasi Umum';
};

const POSITIVE_CUES =
  /\b(perkuat|terima|buka peluang|kolaborasi|potensi|inovatif|penghargaan|kerja sama|kerjasama|meningkat|prestasi|luncurkan|dukung|apresiasi|hormat|targetkan|efektif|sukses|unggulan|solusi|kembangkan|spesies(?:\s+[a-zA-Z0-9-]+){0,2}\s+baru|temu(?:an|kan)\s+spesies|penemuan\s+spesies)\b/i;
const ATTENTION_CUES =
  /\b(tagihan|pajak|bea masuk|keluhkan|kritik|mengkritik|disorot|soroti|evaluasi|belum adanya|masalah|kendala|terkendala|kontroversi|dugaan|gagal|menurun|protes|polemik|penurunan|tuding|tudingan|tuduh|tuduhan|kecam|korupsi|penyalahgunaan|penyelewengan|copot|pecat|mundur|skandal|sara|rasis|intoleran|diskriminasi)\b/i;
const ACADEMIC_DISCUSSION_CUES =
  /\b(bahas|membahas|kaji|mengkaji|kajian|riset|penelitian|meneliti|teliti|studi|diskusi|seminar|webinar|fgd|konferensi|simposium|bedah buku|pameran|workshop)\b/i;
const DIRECT_CRISIS_OR_ACCUSATION_CUES =
  /\b(tuding|menuding|tudingan|dituding|tuduh|menuduh|tuduhan|dituduh|kecam|mengecam|kecaman|dikecam|korupsi|penyalahgunaan|penyelewengan|skandal|pecat|dipecat|copot|dicopot|mundur|oknum|tersangka|terlibat\s+kasus|keluhkan|protes|polemik|tagihan|bea masuk|gagal|kritik|mengkritik|disorot|soroti)\b/i;

export const classifyLightweightTone = (title: string): LightweightTone => {
  const isAcademicDiscussion =
    ACADEMIC_DISCUSSION_CUES.test(title) &&
    !DIRECT_CRISIS_OR_ACCUSATION_CUES.test(title);
  const hasAttention = !isAcademicDiscussion && ATTENTION_CUES.test(title);
  const hasPositive = POSITIVE_CUES.test(title);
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
      (RM_POLICY_REGEX.test(b.title) || b.topic === 'Tata Kelola & SDM Peneliti')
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
    const primaryUrl = getCell(idx.url);
    const fallbackUrl = getCell(idx.fallbackUrl);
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

const sortByEditorialPriority = (list: MediaItem[]): MediaItem[] =>
  [...list].sort(
    (a, b) =>
      scoreEditorialRelevance(b) - scoreEditorialRelevance(a) ||
      b.publishedDateISO.localeCompare(a.publishedDateISO) ||
      b.crawledDateISO.localeCompare(a.crawledDateISO)
  );

const pickDistinctHighlights = (list: MediaItem[], limit = 5): MediaItem[] => {
  // Always rank external sources first, prioritizing explicit BRIN/riset/inovasi/kebijakan/SDM/iptek
  const externalSorted = sortByEditorialPriority(
    list.filter((i) => !isInternalBrinSource(i))
  );
  const internalFallback = sortByEditorialPriority(
    list.filter((i) => isInternalBrinSource(i))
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

const GENERAL_ANGLE_RULES: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'inovasi dan penemuan spesies baru keanekaragaman hayati',
    regex: /\b(spesies(?:\s+[a-zA-Z0-9-]+){0,3}\s+baru|temu(?:an|kan)\s+spesies|penemuan\s+spesies|new\s+species|takson\s+baru)\b/i,
  },
  {
    label: 'penguatan SDM periset dan kepemimpinan kelembagaan',
    regex: /\b(sdm|sumber daya manusia|talenta|peneliti|periset|sivitas|civitas|asn|beasiswa|doktor|profesor|kaderisasi|kepala brin|deputi)\b/i,
  },
  {
    label: 'kebijakan dan tata kelola riset nasional',
    regex: /\b(kebijakan|regulasi|tata kelola|undang-undang|ruu|anggaran|strategi|evaluasi|dpr|kementerian|pemerintah)\b/i,
  },
  {
    label: 'kolaborasi lintas lembaga dan kemitraan riset',
    regex: /\b(kolaborasi|kerja sama|kerjasama|kemitraan|mou|universitas|kampus|internasional|global|hibah|pendanaan|forum|seminar)\b/i,
  },
  {
    label: 'pengembangan inovasi dan hilirisasi teknologi',
    regex: /\b(inovasi|inovatif|teknologi|iptek|paten|temuan|invensi|prototipe|hilirisasi|kecerdasan buatan|semikonduktor)\b/i,
  },
  {
    label: 'riset energi, ketenaganukliran, dan lingkungan',
    regex: /\b(nuklir|ketenaganukliran|reaktor|energi|ebt|surya|baterai|iklim|karbon|lingkungan|geologi|geopark|maritim)\b/i,
  },
  {
    label: 'riset ketahanan pangan, hayati, dan kesehatan',
    regex: /\b(pangan|pertanian|kesehatan|vaksin|obat|genomik|hayati|bioteknologi|gizi)\b/i,
  },
  {
    label: 'eksplorasi keantariksaan, sejarah, dan arkeologi',
    regex: /\b(arkeologi|fosil|sejarah|budaya|antariksa|satelit|roket)\b/i,
  },
];

const POSITIVE_ANGLE_RULES: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'capaian inovasi, peluncuran program, dan solusi iptek',
    regex: /\b(inovatif|inovasi|temuan|spesies|kembangkan|luncurkan|solusi|unggulan|efektif|teknologi|riset)\b/i,
  },
  {
    label: 'penguatan kolaborasi dan kemitraan multipihak',
    regex: /\b(kolaborasi|kerja sama|kerjasama|kemitraan|perkuat|buka peluang|dukung)\b/i,
  },
  {
    label: 'dukungan kebijakan dan pengembangan kapasitas SDM iptek',
    regex: /\b(kebijakan|sdm|peneliti|periset|beasiswa|pendanaan|talenta)\b/i,
  },
  {
    label: 'apresiasi kinerja, prestasi riset, dan pengakuan publik',
    regex: /\b(penghargaan|prestasi|apresiasi|sukses|meningkat|targetkan|hormat)\b/i,
  },
];

const NEGATIVE_ANGLE_RULES: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'sorotan terhadap kebijakan, anggaran, dan tata kelola',
    regex: /\b(anggaran|pajak|bea masuk|tagihan|evaluasi|tata kelola|kebijakan|regulasi)\b/i,
  },
  {
    label: 'kritik publik dan desakan evaluasi kelembagaan',
    regex: /\b(kritik|mengkritik|soroti|disorot|polemik|protes|desak|tuding|kecam)\b/i,
  },
  {
    label: 'isu integritas sivitas, kepemimpinan, dan aspek SDM',
    regex: /\b(sivitas|civitas|pegawai|peneliti|oknum|kasus|etik|copot|pecat|mundur|kepala brin)\b/i,
  },
  {
    label: 'kendala operasional dan efektivitas program riset',
    regex: /\b(kendala|terkendala|gagal|masalah|menurun|penurunan|dugaan|korupsi|penyalahgunaan)\b/i,
  },
];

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
          // Give extra weight to explicit external BRIN/iptek items
          hits += !isInternalBrinSource(item) && hasExplicitBrinOrIptekHeadline(item) ? 2 : 1;
        }
      }
      return { label: rule.label, hits };
    })
    .filter((entry) => entry.hits > 0)
    .sort((a, b) => b.hits - a.hits);

  return scored.slice(0, maxAngles).map((entry) => entry.label);
};

const buildToneNarrative = (
  list: MediaItem[],
  channel: ChannelType,
  tone: 'Positif' | 'Negatif'
): string => {
  const filtered = list.filter((i) => i.tone === tone);
  const totalChannel = list.length;

  if (filtered.length === 0) {
    return tone === 'Positif'
      ? `Belum terdeteksi ${channel === 'berita' ? 'pemberitaan media' : 'konten media sosial'} bernada positif pada tanggal ini; eksposur cenderung bersifat informatif-netral.`
      : `Tidak terdeteksi ${channel === 'berita' ? 'pemberitaan media' : 'konten media sosial'} bernada negatif pada tanggal ini sehingga risiko sentimen kritis tetap terkendali.`;
  }

  const sharePct = totalChannel > 0 ? Math.round((filtered.length / totalChannel) * 100) : 0;
  const externalCount = filtered.filter((i) => !isInternalBrinSource(i)).length;
  const uniqueSources = new Set(filtered.map((i) => i.source)).size;

  const hasSpeciesDiscovery = filtered.some((i) =>
    /\b(spesies\s+baru|temuan\s+baru|temukan\s+spesies)\b/i.test(i.title)
  );

  const rawAngles = detectDominantAngles(
    filtered,
    tone === 'Positif' ? POSITIVE_ANGLE_RULES : NEGATIVE_ANGLE_RULES,
    2
  );
  const angles = rawAngles.map((a) =>
    tone === 'Positif' &&
    hasSpeciesDiscovery &&
    a === 'capaian inovasi, peluncuran program, dan solusi iptek'
      ? 'capaian inovasi/penemuan spesies baru, peluncuran program, dan solusi iptek'
      : a
  );

  const angleLead =
    tone === 'Positif'
      ? channel === 'berita'
        ? 'Narasi sentimen terutama menekankan'
        : 'Narasi konstruktif terutama menekankan'
      : 'Fokus sorotan kritis terutama mengarah pada';

  const angleSentence =
    angles.length > 0 ? `${angleLead} ${formatListId(angles)}.` : '';

  const sourceScope =
    channel === 'berita'
      ? `${uniqueSources} media (${externalCount} di antaranya media eksternal)`
      : `${uniqueSources} platform dengan ${externalCount} unggahan dari akun eksternal BRIN`;

  if (tone === 'Positif') {
    const s1 =
      channel === 'berita'
        ? `Tercatat ${sharePct}% berita positif di ${sourceScope}.`
        : `Tercatat ${sharePct}% konten positif di ${sourceScope}.`;
    return [s1, angleSentence].filter(Boolean).join(' ');
  }

  const s1 =
    channel === 'berita'
      ? `Tercatat ${sharePct}% berita bernada negatif di ${sourceScope}.`
      : `Tercatat ${sharePct}% konten bernada negatif di ${sourceScope}.`;
  const s3 =
    sharePct >= 15 || filtered.length >= 4
      ? 'Intensitas nada kritis ini perlu dicermati lebih lanjut untuk mengantisipasi eskalasi persepsi publik.'
      : 'Skala sentimen negatif masih relatif terbatas dan belum membentuk pola krisis lintas kanal.';
  return [s1, angleSentence, s3].filter(Boolean).join(' ');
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

const hashDateSeed = (dateISO: string, salt = 0): number => {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < dateISO.length; i++) {
    h ^= dateISO.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
};

const RECOMMENDATION_THEME_RULES: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'penemuan spesies baru',
    regex: /\b(spesies\s+baru|temuan\s+spesies|temukan\s+spesies)\b/i,
  },
  {
    label: 'kolaborasi riset dan kemitraan strategis',
    regex: /\b(kolaborasi|kerja\s*sama|kerjasama|kemitraan|nasc|antariksa|bappeda|bapperida|kampus|universitas)\b/i,
  },
  {
    label: 'inovasi teknologi terapan dan solusi iptek',
    regex: /\b(implan|teknologi|kapal|trimaran|\bai\b|asisten\s+guru|pelapis|inovatif|inovasi|kembangkan|purwarupa|prototipe)\b/i,
  },
  {
    label: 'riset lingkungan, kebumian, dan tata kelola alam',
    regex: /\b(gambut|geopark|geologi|lingkungan|iklim|karbon|hutan|laut|maritim)\b/i,
  },
  {
    label: 'pengembangan SDM peneliti dan publikasi ilmiah',
    regex: /\b(jurnal|dosen|peneliti|periset|beasiswa|sdm|talenta)\b/i,
  },
  {
    label: 'energi bersih dan ketenaganukliran',
    regex: /\b(nuklir|reaktor|ketenaganukliran|energi|ebt|baterai|surya)\b/i,
  },
];

const detectDominantSpecificTheme = (
  items: MediaItem[],
  fallbackTopic: string
): string => {
  const scored = RECOMMENDATION_THEME_RULES.map((rule) => {
    let hits = 0;
    for (const item of items) {
      if (rule.regex.test(item.title)) {
        hits += !isInternalBrinSource(item) ? 2 : 1;
      }
    }
    return { label: rule.label, hits };
  })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits);

  if (scored.length > 0) return scored[0].label;
  return `topik ${fallbackTopic}`;
};

const buildDailyRecommendations = (params: {
  beritaList: MediaItem[];
  medsosList: MediaItem[];
  mainTopic: string;
  externalSharePct: number;
  toneCounts: { Positif: number; Netral: number; Negatif: number };
  tonePercentages: { Positif: number; Netral: number; Negatif: number };
  signal: DailySignalStatus;
  triggeredRmTitles: string[];
}): string[] => {
  const {
    beritaList,
    medsosList,
    mainTopic,
    externalSharePct,
    toneCounts,
    tonePercentages,
    signal,
    triggeredRmTitles,
  } = params;
  const recs: string[] = [];

  // 1. Monitoring posture based on crisis/sentiment signal
  if (signal.level === 'Peringatan' || triggeredRmTitles.length > 0) {
    const triggerDetail =
      triggeredRmTitles.length > 0
        ? triggeredRmTitles.join(', ')
        : 'tingginya porsi sentimen negatif';
    recs.push(
      `Segera siapkan klarifikasi atau pernyataan resmi untuk merespons indikator kewaspadaan (${triggerDetail}) dan pantau eskalasi isu secara intensif`
    );
  } else if (signal.level === 'Waspada' || toneCounts.Negatif >= 2) {
    recs.push(
      'Tingkatkan intensitas pemantauan isu dan siapkan poin penjelasan berbasis data riset pada topik yang memicu sorotan kritis'
    );
  } else {
    recs.push('Tetap pantau secara berkala');
  }

  // 2. Social media interaction & engagement opportunity driven by positive findings
  const posMedsos = medsosList.filter((m) => m.tone === 'Positif');
  const posExtMedsos = posMedsos.filter((m) => !isInternalBrinSource(m));
  const targetPosMedsos = posExtMedsos.length > 0 ? posExtMedsos : posMedsos;

  if (targetPosMedsos.length > 0) {
    const platNames = Array.from(new Set(targetPosMedsos.map((m) => m.source))).slice(0, 2);
    const platPhrase = platNames.length > 0 ? ` (${formatListId(platNames)})` : '';
    const theme = detectDominantSpecificTheme(targetPosMedsos, mainTopic);
    recs.push(
      `Lakukan interaksi pada kanal medsos${platPhrase}, terutama konten positif pada ${theme}, untuk meningkatkan engagement rate`
    );
  } else {
    const posBerita = beritaList.filter((b) => b.tone === 'Positif');
    if (posBerita.length > 0) {
      const theme = detectDominantSpecificTheme(posBerita, mainTopic);
      recs.push(
        `Angkat pemberitaan positif mengenai ${theme} ke kanal media sosial resmi BRIN dalam format ringkas agar jangkauan audiens lebih aktif`
      );
    } else {
      recs.push(
        `Dorong produksi konten visual ringan di media sosial yang mengulas topik ${mainTopic} guna menjaga keterlibatan publik`
      );
    }
  }

  // 3. Targeted action for negative issues, neutral repackaging, or external amplification
  if (toneCounts.Negatif > 0) {
    const negItems = [...beritaList, ...medsosList].filter((i) => i.tone === 'Negatif');
    const negTopicCount = new Map<string, number>();
    for (const ni of negItems) {
      negTopicCount.set(ni.topic, (negTopicCount.get(ni.topic) || 0) + 1);
    }
    const topNegTopic =
      Array.from(negTopicCount.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || mainTopic;
    const hasNegBerita = negItems.some((i) => i.channel === 'berita');
    const hasNegMedsos = negItems.some((i) => i.channel === 'medsos');
    const negChan =
      hasNegBerita && hasNegMedsos
        ? 'media berita dan media sosial'
        : hasNegBerita
          ? 'pemberitaan media massa'
          : 'percakapan media sosial';
    recs.push(
      `Cermati ${toneCounts.Negatif} item bernada negatif pada klaster ${topNegTopic} di ${negChan} untuk menyiapkan respons komunikasi yang proporsional`
    );
  } else if (externalSharePct < 50 && beritaList.length + medsosList.length > 0) {
    recs.push(
      `Perkuat diseminasi siaran pers dan materi wawancara peneliti ke media eksternal agar sebaran topik ${mainTopic} tidak bertumpu pada kanal internal`
    );
  } else if (tonePercentages.Netral >= 45 && beritaList.length > 0) {
    recs.push(
      `Kemas ulang pemberitaan bernada netral mengenai ${mainTopic} menjadi konten infografis atau video pendek agar pesan riset lebih komunikatif`
    );
  }

  return recs;
};

    const rawSignal = evaluateDailySignal(relevantItems);
    const signal = applyCrisisDismissal(rawSignal, crisisDismissals?.[dateISO]);
    const activeTriggeredRm = signal.isCrisisDismissed
      ? []
      : signal.rapidMinerRules.filter((r) => r.triggered);

    const dominantTopicObj = topTopics[0];
    const mainTopic = dominantTopicObj?.topic || 'Riset & Inovasi Umum';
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

      const channelDriverClause =
        mainBeritaCount > mainMedsosCount * 1.5
          ? 'terutama digerakkan oleh pemberitaan media massa.'
          : mainMedsosCount > mainBeritaCount * 1.5
            ? 'terutama bergulir di kanal media sosial.'
            : 'dengan distribusi seimbang antara media massa dan media sosial.';

      const openingVariants = [
        `Sorotan utama tanggal ${shortDate} mengarah pada topik ${mainTopic} yang menyumbang ${topicSharePct}% dari seluruh eksposur tentang BRIN, ${channelDriverClause}`,
        `Fokus utama tanggal ${shortDate} tertuju pada isu ${mainTopic} dengan porsi ${topicSharePct}% dari total pantauan media mengenai BRIN, ${channelDriverClause}`,
        `Perhatian penting tanggal ${shortDate} berpusat pada tema ${mainTopic} yang mengisi ${topicSharePct}% ruang eksposur publik BRIN, ${channelDriverClause}`,
        `Dinamika eksposur tanggal ${shortDate} paling banyak mengangkat topik ${mainTopic} sebesar ${topicSharePct}% dari total liputan dan percakapan BRIN, ${channelDriverClause}`,
        `Arus isu pada tanggal ${shortDate} mengemuka di klaster ${mainTopic} dengan kontribusi ${topicSharePct}% dari keseluruhan eksposur BRIN, ${channelDriverClause}`,
        `Gelombang perhatian tanggal ${shortDate} terkonsentrasi pada topik ${mainTopic} yang mencatat pangsa ${topicSharePct}% dari seluruh temuan BRIN, ${channelDriverClause}`,
      ];
      const sentence1 = openingVariants[hashDateSeed(dateISO, 1) % openingVariants.length];

      const explicitMainPool = mainTopicItems.filter((i) => hasExplicitBrinOrIptekHeadline(i));
      const angleSourcePool =
        explicitMainPool.length > 0
          ? explicitMainPool
          : relevantItems.filter((i) => hasExplicitBrinOrIptekHeadline(i));
      const dominantAngles = detectDominantAngles(
        angleSourcePool.length > 0 ? angleSourcePool : mainTopicItems,
        GENERAL_ANGLE_RULES,
        3
      );

      const angleLeads = [
        'Substansi isu menyoroti',
        'Diskursus yang berkembang berfokus pada',
        'Pokok bahasan utama mengangkat',
        'Pembahasan publik menggarisbawahi',
      ];
      const selectedLead = angleLeads[hashDateSeed(dateISO, 2) % angleLeads.length];

      const sentence2 =
        dominantAngles.length > 0
          ? `${selectedLead} ${formatListId(dominantAngles)}.`
          : `Pembahasan berkembang pada spektrum topik ${mainTopic}.`;

      const mainExternalCount = mainTopicItems.filter((i) => !isInternalBrinSource(i)).length;
      const mainExternalPct = Math.round((mainExternalCount / mainTopicItems.length) * 100);
      const mainPos = mainTopicItems.filter((i) => i.tone === 'Positif').length;
      const mainNet = mainTopicItems.filter((i) => i.tone === 'Netral').length;
      const mainNeg = mainTopicItems.filter((i) => i.tone === 'Negatif').length;

      const channelSubject =
        mainBeritaCount > mainMedsosCount * 1.5
          ? 'Pemberitaan'
          : mainMedsosCount > mainBeritaCount * 1.5
            ? 'Percakapan medsos'
            : 'Pemberitaan dan konten';

      const postureVariants =
        mainNeg > mainPos && mainNeg >= 2
          ? [
              `${channelSubject} cenderung kritis (${mainPos} positif, ${mainNet} netral, ${mainNeg} negatif) dengan ${mainExternalPct}% bersumber dari media/akun eksternal BRIN.`,
              `Nada ${channelSubject.toLowerCase()} bernuansa korektif (${mainPos} positif, ${mainNet} netral, ${mainNeg} negatif), di mana ${mainExternalPct}% berasal dari kanal eksternal BRIN.`,
            ]
          : mainPos > mainNeg
            ? [
                `${channelSubject} bergerak konstruktif (${mainPos} positif, ${mainNet} netral, ${mainNeg} negatif) dengan ${mainExternalPct}% bersumber dari media/akun eksternal BRIN.`,
                `Nada ${channelSubject.toLowerCase()} tampil kondusif (${mainPos} positif, ${mainNet} netral, ${mainNeg} negatif) serta ${mainExternalPct}% datang dari media/akun eksternal BRIN.`,
                `Sentimen ${channelSubject.toLowerCase()} mengalir positif (${mainPos} positif, ${mainNet} netral, ${mainNeg} negatif) dengan ${mainExternalPct}% kontribusi sumber eksternal BRIN.`,
              ]
            : [
                `${channelSubject} didominasi nada informatif-netral (${mainPos} positif, ${mainNet} netral, ${mainNeg} negatif) dengan ${mainExternalPct}% bersumber dari media/akun eksternal BRIN.`,
                `Arus ${channelSubject.toLowerCase()} berlangsung netral-informatif (${mainPos} positif, ${mainNet} netral, ${mainNeg} negatif), dengan ${mainExternalPct}% berasal dari kanal eksternal BRIN.`,
              ];
      const tonePosture = postureVariants[hashDateSeed(dateISO, 3) % postureVariants.length];

      const safeClosings = [
        'Secara keseluruhan, jangkauan isu tersebar sehat di kanal eksternal tanpa indikasi krisis komunikasi.',
        `Dengan ${mainExternalPct}% eksposur berasal dari luar kanal internal, narasi BRIN mengalir organik tanpa sinyal kerentanan reputasi.`,
        'Keseimbangan liputan dan percakapan lintas platform pada tanggal ini mencerminkan penerimaan publik yang kondusif serta minim gesekan isu.',
        'Tidak terdeteksi polarisasi maupun lonjakan sentimen kritis, menandakan stabilitas komunikasi kelembagaan terjaga baik.',
        'Distribusi informasi berlangsung wajar di ruang publik dengan resonansi eksternal yang mendukung iklim komunikasi aman.',
        'Kondisi lanskap media tetap terkendali tanpa eskalasi negatif, sehingga pesan riset dan inovasi BRIN dapat diterima secara positif.',
      ];
      const watchClosings = [
        'Dinamika sentimen kritis pada topik utama tetap perlu dipantau untuk mengantisipasi risiko komunikasi.',
        'Pergerakan opini bernada negatif pada klaster utama perlu dicermati berkala agar tidak berkembang menjadi polemik lanjutan.',
        'Kewaspadaan komunikasi diperlukan untuk merespons sorotan kritis sebelum narasi negatif meluas ke kanal lain.',
      ];
      const rmNames = activeTriggeredRm.map((r) => r.title).join(', ');
      const alertClosings = [
        `Perlu perhatian khusus karena terpicu indikator kewaspadaan: ${rmNames}.`,
        `Eskalasi isu memerlukan respons cepat mengingat munculnya pemicu krisis: ${rmNames}.`,
      ];

      const closingVariants =
        activeTriggeredRm.length > 0
          ? alertClosings
          : (mainNeg >= 3 && !signal.isCrisisDismissed) || signal.level !== 'Aman'
            ? watchClosings
            : safeClosings;
      const implicationSentence =
        closingVariants[hashDateSeed(dateISO, 4) % closingVariants.length];

      prominentIssueDescription = `${sentence1} ${sentence2}\n${tonePosture}\n${implicationSentence}`;
    }

    const topPlatformEntry = topSocialPlatforms[0];
    const externalTotalCount = relevantItems.filter((i) => !isInternalBrinSource(i)).length;
    const externalSharePct =
      relevantItems.length > 0
        ? Math.round((externalTotalCount / relevantItems.length) * 100)
        : 0;
    const overviewAngles = detectDominantAngles(
      relevantItems.filter((i) => hasExplicitBrinOrIptekHeadline(i)),
      GENERAL_ANGLE_RULES,
      2
    );

    const topMediaText = topMedia[0]
      ? ` Media berita teraktif adalah ${topMedia[0].name} (${topMedia[0].count} berita)`
      : '';
    const topPlatText = topPlatformEntry
      ? `${topMedia[0] ? ' dan kanal' : ' Kanal'} media sosial teraktif adalah ${topPlatformEntry.name} (${topPlatformEntry.count} konten).`
      : topMedia[0]
        ? '.'
        : '';
    const angleOverviewText =
      overviewAngles.length > 0
        ? ` Substansi isu menyoroti ${formatListId(overviewAngles)}.`
        : '';
    const attentionNote =
      signal.isCrisisDismissed
        ? ` Status komunikasi dinyatakan Aman (terverifikasi manual) dengan ${Math.round(
            signal.positiveNeutralPct
          )}% sentimen positif-netral.`
        : toneCounts.Negatif > 0
          ? ` Tercatat ${toneCounts.Negatif} item bernada negatif dengan status kewaspadaan ${signal.level}.`
          : ` Sentimen berada pada status ${signal.level} (${Math.round(
              signal.positiveNeutralPct
            )}% positif-netral).`;
    const rmNote =
      activeTriggeredRm.length > 0
        ? ` Indikator RapidMiner terpicu: ${activeTriggeredRm.map((r) => r.title).join(', ')}.`
        : '';
    const noiseNote =
      noiseCount > 0 && !includeNoise
        ? ` (${noiseCount} entri noise non-BRIN otomatis disaring.)`
        : '';

    const externalHighlightsBerita = pickDistinctHighlights(beritaList, 5);
    const externalHighlightsMedsos = pickDistinctHighlights(medsosList, 5);

    const overviewOpeningVariants = [
      `Sorotan tanggal ${shortDate} mencatat ${relevantItems.length} eksposur relevan BRIN (${beritaList.length} berita, ${medsosList.length} konten medsos; ${externalSharePct}% media/akun eksternal) dengan topik utama ${mainTopic}.`,
      `Fokus pantauan tanggal ${shortDate} merangkum ${relevantItems.length} item relevan BRIN (${beritaList.length} berita, ${medsosList.length} konten medsos; ${externalSharePct}% sumber eksternal) yang berpusat pada isu ${mainTopic}.`,
      `Perhatian penting tanggal ${shortDate} mengidentifikasi ${relevantItems.length} eksposur BRIN (${beritaList.length} berita, ${medsosList.length} konten medsos; ${externalSharePct}% media/akun eksternal) dengan dominasi topik ${mainTopic}.`,
    ];
    const overviewLead =
      overviewOpeningVariants[hashDateSeed(dateISO, 5) % overviewOpeningVariants.length];

    const summarySentence = `${overviewLead}${topMediaText}${topPlatText}${angleOverviewText}${attentionNote}${rmNote}${noiseNote}`;

    const recommendations = buildDailyRecommendations({
      beritaList,
      medsosList,
      mainTopic,
      externalSharePct,
      toneCounts,
      tonePercentages,
      signal,
      triggeredRmTitles: activeTriggeredRm.map((r) => r.title),
    });

    const positiveSummary = {
      berita: buildToneNarrative(beritaList, 'berita', 'Positif'),
      medsos: buildToneNarrative(medsosList, 'medsos', 'Positif'),
      beritaCount: beritaList.filter((i) => i.tone === 'Positif').length,
      medsosCount: medsosList.filter((i) => i.tone === 'Positif').length,
    };

    const negativeSummary = {
      berita: buildToneNarrative(beritaList, 'berita', 'Negatif'),
      medsos: buildToneNarrative(medsosList, 'medsos', 'Negatif'),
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
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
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
