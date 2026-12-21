import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Frown,
  MessageSquareText,
  Newspaper,
  Pencil,
  Printer,
  RotateCcw,
  Save,
  Smile,
  X,
} from 'lucide-react';
import {
  CrisisDismissalRecord,
  DailyNarrativeOverrideRecord,
  LightweightTone,
  MediaItem,
  SignalLevel,
  SocialChannelKey,
} from '../types/monitoring';
import { generateDailyBriefs, isInternalBrinSource } from '../services/sheetsService';
import { SOCIAL_CHANNEL_BRANDS } from '../services/contentPerformanceService';
import {
  copyTextToClipboard,
  formatDailyAnalysisCopyText,
} from '../utils/exportHelpers';
import { SignalParameterCard } from './SignalParameterCard';
import { SocialPlatformBadge } from './PerformaCharts';

const inferEksternalSocialKey = (name: string): SocialChannelKey | null => {
  const s = name.toLowerCase();
  if (s.includes('instagram') || s === 'ig') return 'ig';
  if (s.includes('tiktok')) return 'tiktok';
  if (s === 'x' || s.includes('twitter')) return 'x';
  if (s.includes('facebook') || s === 'fb') return 'fb';
  return null;
};

interface DailyAnalysisViewProps {
  items: MediaItem[];
  hideNoise: boolean;
  crisisDismissals: Record<string, CrisisDismissalRecord>;
  narrativeOverrides: Record<string, DailyNarrativeOverrideRecord>;
  onToggleHideNoise: () => void;
  onUpdateTone: (item: MediaItem, tone: LightweightTone) => void;
  onDismissCrisis: (dateKey: string, originalLevel: SignalLevel) => void;
  onRestoreCrisisCheck: (dateKey: string) => void;
  onSaveNarrativeOverride: (
    dateISO: string,
    patch: Omit<DailyNarrativeOverrideRecord, 'dateISO' | 'updatedAt'>
  ) => void;
  onResetNarrativeOverride: (dateISO: string) => void;
  readOnly?: boolean;
}

const TONE_OPTIONS: Array<{
  value: LightweightTone;
  shortLabel: string;
  activeClass: string;
}> = [
  {
    value: 'Positif',
    shortLabel: 'Positif',
    activeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold',
  },
  {
    value: 'Netral',
    shortLabel: 'Netral',
    activeClass: 'bg-slate-100 text-slate-900 border-slate-300 font-semibold',
  },
  {
    value: 'Negatif',
    shortLabel: 'Negatif',
    activeClass: 'bg-red-50 text-red-800 border-red-300 font-semibold',
  },
];

