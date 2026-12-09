import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  DailySignalStatus,
  LightweightTone,
  MediaItem,
  SignalLevel,
} from '../types/monitoring';
import { sanitizeHttpUrl } from '../utils/exportHelpers';

interface SignalParameterCardProps {
  signal: DailySignalStatus;
  dateLabel?: string;
  dateKey?: string;
  beritaCount?: number;
  medsosCount?: number;
  onDismissCrisis?: (dateKey: string, originalLevel: SignalLevel) => void;
  onRestoreCrisisCheck?: (dateKey: string) => void;
  onUpdateTone?: (item: MediaItem, tone: LightweightTone) => void;
  readOnly?: boolean;
}

const PARAMETER_OPTIONS: Array<{
  level: Exclude<SignalLevel, 'Belum Ada Data'>;
  indexLabel: string;
  thresholdText: string;
  detailText: string;
  activeBorder: string;
  activeBg: string;
  activeText: string;
  icon: React.ReactNode;
}> = [
  {
    level: 'Aman',
    indexLabel: '1. Aman',
    thresholdText: 'Positif + Netral > 80% & 0 Pemicu Krisis',
    detailText:
      'Sentimen netral dan positif mendominasi di atas 80% serta tidak ada indikator krisis RapidMiner yang terpicu.',
    activeBorder: 'border-emerald-300',
    activeBg: 'bg-emerald-50/70',
    activeText: 'text-emerald-800',
    icon: <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />,
  },
  {
    level: 'Waspada',
    indexLabel: '2. Waspada',
    thresholdText: 'Negatif 20% – 50%',
    detailText:
      'Sentimen negatif mencapai 20% hingga 50% pada hari tersebut (gabungan berita & media sosial).',
    activeBorder: 'border-amber-300',
    activeBg: 'bg-amber-50/70',
    activeText: 'text-amber-800',
    icon: <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />,
  },
  {
    level: 'Peringatan',
    indexLabel: '3. Peringatan (Potensi Krisis)',
    thresholdText: 'Negatif > 50% atau Pemicu RapidMiner',
    detailText:
      'Sentimen negatif melebihi 50% atau salah satu indikator krisis hasil latih RapidMiner (12.000 berita BRIN 2023) terpicu.',
    activeBorder: 'border-red-300',
    activeBg: 'bg-red-50/70',
    activeText: 'text-red-800',
    icon: <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />,
  },
];

const QUICK_TONE_OPTIONS: Array<{
  value: LightweightTone;
  activeClass: string;
}> = [
  {
    value: 'Positif',
    activeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold',
  },
  {
    value: 'Netral',
    activeClass: 'bg-slate-100 text-slate-900 border-slate-300 font-semibold',
  },
  {
    value: 'Negatif',
    activeClass: 'bg-red-50 text-red-800 border-red-300 font-semibold',
  },
];

