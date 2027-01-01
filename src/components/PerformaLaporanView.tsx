import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  Pencil,
  Presentation,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import {
  DailyNarrativeOverrideRecord,
  FollowerGranularity,
  SocialChannelKey,
} from '../types/monitoring';
import {
  PerformaLaporanBundle,
  ReportSectionId,
} from '../services/performaReportService';
import {
  SOCIAL_CHANNEL_BRANDS,
} from '../services/contentPerformanceService';
import {
  ChannelUploadPieChart,
  EngagementRateGaugeGrid,
  FollowerMultiLineChart,
  PillarContentComparisonChart,
  ProductionVsResponseFlowChart,
  ProduksiKawasanPanel,
  SentimentMonthlyPanel,
  SocialPlatformBadge,
  SvgPlatformGlyph,
  TopViewsByChannelPanel,
} from './PerformaCharts';
import {
  copyTextToClipboard,
  formatPerformaLaporanCopyText,
} from '../utils/exportHelpers';
import { DECK_OVERRIDE_PREFIX } from '../services/performaDeckService';
import { PerformaDeckView } from './PerformaDeckView';

interface PerformaLaporanViewProps {
  bundle: PerformaLaporanBundle;
  overrideRecord?: DailyNarrativeOverrideRecord;
  onSaveOverride: (
    overrideKey: string,
    patch: Omit<DailyNarrativeOverrideRecord, 'dateISO' | 'updatedAt'>
  ) => void;
  onResetOverride: (overrideKey: string) => void;
  readOnly?: boolean;
}

interface SectionMeta {
  id: ReportSectionId;
  number: string;
  title: string;
  metaNote?: string;
}

const fmtInt = (n: number): string => Math.round(n).toLocaleString('id-ID');
const fmtDec = (n: number, digits = 1): string =>
  n.toFixed(digits).replace('.', ',');

const SECTION_DEFS: SectionMeta[] = [
  {
    id: 'proporsiKonten',
    number: '1',
    title: 'Tren Proporsi Postingan Konten per Kanal',
  },
  {
    id: 'pertumbuhanFollowers',
    number: '2',
    title: 'Tren Pertumbuhan Followers (Angka Aktual)',
  },
  {
    id: 'kategoriVsRespon',
    number: '3',
    title: 'Frekuensi Produksi Konten vs Respon Audiens per Kategori',
  },
  {
    id: 'top3Konten',
    number: '4',
    title: 'Konten Pemicu Respon Audiens Tertinggi (Top 3)',
    metaNote: 'Berdasarkan akumulasi seluruh metrik',
  },
  {
    id: 'topViewsKanal',
    number: '5',
    title: 'Top Views Konten per Kanal (Top 1, 2, 3)',
    metaNote: 'Berdasarkan metrik penayangan (views) pada empat kanal resmi',
  },
  {
    id: 'engagementRate',
    number: '6',
    title: 'Engagement Rate Rata-Rata per Kanal',
  },
  {
    id: 'sentimenIsi',
    number: '7',
    title: 'Persentase & Analisis Isi Komentar (Positif & Negatif)',
  },
  {
    id: 'produksiKawasan',
    number: '8',
    title: 'Produksi Konten, Kontribusi Kawasan & Unit Riset/Kedeputian',
    metaNote:
      'Proporsi skema produksi, kontribusi humas kawasan, serta sebaran dan rata-rata respon Organisasi Riset/Kedeputian',
  },
  {
    id: 'monitorEksternal',
    number: '9',
    title: 'Analisis Ringkas Monitor Eksternal (Laporan Holistik)',
  },
  {
    id: 'temuanPenting',
    number: '10',
    title: 'Temuan Penting',
  },
  {
    id: 'rekomendasi',
    number: '11',
    title: 'Rekomendasi Strategis',
  },
];

