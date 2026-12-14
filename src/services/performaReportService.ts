import {
  ChannelErBenchmark,
  DimensiCommentEntry,
  MediaItem,
  RawContentRow,
  SentimenPostRow,
  SocialChannelKey,
} from '../types/monitoring';
import {
  CategoryBreakdownItem,
  ChannelUploadShare,
  SOCIAL_CHANNEL_BRANDS,
  SentimentSummaryResult,
  analyzeDimensiEntries,
  cleanDimensiCommentText,
  computeBreakdownStats,
  computeChannelPostShare,
  computeErBenchmarks,
  computeFollowerSeries,
  computeLatestFollowersSnapshot,
  computeSentimentSummary,
  matchesPeriodFilter,
  parseIndonesianDate,
} from './contentPerformanceService';
import { formatDisplayDate, isInternalBrinSource } from './sheetsService';

export type ReportSectionId =
  | 'proporsiKonten'
  | 'pertumbuhanFollowers'
  | 'kategoriVsRespon'
  | 'top3Konten'
  | 'engagementRate'
  | 'sentimenIsi'
  | 'monitorEksternal';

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
  periodLabel: string;
  channelShare: { items: ChannelUploadShare[]; totalPosts: number };
  monthlyPostShare: MonthlyChannelSharePoint[];
  followerGrowth: FollowerChannelGrowth[];
  followerSeries: ReturnType<typeof computeFollowerSeries>;
  latestFollowersTotal: number;
  latestFollowersDateLabel: string;
  categoryStats: CategoryBreakdownItem[];
  top3Posts: TopResponPostEntry[];
  erBenchmarks: ChannelErBenchmark[];
  sentimentSummary: SentimentSummaryResult;
  dimensiSummary: ReturnType<typeof analyzeDimensiEntries>;
  positiveSubstancePointers: string[];
  negativeSubstancePointers: string[];
  externalDigest: ExternalMonitorDigest;
  narratives: Record<ReportSectionId, string>;
}

