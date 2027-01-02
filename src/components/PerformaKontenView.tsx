import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Heart,
  MessageCircle,
  Minus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  DailyNarrativeOverrideRecord,
  DimensiCommentEntry,
  FollowerGranularity,
  LightweightTone,
  MediaItem,
  PerformaSourceConfig,
  PerformaSubSection,
  RawContentRow,
  SentimenPostRow,
  SocialChannelKey,
} from '../types/monitoring';
import {
  PerformaYear,
  SOCIAL_CHANNEL_BRANDS,
  analyzeDimensiEntries,
  backfillDimensiMonths,
  buildAvailablePeriodOptions,
  cleanDimensiCommentText,
  computeBreakdownStats,
  computeChannelPostShare,
  computeEngagementBaselineFromRows,
  computeErBenchmarks,
  computeFollowerSeries,
  computeLatestFollowersSnapshot,
  computeProduksiKawasanStats,
  computeSentimentSummary,
  computeSummaryBaseline2025,
  computeTopViewsByChannel,
  getPreviousPeriodInfo,
  getRowsForPeriod,
  matchesPeriodFilter,
} from '../services/contentPerformanceService';
import { buildPerformaLaporanBundle } from '../services/performaReportService';
import {
  ChannelUploadPieChart,
  EngagementRateGaugeGrid,
  FollowerMultiLineChart,
  PillarContentComparisonChart,
  PostTrendLineChartModal,
  ProductionVsResponseFlowChart,
  ProduksiKawasanPanel,
  SentimentMonthlyPanel,
  SocialPlatformBadge,
  TopResponPostsTable,
  TopViewsByChannelPanel,
} from './PerformaCharts';
import { PerformaLaporanView } from './PerformaLaporanView';

interface PerformaKontenViewProps {
  activeSubSection: PerformaSubSection;
  onChangeSubSection: (sub: PerformaSubSection) => void;
  selectedYear: PerformaYear;
  onChangeYear: (year: PerformaYear) => void;
  isYearLoading?: boolean;
  yearError?: string | null;
  onRetryYearLoad?: () => Promise<void>;
  rawRows: RawContentRow[];
  baselineRows2025?: RawContentRow[];
  baselineSentimenRows2025?: SentimenPostRow[];
  sentimenRows: SentimenPostRow[];
  dimensiEntries: DimensiCommentEntry[];
  eksternalItems: MediaItem[];
  narrativeOverrides: Record<string, DailyNarrativeOverrideRecord>;
  onSaveNarrativeOverride: (
    key: string,
    patch: Omit<DailyNarrativeOverrideRecord, 'dateISO' | 'updatedAt'>
  ) => void;
  onResetNarrativeOverride: (key: string) => void;
  sourceConfig: PerformaSourceConfig;
  isSyncing: boolean;
  onConnectBahanSheet: (url: string) => Promise<void>;
  onConnectDimensiSheet: (url: string) => Promise<void>;
  onUploadCsv: (target: 'raw' | 'sentimen' | 'dimensi', file: File) => Promise<void>;
  onResetToBundled: () => Promise<void>;
  onSyncPerforma: () => Promise<void>;
  readOnly?: boolean;
}

const fmtInt = (n: number): string => Math.round(n).toLocaleString('id-ID');
const fmtDec = (n: number, digits = 1): string =>
  n.toFixed(digits).replace('.', ',');

