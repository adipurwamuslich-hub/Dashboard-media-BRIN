import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { DailySignalStatus, SignalLevel } from '../types/monitoring';

interface SignalParameterCardProps {
  signal: DailySignalStatus;
  dateLabel?: string;
  beritaCount?: number;
  medsosCount?: number;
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

export const SignalParameterCard: React.FC<SignalParameterCardProps> = ({
  signal,
  dateLabel,
  beritaCount,
  medsosCount,
}) => {
  const [showAllRules, setShowAllRules] = useState(true);
  const formatPct = (val: number) => `${val.toFixed(1).replace('.', ',')}%`;

  const renderActiveHeadline = () => {
    if (signal.level === 'Aman') {
      return (
        <div className="flex items-center gap-2.5 text-emerald-800">
          <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
          <span className="text-lg font-semibold">Status: Aman</span>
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
        <div className="space-y-1.5">
          <div className="text-xs text-slate-500">
            Sinyal Parameter Harian &amp; Keputusan Krisis (Berita + Medsos
            {dateLabel ? ` · ${dateLabel}` : ''})
          </div>
          {renderActiveHeadline()}
          <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
            {signal.ruleDescription}
          </p>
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
                    signal.rapidMinerTriggeredCount > 0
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
                  {signal.rapidMinerRules.map((rule) => (
                    <tr
                      key={rule.id}
                      className={rule.triggered ? 'bg-red-50/50' : 'bg-white hover:bg-slate-50/70'}
                    >
                      <td className="py-2.5 px-3 print:px-2 print:py-1.5 font-mono-tabular text-slate-400">
                        {rule.number}
                      </td>
                      <td className="py-2.5 px-3 print:px-2 print:py-1.5 font-medium text-slate-800">
                        {rule.title}
                      </td>
                      <td className="py-2.5 px-3 print:px-2 print:py-1.5 font-mono-tabular text-slate-600 whitespace-nowrap print:whitespace-normal">
                        {rule.thresholdLabel}
                      </td>
                      <td className="py-2.5 px-3 print:px-2 print:py-1.5 font-mono-tabular text-slate-800 whitespace-nowrap print:whitespace-normal">
                        {rule.observedLabel}
                      </td>
                      <td className="py-2.5 px-3 print:px-2 print:py-1.5 text-right whitespace-nowrap print:whitespace-normal">
                        {rule.triggered ? (
                          <span className="font-semibold text-red-700">
                            Terpicu · {rule.severityLabel}
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-medium">Aman</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
