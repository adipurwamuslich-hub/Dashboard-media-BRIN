import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Pencil,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import { PerformaLaporanBundle } from '../services/performaReportService';
import {
  DeckInsightKey,
  DeckSlideId,
  buildDeckInsights,
  deckSectionStorageKey,
  parseInsightLines,
} from '../services/performaDeckService';
import {
  ChannelUploadPieChart,
  EngagementRateGaugeGrid,
  FollowerMultiLineChart,
  PillarContentComparisonChart,
  ProductionVsResponseFlowChart,
  ProduksiKawasanPanel,
  SentimentMonthlyPanel,
  TopResponPostsTable,
  TopViewsByChannelPanel,
} from './PerformaCharts';

interface PerformaDeckViewProps {
  bundle: PerformaLaporanBundle;
  savedSections: Record<string, string>;
  onSaveDeckInsight: (storageKey: string, value: string, defaultValue: string) => void;
  onResetDeckInsight: (storageKey: string) => void;
  readOnly?: boolean;
}

interface SlideMeta {
  id: DeckSlideId;
  shortLabel: string;
  kicker: string;
  title: string;
}

const fmtInt = (n: number): string => Math.round(n).toLocaleString('id-ID');
const fmtDec = (n: number, digits = 1): string =>
  n.toFixed(digits).replace('.', ',');
const fmtSignedPct = (n: number, digits = 1): string =>
  `${n >= 0 ? '+' : ''}${fmtDec(n, digits)}%`;

const POS_CLOUD_COLORS = ['#047857', '#059669', '#0D9488', '#10B981', '#0F766E'];
const NEG_CLOUD_COLORS = ['#B91C1C', '#DC2626', '#E11D48', '#BE123C', '#991B1B'];