export const DailyAnalysisView: React.FC<DailyAnalysisViewProps> = ({
  items,
  hideNoise,
  crisisDismissals,
  narrativeOverrides,
  onToggleHideNoise,
  onUpdateTone,
  onDismissCrisis,
  onRestoreCrisisCheck,
  onSaveNarrativeOverride,
  onResetNarrativeOverride,
  readOnly = false,
}) => {
  const [groupBy, setGroupBy] = useState<'crawled' | 'published'>('crawled');

  const briefs = useMemo(
    () =>
      generateDailyBriefs(
        items,
        groupBy,
        !hideNoise,
        crisisDismissals,
        narrativeOverrides
      ),
    [items, groupBy, hideNoise, crisisDismissals, narrativeOverrides]
  );

  const [selectedDate, setSelectedDate] = useState<string>('');
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [isEditingNarrative, setIsEditingNarrative] = useState(false);
  const [justSavedNarrative, setJustSavedNarrative] = useState(false);

  const [draftProminent, setDraftProminent] = useState('');
  const [draftPosBerita, setDraftPosBerita] = useState('');
  const [draftPosMedsos, setDraftPosMedsos] = useState('');
  const [draftNegBerita, setDraftNegBerita] = useState('');
  const [draftNegMedsos, setDraftNegMedsos] = useState('');
  const [draftRecommendationsText, setDraftRecommendationsText] = useState('');
  const [draftSummarySentence, setDraftSummarySentence] = useState('');

  const activeBrief = useMemo(() => {
    if (briefs.length === 0) return null;
    if (selectedDate) {
      const found = briefs.find((b) => b.dateISO === selectedDate);
      if (found) return found;
    }
    return briefs[0];
  }, [briefs, selectedDate]);

  useEffect(() => {
    setIsEditingNarrative(false);
  }, [activeBrief?.dateISO, groupBy, readOnly]);

  const handleStartEditNarrative = () => {
    if (!activeBrief) return;
    setDraftProminent(activeBrief.prominentIssue.description);
    setDraftPosBerita(activeBrief.positiveSummary.berita);
    setDraftPosMedsos(activeBrief.positiveSummary.medsos);
    setDraftNegBerita(activeBrief.negativeSummary.berita);
    setDraftNegMedsos(activeBrief.negativeSummary.medsos);
    setDraftRecommendationsText(activeBrief.recommendations.join('\n'));
    setDraftSummarySentence(activeBrief.summarySentence);
    setIsEditingNarrative(true);
  };

  const handleSaveNarrative = () => {
    if (!activeBrief) return;
    const parsedRecommendations = draftRecommendationsText
      .split('\n')
      .map((line) => line.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean);

    onSaveNarrativeOverride(activeBrief.dateISO, {
      prominentIssueDescription: draftProminent.trim(),
      positiveBerita: draftPosBerita.trim(),
      positiveMedsos: draftPosMedsos.trim(),
      negativeBerita: draftNegBerita.trim(),
      negativeMedsos: draftNegMedsos.trim(),
      recommendations: parsedRecommendations,
      summarySentence: draftSummarySentence.trim(),
    });

    setIsEditingNarrative(false);
    setJustSavedNarrative(true);
    window.setTimeout(() => setJustSavedNarrative(false), 2400);
  };

  const handleResetNarrative = () => {
    if (!activeBrief) return;
    onResetNarrativeOverride(activeBrief.dateISO);
    setIsEditingNarrative(false);
  };

  const handleCopyBrief = async () => {
    if (!activeBrief) return;
    const triggeredRuleTitles = activeBrief.signal.rapidMinerRules
      .filter((r) => r.triggered)
      .map((r) => `${r.title} (${r.observedLabel})`);

    const text = formatDailyAnalysisCopyText({
      dateDisplay: activeBrief.dateDisplay,
      signalLevel: activeBrief.signal.level,
      positiveNeutralPct: activeBrief.signal.positiveNeutralPct,
      negativePct: activeBrief.signal.negativePct,
      beritaCount: activeBrief.beritaCount,
      medsosCount: activeBrief.medsosCount,
      summarySentence: activeBrief.summarySentence,
      prominentIssue: activeBrief.prominentIssue,
      topMedia: activeBrief.topMedia,
      topSocialPlatforms: activeBrief.topSocialPlatforms,
      positiveSummary: activeBrief.positiveSummary,
      negativeSummary: activeBrief.negativeSummary,
      toneCounts: activeBrief.toneCounts,
      tonePercentages: activeBrief.tonePercentages,
      triggeredRuleTitles,
      isCrisisDismissed: activeBrief.signal.isCrisisDismissed,
      originalSignalLevel: activeBrief.signal.originalLevel,
      topTopics: activeBrief.topTopics,
      recommendations: activeBrief.recommendations,
      highlightsBerita: activeBrief.highlightsBerita,
      highlightsMedsos: activeBrief.highlightsMedsos,
    });

    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedBrief(true);
      window.setTimeout(() => setCopiedBrief(false), 2200);
    }
  };

  const formatPct = (val: number) => `${val.toFixed(1).replace('.', ',')}%`;

  const renderToneControl = (item: MediaItem) => (
    <>
      <div className="print:hidden flex flex-wrap items-center gap-2 pt-1">
        {readOnly ? (
          <span
            className={`text-[11px] font-medium ${
              item.tone === 'Positif'
                ? 'text-emerald-700'
                : item.tone === 'Negatif'
                  ? 'text-red-700'
                  : 'text-slate-600'
            }`}
          >
            Sentimen: {item.tone}
          </span>
        ) : (
          <div
            className="inline-flex items-center rounded border border-slate-200 bg-white overflow-hidden"
            role="group"
            aria-label="Ubah sentimen manual"
          >
            {TONE_OPTIONS.map((opt, idx) => {
              const isActive = item.tone === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateTone(item, opt.value)}
                  className={`px-2 py-0.5 text-[11px] whitespace-nowrap transition-colors ${
                    idx > 0 ? 'border-l border-slate-200' : ''
                  } ${
                    isActive
                      ? opt.activeClass
                      : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>
        )}
        {item.isToneVerified && (
          <span
            className="inline-flex items-center gap-1 text-[11px] text-emerald-800 font-medium"
            title={
              item.verifiedAt
                ? `Terekam sebagai status terupdate pada ${item.verifiedAt}`
                : 'Terekam permanen sebagai status terupdate'
            }
          >
            <Check className="w-3 h-3 text-emerald-700" />
            <span>Terverifikasi · Status terupdate</span>
          </span>
        )}
      </div>
      <div className="hidden print:block text-[10px] text-slate-600 pt-0.5">
        Sentimen:{' '}
        <span
          className={
            item.tone === 'Positif'
              ? 'font-semibold text-emerald-700'
              : item.tone === 'Negatif'
                ? 'font-semibold text-red-700'
                : 'font-medium text-slate-700'
          }
        >
          {item.tone}
        </span>
        {item.isToneVerified && ' · Terverifikasi'}
      </div>
    </>
  );

  if (items.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
        <h3 className="text-base font-semibold text-slate-900">
          Analisis Ringan Harian Belum Tersedia
        </h3>
        <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
          Hubungkan Google Sheets Media Sosial dan Berita terlebih dahulu agar ringkasan isu harian otomatis terbentuk dari judul berita dan judul konten.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="no-print bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Calendar className="w-4 h-4 text-slate-400" />
            <span>Dasar Pengelompokan Tanggal:</span>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setGroupBy('crawled')}
              className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                groupBy === 'crawled'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tanggal Crawling
            </button>
            <button
              type="button"
              onClick={() => setGroupBy('published')}
              className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                groupBy === 'published'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tanggal Rilis
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={hideNoise}
              onChange={onToggleHideNoise}
              className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            <span>Saring Noise Non-BRIN (Sergey Brin, dll.)</span>
          </label>

          {briefs.length > 0 && (
            <select
              value={activeBrief?.dateISO || ''}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Pilih Tanggal Analisis"
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md font-mono-tabular focus:outline-none focus:border-slate-900"
            >
              {briefs.map((b) => (
                <option key={b.dateISO} value={b.dateISO}>
                  {b.dateDisplay} ({b.totalRelevant} item)
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak / PDF</span>
          </button>
        </div>
      </div>

      {activeBrief ? (
        <div className="space-y-6">
          {/* Executive Daily Summary */}
          <div className="relative overflow-hidden print:overflow-visible bg-white border border-slate-200 rounded-xl p-6 print:p-4 space-y-5 print:space-y-4">
            <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#B91C1C]" />
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4 print:pb-3 print-avoid-break">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>Ringkasan Analisis Ringan Harian</span>
                  {activeBrief.isNarrativeEdited && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <span aria-hidden="true">·</span>
                      <Check className="w-3 h-3" />
                      <span>
                        Narasi diedit manual
                        {activeBrief.narrativeUpdatedAt
                          ? ` (${activeBrief.narrativeUpdatedAt})`
                          : ''}
                      </span>
                    </span>
                  )}
                  {justSavedNarrative && (
                    <span className="no-print inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <span aria-hidden="true">·</span>
                      <span>Tersimpan permanen</span>
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-display font-bold text-slate-900 mt-0.5">
                  Laporan Media BRIN — {activeBrief.dateDisplay}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="text-xs text-slate-500 font-mono-tabular mr-1">
                  {activeBrief.beritaCount} berita · {activeBrief.medsosCount} konten medsos
                  {activeBrief.totalNoise > 0 && (
                    <> · {activeBrief.totalNoise} noise tersaring</>
                  )}
                </div>

                {!isEditingNarrative ? (
                  <>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={handleStartEditNarrative}
                        className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit Narasi</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleCopyBrief()}
                      className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      {copiedBrief ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="text-emerald-700">Deskripsi Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Salin Deskripsi</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <div className="no-print flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveNarrative}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] whitespace-nowrap shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingNarrative(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Batal</span>
                    </button>
                    {activeBrief.isNarrativeEdited && (
                      <button
                        type="button"
                        onClick={handleResetNarrative}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 underline whitespace-nowrap shrink-0"
                        title="Kembalikan narasi ke versi otomatis"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Otomatis</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Isu Paling Menonjol */}
            <div className="bg-slate-50/70 border border-slate-200/80 rounded-lg p-4 print:p-3 space-y-1.5 print-avoid-break">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[#B91C1C]">
                  Isu Paling Menonjol
                </span>
                <span className="text-xs text-slate-500 font-mono-tabular">
                  {activeBrief.prominentIssue.topic} · {activeBrief.prominentIssue.count} item ·{' '}
                  {activeBrief.prominentIssue.uniqueMediaCount} media · Khusus {activeBrief.dateDisplay}
                </span>
              </div>
              {isEditingNarrative ? (
                <textarea
                  value={draftProminent}
                  onChange={(e) => setDraftProminent(e.target.value)}
                  rows={5}
                  aria-label="Edit narasi Isu Paling Menonjol"
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md leading-relaxed focus:outline-none focus:border-slate-900"
                />
              ) : (
                <p className="text-sm text-slate-800 leading-relaxed max-w-4xl print:max-w-none whitespace-pre-line">
                  {activeBrief.prominentIssue.description}
                </p>
              )}
            </div>

            {/* Media Berita & Media Sosial Teraktif */}
            <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-6 print:gap-4 pt-4 print:pt-3 border-t border-slate-100 print-avoid-break">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-3">
                  <Newspaper className="w-3.5 h-3.5 text-[#B91C1C]" />
                  <span>Media Berita Teraktif</span>
                </div>
                {activeBrief.topMedia.length === 0 ? (
                  <div className="text-xs text-slate-400">
                    Belum ada data pemberitaan media pada tanggal ini.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeBrief.topMedia.map((m, idx) => {
                      const maxMedia = Math.max(1, activeBrief.topMedia[0]?.count || 1);
                      const pctW = Math.max(10, Math.round((m.count / maxMedia) * 100));
                      return (
                        <div key={m.name} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="text-slate-800 font-medium truncate">
                              <span className="font-mono-tabular text-slate-400 mr-1.5">
                                {idx + 1}.
                              </span>
                              {m.name}
                            </span>
                            <span className="font-mono-tabular font-semibold text-[#B91C1C] shrink-0">
                              {m.count} berita
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#B91C1C] rounded-full transition-all duration-200"
                              style={{ width: `${pctW}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-3">
                  <MessageSquareText className="w-3.5 h-3.5 text-[#064CFA]" />
                  <span>Media Sosial Teraktif</span>
                </div>
                {activeBrief.topSocialPlatforms.length === 0 ? (
                  <div className="text-xs text-slate-400">
                    Belum ada data konten media sosial pada tanggal ini.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-2.5">
                      {activeBrief.topSocialPlatforms.map((p, idx) => {
                        const maxSoc = Math.max(
                          1,
                          activeBrief.topSocialPlatforms[0]?.count || 1
                        );
                        const pctW = Math.max(10, Math.round((p.count / maxSoc) * 100));
                        const sk = inferEksternalSocialKey(p.name);
                        const brand = sk ? SOCIAL_CHANNEL_BRANDS[sk] : null;
                        return (
                          <div key={p.name} className="space-y-1">
                            <div className="flex items-center justify-between text-xs gap-2">
                              <span className="inline-flex items-center gap-2 min-w-0">
                                <span className="font-mono-tabular text-slate-400 shrink-0">
                                  {idx + 1}.
                                </span>
                                {sk && (
                                  <SocialPlatformBadge
                                    channel={sk}
                                    color={brand?.color}
                                    size="sm"
                                  />
                                )}
                                <span
                                  className="font-semibold truncate"
                                  style={brand ? { color: brand.textColor } : undefined}
                                >
                                  {p.name}
                                </span>
                              </span>
                              <span className="font-mono-tabular font-semibold text-slate-700 shrink-0">
                                {p.count} konten
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-200"
                                style={{
                                  width: `${pctW}%`,
                                  background: brand
                                    ? brand.cssGradientOrPattern
                                    : '#064CFA',
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {activeBrief.topSocialAccounts.length > 0 && (
                      <div className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                        <span className="text-slate-500">Akun teraktif: </span>
                        {activeBrief.topSocialAccounts.slice(0, 3).map((acct, i) => (
                          <React.Fragment key={`${acct.platform}-${acct.name}`}>
                            {i > 0 && (
                              <span aria-hidden="true" className="text-slate-300 mx-1.5">
                                ·
                              </span>
                            )}
                            <span className="font-medium text-slate-800">{acct.name}</span>{' '}
                            <span className="font-mono-tabular text-slate-500">
                              ({acct.count})
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Risalah Pemberitaan & Konten Positif / Negatif */}
            <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4 print:gap-3 pt-4 print:pt-3 border-t border-slate-100 print-avoid-break">
              <div className="bg-emerald-50/45 border border-emerald-200/70 rounded-lg p-4 print:p-3 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                  <Smile className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Risalah Sentimen Positif</span>
                </div>
                <div className="space-y-2.5 divide-y divide-emerald-200/50">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-emerald-800/80">
                      Media Berita
                    </div>
                    {isEditingNarrative ? (
                      <textarea
                        value={draftPosBerita}
                        onChange={(e) => setDraftPosBerita(e.target.value)}
                        rows={3}
                        aria-label="Edit Risalah Sentimen Positif Media Berita"
                        className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-emerald-300 rounded-md leading-relaxed focus:outline-none focus:border-slate-900"
                      />
                    ) : (
                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                        {activeBrief.positiveSummary.berita}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1 pt-2.5">
                    <div className="text-[11px] font-semibold text-emerald-800/80">
                      Media Sosial
                    </div>
                    {isEditingNarrative ? (
                      <textarea
                        value={draftPosMedsos}
                        onChange={(e) => setDraftPosMedsos(e.target.value)}
                        rows={3}
                        aria-label="Edit Risalah Sentimen Positif Media Sosial"
                        className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-emerald-300 rounded-md leading-relaxed focus:outline-none focus:border-slate-900"
                      />
                    ) : (
                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                        {activeBrief.positiveSummary.medsos}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-red-50/45 border border-red-200/70 rounded-lg p-4 print:p-3 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-red-800">
                  <Frown className="w-4 h-4 text-red-700 shrink-0" />
                  <span>Risalah Sentimen Negatif</span>
                </div>
                <div className="space-y-2.5 divide-y divide-red-200/50">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-red-800/80">
                      Media Berita
                    </div>
                    {isEditingNarrative ? (
                      <textarea
                        value={draftNegBerita}
                        onChange={(e) => setDraftNegBerita(e.target.value)}
                        rows={3}
                        aria-label="Edit Risalah Sentimen Negatif Media Berita"
                        className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-red-300 rounded-md leading-relaxed focus:outline-none focus:border-slate-900"
                      />
                    ) : (
                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                        {activeBrief.negativeSummary.berita}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1 pt-2.5">
                    <div className="text-[11px] font-semibold text-red-800/80">
                      Media Sosial
                    </div>
                    {isEditingNarrative ? (
                      <textarea
                        value={draftNegMedsos}
                        onChange={(e) => setDraftNegMedsos(e.target.value)}
                        rows={3}
                        aria-label="Edit Risalah Sentimen Negatif Media Sosial"
                        className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-red-300 rounded-md leading-relaxed focus:outline-none focus:border-slate-900"
                      />
                    ) : (
                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                        {activeBrief.negativeSummary.medsos}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Klaster Topik Dominan (Beserta Jumlah Media) & Persentase Sentimen */}
            <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-6 print:gap-4 pt-4 print:pt-3 border-t border-slate-100 print-avoid-break">
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-3">
                  Klaster Topik Dominan (Beserta Jumlah Media)
                </div>
                <div className="space-y-2.5">
                  {activeBrief.topTopics.length === 0 ? (
                    <div className="text-xs text-slate-400">-</div>
                  ) : (
                    activeBrief.topTopics.map((t) => {
                      const maxTopic = Math.max(
                        1,
                        activeBrief.topTopics[0]?.count || 1
                      );
                      const pctW = Math.max(10, Math.round((t.count / maxTopic) * 100));
                      return (
                        <div key={t.topic} className="space-y-1">
                          <div className="flex items-start justify-between text-xs gap-2">
                            <div className="min-w-0">
                              <div className="font-medium text-slate-800 truncate">
                                {t.topic}
                              </div>
                              {t.scope && (
                                <div className="text-[11px] text-slate-500 leading-snug">
                                  ({t.scope})
                                </div>
                              )}
                            </div>
                            <span className="font-mono-tabular text-slate-500 shrink-0 mt-0.5">
                              {t.uniqueBeritaMediaCount > 0
                                ? `${t.uniqueBeritaMediaCount} media berita`
                                : `${t.uniqueMediaCount} kanal`}{' '}
                              · {t.count} item
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-slate-700 rounded-full transition-all duration-200"
                              style={{ width: `${pctW}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-3">
                  Persentase Sentimen (Positif · Netral · Negatif)
                </div>
                <div className="h-5 w-full rounded-full overflow-hidden bg-slate-100 p-0.5 flex gap-0.5 mb-3">
                  {activeBrief.tonePercentages.Positif > 0 && (
                    <div
                      className="bg-emerald-600 h-full rounded-l-full flex items-center justify-center text-[10px] font-semibold text-white"
                      style={{ width: `${activeBrief.tonePercentages.Positif}%` }}
                    >
                      {activeBrief.tonePercentages.Positif >= 14
                        ? `+${Math.round(activeBrief.tonePercentages.Positif)}%`
                        : ''}
                    </div>
                  )}
                  {activeBrief.tonePercentages.Netral > 0 && (
                    <div
                      className="bg-slate-400 h-full flex items-center justify-center text-[10px] font-semibold text-white"
                      style={{ width: `${activeBrief.tonePercentages.Netral}%` }}
                    >
                      {activeBrief.tonePercentages.Netral >= 14
                        ? `${Math.round(activeBrief.tonePercentages.Netral)}%`
                        : ''}
                    </div>
                  )}
                  {activeBrief.tonePercentages.Negatif > 0 && (
                    <div
                      className="bg-red-600 h-full rounded-r-full flex items-center justify-center text-[10px] font-semibold text-white"
                      style={{ width: `${activeBrief.tonePercentages.Negatif}%` }}
                    >
                      {activeBrief.tonePercentages.Negatif >= 14
                        ? `-${Math.round(activeBrief.tonePercentages.Negatif)}%`
                        : ''}
                    </div>
                  )}
                </div>
                <div className="space-y-1.5 text-xs font-mono-tabular">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                      <Smile className="w-3.5 h-3.5" />
                      <span>Positif</span>
                    </span>
                    <span className="text-slate-700">
                      {formatPct(activeBrief.tonePercentages.Positif)} (
                      {activeBrief.toneCounts.Positif})
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 pl-5">Netral</span>
                    <span className="text-slate-700">
                      {formatPct(activeBrief.tonePercentages.Netral)} (
                      {activeBrief.toneCounts.Netral})
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
                      <Frown className="w-3.5 h-3.5" />
                      <span>Negatif</span>
                    </span>
                    <span className="text-slate-700">
                      {formatPct(activeBrief.tonePercentages.Negatif)} (
                      {activeBrief.toneCounts.Negatif})
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Rekomendasi Tindak Lanjut Dinamis */}
            {(isEditingNarrative || activeBrief.recommendations.length > 0) && (
              <div className="pt-4 print:pt-3 border-t border-slate-100 print-avoid-break">
                <div className="bg-slate-50/75 border border-slate-200/80 rounded-lg p-4 print:p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Rekomendasi
                    </span>
                    {isEditingNarrative && (
                      <span className="text-[11px] text-slate-500">
                        Tulis satu paragraf rekomendasi per baris
                      </span>
                    )}
                  </div>
                  {isEditingNarrative ? (
                    <textarea
                      value={draftRecommendationsText}
                      onChange={(e) => setDraftRecommendationsText(e.target.value)}
                      rows={4}
                      aria-label="Edit daftar Rekomendasi"
                      className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-md leading-relaxed focus:outline-none focus:border-slate-900"
                    />
                  ) : (
                    <div className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
                      {activeBrief.recommendations.map((rec, idx) => (
                        <p key={idx}>{rec}</p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Ringkasan Singkat Beranda & Tombol Save Bawah saat Edit Mode */}
            {isEditingNarrative && (
              <div className="no-print pt-4 border-t border-slate-100 space-y-4">
                <div className="bg-slate-50/75 border border-slate-200/80 rounded-lg p-4 space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-800">
                    Narasi Ringkasan Singkat (Ditampilkan di Kartu Beranda / Ringkasan)
                  </label>
                  <textarea
                    value={draftSummarySentence}
                    onChange={(e) => setDraftSummarySentence(e.target.value)}
                    rows={3}
                    aria-label="Edit Narasi Ringkasan Singkat"
                    className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-md leading-relaxed focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {activeBrief.isNarrativeEdited && (
                    <button
                      type="button"
                      onClick={handleResetNarrative}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mr-auto"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Kembalikan ke Narasi Otomatis</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsEditingNarrative(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Batal</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveNarrative}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B]"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Perubahan Narasi</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Side-by-side highlights: 5 Judul Berita & 5 Konten Medsos teratas (prioritas media luar & topik BRIN/iptek) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-1 gap-6 print:gap-4">
            <div className="relative overflow-hidden print:overflow-visible bg-white border border-slate-200 rounded-xl p-5 print:p-4 space-y-4">
              <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#B91C1C]" />
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-md bg-[#B91C1C] text-white inline-flex items-center justify-center shrink-0">
                    <Newspaper className="w-3.5 h-3.5" />
                  </span>
                  <h4 className="text-sm font-semibold text-slate-900">
                    Sorotan Judul Berita ({activeBrief.highlightsBerita.length})
                  </h4>
                </div>
                <span className="text-[11px] text-slate-500">
                  5 teratas · Media luar &amp; topik BRIN/iptek
                </span>
              </div>
              {activeBrief.highlightsBerita.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  Tidak ada sorotan berita relevan pada tanggal ini.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {activeBrief.highlightsBerita.map((item, idx) => (
                    <div
                      key={item.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-start gap-2.5 print-avoid-break"
                    >
                      <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 font-mono-tabular text-[11px] font-semibold inline-flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="text-xs text-slate-500">
                          <span>
                            {item.source} · {item.publishedDisplay}
                            {isInternalBrinSource(item) && (
                              <span className="text-slate-400"> · Kanal Internal BRIN</span>
                            )}
                            {item.tone === 'Negatif' && (
                              <span className="text-red-700 font-semibold">
                                {' '}
                                · Pemberitaan Negatif
                              </span>
                            )}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-900 leading-relaxed whitespace-normal break-words">
                          {item.title}
                        </p>
                        {renderToneControl(item)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="relative overflow-hidden print:overflow-visible bg-white border border-slate-200 rounded-xl p-5 print:p-4 space-y-4">
              <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#064CFA]" />
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-md bg-[#064CFA] text-white inline-flex items-center justify-center shrink-0">
                    <MessageSquareText className="w-3.5 h-3.5" />
                  </span>
                  <h4 className="text-sm font-semibold text-slate-900">
                    Sorotan Konten Media Sosial ({activeBrief.highlightsMedsos.length})
                  </h4>
                </div>
                <span className="text-[11px] text-slate-500">
                  5 teratas · Akun luar &amp; topik BRIN/iptek
                </span>
              </div>
              {activeBrief.highlightsMedsos.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  Tidak ada sorotan konten medsos relevan pada tanggal ini.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {activeBrief.highlightsMedsos.map((item, idx) => (
                    <div
                      key={item.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-start gap-2.5 print-avoid-break"
                    >
                      <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 font-mono-tabular text-[11px] font-semibold inline-flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="text-xs text-slate-500">
                          <span>
                            {item.source}
                            {item.author !== '-' ? ` · ${item.author}` : ''} ·{' '}
                            {item.publishedDisplay}
                            {isInternalBrinSource(item) && (
                              <span className="text-slate-400"> · Akun Internal BRIN</span>
                            )}
                            {item.tone === 'Negatif' && (
                              <span className="text-red-700 font-semibold">
                                {' '}
                                · Sentimen Negatif
                              </span>
                            )}
                          </span>
                        </div>
                        <p className="text-sm text-slate-900 leading-relaxed whitespace-normal break-words">
                          {item.title}
                        </p>
                        {renderToneControl(item)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <SignalParameterCard
            signal={activeBrief.signal}
            dateLabel={activeBrief.dateDisplay}
            dateKey={activeBrief.dateISO}
            beritaCount={activeBrief.beritaCount}
            medsosCount={activeBrief.medsosCount}
            onDismissCrisis={readOnly ? undefined : onDismissCrisis}
            onRestoreCrisisCheck={readOnly ? undefined : onRestoreCrisisCheck}
            onUpdateTone={readOnly ? undefined : onUpdateTone}
            readOnly={readOnly}
          />
        </div>
      ) : null}
    </div>
  );
};