export const PerformaLaporanView: React.FC<PerformaLaporanViewProps> = ({
  bundle,
  overrideRecord,
  onSaveOverride,
  onResetOverride,
  readOnly = false,
}) => {
  const [editingAll, setEditingAll] = useState(false);
  const [editingSection, setEditingSection] = useState<ReportSectionId | null>(
    null
  );
  const [draftMap, setDraftMap] = useState<Record<ReportSectionId, string>>(
    bundle.narratives
  );
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState<'formal' | 'deck'>('formal');
  const [annualFollowerGranularity, setAnnualFollowerGranularity] =
    useState<FollowerGranularity>('monthly');

  const savedSections = useMemo(
    () => overrideRecord?.reportSections || {},
    [overrideRecord]
  );

  const effectiveNarratives = useMemo(() => {
    const res = { ...bundle.narratives };
    for (const def of SECTION_DEFS) {
      const custom = savedSections[def.id];
      if (typeof custom === 'string' && custom.trim()) {
        res[def.id] = custom.trim();
      }
    }
    return res;
  }, [bundle.narratives, savedSections]);

  const hasAnyCustomEdit = useMemo(
    () =>
      SECTION_DEFS.some(
        (def) =>
          typeof savedSections[def.id] === 'string' &&
          savedSections[def.id].trim().length > 0
      ),
    [savedSections]
  );

  useEffect(() => {
    setDraftMap(effectiveNarratives);
    setEditingAll(false);
    setEditingSection(null);
  }, [bundle.overrideKey, effectiveNarratives]);

  const persistSectionMap = (nextMap: Record<string, string>) => {
    const cleaned: Record<string, string> = {};
    // Preserve custom deck insight keys untouched
    for (const [k, v] of Object.entries(savedSections)) {
      if (k.startsWith(DECK_OVERRIDE_PREFIX) && typeof v === 'string' && v.trim()) {
        cleaned[k] = v.trim();
      }
    }
    for (const def of SECTION_DEFS) {
      const val = (nextMap[def.id] || '').trim();
      const autoVal = bundle.narratives[def.id].trim();
      if (val && val !== autoVal) {
        cleaned[def.id] = val;
      }
    }
    if (Object.keys(cleaned).length === 0) {
      onResetOverride(bundle.overrideKey);
    } else {
      onSaveOverride(bundle.overrideKey, { reportSections: cleaned });
    }
  };

  const handleSaveDeckInsight = (
    storageKey: string,
    value: string,
    defaultValue: string
  ) => {
    if (readOnly) return;
    const next: Record<string, string> = { ...savedSections };
    const trimmed = value.trim();
    if (trimmed && trimmed !== defaultValue.trim()) {
      next[storageKey] = trimmed;
    } else {
      delete next[storageKey];
    }
    if (Object.keys(next).length === 0) {
      onResetOverride(bundle.overrideKey);
    } else {
      onSaveOverride(bundle.overrideKey, { reportSections: next });
    }
  };

  const handleResetDeckInsight = (storageKey: string) => {
    if (readOnly) return;
    const next: Record<string, string> = { ...savedSections };
    delete next[storageKey];
    if (Object.keys(next).length === 0) {
      onResetOverride(bundle.overrideKey);
    } else {
      onSaveOverride(bundle.overrideKey, { reportSections: next });
    }
  };

  const handleSaveSingle = (id: ReportSectionId) => {
    if (readOnly) return;
    persistSectionMap({
      ...savedSections,
      [id]: draftMap[id],
    });
    setEditingSection(null);
  };

  const handleSaveAll = () => {
    if (readOnly) return;
    persistSectionMap(draftMap);
    setEditingAll(false);
    setEditingSection(null);
  };

  const handleResetSingle = (id: ReportSectionId) => {
    if (readOnly) return;
    const nextSaved = { ...savedSections };
    delete nextSaved[id];
    persistSectionMap(nextSaved);
    setDraftMap((prev) => ({
      ...prev,
      [id]: bundle.narratives[id],
    }));
    setEditingSection(null);
  };

  const handleResetAll = () => {
    if (readOnly) return;
    const remainingDeck: Record<string, string> = {};
    for (const [k, v] of Object.entries(savedSections)) {
      if (k.startsWith(DECK_OVERRIDE_PREFIX) && typeof v === 'string' && v.trim()) {
        remainingDeck[k] = v.trim();
      }
    }
    if (Object.keys(remainingDeck).length === 0) {
      onResetOverride(bundle.overrideKey);
    } else {
      onSaveOverride(bundle.overrideKey, { reportSections: remainingDeck });
    }
    setDraftMap(bundle.narratives);
    setEditingAll(false);
    setEditingSection(null);
  };

  const annualEngagement = useMemo(() => {
    if (!bundle.isAnnualReport || bundle.selectedYear === '2025') return undefined;
    const t = bundle.engagementTotals;
    const b = bundle.baseline2025;
    const makeStat = (label: string, current: number, baseline: number) => {
      const diff = current - baseline;
      const diffPct = baseline > 0 ? (diff / baseline) * 100 : 0;
      const ratioPct = baseline > 0 ? (current / baseline) * 100 : 0;
      return { label, current, baseline, diff, diffPct, ratioPct };
    };
    const combinedCurrent = t.likes + t.comments + t.shares + t.saves;
    const combinedBaseline = b.likes + b.comments + b.shares + b.saves;
    return {
      year: b.year,
      totalPosts: t.totalPosts,
      totalViews: t.totalViews,
      combined: makeStat('Total Interaksi', combinedCurrent, combinedBaseline),
      items: [
        makeStat('Likes', t.likes, b.likes),
        makeStat('Comments', t.comments, b.comments),
        makeStat('Shares', t.shares, b.shares),
        makeStat('Saves', t.saves, b.saves),
      ],
    };
  }, [bundle.engagementTotals, bundle.baseline2025, bundle.isAnnualReport, bundle.selectedYear]);

  const handleCopyReport = async () => {
    const text = formatPerformaLaporanCopyText({
      periodLabel: bundle.periodLabel,
      sections: SECTION_DEFS.map((def) => ({
        id: def.id,
        number: def.number,
        title: def.title,
        metaNote: def.metaNote,
        narrative: effectiveNarratives[def.id],
      })),
      top3Posts: bundle.top3Posts.map((p) => ({
        rank: p.rank,
        topic: p.topic,
        category: p.category,
        dateRaw: p.dateRaw,
        totalRespon: p.totalRespon,
      })),
      topViewsByChannel: bundle.topViewsByChannel,
      produksiKawasan: bundle.produksiKawasan,
      positivePointers: bundle.positiveSubstancePointers,
      negativePointers: bundle.negativeSubstancePointers,
      annualEngagement,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const renderSectionHeader = (def: SectionMeta) => {
    const isCustom =
      typeof savedSections[def.id] === 'string' &&
      savedSections[def.id].trim().length > 0 &&
      savedSections[def.id].trim() !== bundle.narratives[def.id].trim();
    const isEditingThis = editingAll || editingSection === def.id;

    return (
      <div className="flex flex-wrap items-start justify-between gap-3 print:break-after-avoid">
        <div className="space-y-0.5 print:space-y-1">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="font-mono-tabular text-xs print:text-[14px] font-semibold text-[#064CFA]">
              {def.number.padStart(2, '0')}
            </span>
            <h3 className="font-display text-base print:text-[18px] print:leading-snug font-bold text-slate-900 tracking-tight">
              {def.title}
            </h3>
            {isCustom && (
              <span className="no-print text-[11px] font-medium text-emerald-700">
                · Disunting manual
              </span>
            )}
          </div>
          {def.metaNote && (
            <p className="text-xs print:text-[13px] font-medium text-slate-500 pl-7 print:pl-8">
              {def.metaNote}
            </p>
          )}
        </div>

        {!readOnly && !editingAll && (
          <div className="no-print flex items-center gap-2 shrink-0">
            {isCustom && !isEditingThis && (
              <button
                type="button"
                onClick={() => handleResetSingle(def.id)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 px-2 py-1 rounded-md hover:bg-slate-100"
                title="Kembalikan teks otomatis untuk bagian ini"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
            {!isEditingThis && (
              <button
                type="button"
                onClick={() => {
                  setDraftMap((prev) => ({
                    ...prev,
                    [def.id]: effectiveNarratives[def.id],
                  }));
                  setEditingSection(def.id);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 border border-slate-200 bg-white px-2.5 py-1 rounded-md hover:bg-slate-50 hover:text-slate-900"
              >
                <Pencil className="w-3 h-3" />
                <span>Edit</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderNarrativeBlock = (def: SectionMeta) => {
    const isEditingThis = !readOnly && (editingAll || editingSection === def.id);
    if (isEditingThis) {
      return (
        <div className="no-print space-y-2.5">
          <textarea
            value={draftMap[def.id] ?? ''}
            onChange={(e) =>
              setDraftMap((prev) => ({ ...prev, [def.id]: e.target.value }))
            }
            rows={5}
            className="w-full px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 bg-slate-50/70 border border-slate-300 rounded-md focus:outline-none focus:border-[#064CFA] focus:bg-white"
          />
          {!editingAll && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftMap((prev) => ({
                    ...prev,
                    [def.id]: effectiveNarratives[def.id],
                  }));
                  setEditingSection(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                <X className="w-3.5 h-3.5" />
                <span>Batal</span>
              </button>
              <button
                type="button"
                onClick={() => handleSaveSingle(def.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Perubahan</span>
              </button>
            </div>
          )}
        </div>
      );
    }

    const fullText = effectiveNarratives[def.id] || '';
    const insightMatch = fullText.match(/(?:^|\n+)Insight:\s*([\s\S]+)$/i);
    if (insightMatch && insightMatch.index !== undefined) {
      const mainBody = fullText.slice(0, insightMatch.index).trim();
      const insightBody = insightMatch[1].trim();
      return (
        <div className="space-y-2.5 print:space-y-3">
          {mainBody && (
            <p className="text-[14.5px] sm:text-[15px] leading-[1.7] print:text-[14.5px] print:leading-[1.78] print:text-justify text-slate-800 whitespace-pre-line">
              {mainBody}
            </p>
          )}
          <div
            className={`${
              mainBody ? 'pt-2.5 border-t border-slate-100 print:pt-1' : 'pt-0.5'
            } print:border-t-0 text-[14px] print:text-[14px] leading-[1.65] print:leading-[1.75] print:text-justify text-slate-700`}
          >
            <span className="font-semibold text-[#064CFA] mr-1.5">Insight:</span>
            <span>{insightBody}</span>
          </div>
        </div>
      );
    }

    return (
      <p className="text-[14.5px] sm:text-[15px] leading-[1.7] print:text-[14.5px] print:leading-[1.78] print:text-justify text-slate-800 whitespace-pre-line">
        {fullText}
      </p>
    );
  };

  const renderFormattedInline = (text: string): React.ReactNode => {
    const boldMatch = text.match(/^\*\*([^*]+)\*\*\s*:\s*([\s\S]+)$/);
    if (boldMatch) {
      return (
        <>
          <strong className="font-semibold text-slate-900">
            {boldMatch[1].trim()}:
          </strong>{' '}
          <span>{boldMatch[2].trim()}</span>
        </>
      );
    }
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    if (parts.length === 1) return text;
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={idx} className="font-semibold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const renderStructuredBox = (
    def: SectionMeta,
    accent: 'blue' | 'emerald'
  ) => {
    const isCustom =
      typeof savedSections[def.id] === 'string' &&
      savedSections[def.id].trim().length > 0 &&
      savedSections[def.id].trim() !== bundle.narratives[def.id].trim();
    const isEditingThis = !readOnly && (editingAll || editingSection === def.id);
    const fullText = effectiveNarratives[def.id] || '';
    const lines = fullText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const accentBorder =
      accent === 'blue'
        ? 'border-l-[#064CFA] print:border-l-[#064CFA]'
        : 'border-l-emerald-600 print:border-l-emerald-600';
    const boxSurface =
      accent === 'blue'
        ? 'bg-slate-50/80 border-slate-200 print:bg-slate-50/60 print:border-slate-300'
        : 'bg-emerald-50/35 border-emerald-200/80 print:bg-emerald-50/30 print:border-slate-300';
    const numberBadgeClass =
      accent === 'blue'
        ? 'bg-[#064CFA]/10 text-[#064CFA]'
        : 'bg-emerald-600/10 text-emerald-700';

    return (
      <section className="px-6 py-5 sm:px-8 print:px-0 print:py-2 print-avoid-break">
        <div
          className={`border border-l-4 rounded-lg p-5 sm:p-6 print:p-5 space-y-4 ${boxSurface} ${accentBorder}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span
                  className={`font-mono-tabular text-xs print:text-[13px] font-bold ${
                    accent === 'blue' ? 'text-[#064CFA]' : 'text-emerald-700'
                  }`}
                >
                  {def.number.padStart(2, '0')}
                </span>
                <h3 className="font-display text-base sm:text-lg print:text-[17.5px] font-bold text-slate-900 tracking-tight">
                  {def.title}
                </h3>
                {isCustom && (
                  <span className="no-print text-[11px] font-medium text-emerald-700">
                    · Disunting manual
                  </span>
                )}
              </div>
              {def.metaNote && (
                <p className="text-xs print:text-[12.5px] font-medium text-slate-500 pl-7">
                  {def.metaNote}
                </p>
              )}
            </div>

            {!readOnly && !editingAll && (
              <div className="no-print flex items-center gap-2 shrink-0">
                {isCustom && !isEditingThis && (
                  <button
                    type="button"
                    onClick={() => handleResetSingle(def.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 px-2 py-1 rounded-md hover:bg-white/80"
                    title="Kembalikan poin otomatis untuk bagian ini"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
                {!isEditingThis && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftMap((prev) => ({
                        ...prev,
                        [def.id]: effectiveNarratives[def.id],
                      }));
                      setEditingSection(def.id);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 border border-slate-300 bg-white px-2.5 py-1 rounded-md hover:bg-slate-50 hover:text-slate-900"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {isEditingThis ? (
            <div className="no-print space-y-2.5">
              <textarea
                value={draftMap[def.id] ?? ''}
                onChange={(e) =>
                  setDraftMap((prev) => ({ ...prev, [def.id]: e.target.value }))
                }
                rows={9}
                className="w-full px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#064CFA]"
                placeholder="Tulis poin per baris (mis. 1. **Judul**: Penjelasan singkat)"
              />
              <p className="text-[11px] text-slate-500">
                Tip: Pisahkan tiap poin dengan baris baru. Gunakan format{' '}
                <span className="font-mono text-slate-700">**Judul**: isi</span>{' '}
                untuk menebalkan judul poin saat tampil &amp; dicetak.
              </p>
              {!editingAll && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftMap((prev) => ({
                        ...prev,
                        [def.id]: effectiveNarratives[def.id],
                      }));
                      setEditingSection(null);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Batal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveSingle(def.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Simpan Perubahan</span>
                  </button>
                </div>
              )}
            </div>
          ) : lines.length > 0 ? (
            <div className="space-y-3 print:space-y-2.5">
              {lines.map((line, idx) => {
                const numbered = line.match(/^(\d+)[.)]\s+([\s\S]+)$/);
                const bulleted = line.match(/^[-•*]\s+([\s\S]+)$/);
                if (numbered) {
                  return (
                    <div
                      key={idx}
                      className="flex items-start gap-3 text-[13.5px] sm:text-[14px] print:text-[13.5px] leading-[1.68] print:leading-[1.7] text-slate-800 print:text-justify"
                    >
                      <span
                        className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-bold font-mono-tabular shrink-0 mt-0.5 ${numberBadgeClass}`}
                      >
                        {numbered[1]}
                      </span>
                      <div className="min-w-0 flex-1">
                        {renderFormattedInline(numbered[2])}
                      </div>
                    </div>
                  );
                }
                if (bulleted) {
                  return (
                    <div
                      key={idx}
                      className="flex items-start gap-3 text-[13.5px] sm:text-[14px] print:text-[13.5px] leading-[1.68] print:leading-[1.7] text-slate-800 print:text-justify"
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 mt-2 ${
                          accent === 'blue' ? 'bg-[#064CFA]' : 'bg-emerald-600'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        {renderFormattedInline(bulleted[1])}
                      </div>
                    </div>
                  );
                }
                return (
                  <p
                    key={idx}
                    className="text-[13.5px] sm:text-[14px] print:text-[13.5px] leading-[1.68] print:leading-[1.7] text-slate-800 print:text-justify"
                  >
                    {renderFormattedInline(line)}
                  </p>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic">
              Belum ada poin tertulis. Klik Edit untuk menambahkan catatan.
            </p>
          )}
        </div>
      </section>
    );
  };

  const annualFollowerSeries = useMemo(() => {
    if (annualFollowerGranularity === 'daily') return bundle.dailyFollowerSeries;
    if (annualFollowerGranularity === 'weekly')
      return bundle.weeklyFollowerSeries;
    return bundle.monthlyFollowerSeries;
  }, [
    annualFollowerGranularity,
    bundle.dailyFollowerSeries,
    bundle.monthlyFollowerSeries,
    bundle.weeklyFollowerSeries,
  ]);

  const maxCatAvgRespon = useMemo(
    () =>
      Math.max(
        1,
        ...bundle.categoryStats.map((c) => c.avgRespon || 0)
      ),
    [bundle.categoryStats]
  );

  const maxErScale = useMemo(() => {
    const vals = bundle.erBenchmarks.flatMap((b) => [
      b.avgEr || 0,
      b.idealMax,
    ]);
    return Math.max(5, ...vals) * 1.08;
  }, [bundle.erBenchmarks]);

  return (
    <div className="space-y-5 print:space-y-0">
      {/* PRINT-ONLY DEDICATED 1-PAGE COVER */}
      <div className="formal-print-only-hide hidden print:flex print:flex-col print:justify-between print:min-h-[240mm] print:py-6 print:px-2 print-break-after">
        <div className="flex items-center gap-5">
          <img
            src="/logo-brin.svg"
            alt="Logo Resmi Badan Riset dan Inovasi Nasional (BRIN)"
            className="h-20 w-auto object-contain shrink-0"
            referrerPolicy="no-referrer"
          />
          <div className="border-l border-slate-300 pl-5 space-y-0.5">
            <div className="font-display text-base font-bold tracking-wide uppercase text-slate-900">
              Badan Riset dan Inovasi Nasional
            </div>
            <div className="text-sm font-medium text-slate-500">
              Tim Produksi Media Sosial BRIN
            </div>
          </div>
        </div>

        <div className="space-y-7 max-w-[92%]">
          <div className="text-sm font-bold uppercase tracking-[0.22em] text-[#064CFA]">
            Ringkasan Eksekutif Kinerja Digital
          </div>

          <h1 className="font-display text-[36px] leading-[1.16] font-extrabold tracking-tight text-slate-900">
            Laporan Performa Media Sosial
          </h1>

          <div className="w-24 h-1 bg-[#064CFA]" />

          <div className="space-y-1 pt-1">
            <div className="font-display text-xl font-bold text-slate-800">
              Dasbor Media Sosial BRIN
            </div>
            <div className="text-sm font-medium text-slate-500">
              Dikembangkan oleh Tim Produksi Media Sosial BRIN
            </div>
          </div>

          <div className="pt-6 space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Periode Analisis
            </div>
            <div className="font-display text-[26px] leading-tight font-bold text-slate-900">
              {bundle.periodLabel}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-5">
          <span>Badan Riset dan Inovasi Nasional (BRIN)</span>
          <span>Disusun oleh Tim Produksi Media Sosial BRIN</span>
        </div>
      </div>

      {/* Mode Switcher: Laporan Formal vs Deck Presentasi (Screen only) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg"
          role="tablist"
          aria-label="Pilih format tampilan laporan"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'formal'}
            onClick={() => setViewMode('formal')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'formal'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Laporan Formal</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'deck'}
            onClick={() => setViewMode('deck')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'deck'
                ? 'bg-[#064CFA] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Presentation className="w-3.5 h-3.5" />
            <span>Deck Presentasi</span>
          </button>
        </div>

        <div className="text-xs text-slate-500">
          {viewMode === 'deck'
            ? 'Gunakan tombol panah ← / → untuk berpindah slide'
            : `Periode: ${bundle.periodLabel}`}
        </div>
      </div>

      {/* Interactive Presentation Deck (PDF export prints landscape slides via data-print-mode="deck") */}
      {viewMode === 'deck' && (
        <PerformaDeckView
          bundle={bundle}
          savedSections={savedSections}
          onSaveDeckInsight={handleSaveDeckInsight}
          onResetDeckInsight={handleResetDeckInsight}
          readOnly={readOnly}
        />
      )}

      {/* Executive Report Document Container */}
      <article
        className={`formal-print-only-hide ${
          viewMode === 'deck' ? 'hidden print:block' : ''
        } bg-white border border-slate-200 rounded-xl overflow-hidden print:border-0 print:rounded-none print:overflow-visible`}
      >
        {/* Document Header (Screen only; replaced by full Cover Page on print) */}
        <header className="no-print px-6 py-5 sm:px-8 sm:py-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#064CFA]">
              Ringkasan Eksekutif Kinerja Digital
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Laporan Performa Media Sosial
            </h2>
            <p className="text-xs text-slate-500">
              Periode Analisis:{' '}
              <span className="font-semibold text-slate-700">
                {bundle.periodLabel}
              </span>
              {hasAnyCustomEdit && overrideRecord?.updatedAt && (
                <span>
                  {' '}
                  · Narasi disunting {overrideRecord.updatedAt}
                </span>
              )}
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
            {!readOnly && !editingAll && (
              <button
                type="button"
                onClick={() => {
                  setDraftMap(effectiveNarratives);
                  setEditingSection(null);
                  setEditingAll(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Narasi</span>
              </button>
            )}

            {!readOnly && editingAll && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDraftMap(effectiveNarratives);
                    setEditingAll(false);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Batal</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveAll}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Semua Narasi</span>
                </button>
              </>
            )}

            {!readOnly && hasAnyCustomEdit && !editingAll && (
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                title="Kembalikan seluruh narasi ke teks otomatis berbasis data"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Otomatis</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopyReport()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#064CFA] rounded-md hover:bg-[#053FD1]"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Laporan Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Laporan</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* 7 Formal Narrative + Restrained Visual Sections */}
        <div className="divide-y divide-slate-200 print:divide-y-0 print:space-y-8">
          {/* ANNUAL OPENING: TOTAL INTERAKSI & CAPAIAN VS TAHUN LALU */}
          {annualEngagement && (
            <section className="px-6 py-6 sm:px-8 print:px-0 print:pt-1 print:pb-3 print-avoid-break">
              <div className="border border-slate-200 border-l-4 border-l-[#064CFA] rounded-lg bg-slate-50/60 print:bg-white print:border-slate-300 print:border-l-[#064CFA] p-5 sm:p-6 print:p-5 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-slate-200 pb-4">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#064CFA]">
                      Capaian Interaksi Tahunan vs {annualEngagement.year}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-mono-tabular text-3xl sm:text-4xl print:text-[32px] font-bold tracking-tight text-slate-900">
                        {fmtInt(annualEngagement.combined.current)}
                      </span>
                      <span
                        className={`font-mono-tabular text-sm font-bold ${
                          annualEngagement.combined.diffPct >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                        }`}
                      >
                        {annualEngagement.combined.diffPct >= 0 ? '▲ +' : '▼ '}
                        {fmtDec(annualEngagement.combined.diffPct, 1)}%
                      </span>
                    </div>
                    <p className="text-xs print:text-[12.5px] text-slate-600">
                      Total interaksi gabungan (Likes, Comments, Shares, Saves) ·{' '}
                      <span className="font-semibold text-slate-800">
                        Capaian {fmtDec(annualEngagement.combined.ratioPct, 1)}%
                      </span>{' '}
                      dari {annualEngagement.year} (
                      <span className="font-mono-tabular">
                        {fmtInt(annualEngagement.combined.baseline)}
                      </span>
                      )
                    </p>
                  </div>

                  {(annualEngagement.totalPosts > 0 ||
                    annualEngagement.totalViews > 0) && (
                    <div className="flex items-center gap-6 shrink-0 text-xs">
                      <div>
                        <div className="text-slate-500">Total Unggahan</div>
                        <div className="font-mono-tabular text-base font-bold text-slate-900">
                          {fmtInt(annualEngagement.totalPosts)}
                        </div>
                      </div>
                      <div className="border-l border-slate-200 pl-6">
                        <div className="text-slate-500">Total Penayangan</div>
                        <div className="font-mono-tabular text-base font-bold text-slate-900">
                          {fmtInt(annualEngagement.totalViews)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 print:grid-cols-4 gap-4 sm:gap-5">
                  {annualEngagement.items.map((item) => {
                    const isUp = item.diffPct >= 0;
                    return (
                      <div
                        key={item.label}
                        className="bg-white border border-slate-200/80 print:border-slate-200 rounded-md p-3.5 space-y-1.5"
                      >
                        <div className="text-xs font-medium text-slate-500">
                          {item.label}
                        </div>
                        <div className="font-mono-tabular text-lg sm:text-xl print:text-[18px] font-bold text-slate-900">
                          {fmtInt(item.current)}
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px] font-mono-tabular pt-0.5">
                          <span
                            className={`font-bold ${
                              isUp ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {isUp ? '▲ +' : '▼ '}
                            {fmtDec(item.diffPct, 1)}%
                          </span>
                          <span className="text-slate-600 font-sans">
                            Capaian{' '}
                            <span className="font-mono-tabular font-semibold text-slate-800">
                              {fmtDec(item.ratioPct, 1)}%
                            </span>
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-tabular">
                          {annualEngagement.year}: {fmtInt(item.baseline)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 1. TREN PROPORSI POSTINGAN */}
          <section className="px-6 py-6 sm:px-8 print:px-0 print:py-1 space-y-4">
            {renderSectionHeader(SECTION_DEFS[0])}
            {renderNarrativeBlock(SECTION_DEFS[0])}

            {bundle.channelShare.totalPosts > 0 && (
              <div className="pt-2 space-y-3 print-avoid-break">
                {/* 4-Channel Total Proportions */}
                <div className="grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-3 print:gap-4 text-xs print:text-[13px]">
                  {bundle.channelShare.items.map((ch) => (
                    <div
                      key={ch.key}
                      className="border border-slate-200 rounded-md px-3 py-2 print:border-0 print:px-0 print:py-1 flex items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-800 truncate">
                        <SocialPlatformBadge channel={ch.key} size="sm" />
                        <span className="truncate">{ch.label}</span>
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900 shrink-0">
                        {fmtDec(ch.pct, 1)}%{' '}
                        <span className="font-normal text-slate-500">
                          ({fmtInt(ch.posts)})
                        </span>
                      </span>
                    </div>
                  ))}
                </div>

                {/* Monthly Stacked Proportion Bar Visual with App Icons & High-Contrast TikTok vs X Separation */}
                {bundle.monthlyPostShare.length >= 2 && (
                  <div className="pt-2 space-y-2.5 print:space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 print:flex-row print:items-center print:justify-between">
                      <div className="text-[11px] print:text-[12.5px] font-semibold text-slate-700">
                        Komposisi Bulanan (%) — Instagram, TikTok, X, Facebook BRIN
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] print:text-[11.5px] text-slate-700">
                        {(
                          [
                            {
                              key: 'ig',
                              label: 'Instagram',
                              swatchStyle: {
                                background: SOCIAL_CHANNEL_BRANDS.ig.cssGradientOrPattern,
                              } as React.CSSProperties,
                            },
                            {
                              key: 'tiktok',
                              label: 'TikTok',
                              swatchStyle: {
                                background:
                                  'repeating-linear-gradient(135deg, #FFFFFF 0px, #FFFFFF 3px, #E2E8F0 3px, #E2E8F0 5px)',
                                border: '1.5px solid #0F172A',
                              } as React.CSSProperties,
                            },
                            {
                              key: 'x',
                              label: 'X',
                              swatchStyle: {
                                backgroundColor: '#000000',
                              } as React.CSSProperties,
                            },
                            {
                              key: 'fb',
                              label: 'Facebook BRIN',
                              swatchStyle: {
                                backgroundColor: SOCIAL_CHANNEL_BRANDS.fb.color,
                              } as React.CSSProperties,
                            },
                          ] as const
                        ).map((leg) => (
                          <span
                            key={leg.key}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-[3px] inline-flex items-center justify-center shrink-0"
                              style={leg.swatchStyle}
                              aria-hidden="true"
                            >
                              <svg viewBox="-10 -10 20 20" className="w-2.5 h-2.5">
                                <SvgPlatformGlyph
                                  channel={leg.key}
                                  color={leg.key === 'tiktok' ? '#0F172A' : '#FFFFFF'}
                                  scale={1.05}
                                />
                              </svg>
                            </span>
                            <span className="font-medium text-slate-700">
                              {leg.label}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-2 print:gap-2">
                      {bundle.monthlyPostShare.map((m) => {
                        const segs: Array<{
                          key: SocialChannelKey;
                          label: string;
                          pct: number;
                          count: number;
                          style: React.CSSProperties;
                          glyphColor: string;
                          textClass: string;
                        }> = [
                          {
                            key: 'ig',
                            label: 'Instagram',
                            pct: m.igPct,
                            count: m.ig,
                            style: {
                              width: `${m.igPct}%`,
                              background: SOCIAL_CHANNEL_BRANDS.ig.cssGradientOrPattern,
                            },
                            glyphColor: '#FFFFFF',
                            textClass: 'text-white',
                          },
                          {
                            key: 'tiktok',
                            label: 'TikTok',
                            pct: m.tiktokPct,
                            count: m.tiktok,
                            style: {
                              width: `${m.tiktokPct}%`,
                              background:
                                'repeating-linear-gradient(135deg, #FFFFFF 0px, #FFFFFF 5px, #E2E8F0 5px, #E2E8F0 7px)',
                              border: '1.5px solid #0F172A',
                            },
                            glyphColor: '#0F172A',
                            textClass: 'text-slate-900',
                          },
                          {
                            key: 'x',
                            label: 'X',
                            pct: m.xPct,
                            count: m.x,
                            style: {
                              width: `${m.xPct}%`,
                              backgroundColor: '#000000',
                            },
                            glyphColor: '#FFFFFF',
                            textClass: 'text-white',
                          },
                          {
                            key: 'fb',
                            label: 'Facebook BRIN',
                            pct: m.fbPct,
                            count: m.fb,
                            style: {
                              width: `${m.fbPct}%`,
                              backgroundColor: SOCIAL_CHANNEL_BRANDS.fb.color,
                            },
                            glyphColor: '#FFFFFF',
                            textClass: 'text-white',
                          },
                        ];

                        return (
                          <div
                            key={m.monthKey}
                            className="flex items-center gap-2.5 text-[11px] print:text-[11.5px]"
                          >
                            <span className="w-9 print:w-11 font-mono-tabular font-semibold text-slate-700 shrink-0">
                              {m.label}
                            </span>

                            <div className="flex-1 min-w-0 h-7 print:h-7 rounded-sm overflow-hidden flex gap-[2px] bg-slate-100 p-[2px]">
                              {segs.map((seg) => {
                                if (seg.pct <= 0) return null;
                                const showIcon = seg.pct >= 5;
                                const showPctText = seg.pct >= 8;
                                return (
                                  <div
                                    key={seg.key}
                                    style={seg.style}
                                    title={`${seg.label}: ${fmtDec(seg.pct, 1)}% (${fmtInt(seg.count)} post)`}
                                    className={`h-full rounded-[2px] flex items-center justify-center gap-1.5 px-1.5 overflow-hidden select-none ${seg.textClass}`}
                                  >
                                    {showIcon && (
                                      <svg
                                        viewBox="-10 -10 20 20"
                                        className="w-3.5 h-3.5 shrink-0"
                                        aria-hidden="true"
                                      >
                                        <SvgPlatformGlyph
                                          channel={seg.key}
                                          color={seg.glyphColor}
                                          scale={1}
                                        />
                                      </svg>
                                    )}
                                    {showPctText && (
                                      <span className="font-mono-tabular text-[10.5px] print:text-[10.5px] font-bold leading-none whitespace-nowrap">
                                        {seg.pct >= 10.5
                                          ? `${fmtDec(seg.pct, 1)}%`
                                          : `${Math.round(seg.pct)}%`}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            <span className="w-16 print:w-20 text-right font-mono-tabular text-slate-500 shrink-0">
                              {fmtInt(m.total)} post
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {bundle.isAnnualReport && bundle.channelShare.totalPosts > 0 && (
              <div className="pt-3 print-avoid-break">
                <div className="border border-slate-200 rounded-lg p-4 sm:p-5 bg-white">
                  <ChannelUploadPieChart
                    items={bundle.channelShare.items}
                    totalPosts={bundle.channelShare.totalPosts}
                    periodLabel={bundle.periodLabel}
                  />
                </div>
              </div>
            )}
          </section>

          {/* 2. TREN PERTUMBUHAN FOLLOWERS (ANGKA AKTUAL) */}
          <section className="px-6 py-6 sm:px-8 print:px-0 print:py-1 space-y-4">
            {renderSectionHeader(SECTION_DEFS[1])}
            {renderNarrativeBlock(SECTION_DEFS[1])}

            {bundle.followerGrowth.some((f) => f.endVal !== null) && (
              <div className="overflow-x-auto pt-1 print-avoid-break">
                <table className="w-full text-xs print:text-[13px] border-t border-b border-slate-200 print:border-t-0">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="py-2 pr-3 font-medium">Kanal Resmi</th>
                      <th className="py-2 px-3 font-medium text-right">
                        Awal Periode
                      </th>
                      <th className="py-2 px-3 font-medium text-right">
                        Posisi Terakhir
                      </th>
                      <th className="py-2 px-3 font-medium text-right">
                        Perubahan Bersih
                      </th>
                      <th className="py-2 pl-3 font-medium text-right w-28">
                        Kurva Tren
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bundle.followerGrowth.map((f) => {
                      const vals = bundle.followerSeries
                        .map((pt) => pt[f.key])
                        .filter((v): v is number => v !== null && v > 0);
                      const minV = vals.length > 0 ? Math.min(...vals) : 0;
                      const maxV = vals.length > 0 ? Math.max(...vals) : 1;
                      const span = Math.max(1, maxV - minV);
                      const points =
                        vals.length >= 2
                          ? vals
                              .map((v, i) => {
                                const x = (i / (vals.length - 1)) * 88 + 2;
                                const y = 18 - ((v - minV) / span) * 14;
                                return `${x.toFixed(1)},${y.toFixed(1)}`;
                              })
                              .join(' ')
                          : '';
                      const isPositive = (f.delta || 0) > 0;
                      const isNegative = (f.delta || 0) < 0;

                      return (
                        <tr key={f.key}>
                          <td className="py-2.5 pr-3 font-medium text-slate-900">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="w-2 h-2 rounded-xs shrink-0"
                                style={{ backgroundColor: f.color }}
                              />
                              <span>{f.label}</span>
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-600">
                            {f.startVal !== null ? fmtInt(f.startVal) : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                            {f.endVal !== null ? fmtInt(f.endVal) : '-'}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                              isPositive
                                ? 'text-emerald-700'
                                : isNegative
                                  ? 'text-red-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {f.delta !== null ? (
                              <>
                                {f.delta >= 0 ? '+' : ''}
                                {fmtInt(f.delta)}{' '}
                                <span className="font-normal">
                                  ({f.deltaPct !== null && f.deltaPct >= 0 ? '+' : ''}
                                  {f.deltaPct !== null ? fmtDec(f.deltaPct, 1) : '0,0'}%)
                                </span>
                              </>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            {points ? (
                              <svg
                                width="92"
                                height="22"
                                viewBox="0 0 92 22"
                                className="inline-block"
                                aria-label={`Tren followers ${f.label}`}
                              >
                                <polyline
                                  fill="none"
                                  stroke={f.color}
                                  strokeWidth="1.75"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  points={points}
                                />
                              </svg>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {bundle.isAnnualReport && annualFollowerSeries.length > 1 && (
              <div className="pt-3 print-avoid-break">
                <div className="border border-slate-200 rounded-lg p-4 sm:p-5 bg-white">
                  <FollowerMultiLineChart
                    series={annualFollowerSeries}
                    dailySeries={bundle.dailyFollowerSeries}
                    granularity={annualFollowerGranularity}
                    onChangeGranularity={setAnnualFollowerGranularity}
                  />
                </div>
              </div>
            )}
          </section>

          {/* 3. FREKUENSI PRODUKSI VS RESPON AUDIENS PER KATEGORI */}
          <section className="px-6 py-6 sm:px-8 print:px-0 print:py-1 space-y-4">
            {renderSectionHeader(SECTION_DEFS[2])}
            {renderNarrativeBlock(SECTION_DEFS[2])}

            {bundle.categoryStats.length > 0 && (
              <div className="overflow-x-auto pt-1 print-avoid-break">
                <table className="w-full text-xs print:text-[13px] border-t border-b border-slate-200 print:border-t-0">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="py-2 pr-3 font-medium">Kategori Konten</th>
                      <th className="py-2 px-3 font-medium text-right">
                        Produksi
                      </th>
                      <th className="py-2 px-3 font-medium text-right">
                        Porsi Respon
                      </th>
                      <th className="py-2 px-3 font-medium text-right">
                        Rata-Rata Respon/Konten
                      </th>
                      <th className="py-2 pl-3 font-medium w-44">
                        Daya Tarik Relatif
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bundle.categoryStats.map((cat) => {
                      const barWidth = Math.max(
                        4,
                        Math.round((cat.avgRespon / maxCatAvgRespon) * 100)
                      );
                      return (
                        <tr key={cat.name}>
                          <td className="py-2 print:py-2.5 pr-3 font-medium text-slate-900">
                            {cat.name}
                          </td>
                          <td className="py-2 print:py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                            {fmtInt(cat.count)}{' '}
                            <span className="text-slate-400">
                              ({fmtDec(cat.sharePct, 1)}%)
                            </span>
                          </td>
                          <td className="py-2 print:py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                            {fmtDec(cat.responSharePct, 1)}%
                          </td>
                          <td className="py-2 print:py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                            {fmtInt(cat.avgRespon)}
                          </td>
                          <td className="py-2 print:py-2.5 pl-3">
                            <div className="w-full h-2 bg-slate-100 rounded-xs overflow-hidden">
                              <div
                                className="h-full bg-[#0D9488]"
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {bundle.isAnnualReport && bundle.categoryStats.length > 0 && (
              <div className="pt-3 space-y-4">
                <div className="border border-slate-200 rounded-lg p-4 sm:p-5 bg-white print-avoid-break">
                  <PillarContentComparisonChart
                    title="Produksi vs Rata-rata Respon per Pilar Konten"
                    categoryItems={bundle.categoryStats}
                    pngFilename="brin-laporan-tahunan-pilar.png"
                  />
                </div>
                {bundle.heuristicStats.length > 0 && (
                  <div className="border border-slate-200 rounded-lg p-4 sm:p-5 bg-white print-avoid-break">
                    <ProductionVsResponseFlowChart
                      title="Produksi vs Rata-rata Respon per Kemasan / Elemen Heuristik"
                      items={bundle.heuristicStats}
                      leftColumnLabel="Produksi Konten"
                      rightColumnLabel="Rata-rata Respon / Konten"
                      paletteOffset={2}
                      pngFilename="brin-laporan-tahunan-kemasan.png"
                    />
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 4. TOP 3 KONTEN PEMICU RESPON AUDIENS */}
          <section className="px-6 py-6 sm:px-8 print:px-0 print:py-1 space-y-4">
            {renderSectionHeader(SECTION_DEFS[3])}
            {renderNarrativeBlock(SECTION_DEFS[3])}

            {bundle.top3Posts.length > 0 && (
              <div className="border-t border-b border-slate-200 print:border-t-0 print:border-b-0 divide-y divide-slate-100">
                {bundle.top3Posts.map((post) => (
                  <div
                    key={post.id}
                    className="py-3 print:py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 print-avoid-break"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="font-mono-tabular text-xs print:text-[14px] font-bold text-slate-900 w-6 shrink-0 pt-0.5">
                        #{post.rank}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm print:text-[14.5px] font-semibold text-slate-900 leading-snug">
                          {post.topic}
                        </div>
                        <div className="text-xs print:text-[13px] text-slate-500 flex flex-wrap items-center gap-x-2">
                          <span>{post.category}</span>
                          <span>·</span>
                          <span className="font-mono-tabular">{post.dateRaw}</span>
                          {post.channelsActive.length > 0 && (
                            <>
                              <span>·</span>
                              <span>{post.channelsActive.join(', ')}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="pl-9 sm:pl-0 flex items-baseline sm:flex-col sm:items-end gap-3 sm:gap-0.5 shrink-0">
                      <span className="font-mono-tabular text-sm print:text-[14.5px] font-bold text-[#0D9488]">
                        {fmtInt(post.totalRespon)} respon
                      </span>
                      {post.totalViews > 0 && (
                        <span className="font-mono-tabular text-[11px] print:text-[12.5px] text-slate-500">
                          {fmtInt(post.totalViews)} penayangan
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 5. TOP VIEWS KONTEN PER KANAL (TOP 1, 2, 3) */}
          <section className="px-6 py-6 sm:px-8 print:px-0 print:py-1 space-y-4">
            {renderSectionHeader(SECTION_DEFS[4])}
            {renderNarrativeBlock(SECTION_DEFS[4])}

            <div className="pt-1">
              <TopViewsByChannelPanel
                groups={bundle.topViewsByChannel}
                periodLabel={bundle.periodLabel}
                variant="report"
              />
            </div>
          </section>

          {/* 6. ENGAGEMENT RATE RATA-RATA PER KANAL */}
          <section className="px-6 py-6 sm:px-8 print:px-0 print:py-1 space-y-4">
            {renderSectionHeader(SECTION_DEFS[5])}
            {renderNarrativeBlock(SECTION_DEFS[5])}

            <div className="space-y-3 print:space-y-3.5 pt-1 print-avoid-break">
              {bundle.erBenchmarks.map((b) => {
                const actualPct =
                  b.avgEr !== null
                    ? Math.min(100, (b.avgEr / maxErScale) * 100)
                    : 0;
                const idealStartPct = Math.min(
                  100,
                  (b.idealMin / maxErScale) * 100
                );
                const idealWidthPct = Math.max(
                  2,
                  Math.min(
                    100 - idealStartPct,
                    ((b.idealMax - b.idealMin) / maxErScale) * 100
                  )
                );
                const statusColor =
                  b.status === 'Di Atas Batas Ideal'
                    ? 'text-emerald-700'
                    : b.status === 'Dalam Batas Ideal'
                      ? 'text-[#064CFA]'
                      : b.status === 'Di Bawah Batas Ideal'
                        ? 'text-amber-700'
                        : 'text-slate-400';

                return (
                  <div
                    key={b.key}
                    className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-4 text-xs print:text-[13px]"
                  >
                    <div className="sm:col-span-3 font-medium text-slate-900 flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: b.color }}
                      />
                      <span>{b.label}</span>
                    </div>

                    <div className="sm:col-span-5">
                      <div className="relative h-3 print:h-3.5 bg-slate-100 rounded-xs overflow-hidden">
                        {/* Ideal band highlight */}
                        <div
                          className="absolute top-0 bottom-0 bg-emerald-200/70"
                          style={{
                            left: `${idealStartPct}%`,
                            width: `${idealWidthPct}%`,
                          }}
                          title={`Rentang Ideal: ${b.idealLabel}`}
                        />
                        {/* Actual ER bar */}
                        {b.avgEr !== null && (
                          <div
                            className="absolute top-0.5 bottom-0.5 left-0 rounded-xs"
                            style={{
                              width: `${actualPct}%`,
                              backgroundColor: b.color,
                            }}
                          />
                        )}
                      </div>
                    </div>

                    <div className="sm:col-span-4 flex items-baseline justify-between sm:justify-end gap-3 font-mono-tabular">
                      <span className="font-bold text-slate-900">
                        {b.avgEr !== null ? `${fmtDec(b.avgEr, 2)}%` : '-'}
                      </span>
                      <span className="text-slate-500">
                        ideal {b.idealLabel}
                      </span>
                      <span className={`font-sans font-semibold ${statusColor}`}>
                        {b.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {bundle.isAnnualReport && (
              <div className="pt-3 print-avoid-break">
                <div className="border border-slate-200 rounded-lg p-4 sm:p-5 bg-white">
                  <EngagementRateGaugeGrid benchmarks={bundle.erBenchmarks} />
                </div>
              </div>
            )}
          </section>

          {/* 7. SENTIMEN PERSENTASE & ANALISIS ISI POSITIF / NEGATIF */}
          <section className="px-6 py-6 sm:px-8 print:px-0 print:py-1 space-y-4">
            {renderSectionHeader(SECTION_DEFS[6])}
            {renderNarrativeBlock(SECTION_DEFS[6])}

            {bundle.sentimentSummary.totalComments > 0 && (
              <div className="space-y-4 pt-1">
                {/* Tri-color bar */}
                <div className="space-y-1.5 print-avoid-break">
                  <div className="w-full h-3 print:h-3.5 rounded-xs overflow-hidden flex bg-slate-100">
                    <div
                      style={{ width: `${bundle.sentimentSummary.posPct}%` }}
                      className="bg-emerald-600 h-full"
                    />
                    <div
                      style={{ width: `${bundle.sentimentSummary.netPct}%` }}
                      className="bg-slate-400 h-full"
                    />
                    <div
                      style={{ width: `${bundle.sentimentSummary.negPct}%` }}
                      className="bg-red-600 h-full"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs print:text-[13px] font-mono-tabular">
                    <span className="text-emerald-700 font-semibold">
                      Positif {fmtDec(bundle.sentimentSummary.posPct, 1)}% (
                      {fmtInt(bundle.sentimentSummary.totalPos)})
                    </span>
                    <span className="text-slate-600">
                      Netral {fmtDec(bundle.sentimentSummary.netPct, 1)}% (
                      {fmtInt(bundle.sentimentSummary.totalNet)})
                    </span>
                    <span className="text-red-700 font-semibold">
                      Negatif {fmtDec(bundle.sentimentSummary.negPct, 1)}% (
                      {fmtInt(bundle.sentimentSummary.totalNeg)})
                    </span>
                  </div>
                </div>

                {/* Positive vs Negative Narrative Substance Pointers (No Comment Counts) */}
                {(bundle.positiveSubstancePointers.length > 0 ||
                  bundle.negativeSubstancePointers.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4 print:gap-7 text-xs print:text-[13.5px] print-avoid-break">
                    <div className="border border-slate-200 rounded-md p-3.5 print:border-0 print:p-0 space-y-2">
                      <div className="font-semibold text-emerald-800 print:text-[14px]">
                        Substansi Apresiasi Audiens (Positif)
                      </div>
                      {bundle.positiveSubstancePointers.length > 0 ? (
                        <ul className="space-y-1.5 print:space-y-2 text-slate-700 leading-relaxed print:leading-[1.7] list-disc pl-4 print:text-justify">
                          {bundle.positiveSubstancePointers.map((ptr, idx) => (
                            <li key={idx}>{ptr}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-slate-500">
                          Belum tersedia rincian apresiasi positif pada periode ini.
                        </p>
                      )}
                    </div>

                    <div className="border border-slate-200 rounded-md p-3.5 print:border-0 print:p-0 space-y-2">
                      <div className="font-semibold text-red-800 print:text-[14px]">
                        Substansi Kritik &amp; Sorotan (Negatif)
                      </div>
                      {bundle.negativeSubstancePointers.length > 0 ? (
                        <ul className="space-y-1.5 print:space-y-2 text-slate-700 leading-relaxed print:leading-[1.7] list-disc pl-4 print:text-justify">
                          {bundle.negativeSubstancePointers.map((ptr, idx) => (
                            <li key={idx}>{ptr}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-slate-500">
                          Belum tersedia rincian kritik negatif pada periode ini.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {bundle.isAnnualReport &&
              bundle.sentimentSummary.totalComments > 0 && (
                <div className="pt-3 print-avoid-break">
                  <div className="border border-slate-200 rounded-lg p-4 sm:p-5 bg-white">
                    <SentimentMonthlyPanel
                      summary={bundle.sentimentSummary}
                      availableMonths={[]}
                      selectedMonth={bundle.selectedMonth}
                      onSelectMonth={() => {}}
                    />
                  </div>
                </div>
              )}
          </section>

          {/* 8. PRODUKSI, KONTRIBUSI KAWASAN & ORGANISASI RISET / KEDEPUTIAN */}
          <section className="px-6 py-6 sm:px-8 print:px-0 print:py-1 space-y-4">
            {renderSectionHeader(SECTION_DEFS[7])}
            {renderNarrativeBlock(SECTION_DEFS[7])}

            <div className="pt-2">
              <ProduksiKawasanPanel
                stats={bundle.produksiKawasan}
                periodLabel={bundle.periodLabel}
                variant="report"
              />
            </div>
          </section>

          {/* 9. ANALISIS RINGKAS MONITOR EKSTERNAL (HOLISTIK) */}
          <section className="px-6 py-6 sm:px-8 print:px-0 print:py-1 space-y-4">
            {renderSectionHeader(SECTION_DEFS[8])}
            {renderNarrativeBlock(SECTION_DEFS[8])}

            {bundle.externalDigest.hasData && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 gap-3 print:gap-5 pt-1 text-xs print:text-[13px] print-avoid-break">
                <div className="border border-slate-200 rounded-md p-3 print:border-0 print:p-0 space-y-1">
                  <div className="text-slate-500">Volume Pantauan</div>
                  <div className="font-mono-tabular text-base print:text-[17px] font-bold text-slate-900">
                    {fmtInt(bundle.externalDigest.totalRelevant)} item
                  </div>
                  <div className="text-slate-600">
                    {fmtInt(bundle.externalDigest.beritaCount)} Berita ·{' '}
                    {fmtInt(bundle.externalDigest.medsosCount)} Medsos
                  </div>
                </div>

                <div className="border border-slate-200 rounded-md p-3 print:border-0 print:p-0 space-y-1">
                  <div className="text-slate-500">Topik Terbanyak</div>
                  {bundle.externalDigest.topTopics.slice(0, 2).map((t) => (
                    <div
                      key={t.topic}
                      className="flex items-center justify-between gap-2 text-slate-800"
                    >
                      <span className="truncate font-medium">{t.topic}</span>
                      <span className="font-mono-tabular text-slate-600 shrink-0">
                        {fmtDec(t.pct, 0)}%
                      </span>
                    </div>
                  ))}
                </div>

                <div className="border border-slate-200 rounded-md p-3 print:border-0 print:p-0 space-y-1">
                  <div className="text-slate-500">Sentimen Eksternal</div>
                  <div className="font-mono-tabular font-semibold text-emerald-700">
                    Positif {fmtDec(bundle.externalDigest.sentimentPct.Positif, 1)}%
                  </div>
                  <div className="font-mono-tabular text-slate-600">
                    Netral {fmtDec(bundle.externalDigest.sentimentPct.Netral, 1)}% ·
                    Negatif {fmtDec(bundle.externalDigest.sentimentPct.Negatif, 1)}%
                  </div>
                </div>

                <div className="border border-slate-200 rounded-md p-3 print:border-0 print:p-0 space-y-1">
                  <div className="text-slate-500">Media &amp; Kanal Teraktif</div>
                  {bundle.externalDigest.topMedia.slice(0, 2).map((m) => (
                    <div
                      key={m.name}
                      className="flex items-center justify-between gap-2 text-slate-800"
                    >
                      <span className="truncate">{m.name}</span>
                      <span className="font-mono-tabular text-slate-500 shrink-0">
                        {m.count}
                      </span>
                    </div>
                  ))}
                  {bundle.externalDigest.topPlatforms.slice(0, 1).map((p) => (
                    <div
                      key={p.name}
                      className="flex items-center justify-between gap-2 text-slate-600 pt-0.5 border-t border-slate-100"
                    >
                      <span className="truncate">Kanal: {p.name}</span>
                      <span className="font-mono-tabular shrink-0">{p.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 10. TEMUAN PENTING (EDITABLE EXECUTIVE BOX) */}
          {renderStructuredBox(SECTION_DEFS[9], 'blue')}

          {/* 11. REKOMENDASI STRATEGIS (EDITABLE EXECUTIVE BOX) */}
          {renderStructuredBox(SECTION_DEFS[10], 'emerald')}
        </div>
      </article>
    </div>
  );
};