export const PerformaKontenView: React.FC<PerformaKontenViewProps> = ({
  activeSubSection,
  onChangeSubSection,
  selectedYear,
  onChangeYear,
  isYearLoading = false,
  yearError = null,
  onRetryYearLoad,
  rawRows,
  baselineRows2025,
  baselineSentimenRows2025,
  sentimenRows,
  dimensiEntries,
  eksternalItems,
  narrativeOverrides,
  onSaveNarrativeOverride,
  onResetNarrativeOverride,
  sourceConfig,
  isSyncing,
  onConnectBahanSheet,
  onConnectDimensiSheet,
  onUploadCsv,
  onResetToBundled,
  onSyncPerforma,
  readOnly = false,
}) => {
  const isBaselineYear = selectedYear === '2025';
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [followerGranularity, setFollowerGranularity] =
    useState<FollowerGranularity>('daily');

  useEffect(() => {
    setSelectedMonth('all');
  }, [selectedYear]);

  // Dimensi interactive filters
  const [dimensiFilter, setDimensiFilter] = useState<string>('all');
  const [dimensiSentimentFilter, setDimensiSentimentFilter] = useState<
    'all' | LightweightTone
  >('all');
  const [dimensiSearch, setDimensiSearch] = useState<string>('');

  // Data connector form state
  const [bahanUrlInput, setBahanUrlInput] = useState<string>(
    sourceConfig.bahanSheetUrl
  );
  const [dimensiUrlInput, setDimensiUrlInput] = useState<string>(
    sourceConfig.sentimenSheetUrl
  );
  const [busyConnector, setBusyConnector] = useState<string | null>(null);
  const [activeEngagementMetric, setActiveEngagementMetric] = useState<
    'likes' | 'comments' | 'shares' | 'saves' | 'views' | null
  >(null);
  const [showPostTrendModal, setShowPostTrendModal] = useState(false);

  useEffect(() => {
    if (!activeEngagementMetric) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveEngagementMetric(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeEngagementMetric]);

  const enrichedDimensiEntries = useMemo(
    () => backfillDimensiMonths(dimensiEntries, sentimenRows, rawRows),
    [dimensiEntries, sentimenRows, rawRows]
  );

  // Available months across Raw, Sentimen & Dimensi
  const availableMonths = useMemo(() => {
    const map = new Map<string, string>();
    const monthNames = [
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
    for (const r of rawRows) {
      if (r.monthKey && r.monthLabel) map.set(r.monthKey, r.monthLabel);
    }
    for (const s of sentimenRows) {
      if (s.monthKey && s.monthLabel) map.set(s.monthKey, s.monthLabel);
    }
    for (const d of enrichedDimensiEntries) {
      if (d.monthKey && !map.has(d.monthKey)) {
        const m = d.monthKey.match(/^(\d{4})-(\d{2})$/);
        const label = m
          ? `${monthNames[Number(m[2]) - 1] || m[2]} ${m[1]}`
          : d.monthKey;
        map.set(d.monthKey, label);
      }
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, label]) => ({ key, label }));
  }, [rawRows, sentimenRows, enrichedDimensiEntries]);

  const { years: availableYears, quarters: availableQuarters } = useMemo(
    () => buildAvailablePeriodOptions(availableMonths),
    [availableMonths]
  );

  const periodMode: 'all' | 'bulanan' | 'triwulan' | 'tahunan' = useMemo(() => {
    if (selectedMonth === 'all') return 'all';
    if (selectedMonth.startsWith('year:')) return 'tahunan';
    if (selectedMonth.startsWith('quarter:')) return 'triwulan';
    return 'bulanan';
  }, [selectedMonth]);

  const selectedPeriodLabel = useMemo(() => {
    if (selectedMonth === 'all') return `Semua Periode ${selectedYear}`;
    if (selectedMonth.startsWith('year:')) {
      return (
        availableYears.find((y) => y.key === selectedMonth)?.label ||
        `Tahun ${selectedMonth.slice(5)}`
      );
    }
    if (selectedMonth.startsWith('quarter:')) {
      return (
        availableQuarters.find((q) => q.key === selectedMonth)?.label ||
        selectedMonth.slice(8)
      );
    }
    return (
      availableMonths.find((m) => m.key === selectedMonth)?.label ||
      selectedMonth
    );
  }, [selectedMonth, selectedYear, availableMonths, availableYears, availableQuarters]);

  const filteredRawRows = useMemo(
    () =>
      selectedMonth === 'all'
        ? rawRows
        : rawRows.filter((r) => matchesPeriodFilter(r.monthKey, selectedMonth)),
    [rawRows, selectedMonth]
  );

  const baseline2025 = useMemo(
    () => computeEngagementBaselineFromRows(baselineRows2025 ?? [], 2025),
    [baselineRows2025]
  );

  const summary2025 = useMemo(
    () =>
      computeSummaryBaseline2025(
        baselineRows2025 ?? [],
        baselineSentimenRows2025 ?? []
      ),
    [baselineRows2025, baselineSentimenRows2025]
  );

  const previousPeriodInfo = useMemo(
    () => getPreviousPeriodInfo(selectedMonth, selectedYear),
    [selectedMonth, selectedYear]
  );

  const previousPeriodRows = useMemo(
    () =>
      previousPeriodInfo
        ? getRowsForPeriod(previousPeriodInfo.key, rawRows, baselineRows2025 ?? [])
        : [],
    [previousPeriodInfo, rawRows, baselineRows2025]
  );

  const hasPreviousPeriodData = previousPeriodRows.length > 0;
  // Fallback ONLY when comparing full year 2026 vs full year 2025 before 2025 sheet finishes loading
  const useFullYear2025Fallback =
    !hasPreviousPeriodData &&
    previousPeriodInfo?.key === 'year:2025' &&
    selectedYear === '2026';
  const hasComparison = Boolean(previousPeriodInfo) && (hasPreviousPeriodData || useFullYear2025Fallback);

  const comparisonBaseline = useMemo(() => {
    if (hasPreviousPeriodData) {
      const followersSnap = computeLatestFollowersSnapshot(previousPeriodRows);
      return {
        likes: previousPeriodRows.reduce((acc, r) => acc + (r.totalLikes ?? 0), 0),
        comments: previousPeriodRows.reduce((acc, r) => acc + (r.totalComments ?? 0), 0),
        shares: previousPeriodRows.reduce((acc, r) => acc + (r.totalShares ?? 0), 0),
        saves: previousPeriodRows.reduce((acc, r) => acc + (r.totalSaves ?? 0), 0),
        posts: previousPeriodRows.reduce((acc, r) => acc + (r.totalPost ?? 0), 0),
        respon: previousPeriodRows.reduce((acc, r) => acc + (r.totalRespon ?? 0), 0),
        views: previousPeriodRows.reduce((acc, r) => acc + (r.totalViews ?? 0), 0),
        followers: followersSnap.total,
        followersSnapshot: followersSnap,
      };
    }
    if (useFullYear2025Fallback) {
      return {
        likes: baseline2025.likes,
        comments: baseline2025.comments,
        shares: baseline2025.shares,
        saves: baseline2025.saves,
        posts: summary2025.posts,
        respon: summary2025.respon,
        views: summary2025.views,
        followers: summary2025.followers,
        followersSnapshot: null,
      };
    }
    return {
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
      posts: 0,
      respon: 0,
      views: 0,
      followers: 0,
      followersSnapshot: null,
    };
  }, [
    hasPreviousPeriodData,
    previousPeriodRows,
    useFullYear2025Fallback,
    baseline2025,
    summary2025,
  ]);

  const uploadShare = useMemo(
    () => computeChannelPostShare(filteredRawRows),
    [filteredRawRows]
  );

  const followerSeries = useMemo(
    () => computeFollowerSeries(filteredRawRows, followerGranularity),
    [filteredRawRows, followerGranularity]
  );

  const dailyFollowerSeries = useMemo(
    () => computeFollowerSeries(filteredRawRows, 'daily'),
    [filteredRawRows]
  );

  const categoryStats = useMemo(
    () => computeBreakdownStats(filteredRawRows, 'category'),
    [filteredRawRows]
  );

  const heuristicStats = useMemo(
    () => computeBreakdownStats(filteredRawRows, 'heuristic'),
    [filteredRawRows]
  );

  const topResponPosts = useMemo(
    () =>
      [...filteredRawRows]
        .sort((a, b) => b.totalRespon - a.totalRespon)
        .slice(0, 8),
    [filteredRawRows]
  );

  const topViewsByChannel = useMemo(
    () => computeTopViewsByChannel(filteredRawRows, 3),
    [filteredRawRows]
  );

  const erBenchmarks = useMemo(
    () => computeErBenchmarks(filteredRawRows),
    [filteredRawRows]
  );

  const produksiKawasanStats = useMemo(
    () => computeProduksiKawasanStats(filteredRawRows),
    [filteredRawRows]
  );

  const sentimentSummary = useMemo(
    () => computeSentimentSummary(sentimenRows, selectedMonth),
    [sentimenRows, selectedMonth]
  );

  const totalPostSum = useMemo(
    () => filteredRawRows.reduce((acc, r) => acc + (r.totalPost ?? 0), 0),
    [filteredRawRows]
  );

  const totalResponSum = useMemo(
    () => filteredRawRows.reduce((acc, r) => acc + r.totalRespon, 0),
    [filteredRawRows]
  );

  const engagementComparison = useMemo(() => {
    const sums = {
      likes: { total: 0, ig: 0, tiktok: 0, x: 0, fb: 0 },
      comments: { total: 0, ig: 0, tiktok: 0, x: 0, fb: 0 },
      shares: { total: 0, ig: 0, tiktok: 0, x: 0, fb: 0 },
      saves: { total: 0, ig: 0, tiktok: 0, x: 0, fb: 0 },
      views: { total: 0, ig: 0, tiktok: 0, x: 0, fb: 0 },
    };
    const posts = { ig: 0, tiktok: 0, x: 0, fb: 0 };

    for (const r of filteredRawRows) {
      sums.likes.total += r.totalLikes ?? 0;
      sums.likes.ig += r.igLikes ?? 0;
      sums.likes.tiktok += r.tikLikes ?? 0;
      sums.likes.x += r.xLikes ?? 0;
      sums.likes.fb += r.fbLikes ?? 0;

      sums.comments.total += r.totalComments ?? 0;
      sums.comments.ig += r.igComments ?? 0;
      sums.comments.tiktok += r.tikComments ?? 0;
      sums.comments.x += r.xComments ?? 0;
      sums.comments.fb += r.fbComments ?? 0;

      sums.shares.total += r.totalShares ?? 0;
      sums.shares.ig += r.igShares ?? 0;
      sums.shares.tiktok += r.tikShares ?? 0;
      sums.shares.x += r.xShares ?? 0;
      sums.shares.fb += r.fbShares ?? 0;

      sums.saves.total += r.totalSaves ?? 0;
      sums.saves.ig += r.igSaves ?? 0;
      sums.saves.tiktok += r.tikSaves ?? 0;
      sums.saves.x += r.xSaves ?? 0;
      sums.saves.fb += r.fbSaves ?? 0;

      sums.views.total += r.totalViews ?? 0;
      sums.views.ig += r.igViews ?? 0;
      sums.views.tiktok += r.tikViews ?? 0;
      sums.views.x += r.xViews ?? 0;
      sums.views.fb += r.fbViews ?? 0;

      posts.ig += r.igPost ?? 0;
      posts.tiktok += r.tikPost ?? 0;
      posts.x += r.xPost ?? 0;
      posts.fb += r.fbPost ?? 0;
    }

    const channelKeys: SocialChannelKey[] = ['ig', 'tiktok', 'x', 'fb'];

    const buildMetric = (
      bucket: { total: number; ig: number; tiktok: number; x: number; fb: number },
      baseline: number
    ) => {
      const current = bucket.total;
      const diff = current - baseline;
      const pct = baseline > 0 ? (diff / baseline) * 100 : 0;
      const channelSum = bucket.ig + bucket.tiktok + bucket.x + bucket.fb;
      const denom = channelSum > 0 ? channelSum : current;
      const channels = channelKeys
        .map((key) => {
          const value = bucket[key];
          const chPosts = posts[key];
          return {
            key,
            label: SOCIAL_CHANNEL_BRANDS[key].label,
            value,
            pct: denom > 0 ? (value / denom) * 100 : 0,
            posts: chPosts,
            avgPerPost: chPosts > 0 ? value / chPosts : 0,
          };
        })
        .sort((a, b) => b.value - a.value);
      return { current, baseline, diff, pct, channels };
    };

    const baselineTotal =
      comparisonBaseline.likes +
      comparisonBaseline.comments +
      comparisonBaseline.shares +
      comparisonBaseline.saves;

    const combinedCurrent =
      sums.likes.total +
      sums.comments.total +
      sums.shares.total +
      sums.saves.total;
    const combinedDiff = combinedCurrent - baselineTotal;

    return {
      likes: buildMetric(sums.likes, comparisonBaseline.likes),
      comments: buildMetric(sums.comments, comparisonBaseline.comments),
      shares: buildMetric(sums.shares, comparisonBaseline.shares),
      saves: buildMetric(sums.saves, comparisonBaseline.saves),
      views: buildMetric(sums.views, comparisonBaseline.views),
      combined: {
        current: combinedCurrent,
        baseline: baselineTotal,
        diff: combinedDiff,
        pct: baselineTotal > 0 ? (combinedDiff / baselineTotal) * 100 : 0,
      },
    };
  }, [filteredRawRows, comparisonBaseline]);

  const { mostRespondedCategory, leastRespondedCategory } = useMemo(() => {
    if (categoryStats.length === 0) {
      return { mostRespondedCategory: null, leastRespondedCategory: null };
    }
    const sortedByAvgRespon = [...categoryStats].sort(
      (a, b) => b.avgRespon - a.avgRespon
    );
    return {
      mostRespondedCategory: sortedByAvgRespon[0],
      leastRespondedCategory: sortedByAvgRespon[sortedByAvgRespon.length - 1],
    };
  }, [categoryStats]);

  const latestFollowers = useMemo(
    () => computeLatestFollowersSnapshot(filteredRawRows),
    [filteredRawRows]
  );

  const topChannelUpload = useMemo(() => {
    if (uploadShare.items.length === 0) return null;
    return [...uploadShare.items].sort((a, b) => b.posts - a.posts)[0];
  }, [uploadShare]);

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const laporanBundle = useMemo(
    () =>
      buildPerformaLaporanBundle({
        rawRows,
        sentimenRows,
        dimensiEntries,
        eksternalItems,
        selectedYear,
        selectedMonth,
        periodLabel: selectedPeriodLabel,
        baseline2025,
      }),
    [
      rawRows,
      sentimenRows,
      dimensiEntries,
      eksternalItems,
      selectedYear,
      selectedMonth,
      selectedPeriodLabel,
      baseline2025,
    ]
  );

  // Dimensi analysis (respects selectedMonth filter & strips platform marker lines like IG/Tik/FB/X)
  const monthFilteredDimensiEntries = useMemo(() => {
    const scoped =
      selectedMonth === 'all'
        ? enrichedDimensiEntries
        : enrichedDimensiEntries.filter((e) =>
            matchesPeriodFilter(e.monthKey, selectedMonth)
          );
    return scoped
      .map((e) => {
        const cleaned = cleanDimensiCommentText(e.comment);
        return cleaned ? { ...e, comment: cleaned } : null;
      })
      .filter((e): e is DimensiCommentEntry => e !== null);
  }, [enrichedDimensiEntries, selectedMonth]);

  const dimensiAnalysis = useMemo(
    () => analyzeDimensiEntries(monthFilteredDimensiEntries),
    [monthFilteredDimensiEntries]
  );

  const availableDimensions = useMemo(() => {
    const s = new Set<string>();
    for (const e of monthFilteredDimensiEntries) {
      if (e.dimension) s.add(e.dimension);
    }
    return Array.from(s).sort();
  }, [monthFilteredDimensiEntries]);

  const filteredDimensiEntries = useMemo(() => {
    const q = dimensiSearch.trim().toLowerCase();
    return monthFilteredDimensiEntries.filter((e) => {
      if (dimensiFilter !== 'all' && e.dimension !== dimensiFilter) return false;
      if (
        dimensiSentimentFilter !== 'all' &&
        e.sentiment !== dimensiSentimentFilter
      ) {
        return false;
      }
      if (
        q &&
        !e.comment.toLowerCase().includes(q) &&
        !e.dimension.toLowerCase().includes(q) &&
        !e.title.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    monthFilteredDimensiEntries,
    dimensiFilter,
    dimensiSentimentFilter,
    dimensiSearch,
  ]);

  const handleUploadTrigger = async (
    target: 'raw' | 'sentimen' | 'dimensi',
    file: File | undefined
  ) => {
    if (!file) return;
    setBusyConnector(`upload-${target}`);
    try {
      await onUploadCsv(target, file);
    } finally {
      setBusyConnector(null);
    }
  };

  const renderDimensiSection = () => (
    <div className="bg-white border border-slate-200 rounded-lg p-6 print:p-4 space-y-5 print:space-y-4 print:overflow-visible">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            8. Analisis Komentar Dimensi
          </h3>
        </div>

        <button
          type="button"
          onClick={() => onChangeSubSection('sumber-performa')}
          className="no-print text-xs font-medium text-slate-700 border border-slate-200 px-3 py-1.5 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 self-start"
        >
          Kelola Link / File Dimensi →
        </button>
      </div>

      {sourceConfig.error && (
        <div className="no-print p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{sourceConfig.error}</span>
          </div>
          <button
            type="button"
            onClick={() => void onSyncPerforma()}
            disabled={isSyncing}
            className="px-2.5 py-1 text-[11px] font-medium text-red-800 bg-white border border-red-200 rounded hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isSyncing ? 'Menyinkronkan...' : 'Coba Lagi'}
          </button>
        </div>
      )}

      {isBaselineYear ? (
        <div className="border border-dashed border-slate-200 rounded-lg p-5 bg-slate-50/60 space-y-1">
          <div className="text-sm font-semibold text-slate-900">
            Tab “Dimensi” Tidak Tersedia pada Data Tahun 2025
          </div>
          <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
            File Google Sheets performa tahun 2025 hanya memuat data kuantitas konten (<span className="font-medium">Raw</span>) dan kuantitas sentimen (<span className="font-medium">Sentimen start Agt</span> mulai Agustus 2025). Pilih tahun <span className="font-medium">2026</span> untuk melihat analisis komentar dimensi.
          </p>
        </div>
      ) : dimensiEntries.length === 0 ? (
        <div className="border border-dashed border-slate-300 rounded-lg p-5 bg-slate-50/70 space-y-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900">
              {isSyncing
                ? 'Menghubungkan ke Worksheet “Dimensi”...'
                : 'Worksheet “Dimensi” Belum Terhubung'}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
              Hubungkan tautan Google Sheets <span className="font-medium">Sentimen Medsos 2026</span> (tab <span className="font-medium">Dimensi</span>) atau unggah file CSV tab Dimensi untuk menganalisis seluruh komentar positif dan negatif secara langsung.
            </p>
          </div>

          {!readOnly && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Tempel Link Google Sheets &ldquo;Sentimen Medsos 2026&rdquo; (Tab Dimensi)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={dimensiUrlInput}
                    onChange={(e) => setDimensiUrlInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono-tabular focus:outline-none focus:border-slate-900"
                  />
                  <button
                    type="button"
                    disabled={!dimensiUrlInput.trim() || busyConnector === 'dimensi-link'}
                    onClick={async () => {
                      setBusyConnector('dimensi-link');
                      try {
                        await onConnectDimensiSheet(dimensiUrlInput);
                      } finally {
                        setBusyConnector(null);
                      }
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    {busyConnector === 'dimensi-link' ? 'Memuat...' : 'Hubungkan'}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700">
                  Atau Unggah Ekspor CSV Worksheet &ldquo;Dimensi&rdquo;
                </span>
                <label className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {busyConnector === 'upload-dimensi'
                      ? 'Memproses CSV...'
                      : 'Pilih File CSV Tab Dimensi'}
                  </span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) =>
                      void handleUploadTrigger('dimensi', e.target.files?.[0])
                    }
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      ) : monthFilteredDimensiEntries.length === 0 ? (
        <div className="border border-slate-200 rounded-md px-5 py-6 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900">
              Tidak ada komentar Dimensi pada periode {selectedPeriodLabel}
            </div>
            <p className="text-xs text-slate-500">
              Google Sheet tab &ldquo;Dimensi&rdquo; terhubung ({fmtInt(dimensiEntries.length)} komentar tercatat), namun belum ada komentar yang jatuh pada periode ini.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedMonth('all')}
            className="no-print px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Tampilkan Semua Periode
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Summary count */}
          <div className="border border-slate-200 rounded-md px-4 py-3 flex items-center justify-between gap-4 print-avoid-break">
            <div>
              <div className="text-xs text-slate-500">Total Komentar Dianalisis</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Periode: {selectedPeriodLabel}
              </div>
            </div>
            <div className="text-right">
              <span className="text-xl font-semibold text-slate-900 font-mono-tabular">
                {fmtInt(dimensiAnalysis.total)}
              </span>
              <span className="text-xs text-slate-500 ml-1.5">komentar</span>
            </div>
          </div>

          {/* Breakdown per Dimensi + Top Positive/Negative Themes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-6 print:gap-4 print-avoid-break">
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-700">
                Proporsi Komentar per Dimensi Isu
              </div>
              {dimensiAnalysis.dimensionBreakdown.map((d) => (
                <div key={d.dimension} className="space-y-1">
                  <div className="flex items-baseline justify-between text-xs gap-2">
                    <span className="font-medium text-slate-800 truncate">
                      {d.dimension}
                    </span>
                    <span className="font-mono-tabular text-slate-600 shrink-0">
                      <span className="text-emerald-700">+{fmtInt(d.pos)}</span> /{' '}
                      <span className="text-red-700">-{fmtInt(d.neg)}</span>
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden flex">
                    <div style={{ width: `${d.posPct}%` }} className="bg-emerald-600" />
                    <div style={{ width: `${d.netPct}%` }} className="bg-slate-400" />
                    <div style={{ width: `${d.negPct}%` }} className="bg-red-600" />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-4 print:gap-3">
              <div className="border border-slate-200 rounded-md p-3.5 space-y-2">
                <div className="text-xs font-semibold text-emerald-800">
                  Kata Kunci Apresiasi (Positif)
                </div>
                {dimensiAnalysis.topPositiveThemes.length === 0 ? (
                  <p className="text-xs text-slate-400">Belum ada komentar positif.</p>
                ) : (
                  <ul className="space-y-1 text-xs text-slate-700">
                    {dimensiAnalysis.topPositiveThemes.map((t) => (
                      <li key={t.word} className="flex justify-between">
                        <span>{t.word}</span>
                        <span className="font-mono-tabular text-slate-500">{t.count}x</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border border-slate-200 rounded-md p-3.5 space-y-2">
                <div className="text-xs font-semibold text-red-800">
                  Kata Kunci Sorotan (Negatif)
                </div>
                {dimensiAnalysis.topNegativeThemes.length === 0 ? (
                  <p className="text-xs text-slate-400">Belum ada komentar negatif.</p>
                ) : (
                  <ul className="space-y-1 text-xs text-slate-700">
                    {dimensiAnalysis.topNegativeThemes.map((t) => (
                      <li key={t.word} className="flex justify-between">
                        <span>{t.word}</span>
                        <span className="font-mono-tabular text-slate-500">{t.count}x</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Filterable Comment Table */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2 justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={dimensiFilter}
                  onChange={(e) => setDimensiFilter(e.target.value)}
                  className="no-print px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                >
                  <option value="all">Semua Dimensi</option>
                  {availableDimensions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={dimensiSentimentFilter}
                  onChange={(e) =>
                    setDimensiSentimentFilter(
                      e.target.value as 'all' | LightweightTone
                    )
                  }
                  className="no-print px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                >
                  <option value="all">Semua Komentar</option>
                  <option value="Positif">Positif</option>
                  <option value="Negatif">Negatif</option>
                </select>
                <span className="text-xs text-slate-500 font-mono-tabular">
                  {fmtInt(filteredDimensiEntries.length)} komentar cocok
                </span>
              </div>

              <div className="no-print relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={dimensiSearch}
                  onChange={(e) => setDimensiSearch(e.target.value)}
                  placeholder="Cari komentar atau judul..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md w-60 focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div className="overflow-x-auto max-h-96 overflow-y-auto print:overflow-visible print:max-h-none border border-slate-200 rounded-md">
              <table className="w-full text-xs print:text-[10px]">
                <thead className="bg-slate-50 sticky top-0 print:static border-b border-slate-200 text-slate-600 text-left">
                  <tr>
                    <th className="py-2 px-3 print:px-2 print:py-1.5 font-medium">Tanggal</th>
                    <th className="py-2 px-3 print:px-2 print:py-1.5 font-medium">Judul Konten</th>
                    <th className="py-2 px-3 print:px-2 print:py-1.5 font-medium">Dimensi</th>
                    <th className="py-2 px-3 print:px-2 print:py-1.5 font-medium">Kategori Komentar</th>
                    <th className="py-2 px-3 print:px-2 print:py-1.5 font-medium">Komentar Audiens</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDimensiEntries.slice(0, 120).map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 print:px-2 print:py-1.5 font-mono-tabular text-slate-500 whitespace-nowrap print:whitespace-normal align-top">
                        {e.dateRaw || '-'}
                      </td>
                      <td className="py-2 px-3 print:px-2 print:py-1.5 font-medium text-slate-800 max-w-[200px] truncate print:max-w-[140px] print:whitespace-normal print:overflow-visible align-top" title={e.title}>
                        {e.title || '-'}
                      </td>
                      <td className="py-2 px-3 print:px-2 print:py-1.5 text-slate-600 whitespace-nowrap print:whitespace-normal align-top">
                        {e.dimension}
                      </td>
                      <td
                        className={`py-2 px-3 print:px-2 print:py-1.5 font-medium whitespace-nowrap align-top ${
                          e.sentiment === 'Positif'
                            ? 'text-emerald-700'
                            : e.sentiment === 'Negatif'
                              ? 'text-red-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {e.sentiment}
                      </td>
                      <td className="py-2 px-3 print:px-2 print:py-1.5 text-slate-700 leading-relaxed min-w-[260px] print:min-w-0 whitespace-normal break-words align-top">
                        {e.comment}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // SUB-VIEW: Sumber Data Performa Konten
  if (activeSubSection === 'sumber-performa') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Sumber Data Performa Konten BRIN
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Saat ini data <span className="font-medium">Raw</span> dan{' '}
              <span className="font-medium">Sentimen</span> otomatis dimuat dari file terlampir. Anda juga dapat menghubungkan link Google Sheets langsung (tab <span className="font-medium">Raw</span>, <span className="font-medium">Sentimen</span>, &amp; <span className="font-medium">Dimensi</span>) atau mengunggah CSV terbaru.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!readOnly && (
              <button
                type="button"
                onClick={() => void onResetToBundled()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Gunakan Data Terlampir</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void onSyncPerforma()}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Ulang'}</span>
            </button>
          </div>
        </div>

        {readOnly && (
          <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-lg text-xs text-blue-900">
            Mode Hanya Lihat (Tim Produksi Media Sosial): Pengubahan tautan Google Sheets atau unggah file CSV hanya tersedia bagi pemilik dasbor.
          </div>
        )}

        {sourceConfig.error && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{sourceConfig.error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Card 1: Bahan Dasbor Medsos BRIN_2026 (Raw + Sentimen) */}
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  1. Bahan Dasbor Medsos BRIN_2026
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Membaca worksheet <span className="font-medium">Raw</span> (poin 1–6) dan <span className="font-medium">Sentimen</span> (poin 7)
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{rawRows.length} baris Raw</span>
              </span>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Link Google Sheets Bahan Dasbor Medsos BRIN_2026
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={bahanUrlInput}
                  disabled={readOnly}
                  onChange={(e) => setBahanUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-md font-mono-tabular focus:outline-none focus:border-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
                />
                {!readOnly && (
                  <button
                    type="button"
                    disabled={!bahanUrlInput.trim() || busyConnector === 'bahan'}
                    onClick={async () => {
                      setBusyConnector('bahan');
                      try {
                        await onConnectBahanSheet(bahanUrlInput);
                      } finally {
                        setBusyConnector(null);
                      }
                    }}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                  >
                    {busyConnector === 'bahan' ? 'Memuat...' : 'Hubungkan'}
                  </button>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Sumber aktif Raw:</span>
                <span className="font-medium text-slate-900">{sourceConfig.rawSourceLabel}</span>
              </div>
              <div className="flex justify-between">
                <span>Sumber aktif Sentimen:</span>
                <span className="font-medium text-slate-900">
                  {sourceConfig.sentimenSourceLabel} ({sentimenRows.length} baris)
                </span>
              </div>
            </div>

            {!readOnly && (
              <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah CSV Raw</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) =>
                      void handleUploadTrigger('raw', e.target.files?.[0])
                    }
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah CSV Sentimen</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) =>
                      void handleUploadTrigger('sentimen', e.target.files?.[0])
                    }
                  />
                </label>
              </div>
            )}
          </div>

          {/* Card 2: Sentimen Medsos 2026 (Dimensi) */}
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  2. Sentimen Medsos 2026 (Tab Dimensi)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hanya membaca worksheet berlabel <span className="font-medium">Dimensi</span> untuk komentar positif &amp; negatif manual (poin 8)
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${
                  dimensiEntries.length > 0 ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>
                  {dimensiEntries.length > 0
                    ? `${dimensiEntries.length} komentar`
                    : 'Belum ada'}
                </span>
              </span>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Link Google Sheets Sentimen Medsos 2026
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={dimensiUrlInput}
                  disabled={readOnly}
                  onChange={(e) => setDimensiUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-md font-mono-tabular focus:outline-none focus:border-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
                />
                {!readOnly && (
                  <button
                    type="button"
                    disabled={!dimensiUrlInput.trim() || busyConnector === 'dimensi'}
                    onClick={async () => {
                      setBusyConnector('dimensi');
                      try {
                        await onConnectDimensiSheet(dimensiUrlInput);
                      } finally {
                        setBusyConnector(null);
                      }
                    }}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                  >
                    {busyConnector === 'dimensi' ? 'Memuat...' : 'Hubungkan'}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Pastikan akses Google Sheets diatur ke &ldquo;Anyone with the link can view&rdquo; dan terdapat tab bernama <span className="font-medium">Dimensi</span>.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Sumber aktif: <strong className="text-slate-900">{sourceConfig.dimensiSourceLabel}</strong>
              </span>
              {!readOnly && (
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah CSV Dimensi</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) =>
                      void handleUploadTrigger('dimensi', e.target.files?.[0])
                    }
                  />
                </label>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Period Filter (Bulanan / Triwulan / Tahunan) & Source Context Strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="inline-flex items-center p-0.5 bg-blue-50 border border-blue-200 rounded-md"
            role="group"
            aria-label="Pilih Tahun Data"
          >
            {(['2026', '2025'] as const).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => onChangeYear(yr)}
                className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  selectedYear === yr
                    ? 'bg-[#064CFA] text-white shadow-xs'
                    : 'text-[#064CFA] hover:bg-blue-100/70'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>

          <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
            Filter Periode:
          </span>

          <div
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
            role="group"
            aria-label="Jenis Periode Laporan"
          >
            <button
              type="button"
              onClick={() => setSelectedMonth('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                periodMode === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua
            </button>
            <button
              type="button"
              onClick={() => {
                if (periodMode !== 'bulanan' && availableMonths.length > 0) {
                  setSelectedMonth(availableMonths[availableMonths.length - 1].key);
                }
              }}
              disabled={availableMonths.length === 0}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap disabled:opacity-40 ${
                periodMode === 'bulanan'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              onClick={() => {
                if (periodMode !== 'triwulan' && availableQuarters.length > 0) {
                  setSelectedMonth(availableQuarters[availableQuarters.length - 1].key);
                }
              }}
              disabled={availableQuarters.length === 0}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap disabled:opacity-40 ${
                periodMode === 'triwulan'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Triwulan
            </button>
            <button
              type="button"
              onClick={() => {
                if (periodMode !== 'tahunan' && availableYears.length > 0) {
                  setSelectedMonth(availableYears[availableYears.length - 1].key);
                }
              }}
              disabled={availableYears.length === 0}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap disabled:opacity-40 ${
                periodMode === 'tahunan'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tahunan
            </button>
          </div>

          {periodMode === 'bulanan' && (
            <select
              id="performa-month-filter"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
              aria-label="Pilih Bulan"
            >
              {availableMonths.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          )}

          {periodMode === 'triwulan' && (
            <select
              id="performa-quarter-filter"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
              aria-label="Pilih Triwulan"
            >
              {availableQuarters.map((q) => (
                <option key={q.key} value={q.key}>
                  {q.label}
                </option>
              ))}
            </select>
          )}

          {periodMode === 'tahunan' && (
            <select
              id="performa-year-filter"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
              aria-label="Pilih Tahun"
            >
              {availableYears.map((y) => (
                <option key={y.key} value={y.key}>
                  {y.label}
                </option>
              ))}
            </select>
          )}

          <span className="text-xs text-slate-500 font-mono-tabular">
            · {fmtInt(filteredRawRows.length)} baris Raw · {selectedPeriodLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onChangeSubSection('sumber-performa')}
            className="text-xs font-medium text-slate-700 hover:text-slate-900 underline whitespace-nowrap mr-1"
          >
            Sumber:{' '}
            {isBaselineYear
              ? 'Google Sheet 2025 (Raw · Sentimen start Agt)'
              : sourceConfig.rawSourceLabel}
          </button>

          <button
            type="button"
            onClick={() => void onSyncPerforma()}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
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

      {isYearLoading && (
        <div className="no-print flex items-center gap-2.5 px-4 py-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
          <RefreshCw className="w-4 h-4 animate-spin shrink-0 text-[#064CFA]" />
          <span>Memuat data Google Sheets performa tahun {selectedYear}...</span>
        </div>
      )}

      {yearError && !isYearLoading && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{yearError}</span>
          </div>
          {onRetryYearLoad && (
            <button
              type="button"
              onClick={() => void onRetryYearLoad()}
              className="px-3 py-1 font-medium text-red-800 bg-white border border-red-200 rounded hover:bg-red-50 whitespace-nowrap"
            >
              Coba Lagi
            </button>
          )}
        </div>
      )}

      {/* Unified Cross-Channel Engagement Totals vs Equivalent Previous Period */}
      {activeSubSection === 'ringkasan' && (
        <section
          aria-label={
            hasComparison && previousPeriodInfo
              ? `Perbandingan Total Interaksi Semua Kanal vs ${previousPeriodInfo.label}`
              : `Total Interaksi Semua Kanal (${selectedPeriodLabel})`
          }
          className="space-y-3 print-avoid-break"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                {hasComparison && previousPeriodInfo
                  ? `Total Interaksi Semua Kanal vs ${previousPeriodInfo.shortLabel}`
                  : `Total Interaksi Semua Kanal (${selectedPeriodLabel})`}
              </h2>
              <span className="text-xs text-slate-500">
                Gabungan IG, TikTok, X &amp; FB · {selectedPeriodLabel}
                {hasComparison && previousPeriodInfo
                  ? ` vs ${previousPeriodInfo.label}`
                  : previousPeriodInfo
                    ? ` (belum ada data ${previousPeriodInfo.shortLabel})`
                    : ''}
              </span>
            </div>

            {(() => {
              const c = engagementComparison.combined;
              const isUp = c.diff > 0;
              const isDown = c.diff < 0;
              const showCombinedComp =
                hasComparison && previousPeriodInfo && c.baseline > 0;
              return (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500">
                    Total gabungan:{' '}
                    <span className="font-semibold text-slate-900 font-mono-tabular">
                      {fmtInt(c.current)}
                    </span>
                    {showCombinedComp && previousPeriodInfo && (
                      <>
                        {' '}
                        <span className="text-slate-400 font-mono-tabular">
                          ({previousPeriodInfo.shortLabel}: {fmtInt(c.baseline)})
                        </span>
                      </>
                    )}
                  </span>
                  {showCombinedComp && (
                    <span
                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-semibold font-mono-tabular text-[11px] border ${
                        isUp
                          ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                          : isDown
                            ? 'text-red-700 bg-red-50 border-red-200'
                            : 'text-slate-600 bg-slate-50 border-slate-200'
                      }`}
                    >
                      {isUp ? (
                        <ArrowUp className="w-3 h-3 text-emerald-600" />
                      ) : isDown ? (
                        <ArrowDown className="w-3 h-3 text-red-600" />
                      ) : (
                        <Minus className="w-3 h-3 text-slate-500" />
                      )}
                      <span>
                        {c.diff > 0 ? '+' : ''}
                        {fmtDec(c.pct, 1)}%
                      </span>
                    </span>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 print:grid-cols-2 gap-4 print:gap-3">
            {(
              [
                {
                  key: 'likes',
                  label: 'Total Likes',
                  accent: '#E11D48',
                  iconBg: 'bg-rose-600',
                  Icon: Heart,
                  metric: engagementComparison.likes,
                },
                {
                  key: 'comments',
                  label: 'Total Comments',
                  accent: '#064CFA',
                  iconBg: 'bg-[#064CFA]',
                  Icon: MessageCircle,
                  metric: engagementComparison.comments,
                },
                {
                  key: 'shares',
                  label: 'Total Shares',
                  accent: '#0D9488',
                  iconBg: 'bg-[#0D9488]',
                  Icon: Share2,
                  metric: engagementComparison.shares,
                },
                {
                  key: 'saves',
                  label: 'Total Saves',
                  accent: '#D97706',
                  iconBg: 'bg-amber-600',
                  Icon: Bookmark,
                  metric: engagementComparison.saves,
                },
              ] as const
            ).map(({ key, label, accent, iconBg, Icon, metric }) => {
              const isUp = metric.diff > 0;
              const isDown = metric.diff < 0;
              const scaleMax = Math.max(1, metric.current, metric.baseline);
              const curWidth = Math.max(
                metric.current > 0 ? 4 : 0,
                Math.round((metric.current / scaleMax) * 100)
              );
              const baseWidth = Math.round((metric.baseline / scaleMax) * 100);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveEngagementMetric(key)}
                  className="relative overflow-hidden text-left bg-white border border-slate-200 rounded-xl p-5 print:p-3.5 flex flex-col justify-between gap-3 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-300 cursor-pointer group print-avoid-break"
                  title={`Klik untuk melihat rincian ${label} per kanal`}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-[3px]"
                    style={{ background: accent }}
                  />
                  <div className="space-y-2 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        {label}
                      </span>
                      <span
                        className={`w-6 h-6 rounded-md ${iconBg} text-white inline-flex items-center justify-center shrink-0`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="font-display text-2xl sm:text-[26px] font-bold leading-tight tracking-tight text-slate-900 font-mono-tabular">
                        {fmtInt(metric.current)}
                      </div>
                      {hasComparison && previousPeriodInfo && metric.baseline > 0 && (
                        <div>
                          <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-semibold font-mono-tabular text-xs border whitespace-nowrap ${
                              isUp
                                ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                                : isDown
                                  ? 'text-red-700 bg-red-50 border-red-200'
                                  : 'text-slate-600 bg-slate-50 border-slate-200'
                            }`}
                          >
                            {isUp ? (
                              <ArrowUp className="w-3 h-3 text-emerald-600" />
                            ) : isDown ? (
                              <ArrowDown className="w-3 h-3 text-red-600" />
                            ) : (
                              <Minus className="w-3 h-3 text-slate-500" />
                            )}
                            <span>
                              {metric.diff > 0 ? '+' : ''}
                              {fmtDec(metric.pct, 1)}%
                            </span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="w-full pt-2.5 border-t border-slate-100 space-y-2">
                    {hasComparison && previousPeriodInfo && metric.baseline > 0 && (
                      <>
                        <div className="flex flex-wrap items-center justify-between text-xs gap-x-2 gap-y-0.5 font-mono-tabular">
                          <span className="text-slate-600">
                            {previousPeriodInfo.shortLabel}: {fmtInt(metric.baseline)}
                          </span>
                          <span
                            className={`font-semibold ${
                              isUp
                                ? 'text-emerald-700'
                                : isDown
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {metric.diff > 0 ? '+' : ''}
                            {fmtInt(metric.diff)}
                          </span>
                        </div>
                        <div className="relative w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${curWidth}%`,
                              background: isUp
                                ? '#059669'
                                : isDown
                                  ? '#DC2626'
                                  : '#64748B',
                            }}
                          />
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-slate-700/70"
                            style={{ left: `calc(${Math.min(99, Math.max(1, baseWidth))}% - 1px)` }}
                            title={`Acuan ${previousPeriodInfo.label}: ${fmtInt(metric.baseline)}`}
                          />
                        </div>
                      </>
                    )}
                    <div className="no-print flex items-center justify-between text-[11px] text-slate-500 group-hover:text-slate-700 transition-colors pt-0.5">
                      <span>Klik untuk rincian per kanal</span>
                      <span>→</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 4-Column Dynamic Ringkasan Stack Cards */}
      {activeSubSection === 'ringkasan' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 print:grid-cols-2 gap-4 print:gap-3">
          {/* Card 1: Total Unggahan (Total Post) + Kanal Terbanyak */}
          <button
            type="button"
            onClick={() => scrollToSection('sec-proporsi-kanal')}
            className="relative overflow-hidden text-left bg-white border border-slate-200 rounded-xl p-5 print:p-3.5 flex flex-col justify-between gap-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-300 cursor-pointer group print-avoid-break"
            title="Klik untuk melihat grafik Proporsi Unggahan per Kanal"
          >
            <div
              className="absolute top-0 left-0 right-0 h-[3px]"
              style={{
                background: topChannelUpload
                  ? SOCIAL_CHANNEL_BRANDS[topChannelUpload.key].cssGradientOrPattern
                  : '#0F172A',
              }}
            />
            <div className="space-y-2 w-full">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">
                  Total Unggahan
                </span>
                {topChannelUpload && (
                  <SocialPlatformBadge
                    channel={topChannelUpload.key}
                    color={topChannelUpload.color}
                    size="sm"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-2xl sm:text-[26px] font-bold leading-tight tracking-tight text-slate-900 font-mono-tabular">
                    {fmtInt(totalPostSum)}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    unggahan
                  </span>
                </div>
                {hasComparison && previousPeriodInfo && comparisonBaseline.posts > 0 && (() => {
                  const diff = totalPostSum - comparisonBaseline.posts;
                  const pct = (diff / comparisonBaseline.posts) * 100;
                  const isUp = diff > 0;
                  const isDown = diff < 0;
                  return (
                    <div>
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-semibold font-mono-tabular text-xs border whitespace-nowrap ${
                          isUp
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            : isDown
                              ? 'text-red-700 bg-red-50 border-red-200'
                              : 'text-slate-600 bg-slate-50 border-slate-200'
                        }`}
                      >
                        {isUp ? (
                          <ArrowUp className="w-3 h-3 text-emerald-600" />
                        ) : isDown ? (
                          <ArrowDown className="w-3 h-3 text-red-600" />
                        ) : (
                          <Minus className="w-3 h-3 text-slate-500" />
                        )}
                        <span>
                          {diff > 0 ? '+' : ''}
                          {fmtDec(pct, 1)}%
                        </span>
                      </span>
                    </div>
                  );
                })()}
              </div>

              {hasComparison && previousPeriodInfo && comparisonBaseline.posts > 0 && (
                <div className="flex flex-wrap items-center justify-between text-xs gap-x-2 gap-y-0.5 font-mono-tabular">
                  <span className="text-slate-600">
                    {previousPeriodInfo.shortLabel}: {fmtInt(comparisonBaseline.posts)}
                  </span>
                  <span
                    className={`font-semibold ${
                      totalPostSum > comparisonBaseline.posts
                        ? 'text-emerald-700'
                        : totalPostSum < comparisonBaseline.posts
                          ? 'text-red-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {totalPostSum > comparisonBaseline.posts ? '+' : ''}
                    {fmtInt(totalPostSum - comparisonBaseline.posts)}
                  </span>
                </div>
              )}

              <div className="text-xs text-slate-600 leading-snug">
                {topChannelUpload && topChannelUpload.posts > 0 ? (
                  <>
                    Terbanyak:{' '}
                    <span
                      className="font-semibold"
                      style={{
                        color: SOCIAL_CHANNEL_BRANDS[topChannelUpload.key].textColor,
                      }}
                    >
                      {topChannelUpload.label}
                    </span>{' '}
                    <span className="font-mono-tabular text-slate-500">
                      ({fmtInt(topChannelUpload.posts)})
                    </span>
                  </>
                ) : (
                  'Belum ada unggahan pada periode ini'
                )}
              </div>
            </div>

            {/* Dynamic 4-channel comparison mini-bars */}
            <div className="w-full pt-2.5 border-t border-slate-100 grid grid-cols-4 gap-2 items-end">
              {uploadShare.items.map((ch) => {
                const maxPosts = Math.max(1, topChannelUpload?.posts || 1);
                const hPct = ch.posts > 0 ? Math.max(20, Math.round((ch.posts / maxPosts) * 100)) : 8;
                const isWinner = topChannelUpload?.key === ch.key && ch.posts > 0;
                const brand = SOCIAL_CHANNEL_BRANDS[ch.key];
                return (
                  <div key={ch.key} className="flex flex-col items-center gap-1">
                    <div className="w-full h-5 bg-slate-100 rounded-xs flex items-end overflow-hidden">
                      <div
                        className="w-full rounded-t-xs transition-all duration-200"
                        style={{
                          height: `${hPct}%`,
                          background: isWinner ? brand.cssGradientOrPattern : '#CBD5E1',
                        }}
                      />
                    </div>
                    <div className="text-center leading-tight">
                      <div
                        className={`text-[10px] font-semibold ${
                          isWinner ? '' : 'text-slate-500'
                        }`}
                        style={isWinner ? { color: brand.textColor } : undefined}
                      >
                        {brand.tag}
                      </div>
                      <div
                        className={`text-[11px] font-mono-tabular ${
                          isWinner ? 'font-bold text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        {fmtInt(ch.posts)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </button>

          {/* Card 2: Total Followers Terbaru (4 Kanal, Non-Akumulasi) */}
          <button
            type="button"
            onClick={() => scrollToSection('sec-tren-followers')}
            className="relative overflow-hidden text-left bg-white border border-slate-200 rounded-xl p-5 print:p-3.5 flex flex-col justify-between gap-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-blue-200 cursor-pointer group print-avoid-break"
            title="Klik untuk melihat grafik Tren Followers 4 Kanal"
          >
            <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#064CFA]" />
            <div className="space-y-2 w-full">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 leading-snug">
                  Total Followers (4 Kanal)
                </span>
                <span className="w-6 h-6 rounded-md bg-[#064CFA] text-white inline-flex items-center justify-center shrink-0">
                  <Users className="w-3.5 h-3.5" />
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="font-display text-2xl sm:text-[26px] font-bold leading-tight tracking-tight text-[#064CFA] font-mono-tabular">
                  {fmtInt(latestFollowers.total)}
                </div>
                {hasComparison && previousPeriodInfo && comparisonBaseline.followers > 0 && latestFollowers.total > 0 && (() => {
                  const diff = latestFollowers.total - comparisonBaseline.followers;
                  const pct = (diff / comparisonBaseline.followers) * 100;
                  const isUp = diff > 0;
                  const isDown = diff < 0;
                  return (
                    <div>
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-semibold font-mono-tabular text-xs border whitespace-nowrap ${
                          isUp
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            : isDown
                              ? 'text-red-700 bg-red-50 border-red-200'
                              : 'text-slate-600 bg-slate-50 border-slate-200'
                        }`}
                      >
                        {isUp ? (
                          <ArrowUp className="w-3 h-3 text-emerald-600" />
                        ) : isDown ? (
                          <ArrowDown className="w-3 h-3 text-red-600" />
                        ) : (
                          <Minus className="w-3 h-3 text-slate-500" />
                        )}
                        <span>
                          {diff > 0 ? '+' : ''}
                          {fmtDec(pct, 1)}%
                        </span>
                      </span>
                    </div>
                  );
                })()}
              </div>

              {hasComparison && previousPeriodInfo && comparisonBaseline.followers > 0 && (
                <div className="flex flex-wrap items-center justify-between text-xs gap-x-2 gap-y-0.5 font-mono-tabular">
                  <span className="text-slate-600">
                    {previousPeriodInfo.followerLabel}: {fmtInt(comparisonBaseline.followers)}
                  </span>
                  <span
                    className={`font-semibold ${
                      latestFollowers.total > comparisonBaseline.followers
                        ? 'text-emerald-700'
                        : latestFollowers.total < comparisonBaseline.followers
                          ? 'text-red-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {latestFollowers.total > comparisonBaseline.followers ? '+' : ''}
                    {fmtInt(latestFollowers.total - comparisonBaseline.followers)}
                  </span>
                </div>
              )}

              <div className="text-xs text-slate-600 leading-snug">
                Posisi terakhir: {latestFollowers.latestDateLabel}
              </div>
            </div>

            {/* Dynamic 4-channel proportional audience strip */}
            {(() => {
              const tot = Math.max(1, latestFollowers.total);
              const segs = [
                {
                  brand: SOCIAL_CHANNEL_BRANDS.x,
                  val: latestFollowers.x || 0,
                },
                {
                  brand: SOCIAL_CHANNEL_BRANDS.ig,
                  val: latestFollowers.ig || 0,
                },
                {
                  brand: SOCIAL_CHANNEL_BRANDS.fb,
                  val: latestFollowers.fb || 0,
                },
                {
                  brand: SOCIAL_CHANNEL_BRANDS.tiktok,
                  val: latestFollowers.tiktok || 0,
                },
              ];
              return (
                <div className="w-full pt-2.5 border-t border-slate-100 space-y-2">
                  <div className="w-full h-2 rounded-full overflow-hidden flex bg-slate-100 gap-px">
                    {segs.map((s) => (
                      <div
                        key={s.brand.key}
                        style={{
                          width: `${(s.val / tot) * 100}%`,
                          background: s.brand.cssGradientOrPattern,
                        }}
                        title={`${s.brand.short}: ${fmtInt(s.val)}`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-center leading-tight">
                    {segs.map((s) => (
                      <div key={s.brand.key}>
                        <div
                          className="text-[10px] font-semibold"
                          style={{ color: s.brand.textColor }}
                        >
                          {s.brand.tag}
                        </div>
                        <div className="text-[11px] font-bold font-mono-tabular text-slate-800">
                          {fmtDec((s.val / tot) * 100, 0)}%
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </button>

          {/* Card 3: Total Respon Audiens + Rata-rata Kategori Tertinggi/Terendah */}
          <button
            type="button"
            onClick={() => scrollToSection('sec-respon-audiens')}
            className="relative overflow-hidden text-left bg-white border border-slate-200 rounded-xl p-5 print:p-3.5 flex flex-col justify-between gap-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-teal-200 cursor-pointer group print-avoid-break"
            title="Klik untuk melihat Analisis Respon Audiens"
          >
            <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#0D9488]" />
            <div className="space-y-2 w-full">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">
                  Total Respon Audiens
                </span>
                <span className="w-6 h-6 rounded-md bg-[#0D9488] text-white inline-flex items-center justify-center shrink-0">
                  <Heart className="w-3.5 h-3.5" />
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="font-display text-2xl sm:text-[26px] font-bold leading-tight tracking-tight text-[#0D9488] font-mono-tabular">
                  {fmtInt(totalResponSum)}
                </div>
                {hasComparison && previousPeriodInfo && comparisonBaseline.respon > 0 && (() => {
                  const diff = totalResponSum - comparisonBaseline.respon;
                  const pct = (diff / comparisonBaseline.respon) * 100;
                  const isUp = diff > 0;
                  const isDown = diff < 0;
                  return (
                    <div>
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-semibold font-mono-tabular text-xs border whitespace-nowrap ${
                          isUp
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            : isDown
                              ? 'text-red-700 bg-red-50 border-red-200'
                              : 'text-slate-600 bg-slate-50 border-slate-200'
                        }`}
                      >
                        {isUp ? (
                          <ArrowUp className="w-3 h-3 text-emerald-600" />
                        ) : isDown ? (
                          <ArrowDown className="w-3 h-3 text-red-600" />
                        ) : (
                          <Minus className="w-3 h-3 text-slate-500" />
                        )}
                        <span>
                          {diff > 0 ? '+' : ''}
                          {fmtDec(pct, 1)}%
                        </span>
                      </span>
                    </div>
                  );
                })()}
              </div>

              {hasComparison && previousPeriodInfo && comparisonBaseline.respon > 0 && (
                <div className="flex flex-wrap items-center justify-between text-xs gap-x-2 gap-y-0.5 font-mono-tabular">
                  <span className="text-slate-600">
                    {previousPeriodInfo.shortLabel}: {fmtInt(comparisonBaseline.respon)}
                  </span>
                  <span
                    className={`font-semibold ${
                      totalResponSum > comparisonBaseline.respon
                        ? 'text-emerald-700'
                        : totalResponSum < comparisonBaseline.respon
                          ? 'text-red-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {totalResponSum > comparisonBaseline.respon ? '+' : ''}
                    {fmtInt(totalResponSum - comparisonBaseline.respon)}
                  </span>
                </div>
              )}
            </div>

            {/* Dynamic high vs low category average response comparison */}
            <div className="w-full pt-2.5 border-t border-slate-100 space-y-2 text-xs">
              {(() => {
                const topAvg = Math.max(1, mostRespondedCategory?.avgRespon || 1);
                const lowAvg = leastRespondedCategory?.avgRespon || 0;
                const lowPct = Math.max(8, Math.round((lowAvg / topAvg) * 100));
                return (
                  <>
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2 leading-snug">
                        <span className="text-slate-600">
                          Tertinggi:{' '}
                          <span className="font-semibold text-slate-900">
                            {mostRespondedCategory ? mostRespondedCategory.name : '-'}
                          </span>
                        </span>
                        <span className="font-mono-tabular font-semibold text-[#0D9488] shrink-0">
                          {mostRespondedCategory ? fmtInt(mostRespondedCategory.avgRespon) : '-'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full w-full bg-[#0D9488] rounded-full" />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2 leading-snug">
                        <span className="text-slate-600">
                          Terendah:{' '}
                          <span className="font-semibold text-slate-800">
                            {leastRespondedCategory ? leastRespondedCategory.name : '-'}
                          </span>
                        </span>
                        <span className="font-mono-tabular font-medium text-slate-700 shrink-0">
                          {leastRespondedCategory ? fmtInt(leastRespondedCategory.avgRespon) : '-'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-slate-400 rounded-full"
                          style={{ width: `${lowPct}%` }}
                        />
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </button>

          {/* Card 4 (Kartu ke-8): Total Views (4 Kanal, klik untuk rincian per kanal) */}
          {(() => {
            const vm = engagementComparison.views;
            const isUp = vm.diff > 0;
            const isDown = vm.diff < 0;
            const topViewChannel = vm.channels[0] ?? null;
            return (
              <button
                type="button"
                onClick={() => setActiveEngagementMetric('views')}
                className="relative overflow-hidden text-left bg-white border border-slate-200 rounded-xl p-5 print:p-3.5 flex flex-col justify-between gap-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-indigo-200 cursor-pointer group print-avoid-break"
                title="Klik untuk melihat rincian Total Views per kanal"
              >
                <div className="absolute top-0 left-0 right-0 h-[3px] bg-indigo-600" />
                <div className="space-y-2 w-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 leading-snug">
                      Total Views
                    </span>
                    <span className="w-6 h-6 rounded-md bg-indigo-600 text-white inline-flex items-center justify-center shrink-0">
                      <Eye className="w-3.5 h-3.5" />
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-display text-2xl sm:text-[26px] font-bold leading-tight tracking-tight text-indigo-700 font-mono-tabular">
                      {fmtInt(vm.current)}
                    </div>
                    {hasComparison && previousPeriodInfo && vm.baseline > 0 && (
                      <div>
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-semibold font-mono-tabular text-xs border whitespace-nowrap ${
                            isUp
                              ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                              : isDown
                                ? 'text-red-700 bg-red-50 border-red-200'
                                : 'text-slate-600 bg-slate-50 border-slate-200'
                          }`}
                        >
                          {isUp ? (
                            <ArrowUp className="w-3 h-3 text-emerald-600" />
                          ) : isDown ? (
                            <ArrowDown className="w-3 h-3 text-red-600" />
                          ) : (
                            <Minus className="w-3 h-3 text-slate-500" />
                          )}
                          <span>
                            {vm.diff > 0 ? '+' : ''}
                            {fmtDec(vm.pct, 1)}%
                          </span>
                        </span>
                      </div>
                    )}
                  </div>

                  {hasComparison && previousPeriodInfo && vm.baseline > 0 && (
                    <div className="flex flex-wrap items-center justify-between text-xs gap-x-2 gap-y-0.5 font-mono-tabular">
                      <span className="text-slate-600">
                        {previousPeriodInfo.shortLabel}: {fmtInt(vm.baseline)}
                      </span>
                      <span
                        className={`font-semibold ${
                          isUp
                            ? 'text-emerald-700'
                            : isDown
                              ? 'text-red-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {vm.diff > 0 ? '+' : ''}
                        {fmtInt(vm.diff)}
                      </span>
                    </div>
                  )}

                  <div className="text-xs text-slate-600 leading-snug">
                    {topViewChannel && topViewChannel.value > 0 ? (
                      <>
                        Terbanyak:{' '}
                        <span
                          className="font-semibold"
                          style={{
                            color: SOCIAL_CHANNEL_BRANDS[topViewChannel.key].textColor,
                          }}
                        >
                          {topViewChannel.label}
                        </span>{' '}
                        <span className="font-mono-tabular text-slate-500">
                          ({fmtDec(topViewChannel.pct, 0)}%)
                        </span>
                      </>
                    ) : (
                      'Belum ada data views pada periode ini'
                    )}
                  </div>
                </div>

                {/* 4-channel proportional views strip + click cue */}
                <div className="w-full pt-2.5 border-t border-slate-100 space-y-2">
                  <div className="w-full h-2 rounded-full overflow-hidden flex bg-slate-100 gap-px">
                    {vm.channels.map((ch) => (
                      <div
                        key={`vw-bar-${ch.key}`}
                        style={{
                          width: `${ch.pct}%`,
                          background: SOCIAL_CHANNEL_BRANDS[ch.key].cssGradientOrPattern,
                        }}
                        title={`${ch.label}: ${fmtInt(ch.value)}`}
                      />
                    ))}
                  </div>
                  <div className="no-print flex items-center justify-between text-[11px] text-slate-500 group-hover:text-slate-700 transition-colors">
                    <span>Klik untuk rincian per kanal</span>
                    <span>→</span>
                  </div>
                </div>
              </button>
            );
          })()}
        </div>
      )}

      {/* SECTION A: Items 1 & 2 (Proporsi Unggahan Pie + Tren Followers 4 Kanal) */}
      {(activeSubSection === 'ringkasan' ||
        activeSubSection === 'proporsi-followers') && (
        <>
          <div
            id="sec-proporsi-kanal"
            role="button"
            tabIndex={0}
            onClick={() => setShowPostTrendModal(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setShowPostTrendModal(true);
              }
            }}
            title="Klik untuk melihat tren postingan harian, mingguan, dan bulanan tiap kanal"
            className="bg-white border border-slate-200 rounded-lg p-6 print:p-4 scroll-mt-4 print:overflow-visible print-avoid-break cursor-pointer transition-all duration-150 hover:border-slate-300 hover:shadow-md group"
          >
            <ChannelUploadPieChart
              items={uploadShare.items}
              totalPosts={uploadShare.totalPosts}
              periodLabel={selectedPeriodLabel}
            />
            <div className="no-print mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 group-hover:text-slate-800 transition-colors">
              <span>Klik kartu ini untuk melihat grafik garis tren postingan per hari, minggu, dan bulan</span>
              <span className="font-semibold">Lihat Tren →</span>
            </div>
          </div>

          <div
            id="sec-tren-followers"
            className="bg-white border border-slate-200 rounded-lg p-6 print:p-4 scroll-mt-4 print:overflow-visible print-avoid-break"
          >
            <FollowerMultiLineChart
              series={followerSeries}
              dailySeries={dailyFollowerSeries}
              granularity={followerGranularity}
              onChangeGranularity={setFollowerGranularity}
              previousFollowers={
                hasPreviousPeriodData ? comparisonBaseline.followersSnapshot : null
              }
              previousPeriodLabel={
                hasPreviousPeriodData && previousPeriodInfo
                  ? previousPeriodInfo.shortLabel
                  : null
              }
            />
          </div>
        </>
      )}

      {/* SECTION B: Items 3, 4 & 5 (Merged Produksi vs Rata-rata Respon Flow Charts + Top Respon) */}
      {(activeSubSection === 'ringkasan' ||
        activeSubSection === 'kategori-respon') && (
        <>
          <div
            id="sec-respon-audiens"
            className="bg-white border border-slate-200 rounded-lg p-6 print:p-4 overflow-hidden print:overflow-visible scroll-mt-4 print-avoid-break"
          >
            <PillarContentComparisonChart
              title="3. Produksi vs Rata-rata Respon per Pilar Konten"
              categoryItems={categoryStats}
              pngFilename="brin-produksi-vs-respon-pilar.png"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 print:p-4 overflow-hidden print:overflow-visible print-avoid-break">
            <ProductionVsResponseFlowChart
              title="4. Produksi vs Rata-rata Respon per Kemasan / Elemen Heuristik"
              items={heuristicStats}
              leftColumnLabel="Produksi Konten"
              rightColumnLabel="Rata-rata Respon / Konten"
              paletteOffset={2}
              pngFilename="brin-produksi-vs-respon-kemasan.png"
            />
          </div>

          {topResponPosts.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-6 print:p-4 overflow-hidden print:overflow-visible print-avoid-break">
              <TopResponPostsTable topPosts={topResponPosts} />
            </div>
          )}

          <div
            id="sec-top-views"
            className="bg-white border border-slate-200 rounded-lg p-6 print:p-4 overflow-hidden print:overflow-visible scroll-mt-4"
          >
            <TopViewsByChannelPanel
              groups={topViewsByChannel}
              periodLabel={selectedPeriodLabel}
              variant="dashboard"
            />
          </div>
        </>
      )}

      {/* SECTION C: Items 6, 7 & 8 (ER Ideal Gauge, Sentimen Bulanan, & Dimensi) */}
      {(activeSubSection === 'ringkasan' ||
        activeSubSection === 'er-sentimen') && (
        <>
          <div className="bg-white border border-slate-200 rounded-lg p-6 print:p-4 print:overflow-visible">
            <EngagementRateGaugeGrid benchmarks={erBenchmarks} />
          </div>

          <div
            id="sec-sentimen-komentar"
            className="bg-white border border-slate-200 rounded-lg p-6 print:p-4 scroll-mt-4 print:overflow-visible print-avoid-break space-y-4"
          >
            {isBaselineYear && (
              <div className="flex items-start gap-2 px-3.5 py-2.5 bg-blue-50/70 border border-blue-200 rounded-md text-xs text-blue-900">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#064CFA]" />
                <span>
                  Data kuantitas sentimen tahun 2025 bersumber dari worksheet{' '}
                  <strong className="font-semibold">Sentimen start Agt</strong> dan tersedia mulai bulan{' '}
                  <strong className="font-semibold">Agustus 2025</strong> (Agustus–Desember 2025).
                </span>
              </div>
            )}
            <SentimentMonthlyPanel
              summary={sentimentSummary}
              availableMonths={availableMonths}
              selectedMonth={selectedMonth}
              onSelectMonth={setSelectedMonth}
            />
          </div>

          {renderDimensiSection()}
        </>
      )}

      {/* SECTION C2: Item 9 (Produksi dan Kawasan) */}
      {(activeSubSection === 'ringkasan' ||
        activeSubSection === 'produksi-kawasan') && (
        <div
          id="sec-produksi-kawasan"
          className="bg-white border border-slate-200 rounded-lg p-6 print:p-4 scroll-mt-4 print:overflow-visible print-avoid-break"
        >
          <ProduksiKawasanPanel
            stats={produksiKawasanStats}
            periodLabel={selectedPeriodLabel}
            variant="dashboard"
          />
        </div>
      )}

      {/* SECTION D: Laporan Formal & Holistik */}
      {activeSubSection === 'laporan' && (
        <PerformaLaporanView
          bundle={laporanBundle}
          overrideRecord={narrativeOverrides[laporanBundle.overrideKey]}
          onSaveOverride={onSaveNarrativeOverride}
          onResetOverride={onResetNarrativeOverride}
          readOnly={readOnly}
        />
      )}

      {/* Pop-up Rincian Interaksi per Kanal */}
      {activeEngagementMetric && (() => {
        const metaMap = {
          likes: {
            label: 'Total Likes',
            unit: 'likes',
            accent: '#E11D48',
            iconBg: 'bg-rose-600',
            Icon: Heart,
            metric: engagementComparison.likes,
          },
          comments: {
            label: 'Total Comments',
            unit: 'comments',
            accent: '#064CFA',
            iconBg: 'bg-[#064CFA]',
            Icon: MessageCircle,
            metric: engagementComparison.comments,
          },
          shares: {
            label: 'Total Shares',
            unit: 'shares',
            accent: '#0D9488',
            iconBg: 'bg-[#0D9488]',
            Icon: Share2,
            metric: engagementComparison.shares,
          },
          saves: {
            label: 'Total Saves',
            unit: 'saves',
            accent: '#D97706',
            iconBg: 'bg-amber-600',
            Icon: Bookmark,
            metric: engagementComparison.saves,
          },
          views: {
            label: 'Total Views',
            unit: 'views',
            accent: '#4F46E5',
            iconBg: 'bg-indigo-600',
            Icon: Eye,
            metric: engagementComparison.views,
          },
        } as const;
        const active = metaMap[activeEngagementMetric];
        const { Icon, metric } = active;
        const isUp = metric.diff > 0;
        const isDown = metric.diff < 0;

        const maxChannelValue = Math.max(
          1,
          ...metric.channels.map((ch) => ch.value)
        );

        return (
          <div
            className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setActiveEngagementMetric(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="engagement-modal-title"
          >
            <div
              className="relative overflow-hidden bg-white border border-slate-200 rounded-xl shadow-2xl max-w-md w-full"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="h-[3px] w-full"
                style={{ background: active.accent }}
              />

              {/* Header */}
              <div className="px-5 pt-4 pb-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-md ${active.iconBg} text-white inline-flex items-center justify-center shrink-0`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h3
                      id="engagement-modal-title"
                      className="text-base font-semibold text-slate-900 truncate"
                    >
                      {active.label} per Kanal
                    </h3>
                    <p className="text-xs text-slate-500">{selectedPeriodLabel}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveEngagementMetric(null)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
                  aria-label="Tutup pop-up"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4">
                {/* Clean Total Summary */}
                <div className="flex items-baseline justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="text-xs text-slate-500">Total Semua Kanal</div>
                    <div className="font-display text-3xl font-bold text-slate-900 font-mono-tabular mt-0.5">
                      {fmtInt(metric.current)}
                    </div>
                  </div>
                  {hasComparison && previousPeriodInfo && metric.baseline > 0 && (
                    <div className="text-right">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold font-mono-tabular border ${
                          isUp
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            : isDown
                              ? 'text-red-700 bg-red-50 border-red-200'
                              : 'text-slate-600 bg-slate-50 border-slate-200'
                        }`}
                      >
                        {isUp ? (
                          <ArrowUp className="w-3.5 h-3.5 text-emerald-600" />
                        ) : isDown ? (
                          <ArrowDown className="w-3.5 h-3.5 text-red-600" />
                        ) : (
                          <Minus className="w-3.5 h-3.5 text-slate-500" />
                        )}
                        <span>
                          {isUp ? 'Naik ' : isDown ? 'Turun ' : ''}
                          {fmtDec(Math.abs(metric.pct), 1)}%
                        </span>
                      </span>
                      <div className="text-[11px] text-slate-500 mt-1 font-mono-tabular">
                        {previousPeriodInfo.label}: {fmtInt(metric.baseline)}
                      </div>
                    </div>
                  )}
                </div>

                {/* Simple Per-Channel Numbers */}
                <div className="space-y-3.5">
                  {metric.channels.map((ch) => {
                    const brand = SOCIAL_CHANNEL_BRANDS[ch.key];
                    const barWidth =
                      ch.value > 0
                        ? Math.max(4, Math.round((ch.value / maxChannelValue) * 100))
                        : 0;
                    return (
                      <div key={ch.key} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SocialPlatformBadge
                              channel={ch.key}
                              color={brand.color}
                              size="sm"
                            />
                            <span className="text-sm font-medium text-slate-800 truncate">
                              {ch.label}
                            </span>
                          </div>
                          <span className="text-lg font-bold text-slate-900 font-mono-tabular shrink-0">
                            {fmtInt(ch.value)}
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${barWidth}%`,
                              background: brand.cssGradientOrPattern,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveEngagementMetric(null)}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Pop-up Tren Postingan per Hari / Minggu / Bulan (4 Kanal) */}
      {showPostTrendModal && (
        <PostTrendLineChartModal
          rows={filteredRawRows}
          periodLabel={selectedPeriodLabel}
          onClose={() => setShowPostTrendModal(false)}
        />
      )}
    </div>
  );
};