export const SignalParameterCard: React.FC<SignalParameterCardProps> = ({
  signal,
  dateLabel,
  dateKey = 'overview-all',
  beritaCount,
  medsosCount,
  onDismissCrisis,
  onRestoreCrisisCheck,
  onUpdateTone,
  readOnly = false,
}) => {
  const [showAllRules, setShowAllRules] = useState(true);
  const [expandedRuleIds, setExpandedRuleIds] = useState<Record<string, boolean>>({});
  const formatPct = (val: number) => `${val.toFixed(1).replace('.', ',')}%`;

  const toggleRuleItems = (ruleId: string) => {
    setExpandedRuleIds((prev) => ({
      ...prev,
      [ruleId]: !prev[ruleId],
    }));
  };

  const triggeredRules = signal.rapidMinerRules.filter((r) => r.triggered);
  const triggeredTotalItems = triggeredRules.reduce(
    (sum, r) => sum + (r.matchedItems?.length || 0),
    0
  );

  const renderMatchedItemRow = (item: MediaItem, idx: number) => (
    <div
      key={`${item.id}-${idx}`}
      className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
          <span className="font-semibold text-slate-700">
            {item.channel === 'berita' ? 'Berita' : 'Konten Medsos'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-medium text-slate-800">{item.source}</span>
          {item.channel === 'medsos' && item.author && item.author !== '-' && (
            <>
              <span aria-hidden="true">·</span>
              <span>{item.author}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            {item.publishedDisplay || item.crawledDisplay}
          </span>
          <span aria-hidden="true">·</span>
          <span
            className={
              item.tone === 'Negatif'
                ? 'text-red-700 font-semibold'
                : item.tone === 'Positif'
                  ? 'text-emerald-700 font-semibold'
                  : 'text-slate-600 font-medium'
            }
          >
            {item.tone}
          </span>
          {item.isToneVerified && (
            <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium">
              <Check className="w-3 h-3" />
              <span>Terverifikasi</span>
            </span>
          )}
        </div>
        <p className="text-xs font-medium text-slate-900 leading-relaxed break-words">
          {item.title}
        </p>
      </div>

      <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
        {!readOnly && onUpdateTone && (
          <div
            className="inline-flex items-center rounded border border-slate-200 bg-white overflow-hidden"
            role="group"
            aria-label={`Verifikasi sentimen ${item.title.slice(0, 30)}`}
          >
            {QUICK_TONE_OPTIONS.map((opt, optIdx) => {
              const isActive = item.tone === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateTone(item, opt.value)}
                  className={`px-2 py-1 text-[11px] whitespace-nowrap transition-colors ${
                    optIdx > 0 ? 'border-l border-slate-200' : ''
                  } ${
                    isActive
                      ? opt.activeClass
                      : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {opt.value}
                </button>
              );
            })}
          </div>
        )}
        {(() => {
          const safeUrl = sanitizeHttpUrl(item.url);
          if (!safeUrl) return null;
          return (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap"
            >
              <span>Buka Sumber</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          );
        })()}
      </div>
    </div>
  );

  const renderActiveHeadline = () => {
    if (signal.level === 'Aman') {
      return (
        <div className="flex flex-wrap items-center gap-2.5 text-emerald-800">
          <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
          <span className="text-lg font-semibold">Status: Aman</span>
          {signal.isCrisisDismissed && (
            <span className="text-xs font-medium text-slate-600">
              · Terverifikasi Manual (Deteksi awal: {signal.originalLevel || 'Peringatan'})
            </span>
          )}
        </div>
      );
    }
    if (signal.level === 'Waspada') {
      return (
        <div className="flex items-center gap-2.5 text-amber-800">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
          <span className="text-lg font-semibold">Status: Waspada</span>
        </div>
      );
    }
    if (signal.level === 'Peringatan') {
      return (
        <div className="flex items-center gap-2.5 text-red-800">
          <ShieldAlert className="w-5 h-5 text-red-700 shrink-0" />
          <span className="text-lg font-semibold">
            Status: Peringatan — Berpotensi Krisis
          </span>
        </div>
      );
    }
    return (
      <div className="text-base font-semibold text-slate-600">
        Status: Belum Ada Data
      </div>
    );
  };

  const accentColor =
    signal.level === 'Aman'
      ? '#059669'
      : signal.level === 'Waspada'
        ? '#D97706'
        : signal.level === 'Peringatan'
          ? '#DC2626'
          : '#94A3B8';

  const canDismissCrisis =
    !readOnly &&
    Boolean(onDismissCrisis) &&
    (signal.level === 'Peringatan' || signal.level === 'Waspada');

  return (
    <section
      aria-label="Sinyal Parameter Harian dan Keputusan Krisis"
      className="relative overflow-hidden print:overflow-visible bg-white border border-slate-200 rounded-xl p-6 print:p-4 space-y-5 print:space-y-3.5"
    >
      <div
        className="absolute top-0 left-0 right-0 h-[3px]"
        style={{ backgroundColor: accentColor }}
      />

      {/* Top Status Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-100 pb-4 print-avoid-break">
        <div className="space-y-2">
          <div className="text-xs text-slate-500">
            Sinyal Parameter Harian &amp; Keputusan Krisis (Berita + Medsos
            {dateLabel ? ` · ${dateLabel}` : ''})
          </div>
          {renderActiveHeadline()}
          <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
            {signal.ruleDescription}
          </p>

          {(canDismissCrisis || (!readOnly && signal.isCrisisDismissed && onRestoreCrisisCheck)) && (
            <div className="no-print flex flex-wrap items-center gap-2 pt-1">
              {canDismissCrisis && onDismissCrisis && (
                <button
                  type="button"
                  onClick={() => onDismissCrisis(dateKey, signal.level)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100 transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Reset Status Krisis (Verifikasi Aman)</span>
                </button>
              )}
              {!readOnly && signal.isCrisisDismissed && onRestoreCrisisCheck && (
                <button
                  type="button"
                  onClick={() => onRestoreCrisisCheck(dateKey)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Aktifkan Deteksi Otomatis</span>
                </button>
              )}
            </div>
          )}
        </div>

        {signal.total > 0 && (
          <div className="flex flex-col sm:items-end gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-5 text-xs font-mono-tabular">
              <div>
                <div className="text-slate-500">Positif + Netral</div>
                <div className="text-base font-semibold text-emerald-700 mt-0.5">
                  {formatPct(signal.positiveNeutralPct)} ({signal.positiveNeutralCount})
                </div>
              </div>
              <div>
                <div className="text-slate-500">Negatif</div>
                <div className="text-base font-semibold text-red-700 mt-0.5">
                  {formatPct(signal.negativePct)} ({signal.negativeCount})
                </div>
              </div>
              <div>
                <div className="text-slate-500">Pemicu RapidMiner</div>
                <div
                  className={`text-base font-semibold mt-0.5 ${
                    signal.rapidMinerTriggeredCount > 0 && !signal.isCrisisDismissed
                      ? 'text-red-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {signal.rapidMinerTriggeredCount} / {signal.rapidMinerRules.length}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Total Hari Ini</div>
                <div className="text-base font-semibold text-slate-900 mt-0.5">
                  {signal.total}
                  {typeof beritaCount === 'number' && typeof medsosCount === 'number' && (
                    <span className="text-xs font-normal text-slate-500 ml-1">
                      ({beritaCount}B / {medsosCount}M)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Visual Sentiment Balance Bar */}
            <div className="w-full sm:w-72 space-y-1">
              <div className="w-full h-2.5 rounded-full overflow-hidden flex bg-slate-100 p-0.5 gap-0.5">
                <div
                  className="h-full bg-emerald-600 rounded-l-full transition-all duration-300"
                  style={{ width: `${Math.max(0, signal.positiveNeutralPct)}%` }}
                />
                <div
                  className="h-full bg-red-600 rounded-r-full transition-all duration-300"
                  style={{ width: `${Math.max(0, signal.negativePct)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-tabular">
                <span>Batas Aman (&gt;80% Pos+Net)</span>
                <span>Ambang Krisis (&gt;50% Neg)</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3 Parameter Options */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 print:grid-cols-3 print:gap-2.5 print-avoid-break">
        {PARAMETER_OPTIONS.map((opt) => {
          const isCurrent = signal.level === opt.level;
          const barColor =
            opt.level === 'Aman'
              ? '#059669'
              : opt.level === 'Waspada'
                ? '#D97706'
                : '#DC2626';
          return (
            <div
              key={opt.level}
              className={`relative overflow-hidden rounded-lg border p-4 space-y-1.5 transition-all duration-150 ${
                isCurrent
                  ? `${opt.activeBorder} ${opt.activeBg} shadow-xs`
                  : 'border-slate-200 bg-slate-50/50 opacity-75 hover:opacity-100'
              }`}
            >
              {isCurrent && (
                <div
                  className="absolute top-0 left-0 right-0 h-[3px]"
                  style={{ backgroundColor: barColor }}
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {opt.icon}
                  <span
                    className={`text-sm font-semibold ${
                      isCurrent ? opt.activeText : 'text-slate-800'
                    }`}
                  >
                    {opt.indexLabel}
                  </span>
                </div>
                {isCurrent && (
                  <span
                    className="text-[11px] font-semibold font-mono-tabular"
                    style={{ color: barColor }}
                  >
                    ● Aktif
                  </span>
                )}
              </div>
              <div className="text-xs font-medium text-slate-800 font-mono-tabular">
                {opt.thresholdText}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {opt.detailText}
              </p>
            </div>
          );
        })}
      </div>

      {/* RapidMiner Triggered Items Spotlight */}
      {triggeredRules.length > 0 && (
        <div
          className={`rounded-lg border p-4 space-y-3 ${
            signal.isCrisisDismissed
              ? 'border-slate-200 bg-slate-50/70'
              : 'border-red-200 bg-red-50/55'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5">
              <div
                className={`flex items-center gap-2 text-xs font-semibold ${
                  signal.isCrisisDismissed ? 'text-slate-800' : 'text-red-800'
                }`}
              >
                <ShieldAlert
                  className={`w-4 h-4 shrink-0 ${
                    signal.isCrisisDismissed ? 'text-slate-600' : 'text-red-700'
                  }`}
                />
                <span>
                  Berita &amp; Konten Pemicu Alarm Krisis RapidMiner ({triggeredTotalItems} item dari{' '}
                  {triggeredRules.length} indikator)
                </span>
              </div>
              <p className="text-[11px] text-slate-600">
                {signal.isCrisisDismissed
                  ? 'Peringatan pada tanggal ini sudah diverifikasi manual sebagai Aman. Daftar di bawah disimpan sebagai rujukan audit.'
                  : 'Periksa daftar berita/konten berikut untuk memastikan konteksnya. Anda dapat memverifikasi sentimen tiap item atau menekan tombol "Reset Status Krisis (Verifikasi Aman)" di atas jika bukan krisis.'}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {triggeredRules.map((rule) => (
              <div
                key={`trigger-${rule.id}`}
                className="bg-white border border-slate-200 rounded-md p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-xs font-semibold text-slate-900">
                    #{rule.number} · {rule.title}
                  </span>
                  <span className="text-[11px] font-mono-tabular font-semibold text-red-700">
                    {rule.observedLabel} (ambang: {rule.thresholdLabel})
                  </span>
                </div>
                {rule.matchedItems && rule.matchedItems.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {rule.matchedItems.map((item, idx) =>
                      renderMatchedItemRow(item, idx)
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Tidak ada rincian item yang terlampir.
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* RapidMiner ML Crisis Rules Matrix */}
      {signal.rapidMinerRules.length > 0 && (
        <div className="pt-2 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Parameter Potensi Krisis RapidMiner (Basis Latih 12.000 Berita BRIN 2023)
              </h3>
              <p className="text-xs text-slate-500">
                Evaluasi otomatis {signal.rapidMinerRules.length} indikator krisis pada pemberitaan &amp; media sosial harian
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAllRules(!showAllRules)}
              className="no-print inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <span>
                {showAllRules
                  ? 'Sembunyikan Detail'
                  : `Tampilkan ${signal.rapidMinerRules.length} Indikator`}
              </span>
              {showAllRules ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {showAllRules && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2.5 px-3 print:px-2 w-10">#</th>
                    <th className="py-2.5 px-3 print:px-2">Indikator RapidMiner</th>
                    <th className="py-2.5 px-3 print:px-2 whitespace-nowrap print:whitespace-normal">Ambang Batas</th>
                    <th className="py-2.5 px-3 print:px-2 whitespace-nowrap print:whitespace-normal">Kondisi Hari Ini</th>
                    <th className="py-2.5 px-3 print:px-2 text-right whitespace-nowrap print:whitespace-normal">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {signal.rapidMinerRules.map((rule) => {
                    const matchedCount = rule.matchedItems?.length || 0;
                    const isExpanded = Boolean(expandedRuleIds[rule.id]);
                    return (
                      <React.Fragment key={rule.id}>
                        <tr
                          className={
                            rule.triggered
                              ? 'bg-red-50/50'
                              : 'bg-white hover:bg-slate-50/70'
                          }
                        >
                          <td className="py-2.5 px-3 print:px-2 print:py-1.5 font-mono-tabular text-slate-400 align-top">
                            {rule.number}
                          </td>
                          <td className="py-2.5 px-3 print:px-2 print:py-1.5 font-medium text-slate-800 align-top">
                            {rule.title}
                          </td>
                          <td className="py-2.5 px-3 print:px-2 print:py-1.5 font-mono-tabular text-slate-600 whitespace-nowrap print:whitespace-normal align-top">
                            {rule.thresholdLabel}
                          </td>
                          <td className="py-2.5 px-3 print:px-2 print:py-1.5 font-mono-tabular text-slate-800 whitespace-nowrap print:whitespace-normal align-top">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>{rule.observedLabel}</span>
                              {matchedCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => toggleRuleItems(rule.id)}
                                  className="no-print text-[11px] font-sans font-medium text-[#064CFA] hover:underline whitespace-nowrap"
                                >
                                  {isExpanded
                                    ? 'Tutup daftar'
                                    : `Lihat ${matchedCount} item`}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 print:px-2 print:py-1.5 text-right whitespace-nowrap print:whitespace-normal align-top">
                            {rule.triggered ? (
                              <span className="font-semibold text-red-700">
                                Terpicu · {rule.severityLabel}
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-medium">Aman</span>
                            )}
                          </td>
                        </tr>
                        {isExpanded && matchedCount > 0 && (
                          <tr className="bg-slate-50/60">
                            <td colSpan={5} className="px-4 py-3">
                              <div className="bg-white border border-slate-200 rounded-md p-3 divide-y divide-slate-100">
                                {rule.matchedItems.map((item, idx) =>
                                  renderMatchedItemRow(item, idx)
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
