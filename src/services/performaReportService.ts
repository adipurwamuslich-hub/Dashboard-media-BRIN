import {
  ChannelErBenchmark,
  DimensiCommentEntry,
  MediaItem,
  RawContentRow,
  SentimenPostRow,
  SocialChannelKey,
} from '../types/monitoring';
import {
  BASELINE_2025_ENGAGEMENT,
  CategoryBreakdownItem,
  ChannelTopViewsGroup,
  ChannelUploadShare,
  EngagementBaseline,
  PerformaYear,
  PillarBreakdownItem,
  ProduksiKawasanStats,
  SOCIAL_CHANNEL_BRANDS,
  SentimentSummaryResult,
  analyzeDimensiEntries,
  backfillDimensiMonths,
  cleanDimensiCommentText,
  computeBreakdownStats,
  computeChannelPostShare,
  computeErBenchmarks,
  computeFollowerSeries,
  computeLatestFollowersSnapshot,
  computePillarBreakdownStats,
  computeProduksiKawasanStats,
  computeSentimentSummary,
  computeTopViewsByChannel,
  matchesPeriodFilter,
  parseIndonesianDate,
} from './contentPerformanceService';
import { formatDisplayDate, isInternalBrinSource } from './sheetsService';

export type ReportSectionId =
  | 'proporsiKonten'
  | 'pertumbuhanFollowers'
  | 'kategoriVsRespon'
  | 'top3Konten'
  | 'topViewsKanal'
  | 'engagementRate'
  | 'sentimenIsi'
  | 'produksiKawasan'
  | 'monitorEksternal'
  | 'temuanPenting'
  | 'rekomendasi';

export interface MonthlyChannelSharePoint {
  monthKey: string;
  label: string;
  ig: number;
  tiktok: number;
  x: number;
  fb: number;
  total: number;
  igPct: number;
  tiktokPct: number;
  xPct: number;
  fbPct: number;
}

export interface FollowerChannelGrowth {
  key: SocialChannelKey;
  label: string;
  color: string;
  textColor: string;
  startVal: number | null;
  endVal: number | null;
  delta: number | null;
  deltaPct: number | null;
}

export interface TopResponPostEntry {
  rank: number;
  id: string;
  dateRaw: string;
  topic: string;
  category: string;
  totalRespon: number;
  totalViews: number;
  channelsActive: string[];
}

export interface ExternalMonitorDigest {
  hasData: boolean;
  isPeriodAligned: boolean;
  periodLabel: string;
  totalRelevant: number;
  beritaCount: number;
  medsosCount: number;
  externalSourcePct: number;
  topTopics: Array<{ topic: string; count: number; pct: number }>;
  sentimentPct: { Positif: number; Netral: number; Negatif: number };
  sentimentCounts: { Positif: number; Netral: number; Negatif: number };
  topMedia: Array<{ name: string; count: number }>;
  topPlatforms: Array<{ name: string; count: number }>;
  topExternalAccounts: Array<{ name: string; platform: string; count: number }>;
}

export interface PerformaLaporanBundle {
  overrideKey: string;
  selectedYear: PerformaYear;
  selectedMonth: string;
  isAnnualReport: boolean;
  periodLabel: string;
  channelShare: { items: ChannelUploadShare[]; totalPosts: number };
  monthlyPostShare: MonthlyChannelSharePoint[];
  followerGrowth: FollowerChannelGrowth[];
  followerSeries: ReturnType<typeof computeFollowerSeries>;
  dailyFollowerSeries: ReturnType<typeof computeFollowerSeries>;
  weeklyFollowerSeries: ReturnType<typeof computeFollowerSeries>;
  monthlyFollowerSeries: ReturnType<typeof computeFollowerSeries>;
  latestFollowersTotal: number;
  latestFollowersDateLabel: string;
  categoryStats: CategoryBreakdownItem[];
  heuristicStats: CategoryBreakdownItem[];
  pillarStats: PillarBreakdownItem[];
  engagementTotals: {
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    totalRespon: number;
    totalViews: number;
    totalPosts: number;
  };
  baseline2025: EngagementBaseline;
  top3Posts: TopResponPostEntry[];
  topResponPosts: RawContentRow[];
  topViewsByChannel: ChannelTopViewsGroup[];
  erBenchmarks: ChannelErBenchmark[];
  sentimentSummary: SentimentSummaryResult;
  dimensiSummary: ReturnType<typeof analyzeDimensiEntries>;
  positiveSubstancePointers: string[];
  negativeSubstancePointers: string[];
  produksiKawasan: ProduksiKawasanStats;
  externalDigest: ExternalMonitorDigest;
  narratives: Record<ReportSectionId, string>;
}

const fmtInt = (n: number): string => Math.round(n).toLocaleString('id-ID');
const fmtDec = (n: number, digits = 1): string =>
  n.toFixed(digits).replace('.', ',');

const cleanTitle = (raw: string): string =>
  (raw || '').replace(/\s+/g, ' ').trim();