export const PerformaDeckView: React.FC<PerformaDeckViewProps> = ({
  bundle,
  savedSections,
  onSaveDeckInsight,
  onResetDeckInsight,
  readOnly = false,
}) => {
  const defaultInsights = useMemo(() => buildDeckInsights(bundle), [bundle]);

  const effectiveInsights = useMemo(() => {
    const out = { ...defaultInsights };
    (Object.keys(defaultInsights) as DeckInsightKey[]).forEach((key) => {
      const custom = savedSections[deckSectionStorageKey(key)];
      if (typeof custom === 'string' && custom.trim()) {
        out[key] = custom.trim();
      }
    });
    return out;
  }, [defaultInsights, savedSections]);

  const slides: SlideMeta[] = useMemo(() => {
    const list: SlideMeta[] = [
      {
        id: 'cover',
        shortLabel: 'Sampul',
        kicker: 'Ringkasan Eksekutif',
        title: 'Laporan Performa Media Sosial',
      },
    ];
    const isBaselineYear = bundle.selectedYear === '2025';
    if (bundle.isAnnualReport) {
      list.push({
        id: 'interaksiTahunan',
        shortLabel: isBaselineYear ? 'Interaksi 2025' : 'Interaksi YoY',
        kicker: isBaselineYear
          ? 'Total Interaksi 2025'
          : `Capaian vs ${bundle.baseline2025.year}`,
        title: isBaselineYear
          ? 'Total Interaksi Tahunan 2025'
          : 'Total Interaksi Tahunan',
      });
    }
    list.push(
      {
        id: 'proporsiKonten',
        shortLabel: 'Distribusi',
        kicker: 'Distribusi Konten',
        title: 'Proporsi Postingan per Kanal',
      },
      {
        id: 'pertumbuhanFollowers',
        shortLabel: 'Followers',
        kicker: 'Pertumbuhan Audiens',
        title: 'Tren Pengikut Kanal Resmi',
      },
      {
        id: 'pilarKonten',
        shortLabel: 'Pilar',
        kicker: 'Efektivitas Editorial',
        title: 'Pilar Konten vs Rata-Rata Respon',
      },
      {
        id: 'kemasanKonten',
        shortLabel: 'Kemasan',
        kicker: 'Strategi Penyajian',
        title: 'Kemasan Konten vs Rata-Rata Respon',
      },
      {
        id: 'topRespon',
        shortLabel: 'Top Respon',
        kicker: 'Performa Puncak',
        title: 'Konten Pemicu Respon Tertinggi',
      },
      {
        id: 'topViews',
        shortLabel: 'Top Views',
        kicker: 'Jangkauan Kanal',
        title: 'Top Views Konten per Kanal',
      },
      {
        id: 'engagementRate',
        shortLabel: 'ER Kanal',
        kicker: 'Kualitas Keterlibatan',
        title: 'Engagement Rate vs Batas Ideal',
      },
      {
        id: 'sentimenIsi',
        shortLabel: 'Sentimen',
        kicker: 'Suara Publik',
        title: 'Sentimen & Awan Kata Komentar',
      },
      {
        id: 'produksiKawasan',
        shortLabel: 'Produksi',
        kicker: 'Kolaborasi Unit',
        title: 'Produksi, Kawasan & Unit Riset',
      },
      {
        id: 'monitorEksternal',
        shortLabel: 'Eksternal',
        kicker: 'Reputasi Media',
        title: 'Ringkasan Monitor Eksternal',
      },
      {
        id: 'temuanRekomendasi',
        shortLabel: 'Kesimpulan',
        kicker: 'Langkah Lanjutan',
        title: 'Temuan Penting & Rekomendasi',
      }
    );
    return list;
  }, [bundle.isAnnualReport, bundle.selectedYear, bundle.baseline2025.year]);

  const [activeIdx, setActiveIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [editingKey, setEditingKey] = useState<DeckInsightKey | null>(null);
  const [draftText, setDraftText] = useState('');
  const [isPrintingDeck, setIsPrintingDeck] = useState(false);

  useEffect(() => {
    setActiveIdx((prev) => Math.min(prev, Math.max(0, slides.length - 1)));
  }, [slides.length]);

  useEffect(() => {
    setEditingKey(null);
  }, [activeIdx, bundle.overrideKey]);

  const goPrev = () => setActiveIdx((i) => Math.max(0, i - 1));
  const goNext = () => setActiveIdx((i) => Math.min(slides.length - 1, i + 1));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.isContentEditable);
      if (isTyping) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setActiveIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setActiveIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, slides.length]);

  useEffect(() => {
    if (!isFullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isFullscreen]);

  const startEdit = (key: DeckInsightKey) => {
    if (readOnly) return;
    setDraftText(effectiveInsights[key]);
    setEditingKey(key);
  };

  const commitEdit = (key: DeckInsightKey) => {
    onSaveDeckInsight(deckSectionStorageKey(key), draftText, defaultInsights[key]);
    setEditingKey(null);
  };

  const resetEdit = (key: DeckInsightKey) => {
    onResetDeckInsight(deckSectionStorageKey(key));
    setEditingKey(null);
  };

  const isKeyCustom = (key: DeckInsightKey) => {
    const val = savedSections[deckSectionStorageKey(key)];
    return (
      typeof val === 'string' &&
      val.trim().length > 0 &&
      val.trim() !== defaultInsights[key].trim()
    );
  };

  const handleDownloadDeckPdf = () => {
    if (isPrintingDeck) return;
    document.documentElement.setAttribute('data-print-mode', 'deck');
    setIsPrintingDeck(true);
  };

  useEffect(() => {
    if (!isPrintingDeck) return;
    const cleanup = () => {
      document.documentElement.removeAttribute('data-print-mode');
      setIsPrintingDeck(false);
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    const timer = window.setTimeout(() => {
      window.print();
    }, 180);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', cleanup);
    };
  }, [isPrintingDeck]);

  useEffect(() => {
    return () => {
      document.documentElement.removeAttribute('data-print-mode');
    };
  }, []);

  const annualTotals = useMemo(() => {
    const b25 = bundle.baseline2025;
    const t = bundle.engagementTotals;
    const combinedCurr = t.likes + t.comments + t.shares + t.saves;
    const combinedBase = b25.likes + b25.comments + b25.shares + b25.saves;
    const mk = (label: string, curr: number, base: number) => ({
      label,
      curr,
      base,
      diffPct: base > 0 ? ((curr - base) / base) * 100 : 0,
      ratioPct: base > 0 ? (curr / base) * 100 : 0,
    });
    return {
      combined: mk('Total Interaksi', combinedCurr, combinedBase),
      items: [
        mk('Likes', t.likes, b25.likes),
        mk('Comments', t.comments, b25.comments),
        mk('Shares', t.shares, b25.shares),
        mk('Saves', t.saves, b25.saves),
      ],
    };
  }, [bundle.engagementTotals, bundle.baseline2025]);

  const currentSlide = slides[activeIdx] || slides[0];
  const progressPct =
    slides.length > 1 ? ((activeIdx + 1) / slides.length) * 100 : 100;

  const renderInsightPanel = (
    key: DeckInsightKey,
    heading = 'Insight Utama',
    layout: 'side' | 'strip' | 'tall' = 'side',
    forPrint = false
  ) => {
    const isEditing = !forPrint && editingKey === key;
    const lines = parseInsightLines(effectiveInsights[key]);
    const customized = isKeyCustom(key);

    return (
      <div
        className={`flex flex-col rounded-xl bg-[#F4F8FE] border border-[#DCEAFE] ${
          layout === 'strip'
            ? forPrint ? 'px-5 py-3' : 'px-4 py-2.5'
            : forPrint ? 'p-6 h-full justify-center' : 'p-5 sm:p-6 h-full'
        }`}
      >
        <div className={`flex items-center justify-between gap-2 ${layout === 'strip' ? 'mb-2' : 'mb-3.5'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className={`${layout === 'strip' ? 'text-[13px]' : 'text-[15px]'} font-bold tracking-wide text-[#064CFA] uppercase`}>
              {heading}
            </span>
            {customized && !forPrint && (
              <span className="text-[11px] text-slate-500 whitespace-nowrap">
                · Diedit
              </span>
            )}
          </div>
          {!readOnly && !isEditing && !forPrint && (
            <div className="flex items-center gap-1 shrink-0">
              {customized && (
                <button
                  type="button"
                  onClick={() => resetEdit(key)}
                  className="p-1.5 text-slate-400 hover:text-[#0B1F3A] rounded-md hover:bg-white/80 transition-colors"
                  title="Kembalikan poin otomatis"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => startEdit(key)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#1E3A8A] bg-white border border-[#BFDBFE] rounded-md hover:bg-[#EFF6FF] transition-colors whitespace-nowrap"
              >
                <Pencil className="w-3 h-3" />
                <span>Edit</span>
              </button>
            </div>
          )}
        </div>

        {isEditing ? (
          <div className="space-y-2.5">
            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              rows={layout === 'strip' ? 4 : layout === 'tall' ? 9 : 7}
              className="w-full px-3.5 py-2.5 text-[15px] leading-relaxed text-[#0B1F3A] bg-white border border-[#93C5FD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/40 focus:border-[#064CFA]"
              placeholder="Satu poin per baris (awalan • opsional)"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingKey(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                <X className="w-3.5 h-3.5" />
                <span>Batal</span>
              </button>
              <button
                type="button"
                onClick={() => commitEdit(key)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#064CFA] rounded-md hover:bg-[#053FD1]"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan</span>
              </button>
            </div>
          </div>
        ) : (
          <ul
            className={
              layout === 'strip'
                ? forPrint
                  ? 'grid grid-cols-3 gap-x-6 gap-y-2'
                  : 'grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-2.5'
                : 'space-y-4'
            }
          >
            {lines.map((line, i) => (
              <li
                key={i}
                className={`flex items-start gap-2.5 ${
                  layout === 'strip'
                    ? forPrint
                      ? 'text-[13.5px] leading-[1.38]'
                      : 'text-[13.5px] leading-[1.4]'
                    : layout === 'tall'
                      ? forPrint
                        ? 'text-[18px] leading-[1.5]'
                        : 'text-[16.5px] leading-[1.52]'
                      : forPrint
                        ? 'text-[17px] leading-[1.48]'
                        : 'text-[16px] leading-[1.5]'
                } text-[#1E293B]`}
              >
                <span
                  className={`font-mono-tabular ${layout === 'strip' ? 'text-[12px]' : 'text-[13px]'} font-bold mt-0.5 shrink-0 ${
                    heading === 'Rekomendasi Strategis'
                      ? 'text-[#0284C7]'
                      : 'text-[#064CFA]'
                  }`}
                >
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1">{line}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  const renderWordCloudCard = (
    title: string,
    words: Array<{ word: string; count: number }>,
    tone: 'pos' | 'neg',
    forPrint = false
  ) => {
    const palette = tone === 'pos' ? POS_CLOUD_COLORS : NEG_CLOUD_COLORS;
    const maxCount = Math.max(1, ...words.map((w) => w.count));
    const minCount = Math.min(...words.map((w) => w.count), maxCount);
    const span = Math.max(1, maxCount - minCount);

    // Deterministic gentle interleave so large and small words create a natural cloud cluster
    const ordered = [...words];
    const arranged: Array<{ word: string; count: number; rank: number }> = [];
    ordered.forEach((item, idx) => {
      const entry = { ...item, rank: idx };
      if (idx % 2 === 0) arranged.push(entry);
      else arranged.unshift(entry);
    });

    return (
      <div
        className={`rounded-xl border px-4 py-3 gap-1.5 flex flex-col ${
          tone === 'pos'
            ? 'bg-emerald-50/35 border-emerald-200/80'
            : 'bg-rose-50/35 border-rose-200/80'
        }`}
      >
        <div
          className={`text-[13.5px] font-bold tracking-wide ${
            tone === 'pos' ? 'text-emerald-800' : 'text-red-800'
          }`}
        >
          {title}
        </div>
        {words.length === 0 ? (
          <p className="text-sm text-slate-400 py-5 text-center">
            Belum ada kata kunci pada periode ini.
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 min-h-[90px] max-h-[108px] overflow-hidden content-center px-1">
            {arranged.map((w) => {
              const norm = (w.count - minCount) / span;
              const fontSize = forPrint ? 12.5 + norm * 14.5 : 12.5 + norm * 15;
              const color = palette[w.rank % palette.length];
              const weight = w.rank < 4 ? 800 : w.rank < 9 ? 600 : 500;
              const opacity = 0.72 + norm * 0.28;
              return (
                <span
                  key={w.word}
                  className="font-display leading-tight select-none"
                  style={{
                    fontSize: `${fontSize.toFixed(1)}px`,
                    fontWeight: weight,
                    color,
                    opacity,
                  }}
                >
                  {w.word}
                </span>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderSlideBody = (
    slideId: DeckSlideId = currentSlide.id,
    forPrint = false
  ) => {
    switch (slideId) {
      case 'cover': {
        return (
          <div
            className={`relative flex flex-col justify-between h-full ${
              forPrint ? 'min-h-full' : 'min-h-[540px]'
            } px-8 py-9 sm:px-12 sm:py-12 overflow-hidden`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 1200 675"
              preserveAspectRatio="xMaxYMid slice"
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              <defs>
                <linearGradient id="deckSkyGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#EFF6FF" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#DBEAFE" stopOpacity="0.55" />
                </linearGradient>
                <linearGradient id="deckRoyalGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#064CFA" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.06" />
                </linearGradient>
              </defs>
              <circle cx="1070" cy="120" r="340" fill="url(#deckSkyGrad)" />
              <circle cx="1140" cy="590" r="240" fill="url(#deckRoyalGrad)" />
              <path
                d="M780 675 L1200 180 L1200 675 Z"
                fill="#E0F2FE"
                opacity="0.5"
              />
            </svg>

            <div className="relative z-10 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <img
                  src="/logo-brin.svg"
                  alt="Logo BRIN"
                  className={forPrint ? 'h-16 w-auto object-contain shrink-0' : 'h-12 sm:h-14 w-auto object-contain shrink-0'}
                  referrerPolicy="no-referrer"
                />
                <div className="h-10 w-px bg-[#BFDBFE]" />
                <div className={`${forPrint ? 'text-base' : 'text-sm sm:text-[15px]'} font-semibold text-[#334155] leading-snug`}>
                  Badan Riset dan Inovasi Nasional
                  <div className="text-slate-500 font-normal">
                    Tim Produksi Media Sosial
                  </div>
                </div>
              </div>
              <div className={`${forPrint ? 'block text-sm' : 'hidden sm:block text-[13px]'} font-semibold text-[#064CFA] font-mono-tabular uppercase tracking-wide`}>
                {bundle.isAnnualReport ? 'Laporan Tahunan' : 'Ringkasan Kinerja'}
              </div>
            </div>

            <div className="relative z-10 max-w-4xl space-y-6 my-auto py-8">
              <div className={`${forPrint ? 'text-lg' : 'text-base'} font-bold tracking-wide text-[#0284C7]`}>
                Ringkasan Eksekutif Media Sosial
              </div>
              <h1
                className={`font-display ${forPrint ? 'text-[72px]' : 'text-4xl sm:text-5xl lg:text-[64px]'} font-extrabold leading-[1.03] tracking-[-0.03em] text-[#0B1F3A]`}
                style={{ textWrap: 'balance' }}
              >
                Laporan Performa Media Sosial
              </h1>
              <div className="w-24 h-1.5 rounded-full bg-gradient-to-r from-[#064CFA] to-[#38BDF8]" />
              <p className={`${forPrint ? 'text-[34px]' : 'text-xl sm:text-[28px]'} font-display font-bold text-[#2563EB]`}>
                {bundle.periodLabel}
              </p>
            </div>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 pt-6 border-t border-[#DBEAFE]">
              <div className={`flex flex-wrap items-center gap-x-6 gap-y-1 ${forPrint ? 'text-[18px]' : 'text-base'} text-[#334155]`}>
                <span>
                  <span className="font-mono-tabular font-bold text-[#0B1F3A]">
                    {fmtInt(bundle.channelShare.totalPosts)}
                  </span>{' '}
                  unggahan
                </span>
                <span className="text-[#93C5FD]" aria-hidden="true">·</span>
                <span>
                  <span className="font-mono-tabular font-bold text-[#0B1F3A]">
                    {fmtInt(bundle.engagementTotals.totalViews)}
                  </span>{' '}
                  penayangan
                </span>
                <span className="text-[#93C5FD]" aria-hidden="true">·</span>
                <span>
                  <span className="font-mono-tabular font-bold text-[#0B1F3A]">
                    {fmtInt(bundle.latestFollowersTotal)}
                  </span>{' '}
                  pengikut
                </span>
              </div>

              {bundle.isAnnualReport && bundle.selectedYear !== '2025' && (
                <div className={`${forPrint ? 'text-[18px]' : 'text-base'} font-semibold text-[#064CFA]`}>
                  Interaksi{' '}
                  <span className="font-mono-tabular font-extrabold">
                    {fmtSignedPct(annualTotals.combined.diffPct)}
                  </span>{' '}
                  vs {bundle.baseline2025.year}
                </div>
              )}
            </div>
          </div>
        );
      }

      case 'interaksiTahunan': {
        const isBaselineYear = bundle.selectedYear === '2025';
        const maxCurrOnly = Math.max(
          ...annualTotals.items.map((i) => i.curr),
          1
        );
        return (
          <div className={`grid ${forPrint ? 'grid-cols-12' : 'grid-cols-1 lg:grid-cols-12'} gap-7 items-stretch h-full`}>
            <div className={`${forPrint ? 'col-span-7' : 'lg:col-span-7'} flex flex-col justify-center space-y-6`}>
              <div className="space-y-2">
                <div className={`${forPrint ? 'text-[15px]' : 'text-sm'} font-semibold text-[#0284C7]`}>
                  Gabungan Likes, Comments, Shares &amp; Saves
                </div>
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <span className={`font-display font-extrabold font-mono-tabular ${forPrint ? 'text-[72px]' : 'text-5xl lg:text-[62px]'} leading-none tracking-tight text-[#0B1F3A]`}>
                    {fmtInt(annualTotals.combined.curr)}
                  </span>
                  {!isBaselineYear && (
                    <span
                      className={`font-mono-tabular ${forPrint ? 'text-2xl' : 'text-xl'} font-extrabold ${
                        annualTotals.combined.diffPct >= 0
                          ? 'text-emerald-600'
                          : 'text-red-600'
                      }`}
                    >
                      {fmtSignedPct(annualTotals.combined.diffPct)} vs{' '}
                      {bundle.baseline2025.year}
                    </span>
                  )}
                </div>
                {!isBaselineYear ? (
                  <p className={`${forPrint ? 'text-[16px]' : 'text-[15px]'} text-slate-600`}>
                    Capaian{' '}
                    <span className="font-bold text-[#064CFA] font-mono-tabular">
                      {fmtDec(annualTotals.combined.ratioPct, 1)}%
                    </span>{' '}
                    dari tahun {bundle.baseline2025.year} (
                    <span className="font-mono-tabular font-medium">
                      {fmtInt(annualTotals.combined.base)}
                    </span>
                    )
                  </p>
                ) : (
                  <p className={`${forPrint ? 'text-[16px]' : 'text-[15px]'} text-slate-600`}>
                    Akumulasi seluruh kanal resmi tahun 2025 sebagai acuan dasar evaluasi tahunan
                  </p>
                )}
              </div>

              <div className={`grid ${forPrint ? 'grid-cols-4' : 'grid-cols-2 sm:grid-cols-4'} gap-4`}>
                {annualTotals.items.map((item) => {
                  const isUp = item.diffPct >= 0;
                  return (
                    <div
                      key={item.label}
                      className="rounded-xl border border-[#DCEAFE] bg-white p-4 space-y-1"
                    >
                      <div className="text-sm font-medium text-slate-500">{item.label}</div>
                      <div className={`font-display font-extrabold font-mono-tabular ${forPrint ? 'text-[26px]' : 'text-2xl'} text-[#0B1F3A]`}>
                        {fmtInt(item.curr)}
                      </div>
                      {!isBaselineYear && (
                        <>
                          <div
                            className={`text-sm font-mono-tabular font-bold ${
                              isUp ? 'text-emerald-600' : 'text-red-600'
                            }`}
                          >
                            {isUp ? '▲ ' : '▼ '}
                            {fmtSignedPct(item.diffPct)}
                          </div>
                          <div className="text-[12.5px] text-slate-500 font-mono-tabular">
                            Capaian {fmtDec(item.ratioPct, 1)}%
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3.5 pt-3 border-t border-[#E2E8F0]">
                {annualTotals.items.map((item) => {
                  const maxVal = isBaselineYear
                    ? maxCurrOnly
                    : Math.max(item.curr, item.base, 1);
                  const currW = (item.curr / maxVal) * 100;
                  const baseW = (item.base / maxVal) * 100;
                  return (
                    <div key={item.label} className="space-y-1.5">
                      <div className="flex justify-between text-[14px] text-slate-600 font-mono-tabular">
                        <span className="font-sans font-bold text-[#0B1F3A]">
                          {item.label}
                        </span>
                        {isBaselineYear ? (
                          <strong className="text-[#064CFA]">{fmtInt(item.curr)}</strong>
                        ) : (
                          <span>
                            {fmtInt(item.base)} →{' '}
                            <strong className="text-[#064CFA]">{fmtInt(item.curr)}</strong>
                          </span>
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="h-3.5 w-full bg-[#EFF6FF] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#064CFA] to-[#38BDF8]"
                            style={{ width: `${Math.max(4, currW)}%` }}
                          />
                        </div>
                        {!isBaselineYear && (
                          <div className="h-2 w-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#CBD5E1]"
                              style={{ width: `${Math.max(4, baseW)}%` }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={forPrint ? 'col-span-5' : 'lg:col-span-5'}>
              {renderInsightPanel('interaksiTahunan', 'Insight Utama', 'side', forPrint)}
            </div>
          </div>
        );
      }

      case 'proporsiKonten': {
        return (
          <div className={`grid ${forPrint ? 'grid-cols-12' : 'grid-cols-1 lg:grid-cols-12'} gap-7 items-stretch h-full`}>
            <div className={`${forPrint ? 'col-span-8' : 'lg:col-span-8'} bg-white rounded-xl border border-slate-200/90 p-7 flex items-center`}>
              <div className="w-full">
                <ChannelUploadPieChart
                  items={bundle.channelShare.items}
                  totalPosts={bundle.channelShare.totalPosts}
                  periodLabel={bundle.periodLabel}
                  variant="deck"
                />
              </div>
            </div>
            <div className={forPrint ? 'col-span-4' : 'lg:col-span-4'}>
              {renderInsightPanel('proporsiKonten', 'Insight Utama', 'side', forPrint)}
            </div>
          </div>
        );
      }

      case 'pertumbuhanFollowers': {
        return (
          <div className="flex flex-col gap-3 h-full justify-center">
            <div className="bg-white rounded-xl border border-slate-200/90 p-4">
              <FollowerMultiLineChart
                series={bundle.monthlyFollowerSeries}
                dailySeries={bundle.dailyFollowerSeries}
                compact
              />
            </div>
            {renderInsightPanel('pertumbuhanFollowers', 'Insight Utama', 'strip', forPrint)}
          </div>
        );
      }

      case 'pilarKonten': {
        return (
          <div className="flex flex-col gap-3 h-full justify-center">
            <div className="bg-white rounded-xl border border-slate-200/90 p-4 overflow-hidden">
              <PillarContentComparisonChart
                title="Produksi vs Rata-rata Respon per Pilar Konten"
                categoryItems={bundle.categoryStats}
                pngFilename="brin-deck-pilar.png"
                compact
              />
            </div>
            {renderInsightPanel('pilarKonten', 'Insight Utama', 'strip', forPrint)}
          </div>
        );
      }

      case 'kemasanKonten': {
        return (
          <div className="flex flex-col gap-3 h-full justify-center">
            <div className="bg-white rounded-xl border border-slate-200/90 p-4 overflow-hidden">
              <ProductionVsResponseFlowChart
                title="Produksi vs Rata-rata Respon per Kemasan / Elemen Heuristik"
                items={bundle.heuristicStats}
                leftColumnLabel="Produksi Konten"
                rightColumnLabel="Rata-rata Respon / Konten"
                paletteOffset={2}
                pngFilename="brin-deck-kemasan.png"
                compact
              />
            </div>
            {renderInsightPanel('kemasanKonten', 'Insight Utama', 'strip', forPrint)}
          </div>
        );
      }

      case 'topRespon': {
        return (
          <div className="flex flex-col gap-3.5 h-full justify-center">
            <div className="bg-white rounded-xl border border-slate-200/90 p-5 overflow-hidden">
              <TopResponPostsTable topPosts={bundle.topResponPosts} compact />
            </div>
            {renderInsightPanel('topRespon', 'Insight Utama', 'strip', forPrint)}
          </div>
        );
      }

      case 'topViews': {
        return (
          <div className="flex flex-col gap-3 h-full justify-center">
            <div className="bg-white rounded-xl border border-slate-200/90 p-4 overflow-hidden">
              <TopViewsByChannelPanel
                groups={bundle.topViewsByChannel}
                periodLabel={bundle.periodLabel}
                variant="deck"
              />
            </div>
            {renderInsightPanel('topViews', 'Insight Utama', 'strip', forPrint)}
          </div>
        );
      }

      case 'engagementRate': {
        return (
          <div className="flex flex-col gap-3 h-full justify-center">
            <div className="bg-white rounded-xl border border-slate-200/90 p-4">
              <EngagementRateGaugeGrid benchmarks={bundle.erBenchmarks} variant="deck" />
            </div>
            {renderInsightPanel('engagementRate', 'Insight Utama', 'strip', forPrint)}
          </div>
        );
      }

      case 'sentimenIsi': {
        return (
          <div className="flex flex-col gap-2.5 h-full justify-center">
            <div className="bg-white rounded-xl border border-slate-200/90 p-4">
              <SentimentMonthlyPanel
                summary={bundle.sentimentSummary}
                availableMonths={[]}
                selectedMonth={bundle.selectedMonth}
                onSelectMonth={() => {}}
                compact
              />
            </div>

            <div className={`grid ${forPrint ? 'grid-cols-2' : 'grid-cols-1 md:grid-cols-2'} gap-3.5`}>
              {renderWordCloudCard(
                'Awan Kata Apresiasi (Positif)',
                bundle.dimensiSummary.topPositiveWords,
                'pos',
                forPrint
              )}
              {renderWordCloudCard(
                'Awan Kata Sorotan (Negatif)',
                bundle.dimensiSummary.topNegativeWords,
                'neg',
                forPrint
              )}
            </div>

            {renderInsightPanel('sentimenIsi', 'Insight Utama', 'strip', forPrint)}
          </div>
        );
      }

      case 'produksiKawasan': {
        return (
          <div className="flex flex-col gap-3 h-full justify-center">
            <div className="bg-white rounded-xl border border-slate-200/90 p-4 overflow-hidden">
              <ProduksiKawasanPanel
                stats={bundle.produksiKawasan}
                periodLabel={bundle.periodLabel}
                variant="deck"
              />
            </div>
            {renderInsightPanel('produksiKawasan', 'Insight Utama', 'strip', forPrint)}
          </div>
        );
      }

      case 'monitorEksternal': {
        const ext = bundle.externalDigest;
        return (
          <div className={`grid ${forPrint ? 'grid-cols-12' : 'grid-cols-1 lg:grid-cols-12'} gap-7 items-stretch h-full`}>
            <div className={`${forPrint ? 'col-span-8' : 'lg:col-span-8'} flex flex-col justify-center space-y-5`}>
              {ext.hasData ? (
                <>
                  <div className={`grid ${forPrint ? 'grid-cols-3' : 'grid-cols-1 sm:grid-cols-3'} gap-4`}>
                    <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-1.5">
                      <div className="text-sm font-medium text-slate-500">Total Eksposur</div>
                      <div className={`font-display font-extrabold font-mono-tabular ${forPrint ? 'text-[42px]' : 'text-4xl'} leading-none text-[#0B1F3A]`}>
                        {fmtInt(ext.totalRelevant)}
                      </div>
                      <div className="text-[13px] text-slate-500">
                        {fmtInt(ext.beritaCount)} berita · {fmtInt(ext.medsosCount)} medsos
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#DBEAFE] bg-[#F8FBFF] p-5 space-y-1.5">
                      <div className="text-sm font-medium text-slate-500">Sumber Eksternal</div>
                      <div className={`font-display font-extrabold font-mono-tabular ${forPrint ? 'text-[42px]' : 'text-4xl'} leading-none text-[#064CFA]`}>
                        {ext.externalSourcePct}%
                      </div>
                      <div className="text-[13px] text-slate-500">
                        di luar kanal resmi BRIN
                      </div>
                    </div>
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-5 space-y-1.5">
                      <div className="text-sm font-medium text-slate-500">Sentimen Positif</div>
                      <div className={`font-display font-extrabold font-mono-tabular ${forPrint ? 'text-[42px]' : 'text-4xl'} leading-none text-emerald-600`}>
                        {fmtDec(ext.sentimentPct.Positif, 1)}%
                      </div>
                      <div className="text-[13px] text-slate-500">
                        netral {fmtDec(ext.sentimentPct.Netral, 1)}% · negatif{' '}
                        {fmtDec(ext.sentimentPct.Negatif, 1)}%
                      </div>
                    </div>
                  </div>

                  {/* Sentiment tri-color strip */}
                  <div className="rounded-xl border border-slate-200/90 bg-white p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-sm font-semibold text-slate-700">
                      <span>Komposisi Sentimen Ruang Eksternal</span>
                      <span className="font-mono-tabular text-slate-500">
                        {ext.periodLabel}
                      </span>
                    </div>
                    <div className="h-4.5 w-full rounded-full overflow-hidden flex bg-slate-100">
                      <div
                        style={{ width: `${ext.sentimentPct.Positif}%` }}
                        className="bg-emerald-500"
                      />
                      <div
                        style={{ width: `${ext.sentimentPct.Netral}%` }}
                        className="bg-slate-300"
                      />
                      <div
                        style={{ width: `${ext.sentimentPct.Negatif}%` }}
                        className="bg-red-500"
                      />
                    </div>
                  </div>

                  <div className={`grid ${forPrint ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'} gap-4`}>
                    <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-3">
                      <div className="text-sm font-bold text-[#0284C7]">
                        Topik Terbanyak
                      </div>
                      {ext.topTopics.slice(0, 5).map((t) => (
                        <div key={t.topic} className="space-y-1 text-[13.5px]">
                          <div className="flex justify-between gap-2">
                            <span className="text-[#0B1F3A] truncate font-medium">
                              {t.topic}
                            </span>
                            <span className="font-mono-tabular font-bold text-slate-700">
                              {fmtDec(t.pct, 0)}%
                            </span>
                          </div>
                          <div className="h-2.5 bg-[#EFF6FF] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#38BDF8] rounded-full"
                              style={{ width: `${Math.max(5, t.pct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-2.5">
                      <div className="text-sm font-bold text-[#0284C7]">
                        Media &amp; Kanal Teraktif
                      </div>
                      <div className="divide-y divide-slate-100 text-[13.5px]">
                        {ext.topMedia.slice(0, 4).map((m) => (
                          <div
                            key={m.name}
                            className="py-2 flex items-center justify-between gap-2"
                          >
                            <span className="text-[#0B1F3A] font-medium truncate">
                              {m.name}
                            </span>
                            <span className="font-mono-tabular font-bold text-[#064CFA]">
                              {m.count}
                            </span>
                          </div>
                        ))}
                        {ext.topPlatforms.slice(0, 2).map((p) => (
                          <div
                            key={p.name}
                            className="py-2 flex items-center justify-between gap-2 text-slate-600"
                          >
                            <span className="truncate">Kanal: {p.name}</span>
                            <span className="font-mono-tabular font-semibold">
                              {p.count}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-base text-slate-500 text-center">
                  Belum tersedia data Monitor Eksternal untuk periode ini.
                </div>
              )}
            </div>

            <div className={forPrint ? 'col-span-4' : 'lg:col-span-4'}>
              {renderInsightPanel('monitorEksternal', 'Insight Utama', 'side', forPrint)}
            </div>
          </div>
        );
      }

      case 'temuanRekomendasi': {
        return (
          <div className={`grid ${forPrint ? 'grid-cols-2' : 'grid-cols-1 lg:grid-cols-2'} gap-7 items-stretch h-full`}>
            {renderInsightPanel('temuanPenting', 'Temuan Penting', 'tall', forPrint)}
            {renderInsightPanel('rekomendasi', 'Rekomendasi Strategis', 'tall', forPrint)}
          </div>
        );
      }
    }
  };

  const isCover = currentSlide.id === 'cover';

  return (
    <>
      <div
        className={
          isFullscreen
            ? 'no-print fixed inset-0 z-50 bg-[#EEF5FC] flex flex-col justify-between p-4 sm:p-6 overflow-y-auto'
            : 'no-print space-y-4'
        }
      >
        {/* Top chapter navigation + download & fullscreen controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-1 sm:pb-0">
            {slides.map((s, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`px-2.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#064CFA] text-white font-semibold'
                      : 'text-slate-600 hover:bg-[#EFF6FF] hover:text-[#0B1F3A] font-medium'
                  }`}
                >
                  {String(idx + 1).padStart(2, '0')}. {s.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isPrintingDeck}
              onClick={handleDownloadDeckPdf}
              title="Cetak atau simpan sebagai PDF lanskap (1 slide per halaman)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#064CFA] rounded-md hover:bg-[#053FD1] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isPrintingDeck ? 'Menyiapkan PDF...' : 'Unduh Deck (PDF)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] bg-white border border-[#DBEAFE] rounded-md hover:bg-[#EFF6FF] transition-colors whitespace-nowrap shrink-0"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-[#064CFA]" />
                  <span>Keluar Layar Penuh</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-[#064CFA]" />
                  <span>Layar Penuh</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Main Presentation Stage (Uniform slide height across all slides) */}
        <div
          className={`mx-auto w-full ${
            isFullscreen ? 'max-w-[1320px] my-auto' : 'max-w-[1320px]'
          }`}
        >
          <div className="relative bg-white border border-[#DBEAFE] rounded-2xl shadow-[0_14px_45px_-20px_rgba(6,76,250,0.16)] overflow-hidden min-h-[560px] lg:h-[750px] flex flex-col">
            {/* Thin top blue progress bar */}
            <div className="h-1 w-full bg-[#EFF6FF] shrink-0">
              <div
                className="h-full bg-gradient-to-r from-[#064CFA] to-[#38BDF8] transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {isCover ? (
              <div className="flex-1 min-h-0">{renderSlideBody('cover', false)}</div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col justify-between p-6 sm:px-8 sm:py-5 gap-3">
                {/* Slide Header */}
                <div className="flex items-start justify-between gap-4 shrink-0">
                  <div className="space-y-0.5">
                    <div className="text-[13px] font-bold tracking-wide text-[#0284C7] uppercase">
                      {currentSlide.kicker}
                    </div>
                    <h2
                      className="font-display text-2xl sm:text-[31px] font-extrabold tracking-[-0.03em] text-[#0B1F3A] leading-tight"
                      style={{ textWrap: 'balance' }}
                    >
                      {currentSlide.title}
                    </h2>
                  </div>
                  <img
                    src="/logo-brin.svg"
                    alt="BRIN"
                    className="hidden sm:block h-7 w-auto object-contain opacity-90 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                </div>

                {/* Slide Content */}
                <div className="flex-1 min-h-0 flex flex-col justify-center">
                  {renderSlideBody(currentSlide.id, false)}
                </div>

                {/* Quiet Slide Footer */}
                <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#F1F5F9] text-xs text-slate-400 shrink-0">
                  <span>BRIN Media Monitoring · {bundle.periodLabel}</span>
                  <span className="font-mono-tabular font-semibold text-slate-500">
                    {String(activeIdx + 1).padStart(2, '0')} /{' '}
                    {String(slides.length).padStart(2, '0')}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Slide Controls */}
        <div className="flex items-center justify-between gap-4 max-w-[1340px] mx-auto w-full">
          <button
            type="button"
            onClick={goPrev}
            disabled={activeIdx === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-[#DBEAFE] rounded-lg hover:bg-[#EFF6FF] disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <ChevronLeft className="w-4 h-4 text-[#064CFA]" />
            <span>Sebelumnya</span>
          </button>

          <div className="text-xs text-slate-500 font-mono-tabular">
            Slide {String(activeIdx + 1).padStart(2, '0')} dari{' '}
            {String(slides.length).padStart(2, '0')}
          </div>

          <button
            type="button"
            onClick={goNext}
            disabled={activeIdx === slides.length - 1}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#064CFA] rounded-lg hover:bg-[#053FD1] disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <span>Berikutnya</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Landscape PDF print deck (1 slide per page, exact web visuals) */}
      {isPrintingDeck && (
        <div className="hidden deck-print-root">
          {slides.map((s, idx) => {
            const pct = slides.length > 1 ? ((idx + 1) / slides.length) * 100 : 100;
            const slideIsCover = s.id === 'cover';
            return (
              <section key={s.id} className="deck-print-slide">
                <div className="deck-print-scale">
                  <div className="h-1.5 w-full bg-[#EFF6FF] shrink-0">
                    <div
                      className="h-full bg-gradient-to-r from-[#064CFA] to-[#38BDF8]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {slideIsCover ? (
                    <div className="flex-1 min-h-0">
                      {renderSlideBody('cover', true)}
                    </div>
                  ) : (
                    <div className="flex-1 min-h-0 flex flex-col justify-between px-8 py-5 gap-3">
                      <div className="flex items-start justify-between gap-4 shrink-0">
                        <div className="space-y-0.5">
                          <div className="text-[13px] font-bold tracking-wide text-[#0284C7] uppercase">
                            {s.kicker}
                          </div>
                          <h2 className="font-display text-[34px] font-extrabold tracking-[-0.03em] text-[#0B1F3A] leading-[1.12]">
                            {s.title}
                          </h2>
                        </div>
                        <img
                          src="/logo-brin.svg"
                          alt="BRIN"
                          className="h-8 w-auto object-contain opacity-95 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      </div>

                      <div className="flex-1 min-h-0 flex flex-col justify-center">
                        {renderSlideBody(s.id, true)}
                      </div>

                      <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#E2E8F0] text-[13px] text-slate-400 shrink-0">
                        <span>BRIN Media Monitoring · {bundle.periodLabel}</span>
                        <span className="font-mono-tabular font-semibold text-slate-600">
                          {String(idx + 1).padStart(2, '0')} /{' '}
                          {String(slides.length).padStart(2, '0')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
};