const fmtInt = (n: number): string => Math.round(n).toLocaleString('id-ID');
const fmtDec = (n: number, digits = 1): string =>
  n.toFixed(digits).replace('.', ',');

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

  const scoped = monthScoped.length > 0 ? monthScoped : relevantAll;
  if (scoped.length === 0) {
    return {
      hasData: false,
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
  selectedMonth: string;
  periodLabel: string;
}): PerformaLaporanBundle => {
  const {
    rawRows,
    sentimenRows,
    dimensiEntries,
    eksternalItems,
    selectedMonth,
    periodLabel,
  } = params;

  const filteredRaw =
    selectedMonth === 'all'
      ? rawRows
      : rawRows.filter((r) => matchesPeriodFilter(r.monthKey, selectedMonth));

  const channelShare = computeChannelPostShare(filteredRaw);
  const monthlyPostShare = computeMonthlyPostShare(filteredRaw);

  const followerSeries = computeFollowerSeries(
    filteredRaw,
    selectedMonth === 'all' || selectedMonth.startsWith('year:')
      ? 'monthly'
      : 'daily'
  );
  const latestFollowers = computeLatestFollowersSnapshot(filteredRaw);

  const channelKeys: SocialChannelKey[] = ['ig', 'tiktok', 'x', 'fb'];
  const followerGrowth: FollowerChannelGrowth[] = channelKeys.map((key) => {
    let startVal: number | null = null;
    let endVal: number | null = null;
    for (const pt of followerSeries) {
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
        topic: r.topic,
        category: r.category,
        totalRespon: r.totalRespon,
        totalViews: r.totalViews,
        channelsActive: active,
      };
    });

  const erBenchmarks = computeErBenchmarks(filteredRaw);
  const sentimentSummary = computeSentimentSummary(sentimenRows, selectedMonth);

  const scopedDimensi = (
    selectedMonth === 'all'
      ? dimensiEntries
      : dimensiEntries.filter((e) => matchesPeriodFilter(e.monthKey, selectedMonth))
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

  // Build formal, concise, non-redundant narratives + Insights for all 7 sections
  const narratives = buildFormalNarratives({
    periodLabel,
    selectedMonth,
    channelShare,
    monthlyPostShare,
    followerGrowth,
    latestFollowersTotal: latestFollowers.total,
    latestFollowersDateLabel: latestFollowers.latestDateLabel,
    categoryStats,
    top3Posts,
    erBenchmarks,
    sentimentSummary,
    sentimenRows: scopedSentimen,
    dimensiSummary,
    externalDigest,
  });

  return {
    overrideKey: `__performa_report__${selectedMonth || 'all'}`,
    periodLabel,
    channelShare,
    monthlyPostShare,
    followerGrowth,
    followerSeries,
    latestFollowersTotal: latestFollowers.total,
    latestFollowersDateLabel: latestFollowers.latestDateLabel,
    categoryStats,
    top3Posts,
    erBenchmarks,
    sentimentSummary,
    dimensiSummary,
    positiveSubstancePointers,
    negativeSubstancePointers,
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
        const cleanTitle = e.title.replace(/\s+/g, ' ').trim();
        if (cleanTitle) counts.set(cleanTitle, (counts.get(cleanTitle) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([t]) => `«${t}»`);
  };

  const formatPositivePointer = (dim: string): string => {
    const titles = collectSampleTitles(dim, 'Positif');
    const titleClause =
      titles.length > 0 ? `, terutama pada unggahan ${titles.join(' dan ')}` : '';
    switch (dim) {
      case 'Dukungan & Respons Positif Umum':
        return `Dukungan dan antusiasme publik terhadap konten edukatif serta informasi sains yang disajikan secara ringkas dan mudah diikuti${titleClause}.`;
      case 'Apresiasi & Kebanggaan Publik':
        return `Rasa bangga dan apresiasi warganet atas dedikasi periset maupun capaian inovasi nasional yang dinilai membanggakan${titleClause}.`;
      case 'Relevansi & Manfaat Nyata Riset':
        return `Pengakuan audiens bahwa hasil riset BRIN memberi solusi nyata bagi masyarakat, mitigasi bencana, dan kebutuhan sehari-hari${titleClause}.`;
      case 'Kualitas Riset & Kapabilitas Iptek':
        return `Kepercayaan publik terhadap kapasitas penguasaan teknologi, infrastruktur laboratorium, dan kompetensi riset lembaga${titleClause}.`;
      case 'Kejelasan Informasi & Layanan':
        return `Tanggapan positif terhadap keterbukaan informasi program, layanan publik, dan penjelasan ilmiah yang menjawab pertanyaan audiens${titleClause}.`;
      default:
        return `${dim}: apresiasi dan dukungan positif audiens yang menguat${titleClause}.`;
    }
  };

  const formatNegativePointer = (dim: string): string => {
    const titles = collectSampleTitles(dim, 'Negatif');
    const titleClause =
      titles.length > 0 ? `, seperti terlihat pada topik ${titles.join(' dan ')}` : '';
    switch (dim) {
      case 'Kritik & Skeptisisme Umum':
        return `Skeptisisme dan komentar sinis warganet yang muncul pada unggahan bermuatan seremonial maupun isu yang dianggap kurang relevan dengan kebutuhan publik${titleClause}.`;
      case 'Tata Kelola, Kebijakan & Anggaran':
        return `Sorotan kritis publik terhadap efektivitas penggunaan anggaran riset, tata kelola kelembagaan, serta kebijakan administratif${titleClause}.`;
      case 'Kualitas Riset & Kapabilitas Iptek':
        return `Pertanyaan kritis dan keraguan audiens atas keandalan, kesiapan penerapan, serta validitas temuan teknologi yang dipublikasikan${titleClause}.`;
      case 'Relevansi & Manfaat Nyata Riset':
        return `Tuntutan agar riset tidak berhenti pada tataran wacana, melainkan lebih cepat dihilirisasi agar manfaatnya dirasakan langsung oleh warga${titleClause}.`;
      case 'Kejelasan Informasi & Layanan':
        return `Keluhan mengenai informasi layanan, syarat program, atau keterangan konten yang dinilai belum cukup rinci bagi audiens${titleClause}.`;
      default:
        return `${dim}: catatan kritis dan masukan audiens yang perlu ditindaklanjuti${titleClause}.`;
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

  if (positiveSubstancePointers.length === 0 && sentimenRows.length > 0) {
    const topPosTitles = [...sentimenRows]
      .filter((s) => s.totalPos > 0)
      .sort((a, b) => b.totalPos - a.totalPos)
      .slice(0, 2)
      .map((s) => `«${s.title}»`);
    if (topPosTitles.length > 0) {
      positiveSubstancePointers = [
        `Apresiasi audiens terkonsentrasi pada konten riset aplikatif dan berdampak langsung seperti ${topPosTitles.join(' serta ')}.`,
      ];
    }
  }

  if (negativeSubstancePointers.length === 0 && sentimenRows.length > 0) {
    const topNegTitles = [...sentimenRows]
      .filter((s) => s.totalNeg > 0)
      .sort((a, b) => b.totalNeg - a.totalNeg)
      .slice(0, 2)
      .map((s) => `«${s.title}»`);
    if (topNegTitles.length > 0) {
      negativeSubstancePointers = [
        `Kritik dan komentar negatif dominan muncul pada unggahan dengan konteks sensitif atau seremonial, antara lain ${topNegTitles.join(' dan ')}.`,
      ];
    }
  }

  return { positiveSubstancePointers, negativeSubstancePointers };
};

const buildFormalNarratives = (ctx: {
  periodLabel: string;
  selectedMonth: string;
  channelShare: { items: ChannelUploadShare[]; totalPosts: number };
  monthlyPostShare: MonthlyChannelSharePoint[];
  followerGrowth: FollowerChannelGrowth[];
  latestFollowersTotal: number;
  latestFollowersDateLabel: string;
  categoryStats: CategoryBreakdownItem[];
  top3Posts: TopResponPostEntry[];
  erBenchmarks: ChannelErBenchmark[];
  sentimentSummary: SentimentSummaryResult;
  sentimenRows: SentimenPostRow[];
  dimensiSummary: ReturnType<typeof analyzeDimensiEntries>;
  externalDigest: ExternalMonitorDigest;
}): Record<ReportSectionId, string> => {
  const {
    periodLabel,
    channelShare,
    monthlyPostShare,
    followerGrowth,
    latestFollowersTotal,
    latestFollowersDateLabel,
    categoryStats,
    top3Posts,
    erBenchmarks,
    sentimentSummary,
    sentimenRows,
    dimensiSummary,
    externalDigest,
  } = ctx;

  const periodText =
    ctx.selectedMonth === 'all'
      ? monthlyPostShare.length >= 2
        ? `${monthlyPostShare[0].label}–${monthlyPostShare[monthlyPostShare.length - 1].label} ${monthlyPostShare[0].monthKey.slice(0, 4)}`
        : 'keseluruhan periode berjalan'
      : ctx.selectedMonth.startsWith('year:')
        ? monthlyPostShare.length >= 2
          ? `${periodLabel} (${monthlyPostShare[0].label}–${monthlyPostShare[monthlyPostShare.length - 1].label})`
          : periodLabel
        : periodLabel;

  // 1. Tren Proporsi Postingan
  let proporsiKonten = `Belum terdapat data unggahan untuk periode ${periodText}.\n\nInsight: Data produksi pada periode ini belum cukup untuk membaca kecenderungan distribusi kanal.`;
  if (channelShare.totalPosts > 0) {
    const sorted = [...channelShare.items].sort((a, b) => b.posts - a.posts);
    const leader = sorted[0];
    const trailer = sorted[sorted.length - 1];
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
      const spread = leader.pct - trailer.pct;

      const shiftSentence =
        Math.abs(gainer.diff) >= 2 || Math.abs(dropper.diff) >= 2
          ? `Secara tren bulanan, komposisi produksi bergeser ke arah penguatan ${gainer.label} dari ${fmtDec(gainer.start, 1)}% (${firstM.label}) menjadi ${fmtDec(gainer.end, 1)}% (${lastM.label}), sementara porsi pada ${dropper.label} menyusut dari ${fmtDec(dropper.start, 1)}% menjadi ${fmtDec(dropper.end, 1)}%.`
          : `Secara tren bulanan (${firstM.label}–${lastM.label}), komposisi produksi antarempat kanal berlangsung relatif berimbang dengan selisih porsi ${fmtDec(spread, 1)} poin persentase.`;

      const trendInsight =
        spread <= 5 && Math.abs(gainer.diff) < 3
          ? `Insight: Sebaran produksi yang merata di seluruh kanal menunjukkan distribusi pada periode ini masih mempertahankan strategi publikasi lintas platform secara paralel.`
          : `Insight: Penguatan porsi pada ${gainer.label} beriringan dengan pengurangan pada ${dropper.label} menunjukkan penyesuaian alokasi produksi menuju kanal yang dinilai lebih efektif menjangkau audiens utama BRIN.`;

      proporsiKonten = `Sepanjang ${periodText}, total produksi mencapai ${fmtInt(channelShare.totalPosts)} unggahan lintas empat kanal dengan porsi terbesar pada ${leader.label} (${fmtDec(leader.pct, 1)}%, ${fmtInt(leader.posts)} unggahan) dan terendah pada ${trailer.label} (${fmtDec(trailer.pct, 1)}%, ${fmtInt(trailer.posts)} unggahan). ${shiftSentence}\n\n${trendInsight}`;
    } else {
      const breakdown = sorted
        .map((c) => `${c.label} ${fmtDec(c.pct, 1)}% (${fmtInt(c.posts)})`)
        .join(', ');
      const singleInsight = `Insight: Konsentrasi unggahan tertinggi pada ${leader.label} (${fmtDec(leader.pct, 1)}%) memperlihatkan fokus distribusi utama pada periode tersebut, sementara porsi lebih rendah di ${trailer.label} membuka ruang penyeimbangan konten lintas platform.`;
      proporsiKonten = `Pada periode ${periodText}, tercatat ${fmtInt(channelShare.totalPosts)} unggahan dengan distribusi ${breakdown}. Fokus publikasi tertinggi berada pada kanal ${leader.label}.\n\n${singleInsight}`;
    }
  }

  // 2. Tren Pertumbuhan Followers (Angka Aktual)
  let pertumbuhanFollowers = `Belum tersedia data posisi followers aktual pada periode ${periodText}.\n\nInsight: Data posisi pengikut pada periode ini belum tersedia untuk membaca dinamika akuisisi audiens.`;
  const validFollowers = followerGrowth.filter(
    (f) => f.startVal !== null && f.endVal !== null
  );
  if (validFollowers.length > 0) {
    const netDelta = validFollowers.reduce((acc, f) => acc + (f.delta || 0), 0);
    const growers = validFollowers.filter((f) => (f.delta || 0) > 0);
    const decliners = validFollowers.filter((f) => (f.delta || 0) < 0);
    const growerTexts = growers.map(
      (f) =>
        `${f.label} (+${fmtInt(f.delta || 0)}; dari ${fmtInt(f.startVal || 0)} menjadi ${fmtInt(f.endVal || 0)} atau +${fmtDec(f.deltaPct || 0, 1)}%)`
    );
    const declinerTexts = decliners.map(
      (f) =>
        `${f.label} (${fmtInt(f.delta || 0)}; ${fmtInt(f.startVal || 0)} menjadi ${fmtInt(f.endVal || 0)})`
    );
    const parts: string[] = [
      `Pada posisi terakhir (${latestFollowersDateLabel}), total audiens aktual gabungan empat kanal mencapai ${fmtInt(latestFollowersTotal)} followers dengan perubahan bersih ${netDelta >= 0 ? '+' : ''}${fmtInt(netDelta)} sejak awal periode.`,
    ];
    if (growerTexts.length > 0) {
      parts.push(`Pertumbuhan positif dicatatkan oleh ${growerTexts.join(' dan ')}.`);
    }
    if (declinerTexts.length > 0) {
      parts.push(
        `Sebaliknya, koreksi terjadi pada ${declinerTexts.join(' serta ')}.`
      );
    }

    const growerNames = growers.map((f) => f.label).join(' dan ');
    const declinerNames = decliners.map((f) => f.label).join(' serta ');
    const followerInsight =
      growers.length > 0 && decliners.length > 0
        ? `Insight: Penambahan pengikut pada ${growerNames} membuktikan akuisisi audiens baru BRIN kini bertumpu pada format visual dan video pendek, sedangkan penurunan di ${declinerNames} menandakan berkurangnya retensi audiens pada kanal berbasis teks maupun feed konvensional.`
        : growers.length > 0
          ? `Insight: Kenaikan konsisten pada ${growerNames} mencerminkan daya tarik format konten yang sesuai dengan preferensi pengguna aktif pada kanal tersebut.`
          : `Insight: Koreksi jumlah pengikut pada periode ini menuntut penyegaran format visual dan relevansi topik agar daya tarik organik kembali meningkat.`;

    pertumbuhanFollowers = `${parts.join(' ')}\n\n${followerInsight}`;
  }

  // 3. Frekuensi Produksi vs Respon Audiens per Kategori
  let kategoriVsRespon = `Belum tersedia data perbandingan kategori dan respon pada periode ${periodText}.\n\nInsight: Data kategori pada periode ini belum mencukupi untuk memetakan perilaku respon audiens.`;
  if (categoryStats.length > 0) {
    const byFreq = [...categoryStats].sort((a, b) => b.count - a.count);
    const byAvg = [...categoryStats].sort((a, b) => b.avgRespon - a.avgRespon);
    const topFreq = byFreq[0];
    const secondFreq = byFreq[1];
    const topEfficiency = byAvg[0];
    const lowEfficiency = byAvg[byAvg.length - 1];
    const gapText =
      secondFreq && secondFreq.avgRespon < topFreq.avgRespon * 0.5
        ? ` Di sisi lain, kategori ${secondFreq.name} berfrekuensi produksi tinggi (${fmtInt(secondFreq.count)} konten; ${fmtDec(secondFreq.sharePct, 1)}%), tetapi rata-rata responnya hanya ${fmtInt(secondFreq.avgRespon)} per konten.`
        : '';
    const lowFocusName =
      secondFreq && secondFreq.avgRespon < topFreq.avgRespon * 0.5
        ? secondFreq.name
        : lowEfficiency.name;
    const catInsight = `Insight: Kesenjangan antara tingginya frekuensi ${lowFocusName} dan tingginya daya tarik ${topEfficiency.name} memperlihatkan bahwa audiens digital BRIN jauh lebih responsif terhadap sains terapan, penemuan baru, dan isu yang berdampak langsung pada kehidupan warga dibanding konten seremonial atau rutinitas kelembagaan.`;
    kategoriVsRespon = `Produksi konten didominasi kategori ${topFreq.name} sebanyak ${fmtInt(topFreq.count)} konten (${fmtDec(topFreq.sharePct, 1)}%) yang menghimpun ${fmtDec(topFreq.responSharePct, 1)}% total respon audiens (rata-rata ${fmtInt(topFreq.avgRespon)} respon/konten). Dari sisi efisiensi interaksi, ${topEfficiency.name} mencatat rata-rata tertinggi sebesar ${fmtInt(topEfficiency.avgRespon)} respon/konten meski hanya diproduksi ${fmtInt(topEfficiency.count)} kali (${fmtDec(topEfficiency.sharePct, 1)}%), sedangkan rata-rata terendah berada pada ${lowEfficiency.name} (${fmtInt(lowEfficiency.avgRespon)} respon/konten).${gapText}\n\n${catInsight}`;
  }

  // 4. Top 3 Konten Pemicu Respon Audiens
  let top3Konten = `Belum terdapat konten terukur pada periode ${periodText}.\n\nInsight: Belum ada konten yang dapat dibandingkan kinerjanya pada periode terpilih.`;
  if (top3Posts.length > 0) {
    const first = top3Posts[0];
    const second = top3Posts[1];
    const third = top3Posts[2];
    const others = [second, third]
      .filter(Boolean)
      .map((p) => `«${p.topic}» (${p.category}, ${fmtInt(p.totalRespon)} respon)`)
      .join(' serta ');
    const uniqueTopCats = Array.from(
      new Set(top3Posts.map((p) => p.category).filter(Boolean))
    );
    const top3Insight = `Insight: Dominasi kategori ${uniqueTopCats.join(' dan ')} di posisi puncak menegaskan bahwa topik sains yang menyentuh fenomena alam terkini, kesiapsiagaan iklim, serta penjelasan teknologi sehari-hari menjadi pemicu utama interaksi dan penyebaran ulang secara organik.`;
    top3Konten = `Berdasarkan akumulasi seluruh metrik interaksi, posisi teratas ditempati konten «${first.topic}» (${first.category}, ${first.dateRaw}) dengan ${fmtInt(first.totalRespon)} respon${first.totalViews > 0 ? ` dan ${fmtInt(first.totalViews)} penayangan` : ''}${others ? `, diikuti ${others}` : ''}.\n\n${top3Insight}`;
  }

  // 5. Engagement Rate Rata-Rata per Kanal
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
        `Performa Engagement Rate rata-rata melampaui standar ideal pada ${aboveList.map(fmtBench).join(' dan ')}`
      );
    }
    if (withinList.length > 0) {
      segments.push(
        `berada dalam rentang ideal pada ${withinList.map(fmtBench).join(' dan ')}`
      );
    }
    if (belowList.length > 0) {
      segments.push(
        `${segments.length > 0 ? 'namun ' : ''}masih di bawah batas ideal pada ${belowList.map(fmtBench).join(' dan ')}`
      );
    }

    const erInsightParts: string[] = [];
    if (aboveList.length > 0) {
      erInsightParts.push(
        `capaian ${aboveList.map((b) => b.label).join(' dan ')} yang jauh melampaui ambang ideal menunjukkan konten yang tayang mampu memicu keterlibatan aktif audiens alih-alih sekadar lewat di linimasa`
      );
    }
    if (belowList.length > 0) {
      erInsightParts.push(
        `tertinggalnya ${belowList.map((b) => b.label).join(' dan ')} mengindikasikan format penyampaian saat ini belum cukup memancing diskusi sehingga perlu diubah ke utas yang lebih ringkas, berbasis pertanyaan, atau relevan dengan percakapan aktual`
      );
    }
    const erInsight =
      erInsightParts.length > 0
        ? `Insight: ${erInsightParts[0].charAt(0).toUpperCase()}${erInsightParts[0].slice(1)}${erInsightParts[1] ? `, sedangkan ${erInsightParts[1]}` : ''}.`
        : `Insight: Keseimbangan tingkat interaksi di seluruh kanal mencerminkan penerimaan audiens yang stabil terhadap format konten berjalan.`;

    engagementRate = `${segments.join(', ')}.\n\n${erInsight}`;
  }

  // 6. Sentimen Persentase & Analisis Isi Positif/Negatif
  let sentimenIsi = `Belum terdapat data sentimen komentar pada periode ${periodText}.\n\nInsight: Belum tersedia basis komentar untuk mengevaluasi persepsi audiens pada periode ini.`;
  if (sentimentSummary.totalComments > 0) {
    const posTopPosts = [...sentimenRows]
      .filter((s) => s.totalPos > 0)
      .sort((a, b) => b.totalPos - a.totalPos)
      .slice(0, 2)
      .map((s) => `«${s.title}»`);
    const negTopPosts = [...sentimenRows]
      .filter((s) => s.totalNeg > 0)
      .sort((a, b) => b.totalNeg - a.totalNeg)
      .slice(0, 2)
      .map((s) => `«${s.title}»`);

    const negMonths = [...sentimentSummary.monthlyTrend]
      .filter((m) => m.negPct >= 30)
      .sort((a, b) => b.neg - a.neg)
      .slice(0, 2)
      .map((m) => `${m.label} sebesar ${fmtDec(m.negPct, 1)}%`);

    const dimNegTop = dimensiSummary.dimensionBreakdown
      .filter(
        (d) =>
          d.neg > 0 &&
          d.dimension !== 'Kritik & Skeptisisme Umum'
      )
      .sort((a, b) => b.neg - a.neg)
      .slice(0, 2)
      .map((d) => d.dimension.toLowerCase());

    const dimPosTop = dimensiSummary.dimensionBreakdown
      .filter(
        (d) =>
          d.pos > 0 &&
          d.dimension !== 'Dukungan & Respons Positif Umum'
      )
      .sort((a, b) => b.pos - a.pos)
      .slice(0, 2)
      .map((d) => d.dimension.toLowerCase());

    const posSubstance =
      posTopPosts.length > 0
        ? `Sentimen positif terutama didorong oleh konten berdampak langsung seperti ${posTopPosts.join(' dan ')}${dimPosTop.length > 0 ? `, dengan fokus dukungan pada ${dimPosTop.join(' serta ')}` : ''}.`
        : 'Sentimen positif berpusat pada apresiasi terhadap capaian riset terapan BRIN.';

    const negSubstance =
      negTopPosts.length > 0
        ? `Sementara itu, sentimen negatif terkonsentrasi pada ${negTopPosts.join(' dan ')}${negMonths.length > 0 ? `, dengan lonjakan bulanan tercatat pada ${negMonths.join(' dan ')}` : ''}${dimNegTop.length > 0 ? `${negMonths.length > 0 ? ' serta' : ', dengan'} substansi kritik yang dominan menyoroti ${dimNegTop.join(' dan ')}` : ''}.`
        : 'Sementara itu, komentar negatif masih relatif terkendali dan tersebar pada kritik umum.';

    const sentimenInsight = `Insight: Gabungan sentimen positif dan netral sebesar ${fmtDec(sentimentSummary.posPct + sentimentSummary.netPct, 1)}% menandakan legitimasi keilmuan BRIN tetap kuat di mata publik; lonjakan komentar negatif bersifat episodik pada isu seremonial atau tata kelola, bukan penolakan terhadap kapabilitas riset BRIN.`;

    sentimenIsi = `Dari ${fmtInt(sentimentSummary.totalComments)} komentar terklasifikasi pada ${periodText}, komposisi sentimen terdiri atas Positif ${fmtDec(sentimentSummary.posPct, 1)}% (${fmtInt(sentimentSummary.totalPos)}), Netral ${fmtDec(sentimentSummary.netPct, 1)}% (${fmtInt(sentimentSummary.totalNet)}), dan Negatif ${fmtDec(sentimentSummary.negPct, 1)}% (${fmtInt(sentimentSummary.totalNeg)}). ${posSubstance} ${negSubstance}\n\n${sentimenInsight}`;
  }

  // 7. Analisis Ringkas Monitor Eksternal (Holistik)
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
    const holisticInsight = dominantInternalCat
      ? `Insight: Tingginya sorotan media luar pada klaster ${topTopicA?.topic || 'riset'} beririsan langsung dengan tingginya daya respon audiens kanal resmi pada kategori ${dominantInternalCat.name}, sehingga penguatan narasi riset berdampak nyata menjadi jembatan paling efektif untuk menjaga keselarasan reputasi internal dan eksternal.`
      : `Insight: Kesamaan arah antara topik dominan di media eksternal dan tingginya sentimen non-negatif menunjukkan ruang publik masih terbuka terhadap narasi riset serta inovasi BRIN.`;

    monitorEksternal = `Pada pantauan Monitor Eksternal (${externalDigest.periodLabel}), terhimpun ${fmtInt(externalDigest.totalRelevant)} eksposur relevan (${fmtInt(externalDigest.beritaCount)} berita dan ${fmtInt(externalDigest.medsosCount)} konten medsos; ${externalDigest.externalSourcePct}% bersumber dari pihak eksternal BRIN). Pembicaraan paling banyak mengerucut pada ${topicText}, dengan distribusi sentimen Positif ${fmtDec(externalDigest.sentimentPct.Positif, 1)}%, Netral ${fmtDec(externalDigest.sentimentPct.Netral, 1)}%, dan Negatif ${fmtDec(externalDigest.sentimentPct.Negatif, 1)}%. ${mediaText}${platText ? ` ${platText}` : ''}.\n\n${holisticInsight}`;
  }

  return {
    proporsiKonten,
    pertumbuhanFollowers,
    kategoriVsRespon,
    top3Konten,
    engagementRate,
    sentimenIsi,
    monitorEksternal,
  };
};