const joinIdList = (items: string[], conj = 'dan'): string => {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} ${conj} ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, ${conj} ${items[items.length - 1]}`;
};

const hashSeed = (input: string): number => {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
};

const pickVariant = <T,>(seed: number, salt: number, items: T[]): T =>
  items[(seed + salt) % items.length];

const SHORT_MONTHS = [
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

const computeMonthlyPostShare = (
  rows: RawContentRow[]
): MonthlyChannelSharePoint[] => {
  const map = new Map<
    string,
    { label: string; ig: number; tiktok: number; x: number; fb: number }
  >();

  for (const r of rows) {
    if (!r.monthKey) continue;
    const mIdx = Number(r.monthKey.slice(5, 7)) - 1;
    const shortLabel =
      mIdx >= 0 && mIdx < 12 ? SHORT_MONTHS[mIdx] : r.monthLabel || r.monthKey;
    const cur = map.get(r.monthKey) || {
      label: shortLabel,
      ig: 0,
      tiktok: 0,
      x: 0,
      fb: 0,
    };
    cur.ig += r.igPost;
    cur.tiktok += r.tikPost;
    cur.x += r.xPost;
    cur.fb += r.fbPost;
    map.set(r.monthKey, cur);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, v]) => {
      const total = v.ig + v.tiktok + v.x + v.fb;
      const pct = (val: number) => (total > 0 ? (val / total) * 100 : 0);
      return {
        monthKey,
        label: v.label,
        ig: v.ig,
        tiktok: v.tiktok,
        x: v.x,
        fb: v.fb,
        total,
        igPct: pct(v.ig),
        tiktokPct: pct(v.tiktok),
        xPct: pct(v.x),
        fbPct: pct(v.fb),
      };
    });
};

const extractExternalDigest = (
  eksternalItems: MediaItem[],
  selectedMonth: string
): ExternalMonitorDigest => {
  const relevantAll = eksternalItems.filter((i) => i.isRelevantBrin);
  const monthScoped =
    selectedMonth !== 'all'
      ? relevantAll.filter((i) =>
          matchesPeriodFilter(i.crawledDateISO.slice(0, 7), selectedMonth)
        )
      : relevantAll;

  const isPeriodAligned = selectedMonth === 'all' || monthScoped.length > 0;
  const scoped = monthScoped.length > 0 ? monthScoped : relevantAll;
  if (scoped.length === 0) {
    return {
      hasData: false,
      isPeriodAligned: false,
      periodLabel: 'Belum tersinkronisasi',
      totalRelevant: 0,
      beritaCount: 0,
      medsosCount: 0,
      externalSourcePct: 0,
      topTopics: [],
      sentimentPct: { Positif: 0, Netral: 0, Negatif: 0 },
      sentimentCounts: { Positif: 0, Netral: 0, Negatif: 0 },
      topMedia: [],
      topPlatforms: [],
      topExternalAccounts: [],
    };
  }

  const dates = Array.from(
    new Set(
      scoped
        .map((i) => i.crawledDateISO)
        .filter((d) => Boolean(d) && d !== '1970-01-01')
    )
  ).sort();
  const minDate = dates[0];
  const maxDate = dates[dates.length - 1];
  const periodLabel =
    minDate && maxDate
      ? minDate === maxDate
        ? formatDisplayDate(maxDate)
        : `${formatDisplayDate(minDate)} – ${formatDisplayDate(maxDate)}`
      : 'Periode aktif';

  const beritaList = scoped.filter((i) => i.channel === 'berita');
  const medsosList = scoped.filter((i) => i.channel === 'medsos');
  const externalCount = scoped.filter((i) => !isInternalBrinSource(i)).length;
  const externalSourcePct = Math.round((externalCount / scoped.length) * 100);

  const topicMap = new Map<string, number>();
  for (const it of scoped) {
    const t = it.topic || 'Edukasi Publik';
    topicMap.set(t, (topicMap.get(t) || 0) + 1);
  }
  const topTopics = Array.from(topicMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([topic, count]) => ({
      topic,
      count,
      pct: (count / scoped.length) * 100,
    }));

  const pos = scoped.filter((i) => i.tone === 'Positif').length;
  const net = scoped.filter((i) => i.tone === 'Netral').length;
  const neg = scoped.filter((i) => i.tone === 'Negatif').length;
  const total = scoped.length;

  const mediaMap = new Map<string, number>();
  for (const b of beritaList) {
    if (!b.source || isInternalBrinSource(b)) continue;
    mediaMap.set(b.source, (mediaMap.get(b.source) || 0) + 1);
  }
  const topMedia = Array.from(mediaMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, count]) => ({ name, count }));

  const platMap = new Map<string, number>();
  const acctMap = new Map<
    string,
    { name: string; platform: string; count: number }
  >();
  for (const m of medsosList) {
    platMap.set(m.source, (platMap.get(m.source) || 0) + 1);
    const author = (m.author || '').trim();
    if (
      author &&
      author !== '-' &&
      author.toLowerCase() !== 'tidak terdeteksi' &&
      !isInternalBrinSource(m)
    ) {
      const k = `${m.source}::${author.toLowerCase()}`;
      const existing = acctMap.get(k) || {
        name: author,
        platform: m.source,
        count: 0,
      };
      existing.count += 1;
      acctMap.set(k, existing);
    }
  }
  const topPlatforms = Array.from(platMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, count]) => ({ name, count }));

  const topExternalAccounts = Array.from(acctMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  return {
    hasData: true,
    isPeriodAligned,
    periodLabel,
    totalRelevant: total,
    beritaCount: beritaList.length,
    medsosCount: medsosList.length,
    externalSourcePct,
    topTopics,
    sentimentCounts: { Positif: pos, Netral: net, Negatif: neg },
    sentimentPct: {
      Positif: (pos / total) * 100,
      Netral: (net / total) * 100,
      Negatif: (neg / total) * 100,
    },
    topMedia,
    topPlatforms,
    topExternalAccounts,
  };
};

export const buildPerformaLaporanBundle = (params: {
  rawRows: RawContentRow[];
  sentimenRows: SentimenPostRow[];
  dimensiEntries: DimensiCommentEntry[];
  eksternalItems: MediaItem[];
  selectedYear?: PerformaYear;
  selectedMonth: string;
  periodLabel: string;
  baseline2025?: EngagementBaseline;
}): PerformaLaporanBundle => {
  const {
    rawRows,
    sentimenRows,
    dimensiEntries,
    eksternalItems,
    selectedYear = '2026',
    selectedMonth,
    periodLabel,
    baseline2025 = BASELINE_2025_ENGAGEMENT,
  } = params;

  const filteredRaw =
    selectedMonth === 'all'
      ? rawRows
      : rawRows.filter((r) => matchesPeriodFilter(r.monthKey, selectedMonth));

  const channelShare = computeChannelPostShare(filteredRaw);
  const monthlyPostShare = computeMonthlyPostShare(filteredRaw);

  const isAnnualReport =
    selectedMonth === 'all' || selectedMonth.startsWith('year:');

  const followerSeries = computeFollowerSeries(
    filteredRaw,
    isAnnualReport ? 'monthly' : 'daily'
  );
  // Always derive start/end follower growth from daily snapshots so multi-month ranges start at day 1 (e.g. 1 Jan), not month-end
  const dailyFollowerSeries = computeFollowerSeries(filteredRaw, 'daily');
  const weeklyFollowerSeries = computeFollowerSeries(filteredRaw, 'weekly');
  const monthlyFollowerSeries = computeFollowerSeries(filteredRaw, 'monthly');
  const latestFollowers = computeLatestFollowersSnapshot(filteredRaw);

  const channelKeys: SocialChannelKey[] = ['ig', 'tiktok', 'x', 'fb'];
  const followerGrowth: FollowerChannelGrowth[] = channelKeys.map((key) => {
    let startVal: number | null = null;
    let endVal: number | null = null;
    for (const pt of dailyFollowerSeries) {
      const val = pt[key];
      if (val !== null && val > 0) {
        if (startVal === null) startVal = val;
        endVal = val;
      }
    }
    const delta =
      startVal !== null && endVal !== null ? endVal - startVal : null;
    const deltaPct =
      delta !== null && startVal && startVal > 0
        ? (delta / startVal) * 100
        : null;
    const brand = SOCIAL_CHANNEL_BRANDS[key];
    return {
      key,
      label: brand.label,
      color: brand.color,
      textColor: brand.textColor,
      startVal,
      endVal,
      delta,
      deltaPct,
    };
  });

  const categoryStats = computeBreakdownStats(filteredRaw, 'category');
  const heuristicStats = computeBreakdownStats(filteredRaw, 'heuristic');
  const pillarStats = computePillarBreakdownStats(categoryStats).pillars;

  const engagementTotals = filteredRaw.reduce(
    (acc, r) => {
      acc.likes += r.totalLikes || 0;
      acc.comments += r.totalComments || 0;
      acc.shares += r.totalShares || 0;
      acc.saves += r.totalSaves || 0;
      acc.totalRespon += r.totalRespon || 0;
      acc.totalViews += r.totalViews || 0;
      acc.totalPosts += r.totalPost || 0;
      return acc;
    },
    {
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
      totalRespon: 0,
      totalViews: 0,
      totalPosts: 0,
    }
  );

  const top3Posts: TopResponPostEntry[] = [...filteredRaw]
    .sort((a, b) => b.totalRespon - a.totalRespon)
    .slice(0, 3)
    .map((r, idx) => {
      const active: string[] = [];
      if (r.igPost > 0) active.push('IG');
      if (r.tikPost > 0) active.push('TikTok');
      if (r.xPost > 0) active.push('X');
      if (r.fbPost > 0) active.push('FB');
      return {
        rank: idx + 1,
        id: r.id,
        dateRaw: r.dateRaw || parseIndonesianDate(r.dateISO).display,
        topic: cleanTitle(r.topic),
        category: r.category,
        totalRespon: r.totalRespon,
        totalViews: r.totalViews,
        channelsActive: active,
      };
    });

  const topResponPosts: RawContentRow[] = [...filteredRaw]
    .sort((a, b) => b.totalRespon - a.totalRespon)
    .slice(0, 5);

  const topViewsByChannel = computeTopViewsByChannel(filteredRaw, 3);
  const erBenchmarks = computeErBenchmarks(filteredRaw);
  const sentimentSummary = computeSentimentSummary(sentimenRows, selectedMonth);

  const normalizedDimensi = backfillDimensiMonths(
    dimensiEntries,
    sentimenRows,
    rawRows
  );

  const scopedDimensi = (
    selectedMonth === 'all'
      ? normalizedDimensi
      : normalizedDimensi.filter((e) =>
          matchesPeriodFilter(e.monthKey, selectedMonth)
        )
  )
    .map((e) => {
      const cleaned = cleanDimensiCommentText(e.comment);
      return cleaned ? { ...e, comment: cleaned } : null;
    })
    .filter((e): e is DimensiCommentEntry => e !== null);

  const dimensiSummary = analyzeDimensiEntries(scopedDimensi);
  const scopedSentimen =
    selectedMonth === 'all'
      ? sentimenRows
      : sentimenRows.filter((s) => matchesPeriodFilter(s.monthKey, selectedMonth));

  const { positiveSubstancePointers, negativeSubstancePointers } =
    buildSubstancePointers(scopedDimensi, dimensiSummary, scopedSentimen);

  const externalDigest = extractExternalDigest(eksternalItems, selectedMonth);
  const produksiKawasan = computeProduksiKawasanStats(filteredRaw);

  // Build formal, concise, dynamic, non-templated narratives + Insights for all sections
  const narratives = buildFormalNarratives({
    periodLabel,
    selectedYear,
    selectedMonth,
    isAnnualReport,
    channelShare,
    monthlyPostShare,
    followerGrowth,
    latestFollowersTotal: latestFollowers.total,
    latestFollowersDateLabel: latestFollowers.latestDateLabel,
    categoryStats,
    heuristicStats,
    pillarStats,
    engagementTotals,
    baseline2025,
    top3Posts,
    topViewsByChannel,
    erBenchmarks,
    sentimentSummary,
    sentimenRows: scopedSentimen,
    dimensiSummary,
    produksiKawasan,
    externalDigest,
  });

  return {
    overrideKey:
      selectedYear === '2025'
        ? `__performa_report__2025__${selectedMonth || 'all'}`
        : `__performa_report__${selectedMonth || 'all'}`,
    selectedYear,
    selectedMonth,
    isAnnualReport,
    periodLabel,
    channelShare,
    monthlyPostShare,
    followerGrowth,
    followerSeries,
    dailyFollowerSeries,
    weeklyFollowerSeries,
    monthlyFollowerSeries,
    latestFollowersTotal: latestFollowers.total,
    latestFollowersDateLabel: latestFollowers.latestDateLabel,
    categoryStats,
    heuristicStats,
    pillarStats,
    engagementTotals,
    baseline2025,
    top3Posts,
    topResponPosts,
    topViewsByChannel,
    erBenchmarks,
    sentimentSummary,
    dimensiSummary,
    positiveSubstancePointers,
    negativeSubstancePointers,
    produksiKawasan,
    externalDigest,
    narratives,
  };
};

const buildSubstancePointers = (
  scopedDimensi: DimensiCommentEntry[],
  dimensiSummary: ReturnType<typeof analyzeDimensiEntries>,
  sentimenRows: SentimenPostRow[]
): {
  positiveSubstancePointers: string[];
  negativeSubstancePointers: string[];
} => {
  const collectSampleTitles = (
    dim: string,
    tone: 'Positif' | 'Negatif'
  ): string[] => {
    const counts = new Map<string, number>();
    for (const e of scopedDimensi) {
      if ((e.dimension || 'Umum') === dim && e.sentiment === tone && e.title) {
        const cleaned = cleanTitle(e.title);
        if (cleaned) counts.set(cleaned, (counts.get(cleaned) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([t]) => t);
  };

  const formatPositivePointer = (dim: string): string => {
    const titles = collectSampleTitles(dim, 'Positif');
    const titleClause =
      titles.length > 0 ? `, terutama pada konten ${titles.join(' dan ')}` : '';
    switch (dim) {
      case 'Dukungan & Respons Positif Umum':
        return `Antusiasme dan dukungan publik terhadap konten edukasi sains yang dikemas komunikatif serta dekat dengan keseharian audiens${titleClause}.`;
      case 'Apresiasi & Kebanggaan Publik':
        return `Rasa bangga serta penghargaan warganet atas dedikasi periset, rekognisi internasional, dan capaian inovasi nasional${titleClause}.`;
      case 'Relevansi & Manfaat Nyata Riset':
        return `Pengakuan audiens atas riset terapan BRIN yang menawarkan solusi langsung bagi mitigasi bencana, pangan, dan kebutuhan masyarakat${titleClause}.`;
      case 'Kualitas Riset & Kapabilitas Iptek':
        return `Kepercayaan publik terhadap kapabilitas teknologi, kesiapan infrastruktur laboratorium, dan kedalaman kajian ilmiah lembaga${titleClause}.`;
      case 'Kejelasan Informasi & Layanan':
        return `Respons positif atas keterbukaan informasi program magang, beasiswa, dan penjelasan faktual yang menjawab rasa ingin tahu publik${titleClause}.`;
      default:
        return `${dim}: respons positif dan dukungan audiens yang menguat${titleClause}.`;
    }
  };

  const formatNegativePointer = (dim: string): string => {
    const titles = collectSampleTitles(dim, 'Negatif');
    const titleClause =
      titles.length > 0 ? `, sebagaimana mencuat pada konten ${titles.join(' dan ')}` : '';
    switch (dim) {
      case 'Kritik & Skeptisisme Umum':
        return `Skeptisisme dan nada kritis warganet yang muncul terhadap pengemasan konten, sensitivitas momentum publikasi, maupun anggapan kurang relevannya topik${titleClause}.`;
      case 'Tata Kelola, Kebijakan & Anggaran':
        return `Sorotan publik mengenai kesepadanan alokasi anggaran riset dengan luaran teknologi serta perbaikan tata kelola komunikasi kelembagaan${titleClause}.`;
      case 'Kualitas Riset & Kapabilitas Iptek':
        return `Pertanyaan kritis dan tuntutan publik agar BRIN menghasilkan terobosan teknologi strategis berdaya saing tinggi serta ketelitian verifikasi konten${titleClause}.`;
      case 'Relevansi & Manfaat Nyata Riset':
        return `Desakan agar hasil inovasi tidak berhenti pada skala uji coba atau produk sederhana, melainkan dipercepat hilirisasi dan industrialisasinya agar terjangkau warga${titleClause}.`;
      case 'Kejelasan Informasi & Layanan':
        return `Masukan terkait ketepatan diksi, kejelasan syarat layanan, serta akurasi informasi visual dan peringatan dini bagi masyarakat${titleClause}.`;
      default:
        return `${dim}: catatan kritis audiens yang membutuhkan klarifikasi dan penguatan substansi${titleClause}.`;
    }
  };

  let positiveSubstancePointers = dimensiSummary.dimensionBreakdown
    .filter((d) => d.pos > 0)
    .sort((a, b) => b.pos - a.pos)
    .slice(0, 3)
    .map((d) => formatPositivePointer(d.dimension));

  let negativeSubstancePointers = dimensiSummary.dimensionBreakdown
    .filter((d) => d.neg > 0)
    .sort((a, b) => b.neg - a.neg)
    .slice(0, 3)
    .map((d) => formatNegativePointer(d.dimension));

  // Supplement with top high-volume Sentimen posts if not already mentioned in Dimensi pointers
  const topPosSentPosts = [...sentimenRows]
    .filter((s) => s.totalPos >= 20)
    .sort((a, b) => b.totalPos - a.totalPos)
    .slice(0, 2);
  if (positiveSubstancePointers.length === 0 && topPosSentPosts.length > 0) {
    positiveSubstancePointers = [
      `Apresiasi audiens terkonsentrasi pada publikasi riset aplikatif dan berdampak langsung seperti konten ${topPosSentPosts
        .map((s) => cleanTitle(s.title))
        .join(' serta ')}.`,
    ];
  } else if (topPosSentPosts.length > 0) {
    const joinedPos = positiveSubstancePointers.join(' ').toLowerCase();
    const missingTopPos = topPosSentPosts.filter(
      (s) => !joinedPos.includes(cleanTitle(s.title).slice(0, 18).toLowerCase())
    );
    if (missingTopPos.length > 0 && positiveSubstancePointers.length < 3) {
      positiveSubstancePointers.push(
        `Lonjakan dukungan terbesar pada tabulasi komentar juga terekam pada konten ${missingTopPos
          .map((s) => cleanTitle(s.title))
          .join(' dan ')}.`
      );
    }
  }

  const topNegSentPosts = [...sentimenRows]
    .filter((s) => s.totalNeg >= 30)
    .sort((a, b) => b.totalNeg - a.totalNeg)
    .slice(0, 2);
  if (negativeSubstancePointers.length === 0 && topNegSentPosts.length > 0) {
    negativeSubstancePointers = [
      `Komentar negatif paling banyak terkumpul pada publikasi yang memicu sorotan tinggi, antara lain konten ${topNegSentPosts
        .map((s) => cleanTitle(s.title))
        .join(' dan ')}.`,
    ];
  } else if (topNegSentPosts.length > 0) {
    const joinedNeg = negativeSubstancePointers.join(' ').toLowerCase();
    const missingTopNeg = topNegSentPosts.filter(
      (s) => !joinedNeg.includes(cleanTitle(s.title).slice(0, 18).toLowerCase())
    );
    if (missingTopNeg.length > 0 && negativeSubstancePointers.length < 3) {
      negativeSubstancePointers.push(
        `Dari sisi volume komentar terbanyak, gelombang kritik tertinggi terpusat pada konten ${missingTopNeg
          .map((s) => cleanTitle(s.title))
          .join(' serta ')}.`
      );
    }
  }

  return { positiveSubstancePointers, negativeSubstancePointers };
};

const classifyTop3Theme = (
  posts: TopResponPostEntry[]
):
  | 'public_service'
  | 'disaster_sky'
  | 'biodiversity'
  | 'editorial_crisis'
  | 'expectation_debate'
  | 'mixed_science' => {
  const joined = posts.map((p) => `${p.category} ${p.topic}`).join(' ').toLowerCase();
  if (/(permohonan maaf|pancasila)/.test(joined)) {
    return 'editorial_crisis';
  }
  if (/(rehat|cerita periset|kepo)/.test(joined)) {
    return 'expectation_debate';
  }
  const servicePosts = posts.filter((p) =>
    /(magang|beasiswa|kemnaker|poltek|irifair|pengumuman\/informasi publik)/i.test(
      `${p.category} ${p.topic}`
    ) && !/(el nino|meteor|gerhana|blood moon|gempa)/i.test(p.topic)
  );
  if (servicePosts.length >= 2) return 'public_service';
  if (/(el nino|gempa|meteor|blood moon|parade|planet|modifikasi cuaca|api|banjir|nipah)/.test(joined)) {
    return 'disaster_sky';
  }
  if (/(spesies|anggrek|rafflesia|homalomena|kawan lama|flora|banyuwangi|hatta)/.test(joined)) {
    return 'biodiversity';
  }
  return 'mixed_science';
};

const buildFormalNarratives = (ctx: {
  periodLabel: string;
  selectedYear: PerformaYear;
  selectedMonth: string;
  isAnnualReport: boolean;
  channelShare: { items: ChannelUploadShare[]; totalPosts: number };
  monthlyPostShare: MonthlyChannelSharePoint[];
  followerGrowth: FollowerChannelGrowth[];
  latestFollowersTotal: number;
  latestFollowersDateLabel: string;
  categoryStats: CategoryBreakdownItem[];
  heuristicStats: CategoryBreakdownItem[];
  pillarStats: PillarBreakdownItem[];
  engagementTotals: {
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    totalRespon: number;
    totalViews: number;
    totalPosts: number;
  };
  baseline2025: EngagementBaseline;
  top3Posts: TopResponPostEntry[];
  topViewsByChannel: ChannelTopViewsGroup[];
  erBenchmarks: ChannelErBenchmark[];
  sentimentSummary: SentimentSummaryResult;
  sentimenRows: SentimenPostRow[];
  dimensiSummary: ReturnType<typeof analyzeDimensiEntries>;
  produksiKawasan: ProduksiKawasanStats;
  externalDigest: ExternalMonitorDigest;
}): Record<ReportSectionId, string> => {
  const {
    periodLabel,
    selectedYear,
    selectedMonth,
    isAnnualReport,
    channelShare,
    monthlyPostShare,
    followerGrowth,
    latestFollowersTotal,
    latestFollowersDateLabel,
    categoryStats,
    baseline2025,
    top3Posts,
    topViewsByChannel,
    erBenchmarks,
    sentimentSummary,
    sentimenRows,
    dimensiSummary,
    produksiKawasan,
    externalDigest,
  } = ctx;

  const seed = hashSeed(`${selectedMonth}|${periodLabel}`);
  const isQuarter = selectedMonth.startsWith('quarter:');
  const isYearOrAll =
    selectedMonth === 'all' || selectedMonth.startsWith('year:');

  const periodText =
    selectedMonth === 'all'
      ? monthlyPostShare.length >= 2
        ? `${monthlyPostShare[0].label}–${monthlyPostShare[monthlyPostShare.length - 1].label} ${monthlyPostShare[0].monthKey.slice(0, 4)}`
        : 'keseluruhan periode berjalan'
      : selectedMonth.startsWith('year:')
        ? monthlyPostShare.length >= 2
          ? `${periodLabel} (${monthlyPostShare[0].label}–${monthlyPostShare[monthlyPostShare.length - 1].label})`
          : periodLabel
        : periodLabel;

  // -------------------------------------------------------------------------
  // 1. TREN PROPORSI POSTINGAN PER KANAL
  // -------------------------------------------------------------------------
  let proporsiKonten = `Belum terdapat data unggahan untuk periode ${periodText}.\n\nInsight: Data produksi pada periode ini belum cukup untuk membaca kecenderungan distribusi kanal.`;
  if (channelShare.totalPosts > 0) {
    const sorted = [...channelShare.items].sort((a, b) => b.posts - a.posts);
    const leader = sorted[0];
    const runnerUp = sorted[1];
    const trailer = sorted[sorted.length - 1];
    const spread = leader.pct - trailer.pct;

    if (monthlyPostShare.length >= 2) {
      const firstM = monthlyPostShare[0];
      const lastM = monthlyPostShare[monthlyPostShare.length - 1];
      const chMoves = [
        { label: 'Instagram', start: firstM.igPct, end: lastM.igPct, diff: lastM.igPct - firstM.igPct },
        { label: 'TikTok', start: firstM.tiktokPct, end: lastM.tiktokPct, diff: lastM.tiktokPct - firstM.tiktokPct },
        { label: 'X (Twitter)', start: firstM.xPct, end: lastM.xPct, diff: lastM.xPct - firstM.xPct },
        { label: 'Facebook BRIN', start: firstM.fbPct, end: lastM.fbPct, diff: lastM.fbPct - firstM.fbPct },
      ];
      const gainer = [...chMoves].sort((a, b) => b.diff - a.diff)[0];
      const dropper = [...chMoves].sort((a, b) => a.diff - b.diff)[0];

      const shiftSentence =
        Math.abs(gainer.diff) >= 4 || Math.abs(dropper.diff) >= 4
          ? `Secara lintas bulan, komposisi produksi bergerak ke arah penguatan ${gainer.label} dari ${fmtDec(gainer.start, 1)}% (${firstM.label}) menjadi ${fmtDec(gainer.end, 1)}% (${lastM.label}), beriringan dengan penyusutan porsi pada ${dropper.label} dari ${fmtDec(dropper.start, 1)}% menjadi ${fmtDec(dropper.end, 1)}%.`
          : `Sepanjang ${firstM.label}–${lastM.label}, ritme distribusi di empat kanal berlangsung stabil dengan rentang antarkanal hanya ${fmtDec(spread, 1)} poin persentase.`;

      let trendInsight = '';
      if (spread <= 5 && Math.abs(gainer.diff) < 3.5) {
        trendInsight = pickVariant(seed, 1, [
          `Insight: Keseimbangan porsi antara ${leader.label} (${fmtDec(leader.pct, 1)}%) dan ${trailer.label} (${fmtDec(trailer.pct, 1)}%) menandakan strategi publikasi selama ${periodText} masih bertumpu pada distribusi paralel lintas platform tanpa pemusatan kanal tertentu.`,
          `Insight: Selisih tipis antarempat kanal (${fmtDec(spread, 1)} poin) memperlihatkan pola kerja redaksional yang masih membagi kapasitas produksi secara merata, sehingga evaluasi efektivitas per platform menjadi kunci sebelum melakukan realokasi beban konten.`,
        ]);
      } else if (Math.abs(gainer.diff) >= 10 || spread >= 15) {
        trendInsight = pickVariant(seed, 2, [
          `Insight: Lonjakan porsi ${gainer.label} hingga ${fmtDec(gainer.end, 1)}% disertai pemangkasan tajam ${dropper.label} ke ${fmtDec(dropper.end, 1)}% menandai pergeseran strategi dari sebaran seragam menuju pemusatan aset pada kanal visual yang paling produktif menjangkau publik.`,
          `Insight: Peralihan bobot produksi menuju ${gainer.label} (+${fmtDec(gainer.diff, 1)} poin) bukan sekadar fluktuasi volume, melainkan konsolidasi sadar tim media sosial untuk mengurangi produksi di ${dropper.label} yang rasio interaksinya lebih rendah.`,
        ]);
      } else {
        trendInsight = pickVariant(seed, 3, [
          `Insight: Kenaikan bertahap porsi ${gainer.label} sejak ${firstM.label} disertai penyesuaian di ${dropper.label} menunjukkan kalibrasi awal prioritas distribusi ke kanal yang lebih responsif terhadap format visual dan video singkat.`,
          `Insight: Meski ${leader.label} dan ${runnerUp.label} masih berbagi porsi teratas, pergerakan +${fmtDec(gainer.diff, 1)} poin pada ${gainer.label} mengindikasikan mulai bergesernya fokus produksi dari sekadar kuantitas unggah ke efektivitas jangkauan kanal.`,
        ]);
      }

      proporsiKonten = `Sepanjang ${periodText}, total produksi mencapai ${fmtInt(channelShare.totalPosts)} unggahan lintas empat kanal dengan porsi terbesar pada ${leader.label} (${fmtDec(leader.pct, 1)}%, ${fmtInt(leader.posts)} unggahan) dan terendah pada ${trailer.label} (${fmtDec(trailer.pct, 1)}%, ${fmtInt(trailer.posts)} unggahan). ${shiftSentence}\n\n${trendInsight}`;
    } else {
      const breakdown = sorted
        .map((c) => `${c.label} ${fmtDec(c.pct, 1)}% (${fmtInt(c.posts)})`)
        .join(', ');

      let singleInsight = '';
      if (spread <= 4.5) {
        singleInsight = pickVariant(seed, 4, [
          `Insight: Sebaran unggahan pada ${periodText} nyaris seragam di seluruh kanal (rentang hanya ${fmtDec(spread, 1)} poin), yang mencerminkan pola unggah lintas platform secara simultan masih menjadi standar kerja utama.`,
          `Insight: Dengan porsi setiap kanal berkisar ${fmtDec(trailer.pct, 1)}%–${fmtDec(leader.pct, 1)}%, belum tampak diferensiasi intensitas publikasi antarkanal pada ${periodText}; penyesuaian format per platform berpeluang meningkatkan daya ungkit interaksi.`,
        ]);
      } else if (spread >= 15) {
        singleInsight = pickVariant(seed, 5, [
          `Insight: Pemusatan agresif pada ${leader.label} (${fmtDec(leader.pct, 1)}%) dan penyusutan ${trailer.label} hingga ${fmtDec(trailer.pct, 1)}% menunjukkan keputusan editorial yang tegas untuk memfokuskan energi produksi pada kanal berimbal hasil interaksi tertinggi.`,
          `Insight: Kesenjangan ${fmtDec(spread, 1)} poin antara ${leader.label} dan ${trailer.label} menandai transformasi alokasi konten yang sangat terarah, di mana kanal berbasis teks tidak lagi menjadi prioritas distribusi harian.`,
        ]);
      } else {
        singleInsight = pickVariant(seed, 6, [
          `Insight: Keunggulan ${leader.label} (${fmtDec(leader.pct, 1)}%) atas ${trailer.label} (${fmtDec(trailer.pct, 1)}%) memperlihatkan kecenderungan penebalan konten visual di ${leader.label} sambil menjaga kehadiran reguler pada kanal lainnya.`,
          `Insight: Proporsi ${leader.label} dan ${runnerUp.label} yang mendominasi separuh lebih produksi bulan ini menunjukkan prioritas jangkauan audiens visual, sementara ${trailer.label} mulai ditempatkan sebagai kanal pendukung selektif.`,
        ]);
      }

      proporsiKonten = `Pada periode ${periodText}, tercatat ${fmtInt(channelShare.totalPosts)} unggahan dengan komposisi ${breakdown}.\n\n${singleInsight}`;
    }
  }

  // -------------------------------------------------------------------------
  // 2. TREN PERTUMBUHAN FOLLOWERS (ANGKA AKTUAL)
  // -------------------------------------------------------------------------
  let pertumbuhanFollowers = `Belum tersedia data posisi followers aktual pada periode ${periodText}.\n\nInsight: Data posisi pengikut pada periode ini belum tersedia untuk membaca dinamika akuisisi audiens.`;
  const validFollowers = followerGrowth.filter(
    (f) => f.startVal !== null && f.endVal !== null
  );
  if (validFollowers.length > 0) {
    const netDelta = validFollowers.reduce((acc, f) => acc + (f.delta || 0), 0);
    const growers = validFollowers.filter((f) => (f.delta || 0) > 0);
    const flatChannels = validFollowers.filter((f) => (f.delta || 0) === 0);
    const decliners = validFollowers.filter((f) => (f.delta || 0) < 0);

    const growerTexts = growers.map(
      (f) =>
        `${f.label} (+${fmtInt(f.delta || 0)}; dari ${fmtInt(f.startVal || 0)} menjadi ${fmtInt(f.endVal || 0)} atau +${fmtDec(f.deltaPct || 0, 1)}%)`
    );
    const declinerTexts = decliners.map(
      (f) =>
        `${f.label} (${fmtInt(f.delta || 0)}; ${fmtInt(f.startVal || 0)} menjadi ${fmtInt(f.endVal || 0)})`
    );
    const flatTexts = flatChannels.map(
      (f) => `${f.label} (stagnan di ${fmtInt(f.endVal || 0)})`
    );

    const parts: string[] = [
      `Pada posisi terakhir (${latestFollowersDateLabel}), total audiens aktual gabungan empat kanal mencapai ${fmtInt(latestFollowersTotal)} followers dengan perubahan bersih ${netDelta >= 0 ? '+' : ''}${fmtInt(netDelta)} sejak awal periode.`,
    ];
    if (growerTexts.length > 0) {
      parts.push(`Pertumbuhan positif dicatatkan oleh ${joinIdList(growerTexts)}.`);
    }
    if (flatTexts.length > 0) {
      parts.push(`Sementara itu, ${joinIdList(flatTexts)} tercatat stagnan pada titik awal dan akhir periode.`);
    }
    if (declinerTexts.length > 0) {
      parts.push(
        `${growerTexts.length > 0 || flatTexts.length > 0 ? 'Di sisi lain, k' : 'K'}oreksi terjadi pada ${joinIdList(declinerTexts, 'serta')}.`
      );
    }

    const topAbsGrower = [...growers].sort((a, b) => (b.delta || 0) - (a.delta || 0))[0];
    const topPctGrower = [...growers].sort((a, b) => (b.deltaPct || 0) - (a.deltaPct || 0))[0];
    const topDecliner = [...decliners].sort((a, b) => (a.delta || 0) - (b.delta || 0))[0];

    let followerInsight = '';
    if (netDelta < 0 && decliners.length > 0) {
      followerInsight = `Insight: Kontraksi bersih sebesar ${fmtInt(netDelta)} followers memperlihatkan bahwa laju pelepasan pengikut di ${joinIdList(decliners.map((f) => f.label))} melampaui akuisisi baru${topAbsGrower ? ` di ${topAbsGrower.label}` : ''}, sehingga perbaikan kepercayaan audiens dan konsistensi format perlu diprioritaskan pada kanal yang terkoreksi.`;
    } else if (growers.length === 1 && flatChannels.length > 0) {
      followerInsight = `Insight: ${topAbsGrower.label} menjadi satu-satunya motor akuisisi audiens baru (+${fmtDec(topAbsGrower.deltaPct || 0, 1)}%) ketika ${joinIdList(flatChannels.map((f) => f.label))} stagnan serta ${joinIdList(decliners.map((f) => f.label))} menyusut; hal ini menegaskan daya dorong format video pendek di tengah kejenuhan kanal lama.`;
    } else if (growers.length > 0 && decliners.length > 0) {
      if (topPctGrower && topAbsGrower && topPctGrower.key !== topAbsGrower.key) {
        followerInsight = pickVariant(seed, 11, [
          `Insight: Meskipun ${topAbsGrower.label} menyumbang tambahan massa terbesar (+${fmtInt(topAbsGrower.delta || 0)}), ${topPctGrower.label} melaju paling cepat secara persentase (+${fmtDec(topPctGrower.deltaPct || 0, 1)}%), menandakan pergeseran minat audiens muda ke video vertikal sementara ${joinIdList(decliners.map((f) => f.label))} mengalami erosi basis lama.`,
          `Insight: Akuisisi bersih sebesar +${fmtInt(netDelta)} pengikut sepenuhnya ditopang oleh ekspansi ${topAbsGrower.label} dan akselerasi ${topPctGrower.label} (+${fmtDec(topPctGrower.deltaPct || 0, 1)}%), yang cukup menutupi penyusutan bertahap pada ${topDecliner?.label || 'kanal teks'}.`,
        ]);
      } else {
        followerInsight = pickVariant(seed, 12, [
          `Insight: Pertumbuhan terkonsentrasi pada ${joinIdList(growers.map((f) => f.label))} dengan ${topAbsGrower?.label} memimpin (+${fmtInt(topAbsGrower?.delta || 0)}), sedangkan penyusutan pada ${joinIdList(decliners.map((f) => f.label))} menunjukkan perlunya revitalisasi pendekatan topik agar tidak sekadar mendaur ulang rilis formal.`,
          `Insight: Polarisasi pertumbuhan kian jelas: kanal berbasis visual (${joinIdList(growers.map((f) => f.label))}) terus menarik pengikut organik, sementara ${joinIdList(decliners.map((f) => f.label))} kehilangan retensi sehingga perlu peran berbeda sebagai kanal informasi cepat dan klarifikasi isu.`,
        ]);
      }
    } else if (growers.length > 0) {
      followerInsight = `Insight: Pertumbuhan merata di seluruh kanal yang tumbuh (${joinIdList(growers.map((f) => f.label))}) menunjukkan penerimaan audiens yang sehat terhadap portofolio konten sepanjang ${periodText}.`;
    } else {
      followerInsight = `Insight: Tidak adanya pertumbuhan bersih pada periode ini menjadi sinyal perlunya penyegaran format visual dan relevansi topik di kanal utama.`;
    }

    pertumbuhanFollowers = `${parts.join(' ')}\n\n${followerInsight}`;
  }

  // -------------------------------------------------------------------------
  // 3. FREKUENSI PRODUKSI VS RESPON AUDIENS PER KATEGORI
  // -------------------------------------------------------------------------
  let kategoriVsRespon = `Belum tersedia data perbandingan kategori dan respon pada periode ${periodText}.\n\nInsight: Data kategori pada periode ini belum mencukupi untuk memetakan perilaku respon audiens.`;
  if (categoryStats.length > 0) {
    const byFreq = [...categoryStats].sort((a, b) => b.count - a.count);
    const byAvg = [...categoryStats].sort((a, b) => b.avgRespon - a.avgRespon);
    const topFreq = byFreq[0];
    const secondFreq = byFreq[1];
    const topEfficiency = byAvg[0];
    const lowEfficiency = byAvg[byAvg.length - 1];
    const effRatio = topEfficiency.avgRespon / Math.max(1, lowEfficiency.avgRespon);
    const isSameLeader = topFreq.name === topEfficiency.name;

    const gapText =
      secondFreq && secondFreq.avgRespon < topFreq.avgRespon * 0.5 && secondFreq.name !== lowEfficiency.name
        ? ` Di sisi lain, kategori ${secondFreq.name} diproduksi cukup sering (${fmtInt(secondFreq.count)} konten; ${fmtDec(secondFreq.sharePct, 1)}%), tetapi rata-rata responnya hanya ${fmtInt(secondFreq.avgRespon)} per konten.`
        : '';

    let catInsight = '';
    const effLower = topEfficiency.name.toLowerCase();
    if (isSameLeader) {
      catInsight = `Insight: Keselarasan terjadi ketika ${topFreq.name} sekaligus menjadi kategori paling produktif dan paling efisien (${fmtInt(topEfficiency.avgRespon)} respon/konten, ${fmtDec(effRatio, 1)}x lipat dibanding ${lowEfficiency.name}), membuktikan alokasi produksi pada ${periodText} tepat menyasar minat audiens.`;
    } else if (effLower.includes('pengumuman') || effLower.includes('informasi publik')) {
      catInsight = pickVariant(seed, 21, [
        `Insight: Efisiensi tertinggi pada ${topEfficiency.name} (${fmtDec(effRatio, 1)}x lipat dari ${lowEfficiency.name}) memperlihatkan bahwa publik BRIN paling aktif merespons konten bernilai guna langsung—seperti peluang magang, beasiswa, atau agenda publik—meski porsi produksinya masih di bawah ${topFreq.name}.`,
        `Insight: Meskipun ${topFreq.name} mendominasi volume unggahan (${fmtDec(topFreq.sharePct, 1)}%), daya tarik per konten justru dipimpin ${topEfficiency.name} (${fmtInt(topEfficiency.avgRespon)} respon/konten), menandakan kebutuhan informasi praktis dan layanan terbuka memiliki efek pengganda interaksi paling kuat.`,
      ]);
    } else if (effLower.includes('penemuan')) {
      catInsight = pickVariant(seed, 22, [
        `Insight: Kategori ${topEfficiency.name} mencatat daya tarik ${fmtDec(effRatio, 1)}x lebih tinggi dibanding ${lowEfficiency.name} meski frekuensinya terbatas (${fmtInt(topEfficiency.count)} konten), menegaskan bahwa publikasi temuan spesies dan invensi baru memiliki nilai kebanggaan serta potensi viralitas organik tertinggi.`,
        `Insight: Ketimpangan antara tingginya produksi ${topFreq.name} (${fmtInt(topFreq.count)} konten) dan tingginya efisiensi ${topEfficiency.name} (${fmtInt(topEfficiency.avgRespon)} respon/konten) menunjukkan bahwa pengemasan riset bernilai kebaruan jauh lebih efektif memicu interaksi dibanding liputan ${lowEfficiency.name.toLowerCase()}.`,
      ]);
    } else {
      catInsight = pickVariant(seed, 23, [
        `Insight: Perbedaan rasio interaksi hingga ${fmtDec(effRatio, 1)}x antara ${topEfficiency.name} dan ${lowEfficiency.name} mengonfirmasi bahwa audiens memilih berinteraksi pada topik riset terapan yang relevan dengan persoalan nyata, bukan pada publikasi seremonial berpola satu arah.`,
        `Insight: Tingginya rata-rata respon ${topEfficiency.name} (${fmtInt(topEfficiency.avgRespon)}/konten) dibanding rendahnya keterlibatan pada ${lowEfficiency.name} menjadi dasar untuk mengalihfungsikan konten seremonial menjadi cerita manfaat riset.`,
      ]);
    }

    kategoriVsRespon = `Produksi konten didominasi kategori ${topFreq.name} sebanyak ${fmtInt(topFreq.count)} konten (${fmtDec(topFreq.sharePct, 1)}%) yang menghimpun ${fmtDec(topFreq.responSharePct, 1)}% total respon audiens (rata-rata ${fmtInt(topFreq.avgRespon)} respon/konten). Dari sisi efisiensi interaksi, ${topEfficiency.name} mencatat rata-rata tertinggi sebesar ${fmtInt(topEfficiency.avgRespon)} respon/konten meski diproduksi ${fmtInt(topEfficiency.count)} kali (${fmtDec(topEfficiency.sharePct, 1)}%), sedangkan rata-rata terendah berada pada ${lowEfficiency.name} (${fmtInt(lowEfficiency.avgRespon)} respon/konten).${gapText}\n\n${catInsight}`;
  }

  // -------------------------------------------------------------------------
  // 4. TOP 3 KONTEN PEMICU RESPON AUDIENS
  // -------------------------------------------------------------------------
  let top3Konten = `Belum terdapat konten terukur pada periode ${periodText}.\n\nInsight: Belum ada konten yang dapat dibandingkan kinerjanya pada periode terpilih.`;
  if (top3Posts.length > 0) {
    const first = top3Posts[0];
    const second = top3Posts[1];
    const third = top3Posts[2];
    const others = [second, third]
      .filter(Boolean)
      .map((p) => `konten ${p.topic} (${p.category}, ${fmtInt(p.totalRespon)} respon)`)
      .join(' serta ');
    const ratio12 = second && second.totalRespon > 0 ? first.totalRespon / second.totalRespon : 1;
    const themeKind = classifyTop3Theme(top3Posts);
    const serviceTopicRef =
      top3Posts.find((p) =>
        /(magang|beasiswa|kemnaker|poltek|irifair)/i.test(p.topic)
      )?.topic || first.topic;

    let top3Insight = '';
    if (themeKind === 'editorial_crisis') {
      top3Insight = `Insight: Masuknya unggahan seremonial dan permohonan maaf ke jajaran puncak pada ${periodText} menandakan lonjakan interaksi tidak seluruhnya mencerminkan dukungan positif, melainkan tingginya atensi dan pengawasan audiens terhadap ketelitian konten lembaga.`;
    } else if (themeKind === 'expectation_debate') {
      top3Insight = `Insight: Masuknya konten bertema riset harian dan pengumuman jeda meteor ke jajaran tiga teratas menandai tingginya keterlibatan audiens yang sekaligus membawa perdebatan ekspektasi publik mengenai arah serta relevansi riset BRIN.`;
    } else if (themeKind === 'public_service') {
      top3Insight = pickVariant(seed, 31, [
        `Insight: Dominasi layanan publik seperti konten ${serviceTopicRef} di jajaran puncak menunjukkan bahwa akses langsung terhadap program pengembangan talenta dan informasi terbuka BRIN menjadi magnet interaksi serta simpan-bagikan paling kuat pada ${periodText}.`,
        `Insight: Tingginya respons terhadap unggahan informasi program dan peluang magang memperlihatkan pola perilaku audiens yang memanfaatkan kanal resmi BRIN sebagai rujukan utama kesempatan karier riset dan keterlibatan publik.`,
      ]);
    } else if (themeKind === 'disaster_sky') {
      top3Insight = ratio12 >= 2.2
        ? `Insight: Keunggulan mencolok konten ${first.topic} (${fmtDec(ratio12, 1)}x lipat di atas posisi kedua) menegaskan bahwa isu fenomena alam, cuaca ekstrem, dan mitigasi risiko langsung memicu lonjakan penyebaran organik jauh melampaui konten rutin.`
        : `Insight: Konsentrasi respon pada topik kebencanaan, iklim, dan fenomena astronomi membuktikan kepekaan audiens terhadap sains yang menjawab kekhawatiran aktual maupun momentum alam yang dapat diamati langsung.`;
    } else if (themeKind === 'biodiversity') {
      top3Insight = pickVariant(seed, 32, [
        `Insight: Menguatnya daya tarik bahasan kekayaan hayati dan penemuan lokal seperti konten ${first.topic} menunjukkan bahwa narasi kebanggaan ilmiah Nusantara sangat efektif memperluas jangkauan non-pengikut secara organik.`,
        `Insight: Tingginya interaksi pada topik flora-fauna dan jejak budaya lokal menandai kuatnya emosi positif audiens ketika riset BRIN mengangkat kekhasan biodiversitas Indonesia.`,
      ]);
    } else {
      top3Insight = ratio12 >= 2
        ? `Insight: Konten ${first.topic} mendominasi interaksi secara tunggal (${fmtInt(first.totalRespon)} respon), menunjukkan bahwa topik dengan pengemasan relevan terhadap kebutuhan publik mampu menciptakan efek bola salju di luar rata-rata unggahan harian.`
        : `Insight: Berimbangnya perolehan respon di antara tiga konten teratas memperlihatkan ketertarikan audiens yang merata antara inovasi terapan dan informasi publik berbasis manfaat nyata.`;
    }

    top3Konten = `Berdasarkan akumulasi seluruh metrik interaksi, posisi teratas ditempati konten ${first.topic} (${first.category}, ${first.dateRaw}) dengan ${fmtInt(first.totalRespon)} respon${first.totalViews > 0 ? ` dan ${fmtInt(first.totalViews)} penayangan` : ''}${others ? `, diikuti ${others}` : ''}.\n\n${top3Insight}`;
  }

  // -------------------------------------------------------------------------
  // 5. TOP VIEWS KONTEN PER KANAL (TOP 1, 2, 3)
  // -------------------------------------------------------------------------
  let topViewsKanal = `Belum tersedia data penayangan (views) per kanal pada periode ${periodText}.\n\nInsight: Data penayangan per kanal pada periode ini belum memadai untuk membandingkan daya jangkau konten teratas antarkanal.`;
  const activeViewChannels = topViewsByChannel.filter((g) => g.items.length > 0);
  if (activeViewChannels.length > 0) {
    const grandTotalViews = activeViewChannels.reduce(
      (acc, g) => acc + g.totalChannelViews,
      0
    );
    const byTotalViews = [...activeViewChannels].sort(
      (a, b) => b.totalChannelViews - a.totalChannelViews
    );
    const leadViewCh = byTotalViews[0];
    const leadViewShare =
      grandTotalViews > 0 ? (leadViewCh.totalChannelViews / grandTotalViews) * 100 : 0;

    // Dynamic analytical Insight for Top Views
    const top1Titles = activeViewChannels
      .map((g) => ({ key: g.key, label: g.label, item: g.items[0] }))
      .filter((x) => Boolean(x.item));
    const titleFreq = new Map<string, { raw: string; channels: string[] }>();
    for (const x of top1Titles) {
      const norm = x.item.topic.toLowerCase();
      const cur = titleFreq.get(norm) || { raw: x.item.topic, channels: [] };
      cur.channels.push(x.label);
      titleFreq.set(norm, cur);
    }
    const sharedTop1 = Array.from(titleFreq.values()).sort(
      (a, b) => b.channels.length - a.channels.length
    )[0];

    const xGroup = activeViewChannels.find((g) => g.key === 'x');
    const igGroup = activeViewChannels.find((g) => g.key === 'ig');
    const fbGroup = activeViewChannels.find((g) => g.key === 'fb');
    const tikGroup = activeViewChannels.find((g) => g.key === 'tiktok');

    const xTop1IsCrisis =
      xGroup?.items[0] &&
      /(permohonan maaf|pancasila)/i.test(xGroup.items[0].topic);
    const tikTopHasDebate = tikGroup?.items.some((i) =>
      /(cerita periset|rehat|kepo)/i.test(i.topic)
    );
    const metaServiceLead =
      igGroup?.items.some((i) => /(magang|beasiswa|kemnaker|irifair)/i.test(i.topic)) &&
      fbGroup?.items.some((i) => /(magang|beasiswa|kemnaker|irifair)/i.test(i.topic));

    let viewsInsight = '';
    if (xTop1IsCrisis && xGroup?.items[0]) {
      viewsInsight = `Insight: Tingginya penayangan puncak di ${xGroup.label} melalui konten ${xGroup.items[0].topic} (${fmtInt(xGroup.items[0].views)} views) menunjukkan bahwa unggahan klarifikasi atau isu sensitif menyedot perhatian impresi masif pada lini masa teks, kontras dengan ${igGroup?.label || 'Instagram'} dan ${fbGroup?.label || 'Facebook BRIN'} yang perolehan views tertingginya tetap ditopang konten layanan publik serta sains populer.`;
    } else if (sharedTop1 && sharedTop1.channels.length >= 2) {
      const otherLeader = top1Titles.find(
        (t) => t.item.topic.toLowerCase() !== sharedTop1.raw.toLowerCase()
      );
      const contrastClause = otherLeader
        ? ` Sementara itu, ${otherLeader.label} menempatkan konten ${otherLeader.item.topic} (${fmtInt(otherLeader.item.views)} views) di posisi puncak karena karakteristik audiensnya lebih responsif terhadap informasi spesifik kanal.`
        : '';
      viewsInsight = `Insight: Konten ${sharedTop1.raw} menembus peringkat pertama penayangan secara bersamaan di ${joinIdList(sharedTop1.channels)}, menandakan topik dengan daya tarik universal dan urgensi publik mampu menembus algoritma lintas platform sekaligus.${contrastClause}`;
    } else if (tikTopHasDebate && tikGroup?.items[0]) {
      viewsInsight = `Insight: Sebaran Top Views memperlihatkan perbedaan karakter algoritma per platform: ${tikGroup.label} mencatat jangkauan tinggi pada publikasi naratif yang juga memantik diskusi publik seperti konten ${tikGroup.items[0].topic} (${fmtInt(tikGroup.items[0].views)} views), sedangkan ${fbGroup?.label || 'Facebook BRIN'} dan ${igGroup?.label || 'Instagram'} lebih stabil mengonversi unggahan layanan serta riset visual menjadi penayangan tinggi.`;
    } else if (metaServiceLead) {
      viewsInsight = pickVariant(seed, 41, [
        `Insight: Dominasi informasi magang dan beasiswa pada Top 3 views di Instagram dan Facebook BRIN membuktikan konten berorientasi kebutuhan langsung masyarakat memiliki daya distribusi organik yang konsisten, sementara ${leadViewCh.label} menyumbang ${fmtDec(leadViewShare, 1)}% dari total penayangan periode ini.`,
        `Insight: Konsentrasi ${fmtDec(leadViewShare, 1)}% total penayangan pada ${leadViewCh.label} memperlihatkan kekuatan jangkauan algoritma pada kanal tersebut; menyelaraskan pengemasan konten layanan publik dan sains populer menjadi peluang untuk mengangkat trafik pada kanal berimpresi lebih rendah.`,
      ]);
    } else {
      viewsInsight = pickVariant(seed, 42, [
        `Insight: Perolehan views tertinggi pada ${periodText} bertumpu pada ${leadViewCh.label} (${fmtDec(leadViewShare, 1)}% pangsa penayangan), dengan perbedaan judul puncak antarkanal yang menegaskan perlunya penyesuaian kemasan topik agar sesuai preferensi konsumsi audiens di masing-masing platform.`,
        `Insight: Variasi peringkat Top 1–3 di keempat kanal membuktikan tidak ada satu format tunggal yang selalu unggul di seluruh platform—topik visual dan layanan informasi bekerja kuat di kanal Meta, sementara unggahan faktual ringkas mendongkrak jangkauan di kanal berbasis umpan cepat.`,
      ]);
    }

    topViewsKanal = viewsInsight;
  }

  // -------------------------------------------------------------------------
  // 5. ENGAGEMENT RATE RATA-RATA PER KANAL
  // -------------------------------------------------------------------------
  let engagementRate = `Belum tersedia data Engagement Rate pada periode ${periodText}.\n\nInsight: Data rasio interaksi pada periode ini belum memadai untuk evaluasi standar kanal.`;
  const validEr = erBenchmarks.filter((b) => b.avgEr !== null);
  if (validEr.length > 0) {
    const aboveList = validEr.filter((b) => b.status === 'Di Atas Batas Ideal');
    const withinList = validEr.filter((b) => b.status === 'Dalam Batas Ideal');
    const belowList = validEr.filter((b) => b.status === 'Di Bawah Batas Ideal');

    const fmtBench = (b: ChannelErBenchmark) =>
      `${b.label} (${fmtDec(b.avgEr || 0, 2)}%; ideal ${b.idealLabel})`;

    const segments: string[] = [];
    if (aboveList.length > 0) {
      segments.push(
        `Performa Engagement Rate rata-rata melampaui standar ideal pada ${joinIdList(aboveList.map(fmtBench))}`
      );
    }
    if (withinList.length > 0) {
      segments.push(
        `berada dalam rentang ideal pada ${joinIdList(withinList.map(fmtBench))}`
      );
    }
    if (belowList.length > 0) {
      segments.push(
        `${segments.length > 0 ? 'namun ' : ''}masih di bawah batas ideal pada ${joinIdList(belowList.map(fmtBench))}`
      );
    }

    // Cross-reference ER with channel sentiment & median skew for consultant-grade insight
    const highErToxicChannels = validEr.filter((b) => {
      if (b.status !== 'Di Atas Batas Ideal') return false;
      const chSent = sentimentSummary.byChannel.find((c) => c.label === b.label);
      return Boolean(chSent && chSent.total >= 30 && chSent.negPct >= 40);
    });
    const skewedChannels = validEr.filter(
      (b) =>
        b.avgEr !== null &&
        b.medianEr !== null &&
        b.medianEr > 0 &&
        b.avgEr > b.medianEr * 1.85
    );
    const topHealthyEr = [...aboveList]
      .filter((b) => !highErToxicChannels.some((t) => t.key === b.key))
      .sort((a, b) => (b.avgEr || 0) - (a.avgEr || 0))[0];

    const erInsightParts: string[] = [];
    if (highErToxicChannels.length > 0) {
      erInsightParts.push(
        `lonjakan ER di ${joinIdList(highErToxicChannels.map((b) => b.label))} perlu dibaca hati-hati karena bertautan dengan tingginya komentar negatif (di atas 40%), menandakan keterlibatan didorong oleh kritik atau polemik alih-alih keterikatan positif`
      );
    } else if (topHealthyEr) {
      const skewNote = skewedChannels.some((s) => s.key === topHealthyEr.key)
        ? `meski rata-ratanya banyak terdongkrak oleh segelintir unggahan viral (median ${fmtDec(topHealthyEr.medianEr || 0, 2)}%)`
        : `dengan distribusi performa yang konsisten di atas ambang ideal (median ${fmtDec(topHealthyEr.medianEr || 0, 2)}%)`;
      erInsightParts.push(
        `${joinIdList(aboveList.map((b) => b.label))} tampil sebagai kanal dengan kualitas interaksi tertinggi pada ${periodText}, ${skewNote}`
      );
    } else if (withinList.length > 0) {
      erInsightParts.push(
        `terjaganya ${joinIdList(withinList.map((b) => b.label))} di dalam rentang ideal menandakan keseimbangan yang sehat antara jangkauan konten dan respons aktif pengikut`
      );
    }

    if (belowList.length > 0) {
      const lowCh = belowList[0];
      if ((lowCh.avgEr || 0) < 0.3) {
        erInsightParts.push(
          `rendahnya ER ${lowCh.label} (${fmtDec(lowCh.avgEr || 0, 2)}%) memperlihatkan audiens pada kanal tersebut cenderung pasif terhadap unggahan repetitif dari kanal lain sehingga membutuhkan format utas ringkas atau sudut pandang dialogis tersendiri`
        );
      } else {
        erInsightParts.push(
          `capaian ${joinIdList(belowList.map((b) => b.label))} yang masih di bawah tolok ukur membutuhkan penyegaran pemantik visual dan ajakan diskusi agar interaksi tidak sekadar berupa tayangan pasif`
        );
      }
    }

    const erInsight =
      erInsightParts.length > 0
        ? `Insight: ${erInsightParts[0].charAt(0).toUpperCase()}${erInsightParts[0].slice(1)}${erInsightParts[1] ? `; sementara itu, ${erInsightParts[1]}` : ''}.`
        : `Insight: Keseimbangan tingkat interaksi di seluruh kanal mencerminkan penerimaan audiens yang stabil terhadap format konten berjalan.`;

    engagementRate = `${segments.join(', ')}.\n\n${erInsight}`;
  }

  // -------------------------------------------------------------------------
  // 6. SENTIMEN PERSENTASE & ANALISIS ISI POSITIF / NEGATIF (UPDATED)
  // -------------------------------------------------------------------------
  let sentimenIsi = `Belum terdapat data komentar pada periode ${periodText}.\n\nInsight: Belum tersedia basis komentar untuk mengevaluasi persepsi audiens pada periode ini.`;
  if (sentimentSummary.totalComments > 0) {
    const posTopPosts = [...sentimenRows]
      .filter((s) => s.totalPos > 0)
      .sort((a, b) => b.totalPos - a.totalPos)
      .slice(0, 2)
      .map((s) => `konten ${cleanTitle(s.title)}`);
    const negTopPosts = [...sentimenRows]
      .filter((s) => s.totalNeg > 0)
      .sort((a, b) => b.totalNeg - a.totalNeg)
      .slice(0, 2)
      .map((s) => `konten ${cleanTitle(s.title)}`);

    // Channels inside active period with highest negative & positive rates
    const activeChSent = sentimentSummary.byChannel.filter((c) => c.total >= 15);
    const highestNegCh = [...activeChSent].sort((a, b) => b.negPct - a.negPct)[0];
    const highestPosCh = [...activeChSent].sort((a, b) => b.posPct - a.posPct)[0];

    // Spike months inside the active period (for quarterly / annual / all periods)
    const scopedMonths = sentimentSummary.monthlyTrend.filter((m) =>
      selectedMonth === 'all' ? true : matchesPeriodFilter(m.monthKey, selectedMonth)
    );
    const negSpikeMonths = [...scopedMonths]
      .filter((m) => m.negPct >= 25)
      .sort((a, b) => b.neg - a.neg);
    const negMonthsText =
      scopedMonths.length >= 2 && negSpikeMonths.length > 0
        ? negSpikeMonths
            .slice(0, 2)
            .map((m) => `${m.label} (${fmtDec(m.negPct, 1)}%, ${fmtInt(m.neg)} komentar)`)
            .join(' dan ')
        : '';

    // When multiple spike months exist (e.g. Jun & Agu), cite the top negative post from distinct spike months
    const representativeNegPosts =
      negSpikeMonths.length >= 2
        ? negSpikeMonths
            .slice(0, 2)
            .map((m) => {
              const topForM = [...sentimenRows]
                .filter((s) => s.monthKey === m.monthKey && s.totalNeg > 0)
                .sort((a, b) => b.totalNeg - a.totalNeg)[0];
              return topForM ? `konten ${cleanTitle(topForM.title)} (${m.label})` : null;
            })
            .filter((x): x is string => Boolean(x))
        : negTopPosts;

    const dimNegTop = dimensiSummary.dimensionBreakdown
      .filter((d) => d.neg > 0 && d.dimension !== 'Kritik & Skeptisisme Umum')
      .sort((a, b) => b.neg - a.neg)
      .slice(0, 2)
      .map((d) => d.dimension.toLowerCase());

    const dimPosTop = dimensiSummary.dimensionBreakdown
      .filter((d) => d.pos > 0 && d.dimension !== 'Dukungan & Respons Positif Umum')
      .sort((a, b) => b.pos - a.pos)
      .slice(0, 2)
      .map((d) => d.dimension.toLowerCase());

    const posSubstance =
      posTopPosts.length > 0
        ? `Komentar positif terutama didorong oleh ${posTopPosts.join(' dan ')}${dimPosTop.length > 0 ? `, dengan fokus dukungan pada ${dimPosTop.join(' serta ')}` : ''}.`
        : 'Komentar positif berpusat pada apresiasi terhadap konten edukasi dan capaian riset BRIN.';

    let negSubstance = '';
    if (sentimentSummary.negPct < 5) {
      negSubstance =
        negTopPosts.length > 0
          ? `Sementara itu, komentar negatif berada pada level minimal (${fmtInt(sentimentSummary.totalNeg)} komentar) dan hanya muncul terbatas pada ${negTopPosts.join(' dan ')}.`
          : `Sementara itu, komentar negatif berada pada level sangat rendah (${fmtInt(sentimentSummary.totalNeg)} komentar) tanpa isu spesifik yang menguat.`;
    } else if (representativeNegPosts.length > 0) {
      negSubstance = `Sebaliknya, komentar negatif terpusat pada ${representativeNegPosts.join(' serta ')}${negMonthsText ? `, yang memicu lonjakan bulanan pada ${negMonthsText}` : ''}${dimNegTop.length > 0 ? `, dengan substansi sorotan utama pada ${dimNegTop.join(' dan ')}` : ''}.`;
    } else {
      negSubstance =
        'Sementara itu, komentar negatif relatif tersebar pada skeptisisme umum tanpa konsentrasi di satu unggahan.';
    }

    // Dynamic, regime-accurate Insight for Section 6
    const nonNegPct = sentimentSummary.posPct + sentimentSummary.netPct;
    const negWordsJoined = dimensiSummary.topNegativeThemes
      .slice(0, 5)
      .map((w) => w.word)
      .join(' ');
    const isScaleBudgetCritique =
      /(keripik|kripik|genteng|sepatu|rudal|roket|triliun|umkm|industri|anggaran|bikin)/.test(
        `${negTopPosts.join(' ').toLowerCase()} ${negWordsJoined}`
      ) ||
      negTopPosts.some((t) => /cerita periset|kepo|rehat|meteor/i.test(t));
    const isCeremonialAiCrisis = negTopPosts.some((t) =>
      /pancasila|permohonan maaf/i.test(t)
    );

    let sentimenInsight = '';
    if (sentimentSummary.negPct >= 40) {
      // High negative dominance (e.g. Jun 59.9%, Aug 52.8%, Q2 46.9%)
      if (isCeremonialAiCrisis) {
        sentimenInsight = isQuarter
          ? `Insight: Tekanan negatif kuartalan sebesar ${fmtDec(sentimentSummary.negPct, 1)}% di ${periodText} mencerminkan krisis reputasi akibat kekeliruan visual pada unggahan hari besar yang meluas di ${highestNegCh ? `${highestNegCh.label} (${fmtDec(highestNegCh.negPct, 1)}%)` : 'berbagai kanal'}, menegaskan perlunya lapis verifikasi editorial sebelum konten seremonial dipublikasikan.`
          : `Insight: Dominasi komentar negatif hingga ${fmtDec(sentimentSummary.negPct, 1)}% pada ${periodText} mencerminkan krisis kepercayaan akibat kekeliruan ketelitian pada konten simbol kenegaraan yang merembet lintas kanal (${highestNegCh ? `terutama ${highestNegCh.label} sebesar ${fmtDec(highestNegCh.negPct, 1)}%` : 'lintas platform'}), sehingga pengawasan mutu editorial pra-tayang menjadi keharusan mutlak sebelum mengunggah konten seremonial.`;
      } else if (isScaleBudgetCritique) {
        const igCh = activeChSent.find((c) => c.label === 'Instagram');
        const channelContrast =
          igCh && highestNegCh && highestNegCh.label !== 'Instagram' && igCh.posPct >= 20
            ? ` Ketimpangan tajam tampak antarkanal: sementara ${highestNegCh.label} mencatat ${fmtDec(highestNegCh.negPct, 1)}% negatif, Instagram masih mempertahankan ${fmtDec(igCh.posPct, 1)}% komentar positif pada topik ketahanan bencana dan profil periset.`
            : '';
        sentimenInsight = `Insight: Lonjakan komentar negatif ke ${fmtDec(sentimentSummary.negPct, 1)}% (${highestNegCh ? `paling tajam di ${highestNegCh.label} sebesar ${fmtDec(highestNegCh.negPct, 1)}%` : ''}) dipicu oleh kesenjangan ekspektasi publik—warganet mempertanyakan relevansi anggaran riset terhadap produk olahan/UMKM yang dianggap sederhana dan menuntut pembuktian hilirisasi teknologi berdaya saing tinggi.${channelContrast}`;
      } else {
        sentimenInsight = `Insight: Tingginya porsi komentar negatif (${fmtDec(sentimentSummary.negPct, 1)}%), terutama di ${highestNegCh?.label || 'kanal aktif'} (${fmtDec(highestNegCh?.negPct || 0, 1)}%), menandakan tekanan reputasi yang membutuhkan penyesuaian narasi dan respons klarifikasi langsung pada unggahan pemicu.`;
      }
    } else if (sentimentSummary.negPct >= 20) {
      // Elevated negative (e.g. Q3 33.1%, All 31.9%)
      const quietMonths = scopedMonths.filter((m) => m.negPct < 10);
      if (negSpikeMonths.length > 0 && quietMonths.length > 0) {
        const spikeInline = negSpikeMonths
          .slice(0, 2)
          .map((m) => `${m.label} sebesar ${fmtDec(m.negPct, 1)}%`)
          .join(' dan ');
        sentimenInsight = `Insight: Angka negatif agregat ${fmtDec(sentimentSummary.negPct, 1)}% sepanjang ${periodText} tidak berlangsung merata, melainkan ditarik oleh ${negSpikeMonths.length} bulan bertekanan tinggi (${spikeInline}) di tengah ${quietMonths.length} bulan lainnya yang kondusif (<10% negatif); pola episodik ini menunjukkan publik tetap menghargai kapasitas sains BRIN selama isu tata kelola, skala hilirisasi, dan ketelitian editorial terjaga.`;
      } else {
        sentimenInsight = `Insight: Tekanan negatif sebesar ${fmtDec(sentimentSummary.negPct, 1)}% (${highestNegCh ? `terpusat di ${highestNegCh.label} ${fmtDec(highestNegCh.negPct, 1)}%` : 'pada kanal utama'}) menuntut penguatan narasi dampak ekonomi-industri riset agar diskusi di kolom komentar tidak terjebak pada keraguan efektivitas kelembagaan.`;
      }
    } else if (sentimentSummary.negPct >= 8) {
      // Moderate / topic-driven friction (e.g. Feb 9.9%, Mar 12.6%, Q1 10.5%)
      sentimenInsight = pickVariant(seed, 51, [
        `Insight: Meski komentar non-negatif bertahan kuat di angka ${fmtDec(nonNegPct, 1)}%, munculnya friksi ${fmtDec(sentimentSummary.negPct, 1)}%${highestNegCh ? ` (tertinggi pada ${highestNegCh.label} ${fmtDec(highestNegCh.negPct, 1)}%)` : ''} berakar pada kecemasan dan skeptisisme warganet terhadap topik ${negTopPosts[0] || 'isu strategis'}, bukan penolakan terhadap institusi secara umum.`,
        `Insight: Dengan komposisi positif-netral ${fmtDec(nonNegPct, 1)}%, komentar negatif (${fmtDec(sentimentSummary.negPct, 1)}%) masih berada pada batas wajar diskusi publik seputar kesiapsiagaan risiko dan kemandirian teknologi yang justru membuka ruang edukasi berbasis data.`,
      ]);
    } else {
      // Very healthy / positive dominant (e.g. Jan 3.8%, Apr 1.5%, Mei 3.7%, Jul 1.7%, Sep 7.0%, Okt 6.8%, Nov 0.7%, Q4 3.6%)
      if (sentimentSummary.posPct >= 25) {
        sentimenInsight = `Insight: Lonjakan komentar positif hingga ${fmtDec(sentimentSummary.posPct, 1)}% disertai minimnya kritik (${fmtDec(sentimentSummary.negPct, 1)}%)—terutama di ${highestPosCh?.label || 'Instagram'} (${fmtDec(highestPosCh?.posPct || 0, 1)}% positif)—membuktikan bahwa publikasi solusi riset aplikatif yang menjawab persoalan nyata warga langsung memanen dukungan aktif tanpa resistensi berarti.`;
      } else {
        sentimenInsight = pickVariant(seed, 52, [
          `Insight: Dominasi respon netral-informatif (${fmtDec(sentimentSummary.netPct, 1)}%) dan rendahnya komentar negatif (${fmtDec(sentimentSummary.negPct, 1)}%) selama ${periodText} mencerminkan penerimaan publik yang stabil dan kondusif, sehingga peluang berikutnya terletak pada konversi pembaca netral menjadi pendukung aktif lewat cerita manfaat yang lebih membumi.`,
          `Insight: Tekanan kritik sangat terkendali di bawah ${fmtDec(Math.ceil(sentimentSummary.negPct), 0)}% dengan komentar positif ${fmtDec(sentimentSummary.posPct, 1)}% (${highestPosCh ? `terkuat di ${highestPosCh.label} ${fmtDec(highestPosCh.posPct, 1)}%` : ''}), menandakan kesesuaian antara topik edukatif-solutif yang ditayangkan dan ekspektasi audiens.`,
        ]);
      }
    }

    const note2025 =
      selectedYear === '2025'
        ? ' Catatan: pencatatan kuantitas sentimen tahun 2025 dimulai sejak Agustus 2025 (worksheet Sentimen start Agt).'
        : '';
    sentimenIsi = `Dari ${fmtInt(sentimentSummary.totalComments)} komentar terklasifikasi pada ${periodText}, komposisi komentar terdiri atas Positif ${fmtDec(sentimentSummary.posPct, 1)}% (${fmtInt(sentimentSummary.totalPos)}), Netral ${fmtDec(sentimentSummary.netPct, 1)}% (${fmtInt(sentimentSummary.totalNet)}), dan Negatif ${fmtDec(sentimentSummary.negPct, 1)}% (${fmtInt(sentimentSummary.totalNeg)}). ${posSubstance} ${negSubstance}${note2025}\n\n${sentimenInsight}`;
  }

  // -------------------------------------------------------------------------
  // 7. ANALISIS RINGKAS MONITOR EKSTERNAL (HOLISTIK)
  // -------------------------------------------------------------------------
  let monitorEksternal =
    'Data Monitor Eksternal belum tersinkronisasi untuk dirangkum bersama performa kanal resmi BRIN.\n\nInsight: Sinkronkan data Monitor Eksternal untuk membaca keterkaitan antara konten resmi BRIN dan pembicaraan media luar.';
  if (externalDigest.hasData) {
    const topTopicA = externalDigest.topTopics[0];
    const topTopicB = externalDigest.topTopics[1];
    const topicText = topTopicB
      ? `klaster ${topTopicA.topic} (${fmtDec(topTopicA.pct, 0)}%) dan ${topTopicB.topic} (${fmtDec(topTopicB.pct, 0)}%)`
      : topTopicA
        ? `klaster ${topTopicA.topic} (${fmtDec(topTopicA.pct, 0)}%)`
        : 'isu riset dan kelembagaan';
    const mediaText =
      externalDigest.topMedia.length > 0
        ? `Media berita paling aktif meliputi ${externalDigest.topMedia
            .slice(0, 3)
            .map((m) => `${m.name} (${m.count})`)
            .join(', ')}`
        : 'Pemberitaan media massa berlangsung tersebar';
    const platText =
      externalDigest.topPlatforms.length > 0
        ? `dengan kanal media sosial eksternal teraktif ${externalDigest.topPlatforms
            .slice(0, 2)
            .map((p) => `${p.name} (${p.count})`)
            .join(' dan ')}`
        : '';

    const dominantInternalCat = [...categoryStats].sort(
      (a, b) => b.avgRespon - a.avgRespon
    )[0];

    let holisticInsight = '';
    if (!externalDigest.isPeriodAligned) {
      holisticInsight = `Insight: Karena rekaman Monitor Eksternal yang tersedia saat ini merujuk pada jendela pantauan ${externalDigest.periodLabel} (${fmtDec(externalDigest.sentimentPct.Positif, 1)}% positif, ${fmtDec(externalDigest.sentimentPct.Negatif, 1)}% negatif), pembacaan holistik berfungsi sebagai pembanding reputasi terkini—menunjukkan ruang media luar relatif stabil pada klaster ${topTopicA?.topic || 'riset'}, sementara dinamika kritik di kolom komentar kanal resmi pada ${periodText} lebih dipengaruhi isu spesifik internal konten.`;
    } else if (
      sentimentSummary.totalComments > 0 &&
      sentimentSummary.negPct >= 25 &&
      externalDigest.sentimentPct.Negatif < 15
    ) {
      holisticInsight = `Insight: Terdapat asimetri persepsi yang jelas antara ruang eksternal dan internal: di media luar, eksposur BRIN tetap kondusif (hanya ${fmtDec(externalDigest.sentimentPct.Negatif, 1)}% negatif dengan dominasi ${topTopicA?.topic || 'riset'}), sedangkan kritik keras (${fmtDec(sentimentSummary.negPct, 1)}% negatif) terkonsentrasi di kolom komentar media sosial resmi—menandakan persoalan utama berada pada strategi pengemasan dan dialog audiens digital, bukan krisis di media massa.`;
    } else if (dominantInternalCat) {
      holisticInsight = pickVariant(seed, 61, [
        `Insight: Dominasi pemberitaan eksternal pada klaster ${topTopicA?.topic || 'riset'} (${fmtDec(topTopicA?.pct || 0, 0)}%) berjalan seiring dengan tingginya daya respon audiens internal pada kategori ${dominantInternalCat.name}, sehingga sinkronisasi rilis media massa dan konten visual medsos menjadi pengungkit reputasi paling efektif.`,
        `Insight: Kuatnya porsi sumber eksternal (${externalDigest.externalSourcePct}%) dengan sentimen non-negatif ${fmtDec(externalDigest.sentimentPct.Positif + externalDigest.sentimentPct.Netral, 1)}% mengonfirmasi legitimasi BRIN di mata media luar; mengaitkan narasi ${dominantInternalCat.name} dengan klaster ${topTopicA?.topic || 'inovasi'} akan memperluas gaung kedua kanal sekaligus.`,
      ]);
    } else {
      holisticInsight = `Insight: Kesamaan arah antara topik dominan di media eksternal dan tingginya sentimen non-negatif menunjukkan ruang publik masih terbuka terhadap narasi riset serta inovasi BRIN.`;
    }

    const scopeNote = externalDigest.isPeriodAligned
      ? `Pada pantauan Monitor Eksternal (${externalDigest.periodLabel})`
      : `Sebagai pembanding eksternal terkini (pantauan ${externalDigest.periodLabel})`;

    monitorEksternal = `${scopeNote}, terhimpun ${fmtInt(externalDigest.totalRelevant)} eksposur relevan (${fmtInt(externalDigest.beritaCount)} berita dan ${fmtInt(externalDigest.medsosCount)} konten medsos; ${externalDigest.externalSourcePct}% bersumber dari pihak eksternal BRIN). Pembicaraan paling banyak mengerucut pada ${topicText}, dengan distribusi sentimen Positif ${fmtDec(externalDigest.sentimentPct.Positif, 1)}%, Netral ${fmtDec(externalDigest.sentimentPct.Netral, 1)}%, dan Negatif ${fmtDec(externalDigest.sentimentPct.Negatif, 1)}%. ${mediaText}${platText ? ` ${platText}` : ''}.\n\n${holisticInsight}`;
  }

  // -------------------------------------------------------------------------
  // 8. PRODUKSI, KONTRIBUSI KAWASAN & ORGANISASI RISET / KEDEPUTIAN
  // -------------------------------------------------------------------------
  let produksiKawasanText = `Belum tersedia rincian skema produksi, humas kawasan, serta Organisasi Riset/Kedeputian pada periode ${periodText}.\n\nInsight: Kelengkapan pencatatan kolom produksi, kawasan, dan unit kerja diperlukan untuk memetakan sebaran kolaborasi konten BRIN.`;
  if (
    produksiKawasan.produksiRecordedTotal > 0 ||
    produksiKawasan.kawasanItems.length > 0 ||
    produksiKawasan.unitItems.length > 0
  ) {
    const intItem = produksiKawasan.produksiItems.find((i) => i.key === 'Internal');
    const kolItem = produksiKawasan.produksiItems.find((i) => i.key === 'Kolaborasi');
    const eksItem = produksiKawasan.produksiItems.find((i) => i.key === 'Eksternal');

    const prodParts: string[] = [];
    if (produksiKawasan.produksiRecordedTotal > 0 && intItem && kolItem && eksItem) {
      prodParts.push(
        `Dari sisi skema produksi pada ${periodText}, konten Internal (BKPUK dan Humas di bawah BKPUK) mendominasi sebesar ${fmtDec(intItem.pct, 1)}%, diikuti skema Kolaborasi bersama unit lain di luar BKPUK sebesar ${fmtDec(kolItem.pct, 1)}%, serta skema Eksternal (diproduksi oleh eksternal BRIN) sebesar ${fmtDec(eksItem.pct, 1)}%.`
      );
    }

    // Kawasan strictly percentage only — no raw content counts
    if (produksiKawasan.kawasanItems.length > 0) {
      const topKawasan = produksiKawasan.kawasanItems.slice(0, 3);
      const kawStr = joinIdList(
        topKawasan.map((k) => `${k.name} (${fmtDec(k.pct, 1)}%)`)
      );
      prodParts.push(
        `Pada kontribusi humas kawasan, porsi keterlibatan terbesar berasal dari ${kawStr}.`
      );
    }

    // OR & Kedeputian strictly percentage for production share, and avgRespon for AZ
    const topShareUnit = produksiKawasan.unitItems[0];
    const secondShareUnit = produksiKawasan.unitItems[1];
    const topResponUnit = produksiKawasan.unitByAvgRespon[0];
    const secondResponUnit = produksiKawasan.unitByAvgRespon[1];
    if (topShareUnit && topResponUnit) {
      const shareStr = secondShareUnit
        ? `${topShareUnit.name} (${fmtDec(topShareUnit.sharePct, 1)}%) dan ${secondShareUnit.name} (${fmtDec(secondShareUnit.sharePct, 1)}%)`
        : `${topShareUnit.name} (${fmtDec(topShareUnit.sharePct, 1)}%)`;
      const responStr = secondResponUnit
        ? `${topResponUnit.name} (rata-rata ${fmtInt(topResponUnit.avgRespon)} respon/konten) dan ${secondResponUnit.name} (${fmtInt(secondResponUnit.avgRespon)} respon/konten)`
        : `${topResponUnit.name} (rata-rata ${fmtInt(topResponUnit.avgRespon)} respon/konten)`;
      prodParts.push(
        `Berdasarkan keterlibatan Organisasi Riset dan Kedeputian, porsi produksi terbesar disumbangkan oleh ${shareStr}, sedangkan rata-rata respon audiens tertinggi dicapai oleh konten dari ${responStr}.`
      );
    }

    // Dynamic analytical Insight
    const collabExtPct = (kolItem?.pct || 0) + (eksItem?.pct || 0);
    const topKawShare = produksiKawasan.kawasanItems[0];
    const top3KawSum = produksiKawasan.kawasanItems
      .slice(0, 3)
      .reduce((acc, k) => acc + k.pct, 0);

    let prodInsight = '';
    if (
      topShareUnit &&
      topResponUnit &&
      topShareUnit.name !== topResponUnit.name &&
      topResponUnit.avgRespon > topShareUnit.avgRespon * 1.35
    ) {
      prodInsight = `Insight: Terdapat kesenjangan produktivitas terhadap daya tarik audiens antarunit kerja—${topShareUnit.name} memimpin porsi pasokan konten (${fmtDec(topShareUnit.sharePct, 1)}%), namun rata-rata respon tertinggi justru diraih oleh ${topResponUnit.name} (${fmtInt(topResponUnit.avgRespon)} respon/konten vs ${fmtInt(topShareUnit.avgRespon)} pada ${topShareUnit.name}); memperluas skema kolaborasi dengan ${topResponUnit.name} serta mengoptimalkan peran humas kawasan (${topKawShare ? `${topKawShare.name} ${fmtDec(topKawShare.pct, 1)}%` : 'wilayah aktif'}) dapat meningkatkan efektivitas interaksi tanpa membebani kapasitas produksi internal (${fmtDec(intItem?.pct || 0, 1)}%).`;
    } else if (collabExtPct >= 20) {
      prodInsight = `Insight: Porsi Kolaborasi dan Eksternal yang menembus ${fmtDec(collabExtPct, 1)}% menunjukkan ekosistem produksi konten bersama unit riset dan mitra eksternal berjalan cukup aktif; menyelaraskan distribusi humas kawasan (${top3KawSum > 0 ? `3 kawasan teratas menyumbang ${fmtDec(top3KawSum, 1)}%` : 'lintas wilayah'}) akan memperkaya variasi substansi sains dari daerah.`;
    } else {
      prodInsight = pickVariant(seed, 71, [
        `Insight: Dominasi produksi Internal (${fmtDec(intItem?.pct || 0, 1)}%) disertai terpusatnya kontribusi kawasan pada ${topKawShare ? `${topKawShare.name} (${fmtDec(topKawShare.pct, 1)}%)` : 'kawasan utama'} menandakan peran BKPUK masih menjadi tulang punggung utama; mendorong pelibatan lebih merata dari kawasan lain serta unit periset berdaya respon tinggi seperti ${topResponUnit?.name || 'OR unggulan'} menjadi kunci memperluas jangkauan organik.`,
        `Insight: Pola keterlibatan kawasan (${top3KawSum > 0 ? `tiga kawasan teratas menghimpun ${fmtDec(top3KawSum, 1)}% porsi` : 'terkonsentrasi'}) dan tingginya daya respon ${topResponUnit?.name || 'unit riset teratas'} memperlihatkan bahwa penguatan konten berbasis kepakaran OR/Kedeputian melalui skema Kolaborasi dan Eksternal berpotensi mendongkrak interaksi melampaui pola produksi rutin internal.`,
      ]);
    }

    produksiKawasanText = `${prodParts.join(' ')}\n\n${prodInsight}`;
  }

  // -------------------------------------------------------------------------
  // 10. TEMUAN PENTING (PERSPEKTIF KONSULTAN KOMUNIKASI DIGITAL)
  // -------------------------------------------------------------------------
  const { heuristicStats, pillarStats, engagementTotals } = ctx;
  const pctDelta = (curr: number, base: number): number =>
    base > 0 ? ((curr - base) / base) * 100 : 0;

  const likesYoY = pctDelta(engagementTotals.likes, baseline2025.likes);
  const commentsYoY = pctDelta(
    engagementTotals.comments,
    baseline2025.comments
  );
  const sharesYoY = pctDelta(
    engagementTotals.shares,
    baseline2025.shares
  );
  const savesYoY = pctDelta(engagementTotals.saves, baseline2025.saves);

  const fmtSignedPct = (val: number): string =>
    `${val >= 0 ? '+' : ''}${fmtDec(val, 1)}%`;

  const topPillarByAvg = [...pillarStats].sort((a, b) => b.avgRespon - a.avgRespon)[0];
  const eduPillar = pillarStats.find((p) => p.key === 'edukasi_sains');
  const infoPillar = pillarStats.find((p) => p.key === 'informasi');
  const repPillar = pillarStats.find((p) => p.key === 'reputasi');

  const fungsionalHeu = heuristicStats.find((h) =>
    h.name.toLowerCase().includes('fungsional')
  );
  const viralHeu = heuristicStats.find((h) =>
    h.name.toLowerCase().includes('viral') || h.name.toLowerCase().includes('kritis')
  );
  const popHeu = heuristicStats.find((h) =>
    h.name.toLowerCase().includes('budaya pop') || h.name.toLowerCase().includes('pop')
  );

  const growingCh = followerGrowth.filter((f) => (f.delta || 0) > 0);
  const decliningCh = followerGrowth.filter((f) => (f.delta || 0) < 0);
  const igGrowth = followerGrowth.find((f) => f.key === 'ig');
  const tiktokGrowth = followerGrowth.find((f) => f.key === 'tiktok');
  const xGrowth = followerGrowth.find((f) => f.key === 'x');
  const fbGrowth = followerGrowth.find((f) => f.key === 'fb');

  const intProd = produksiKawasan.produksiItems.find((i) => i.key === 'Internal');
  const kolProd = produksiKawasan.produksiItems.find((i) => i.key === 'Kolaborasi');
  const eksProd = produksiKawasan.produksiItems.find((i) => i.key === 'Eksternal');
  const topProdUnit = produksiKawasan.unitItems[0];
  const topAvgUnit = produksiKawasan.unitByAvgRespon[0];
  const topKaw = produksiKawasan.kawasanItems[0];

  const rawTemuanLines: string[] = [];

  if (isAnnualReport && selectedYear !== '2025') {
    rawTemuanLines.push(
      `**Lompatan Kualitas Interaksi Melampaui Sekadar Jangkauan**: Dibandingkan baseline 2025, sinyal keterlibatan bernilai tinggi melonjak tajam—Komentar ${fmtSignedPct(commentsYoY)}, Bagikan (Share) ${fmtSignedPct(sharesYoY)}, dan Simpan (Save) ${fmtSignedPct(savesYoY)}, melampaui pertumbuhan Suka (${fmtSignedPct(likesYoY)}). Artinya, audiens tidak hanya melihat lewat, tetapi mulai menjadikan konten BRIN sebagai rujukan yang layak didiskusikan, disimpan, dan disebarkan.`
    );
  }

  if (eduPillar && repPillar) {
    const gapText =
      repPillar.avgRespon > 0
        ? ` (${fmtDec(eduPillar.avgRespon / repPillar.avgRespon, 1)}× lebih tinggi dari Pilar Reputasi)`
        : '';
    rawTemuanLines.push(
      `**Ketimpangan Efektivitas Antar-Pilar Konten**: Pilar ${topPillarByAvg?.name || 'Edukasi Sains'} menjadi motor daya tarik utama (rata-rata ${fmtInt(topPillarByAvg?.avgRespon || 0)} respon/konten)${infoPillar ? `, sementara Pilar Informasi mencatat ${fmtInt(infoPillar.avgRespon)} respon/konten` : ''}. Sebaliknya, Pilar Reputasi menyumbang ${fmtDec(repPillar.sharePct, 1)}% porsi produksi namun hanya menghasilkan rata-rata ${fmtInt(repPillar.avgRespon)} respon/konten${gapText}, mengindikasikan kejenuhan audiens terhadap konten seremonial/ucapan konvensional.`
    );
  } else if (topPillarByAvg) {
    rawTemuanLines.push(
      `**Dominasi Pilar Konten Bernilai Edukasi & Informasi**: Pilar ${topPillarByAvg.name} mencatat rata-rata respon tertinggi sebesar ${fmtInt(topPillarByAvg.avgRespon)} respon/konten (${fmtDec(topPillarByAvg.sharePct, 1)}% porsi produksi), menegaskan minat audiens digital BRIN pada substansi pengetahuan yang konkret dan relevan.`
    );
  }

  if (viralHeu && fungsionalHeu && fungsionalHeu.avgRespon > 0) {
    const mult = viralHeu.avgRespon / fungsionalHeu.avgRespon;
    const popPart =
      popHeu && popHeu.avgRespon > 0
        ? ` dan Budaya Pop rata-rata ${fmtInt(popHeu.avgRespon)} respon (${fmtDec(popHeu.avgRespon / fungsionalHeu.avgRespon, 1)}×)`
        : '';
    rawTemuanLines.push(
      `**Peluang Besar pada Pengemasan Konten (Kemasan)**: Kemasan Fungsional masih mendominasi produksi sebesar ${fmtDec(fungsionalHeu.sharePct, 1)}% (rata-rata ${fmtInt(fungsionalHeu.avgRespon)} respon/konten). Padahal, kemasan Isu Viral/Sosial Kritis yang hanya ${fmtDec(viralHeu.sharePct, 1)}% produksi mampu memicu rata-rata ${fmtInt(viralHeu.avgRespon)} respon/konten (${fmtDec(mult, 1)}× Fungsional)${popPart}.`
    );
  }

  if (growingCh.length > 0 || decliningCh.length > 0) {
    const growDesc = growingCh
      .map(
        (c) =>
          `${c.label} ${c.delta !== null && c.delta >= 0 ? '+' : ''}${fmtInt(c.delta || 0)} (${c.deltaPct !== null ? fmtSignedPct(c.deltaPct) : '-'})`
      )
      .join(', ');
    const decDesc = decliningCh
      .map(
        (c) =>
          `${c.label} ${fmtInt(c.delta || 0)} (${c.deltaPct !== null ? fmtSignedPct(c.deltaPct) : '-'})`
      )
      .join(', ');
    rawTemuanLines.push(
      `**Divergensi Kinerja Antar-Kanal Digital**: Kanal visual dan video pendek mencatat momentum pertumbuhan kuat${growDesc ? ` (${growDesc})` : ''}, sedangkan kanal berbasis teks/komunitas lama mengalami kontraksi${decDesc ? ` (${decDesc})` : ''}. Hal ini menegaskan pergeseran perilaku audiens sains Indonesia menuju format visual cepat dan story-driven${igGrowth && tiktokGrowth && (tiktokGrowth.deltaPct || 0) > (igGrowth.deltaPct || 0) ? ', dengan TikTok sebagai mesin akuisisi tercepat' : ''}.`
    );
  } else if (xGrowth || fbGrowth) {
    rawTemuanLines.push(
      `**Konsolidasi Basis Audiens Lintas Kanal**: Total pengikut gabungan berada di ${fmtInt(latestFollowersTotal)}. Strategi distribusi lintas platform perlu disesuaikan karakter masing-masing kanal agar pertumbuhan tidak hanya bertumpu pada satu ekosistem.`
    );
  }

  if (sentimentSummary.totalComments > 0) {
    const extNote = externalDigest.hasData
      ? ` Di ruang eksternal (${externalDigest.periodLabel}), pemberitaan media relatif stabil dengan sentimen positif ${fmtDec(externalDigest.sentimentPct.Positif, 1)}% dan negatif hanya ${fmtDec(externalDigest.sentimentPct.Negatif, 1)}%, menunjukkan tantangan persepsi lebih terkonsentrasi di ruang dialog komentar medsos resmi daripada krisis media massa.`
      : '';
    rawTemuanLines.push(
      `**Kesenjangan Persepsi & Ekspektasi Publik**: Proporsi komentar Positif tercatat ${fmtDec(sentimentSummary.posPct, 1)}%, Netral ${fmtDec(sentimentSummary.netPct, 1)}%, dan Negatif ${fmtDec(sentimentSummary.negPct, 1)}%. Tingginya atensi pada isu strategis dan layanan publik sering dibarengi ekspektasi kritis terhadap dampak nyata riset bagi masyarakat.${extNote}`
    );
  }

  if (intProd && kolProd && eksProd) {
    const unitNote =
      topProdUnit && topAvgUnit && topProdUnit.name !== topAvgUnit.name
        ? ` Selain itu, volume pasokan konten terbesar datang dari ${topProdUnit.name} (${fmtDec(topProdUnit.sharePct, 1)}%), sedangkan daya respon rata-rata tertinggi dicetak oleh ${topAvgUnit.name} (${fmtInt(topAvgUnit.avgRespon)} respon/konten).`
        : topAvgUnit
          ? ` Unit dengan rata-rata respon tertinggi adalah ${topAvgUnit.name} (${fmtInt(topAvgUnit.avgRespon)} respon/konten).`
          : '';
    rawTemuanLines.push(
      `**Sentralisasi Produksi & Potensi Ekosistem Unit Riset**: Produksi Internal masih menanggung ${fmtDec(intProd.pct, 1)}% beban konten (Kolaborasi ${fmtDec(kolProd.pct, 1)}%, Eksternal ${fmtDec(eksProd.pct, 1)}%)${topKaw ? `, dengan kontribusi kawasan terkonsentrasi di ${topKaw.name} (${fmtDec(topKaw.pct, 1)}%)` : ''}.${unitNote}`
    );
  }

  const temuanPenting = rawTemuanLines
    .map((line, idx) => `${idx + 1}. ${line}`)
    .join('\n');

  // -------------------------------------------------------------------------
  // 11. REKOMENDASI STRATEGIS (PERSPEKTIF KONSULTAN KOMUNIKASI DIGITAL)
  // -------------------------------------------------------------------------
  const rekomendasiLines: string[] = [
    `1. **Rebalancing Portofolio Editorial (Kurangi Seremoni, Perkuat Substansi)**: Pangkas porsi unggahan seremonial/ucapan konvensional pada Pilar Reputasi (arahkan ke kanal sekunder seperti Stories atau ringkasan bulanan), lalu realokasikan slot feed utama ke Pilar Edukasi Sains (${eduPillar ? `Risnov & Penemuan Baru` : 'riset unggulan'}) dan Pilar Informasi yang langsung menjawab kebutuhan publik.`,
    `2. **Skalakan Kemasan Isu Viral/Sosial Kritis & Budaya Pop dengan Pagar Editorial**: Naikkan porsi konten berkemasan relevan-kontekstual (bukan sekadar Fungsional) menjadi minimal 15–20% dari kalender bulanan—menghubungkan riset BRIN dengan isu hangat, fenomena alam, atau budaya pop. Tetapkan protokol fact-check cepat agar kecepatan respons tetap menjaga wibawa dan akurasi ilmiah.`,
    `3. **Strategi Kanal Dua Jalur (Akselerasi Visual, Revitalisasi Teks)**: Perkuat produksi video vertikal berorientasi retensi dan simpan/bagikan (Save/Share) untuk Instagram Reels dan TikTok guna mempertahankan laju akuisisi pengikut. Untuk X dan Facebook, hentikan sekadar cross-posting pasif—reposisi X menjadi kanal diskusi cepat/utas berbasis data & klarifikasi isu, serta Facebook untuk konten layanan publik dan cerita berdampak lokal.`,
    `4. **Konversi Engagement Menjadi Kepercayaan Publik (Impact Storytelling)**: Ubah pendekatan narasi dari "apa yang dilakukan lembaga" menjadi "apa manfaat risetnya bagi warga" (problem–solution–impact). Lengkapi dengan SOP respons komentar kritis yang empatik, berbasis data, dan cepat pada 2–4 jam pertama pasca-unggah untuk meredam eskalasi sentimen negatif.`,
    `5. **Desentralisasi Produksi lewat Skema Kolaborasi & Humas Kawasan**: Kurangi ketergantungan pada tim inti BKPUK dengan membentuk pipeline produksi bersama Organisasi Riset/Kedeputian berdaya respon tinggi${topAvgUnit ? ` (seperti ${topAvgUnit.name})` : ''} dan memperluas peran humas kawasan di luar kontributor utama. Sediakan panduan template visual/naskah singkat agar kualitas tetap seragam dan mudah direplikasi.`,
    `6. **Evaluasi KPI Berbasis Nilai, Bukan Volume Posting**: Jadikan rata-rata respon per konten, Share, Save, Engagement Rate terhadap batas ideal kanal, dan pergeseran sentimen komentar sebagai indikator rapat evaluasi bulanan—bukan semata jumlah unggahan. Pertahankan konsistensi pemantauan silang antara kanal resmi dan Monitor Eksternal agar isu strategis dapat diantisipasi lebih dini.`,
  ];

  const rekomendasi = rekomendasiLines.join('\n');

  return {
    proporsiKonten,
    pertumbuhanFollowers,
    kategoriVsRespon,
    top3Konten,
    topViewsKanal,
    engagementRate,
    sentimenIsi,
    produksiKawasan: produksiKawasanText,
    monitorEksternal,
    temuanPenting,
    rekomendasi,
  };
};
