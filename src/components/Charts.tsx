import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Frown, Meh, MessageCircle, Newspaper, Smile } from 'lucide-react';
import { MediaItem } from '../types/monitoring';
import { formatDisplayDate } from '../services/sheetsService';
import { copyChartSvgToClipboardOrDownload } from '../utils/exportHelpers';

interface CopyImageButtonProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  title: string;
  subtitle?: string;
  legendLabels?: Array<{ label: string; color: string }>;
  filename: string;
}

const CopyChartImageButton: React.FC<CopyImageButtonProps> = ({
  svgRef,
  title,
  subtitle,
  legendLabels,
  filename,
}) => {
  const [status, setStatus] = useState<'idle' | 'copied' | 'downloaded' | 'failed'>('idle');

  const handleCopy = async () => {
    if (!svgRef.current) return;
    const res = await copyChartSvgToClipboardOrDownload({
      svgElement: svgRef.current,
      title,
      subtitle,
      legendLabels,
      filename,
    });
    setStatus(res);
    window.setTimeout(() => setStatus('idle'), 2400);
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="no-print inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
      title="Salin grafik sebagai gambar PNG (atau unduh otomatis jika clipboard dibatasi)"
    >
      {status === 'copied' ? (
        <>
          <Check className="w-3.5 h-3.5 text-emerald-700" />
          <span className="text-emerald-700">Gambar Tersalin</span>
        </>
      ) : status === 'downloaded' ? (
        <>
          <Download className="w-3.5 h-3.5 text-slate-800" />
          <span>PNG Diunduh</span>
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5" />
          <span>Salin Gambar</span>
        </>
      )}
    </button>
  );
};

interface DailyTrendChartProps {
  items: MediaItem[];
  dateBasis?: 'crawled' | 'published';
  showDualChannel?: boolean;
  singleChannelColor?: string;
  singleChannelLabel?: string;
  chartTitle?: string;
  chartSubtitle?: string;
}

interface DayBucket {
  dateISO: string;
  label: string;
  medsos: number;
  berita: number;
  total: number;
  positif: number;
  netral: number;
  negatif: number;
}

export const DailyTrendChart: React.FC<DailyTrendChartProps> = ({
  items,
  dateBasis = 'crawled',
  showDualChannel = true,
  singleChannelColor = '#0F172A',
  singleChannelLabel = 'Total Entri',
  chartTitle = 'Tren Volume Harian (Media Sosial vs Berita)',
  chartSubtitle = 'Berdasarkan tanggal crawling harian dari kedua Google Sheets',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [focusedChannel, setFocusedChannel] = useState<'medsos' | 'berita' | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const buckets = useMemo<DayBucket[]>(() => {
    const map = new Map<string, DayBucket>();
    for (const item of items) {
      const iso =
        dateBasis === 'crawled' ? item.crawledDateISO : item.publishedDateISO;
      if (!iso || iso === '1970-01-01') continue;
      let existing = map.get(iso);
      if (!existing) {
        existing = {
          dateISO: iso,
          label: formatDisplayDate(iso),
          medsos: 0,
          berita: 0,
          total: 0,
          positif: 0,
          netral: 0,
          negatif: 0,
        };
        map.set(iso, existing);
      }
      if (item.channel === 'medsos') existing.medsos += 1;
      else existing.berita += 1;
      existing.total += 1;
      if (item.tone === 'Positif') existing.positif += 1;
      else if (item.tone === 'Negatif') existing.negatif += 1;
      else existing.netral += 1;
    }

    return Array.from(map.values())
      .sort((a, b) => a.dateISO.localeCompare(b.dateISO))
      .slice(-30);
  }, [items, dateBasis]);

  if (buckets.length === 0) {
    return (
      <div className="h-[240px] flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-sm text-slate-500">
        Belum ada data bertanggal valid untuk menampilkan tren harian.
      </div>
    );
  }

  const width = 760;
  const height = 240;
  const padLeft = 40;
  const padRight = 24;
  const padTop = 18;
  const padBottom = 32;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(
    4,
    ...buckets.map((b) =>
      showDualChannel
        ? focusedChannel === 'medsos'
          ? b.medsos
          : focusedChannel === 'berita'
            ? b.berita
            : Math.max(b.medsos, b.berita)
        : b.total
    )
  );
  const yMax = Math.ceil(maxVal * 1.15);

  const getX = (idx: number) => {
    if (buckets.length === 1) return padLeft + chartW / 2;
    return padLeft + (idx / (buckets.length - 1)) * chartW;
  };

  const getY = (val: number) => {
    return padTop + chartH - (val / yMax) * chartH;
  };

  const buildPath = (accessor: (b: DayBucket) => number) => {
    return buckets
      .map(
        (b, i) =>
          `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(
            accessor(b)
          ).toFixed(1)}`
      )
      .join(' ');
  };

  const buildAreaPath = (accessor: (b: DayBucket) => number) => {
    if (buckets.length === 0) return '';
    const line = buildPath(accessor);
    const lastX = getX(buckets.length - 1).toFixed(1);
    const firstX = getX(0).toFixed(1);
    const baseY = (padTop + chartH).toFixed(1);
    return `${line} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));
  const xLabelStep = Math.max(1, Math.ceil(buckets.length / 7));
  const activeBucket = hoveredIdx !== null ? buckets[hoveredIdx] : null;

  const legendLabels = showDualChannel
    ? [
        { label: 'Media Sosial', color: '#064CFA' },
        { label: 'Berita', color: '#B91C1C' },
      ]
    : [{ label: singleChannelLabel, color: singleChannelColor }];

  const medsosActive = !focusedChannel || focusedChannel === 'medsos';
  const beritaActive = !focusedChannel || focusedChannel === 'berita';

  return (
    <div className="relative space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {showDualChannel ? (
            <>
              <button
                type="button"
                onClick={() =>
                  setFocusedChannel((prev) => (prev === 'medsos' ? null : 'medsos'))
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-all ${
                  focusedChannel === 'medsos'
                    ? 'border-[#064CFA] bg-[#064CFA]/5 text-[#064CFA]'
                    : focusedChannel === 'berita'
                      ? 'border-slate-200 bg-white text-slate-400'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
                title="Klik untuk menyorot kurva Media Sosial"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#064CFA]" />
                <span>Media Sosial</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setFocusedChannel((prev) => (prev === 'berita' ? null : 'berita'))
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-all ${
                  focusedChannel === 'berita'
                    ? 'border-[#B91C1C] bg-[#B91C1C]/5 text-[#B91C1C]'
                    : focusedChannel === 'medsos'
                      ? 'border-slate-200 bg-white text-slate-400'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
                title="Klik untuk menyorot kurva Berita"
              >
                <Newspaper className="w-3.5 h-3.5 text-[#B91C1C]" />
                <span>Berita</span>
              </button>
            </>
          ) : (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50/70 text-slate-700 font-medium">
              <span
                className="inline-block w-3 h-0.5 rounded-full"
                style={{ backgroundColor: singleChannelColor }}
              />
              <span>{singleChannelLabel}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          {!activeBucket && (
            <div className="text-xs text-slate-400 hidden sm:block">
              Arahkan kursor pada grafik untuk rincian harian
            </div>
          )}

          <CopyChartImageButton
            svgRef={svgRef}
            title={chartTitle}
            subtitle={chartSubtitle}
            legendLabels={legendLabels}
            filename="grafik-tren-harian-brin.png"
          />
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[220px] print:h-auto overflow-visible print:overflow-hidden select-none"
        role="img"
        aria-label="Grafik tren harian eksposur media BRIN"
      >
        <defs>
          <linearGradient id="eksternal-medsos-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#064CFA" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#064CFA" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="eksternal-berita-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B91C1C" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#B91C1C" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="eksternal-single-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={singleChannelColor} stopOpacity="0.18" />
            <stop offset="100%" stopColor={singleChannelColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, idx) => {
          const y = getY(tick);
          return (
            <g key={`${tick}-${idx}`}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={tick === 0 ? '#CBD5E1' : '#E2E8F0'}
                strokeDasharray={tick === 0 ? undefined : '3 3'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fill="#94A3B8"
                fontSize="11"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {showDualChannel ? (
          <>
            <g opacity={medsosActive ? 1 : 0.16}>
              <path
                d={buildAreaPath((b) => b.medsos)}
                fill="url(#eksternal-medsos-area)"
              />
              <path
                d={buildPath((b) => b.medsos)}
                fill="none"
                stroke="#064CFA"
                strokeWidth={medsosActive ? 2.4 : 1.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
            <g opacity={beritaActive ? 1 : 0.16}>
              <path
                d={buildAreaPath((b) => b.berita)}
                fill="url(#eksternal-berita-area)"
              />
              <path
                d={buildPath((b) => b.berita)}
                fill="none"
                stroke="#B91C1C"
                strokeWidth={beritaActive ? 2.4 : 1.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          </>
        ) : (
          <>
            <path
              d={buildAreaPath((b) => b.total)}
              fill="url(#eksternal-single-area)"
            />
            <path
              d={buildPath((b) => b.total)}
              fill="none"
              stroke={singleChannelColor}
              strokeWidth="2.4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </>
        )}

        {/* Peak volume halo marker */}
        {(() => {
          let peakIdx = -1;
          let peakVal = -1;
          buckets.forEach((b, i) => {
            const v = showDualChannel
              ? focusedChannel === 'medsos'
                ? b.medsos
                : focusedChannel === 'berita'
                  ? b.berita
                  : Math.max(b.medsos, b.berita)
              : b.total;
            if (v > peakVal) {
              peakVal = v;
              peakIdx = i;
            }
          });
          if (peakIdx < 0 || peakVal <= 0) return null;
          const b = buckets[peakIdx];
          const px = getX(peakIdx);
          const isBeritaPeak =
            showDualChannel &&
            (focusedChannel === 'berita' ||
              (focusedChannel === null && b.berita >= b.medsos));
          const py = getY(
            showDualChannel ? (isBeritaPeak ? b.berita : b.medsos) : b.total
          );
          const pColor = showDualChannel
            ? isBeritaPeak
              ? '#B91C1C'
              : '#064CFA'
            : singleChannelColor;
          return (
            <g pointerEvents="none">
              <circle cx={px} cy={py} r={8.5} fill={pColor} fillOpacity={0.14} />
              <circle
                cx={px}
                cy={py}
                r={4.2}
                fill={pColor}
                stroke="#FFFFFF"
                strokeWidth={1.6}
              />
            </g>
          );
        })()}

        {/* Latest endpoint motif medallions (speech bubble for Medsos, news card for Berita) */}
        {buckets.length > 0 && (() => {
          const lastIdx = buckets.length - 1;
          const last = buckets[lastIdx];
          const lx = getX(lastIdx);
          if (showDualChannel) {
            const ym = getY(last.medsos);
            const yb = getY(last.berita);
            return (
              <g pointerEvents="none">
                <g transform={`translate(${lx}, ${ym})`} opacity={medsosActive ? 1 : 0.2}>
                  <circle r={7.5} fill="#064CFA" stroke="#FFFFFF" strokeWidth={1.6} />
                  <path
                    d="M -2.5 -2 H 2.5 A 1 1 0 0 1 3.5 -1 V 1.5 A 1 1 0 0 1 2.5 2.5 H 0 L -1.8 3.8 V 2.5 H -2.5 A 1 1 0 0 1 -3.5 1.5 V -1 A 1 1 0 0 1 -2.5 -2 Z"
                    fill="#FFFFFF"
                  />
                </g>
                <g transform={`translate(${lx}, ${yb})`} opacity={beritaActive ? 1 : 0.2}>
                  <circle r={7.5} fill="#B91C1C" stroke="#FFFFFF" strokeWidth={1.6} />
                  <rect x={-3} y={-2.5} width={6} height={5} rx={0.8} fill="#FFFFFF" />
                  <line x1={-1.8} y1={-0.8} x2={1.8} y2={-0.8} stroke="#B91C1C" strokeWidth={0.9} />
                  <line x1={-1.8} y1={1} x2={1.2} y2={1} stroke="#B91C1C" strokeWidth={0.9} />
                </g>
              </g>
            );
          }
          const yt = getY(last.total);
          return (
            <g transform={`translate(${lx}, ${yt})`} pointerEvents="none">
              <circle r={7} fill={singleChannelColor} stroke="#FFFFFF" strokeWidth={1.6} />
              <circle r={2.2} fill="#FFFFFF" />
            </g>
          );
        })()}

        {hoveredIdx !== null && (
          <line
            x1={getX(hoveredIdx)}
            y1={padTop}
            x2={getX(hoveredIdx)}
            y2={padTop + chartH}
            stroke="#94A3B8"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        {buckets.map((b, i) => {
          const x = getX(i);
          const isHovered = hoveredIdx === i;
          const showLabel =
            i === 0 || i === buckets.length - 1 || i % xLabelStep === 0;
          const slotW = buckets.length > 1 ? chartW / (buckets.length - 1) : chartW;

          return (
            <g key={b.dateISO}>
              {showLabel && (
                <text
                  x={x}
                  y={height - 8}
                  textAnchor="middle"
                  fill="#64748B"
                  fontSize="11"
                >
                  {b.dateISO.slice(5)}
                </text>
              )}

              {(isHovered || (buckets.length <= 16 && i < buckets.length - 1)) && (
                <>
                  {showDualChannel ? (
                    <>
                      <circle
                        cx={x}
                        cy={getY(b.medsos)}
                        r={isHovered ? 4.8 : 3}
                        fill="#064CFA"
                        stroke="#FFFFFF"
                        strokeWidth="1.5"
                        opacity={medsosActive ? 1 : 0.2}
                      />
                      <circle
                        cx={x}
                        cy={getY(b.berita)}
                        r={isHovered ? 4.8 : 3}
                        fill="#B91C1C"
                        stroke="#FFFFFF"
                        strokeWidth="1.5"
                        opacity={beritaActive ? 1 : 0.2}
                      />
                    </>
                  ) : (
                    <circle
                      cx={x}
                      cy={getY(b.total)}
                      r={isHovered ? 4.8 : 3}
                      fill={singleChannelColor}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                  )}
                </>
              )}

              <rect
                x={Math.max(padLeft, x - slotW / 2)}
                y={padTop}
                width={slotW}
                height={chartH}
                fill="transparent"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-crosshair"
              />
            </g>
          );
        })}
      </svg>

      {/* Dynamic dark inspection bar on hover */}
      {activeBucket && (
        <div className="px-3.5 py-2 bg-slate-900 text-white rounded-md text-xs flex flex-wrap items-center justify-between gap-3">
          <span className="font-semibold">{activeBucket.label}</span>
          <div className="flex flex-wrap items-center gap-4 font-mono-tabular">
            {showDualChannel ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#3B82F6] inline-block" />
                  <span>Medsos: {activeBucket.medsos}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#EF4444] inline-block" />
                  <span>Berita: {activeBucket.berita}</span>
                </span>
              </>
            ) : (
              <span>Total: {activeBucket.total}</span>
            )}
            <span className="text-emerald-400">+{activeBucket.positif} Positif</span>
            <span className="text-slate-300">={activeBucket.netral} Netral</span>
            <span className="text-red-400">-{activeBucket.negatif} Negatif</span>
          </div>
        </div>
      )}
    </div>
  );
};

interface ToneComparisonProps {
  medsosItems: MediaItem[];
  beritaItems: MediaItem[];
}

export const ToneComparisonChart: React.FC<ToneComparisonProps> = ({
  medsosItems,
  beritaItems,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredRow, setHoveredRow] = useState<number | null>(null);

  const summarize = (list: MediaItem[], label: string, kind: 'berita' | 'medsos') => {
    const total = list.length;
    const pos = list.filter((i) => i.tone === 'Positif').length;
    const neu = list.filter((i) => i.tone === 'Netral').length;
    const neg = list.filter((i) => i.tone === 'Negatif').length;
    const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
    return {
      label,
      kind,
      total,
      pos,
      neu,
      neg,
      posPct: pct(pos),
      neuPct: pct(neu),
      negPct: pct(neg),
    };
  };

  const rows = [
    summarize(beritaItems, 'Berita (Judul)', 'berita'),
    summarize(medsosItems, 'Media Sosial (Judul/Cuplikan)', 'medsos'),
  ];

  // Clean offscreen SVG geometry for PNG export without crowding or edge overflow
  const svgWidth = 420;
  const svgHeight = 188;
  const barW = 396;

  return (
    <div className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-600" />
            <span>Positif</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-slate-400" />
            <span>Netral</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-red-600" />
            <span>Negatif</span>
          </span>
        </div>

        <CopyChartImageButton
          svgRef={svgRef}
          title="Perbandingan Sentimen BRIN"
          subtitle="Klasifikasi ringan & hasil verifikasi manual"
          legendLabels={[
            { label: 'Positif', color: '#059669' },
            { label: 'Netral', color: '#94A3B8' },
            { label: 'Negatif', color: '#DC2626' },
          ]}
          filename="grafik-sentimen-brin.png"
        />
      </div>

      {/* Crisp responsive HTML/CSS bar rows strictly bounded within card padding */}
      <div className="space-y-3">
        {rows.map((row, idx) => {
          const isDimmed = hoveredRow !== null && hoveredRow !== idx;
          return (
            <div
              key={row.label}
              onMouseEnter={() => setHoveredRow(idx)}
              onMouseLeave={() => setHoveredRow(null)}
              className={`rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-2.5 transition-all duration-150 ${
                isDimmed ? 'opacity-65' : 'hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  {row.kind === 'berita' ? (
                    <span className="w-5 h-5 rounded bg-[#B91C1C] text-white inline-flex items-center justify-center shrink-0">
                      <Newspaper className="w-3 h-3" />
                    </span>
                  ) : (
                    <span className="w-5 h-5 rounded bg-[#064CFA] text-white inline-flex items-center justify-center shrink-0">
                      <MessageCircle className="w-3 h-3" />
                    </span>
                  )}
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {row.label}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 font-mono-tabular shrink-0 whitespace-nowrap">
                  {row.total.toLocaleString('id-ID')} entri
                </span>
              </div>

              {/* Clean capsule stacked bar without cramped internal text */}
              <div
                className="w-full h-3 rounded-full overflow-hidden flex bg-slate-200/70 gap-px"
                role="img"
                aria-label={`${row.label}: Positif ${row.posPct}%, Netral ${row.neuPct}%, Negatif ${row.negPct}%`}
              >
                {row.total > 0 && (
                  <>
                    {row.posPct > 0 && (
                      <div
                        style={{ width: `${row.posPct}%` }}
                        className="h-full bg-emerald-600 transition-all duration-300"
                        title={`Positif: ${row.posPct}% (${row.pos})`}
                      />
                    )}
                    {row.neuPct > 0 && (
                      <div
                        style={{ width: `${row.neuPct}%` }}
                        className="h-full bg-slate-400 transition-all duration-300"
                        title={`Netral: ${row.neuPct}% (${row.neu})`}
                      />
                    )}
                    {row.negPct > 0 && (
                      <div
                        style={{ width: `${row.negPct}%` }}
                        className="h-full bg-red-600 transition-all duration-300"
                        title={`Negatif: ${row.negPct}% (${row.neg})`}
                      />
                    )}
                  </>
                )}
              </div>

              {/* Balanced 3-column stat readout so numbers never collide or overflow */}
              <div className="grid grid-cols-3 gap-2 pt-0.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <Smile className="w-3 h-3 shrink-0" />
                    <span className="truncate">Positif</span>
                  </div>
                  <div className="text-xs font-mono-tabular font-semibold text-slate-900 mt-0.5 truncate">
                    {row.posPct}%{' '}
                    <span className="font-normal text-slate-500 text-[11px]">
                      ({row.pos})
                    </span>
                  </div>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                    <Meh className="w-3 h-3 shrink-0" />
                    <span className="truncate">Netral</span>
                  </div>
                  <div className="text-xs font-mono-tabular font-semibold text-slate-900 mt-0.5 truncate">
                    {row.neuPct}%{' '}
                    <span className="font-normal text-slate-500 text-[11px]">
                      ({row.neu})
                    </span>
                  </div>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-red-700">
                    <Frown className="w-3 h-3 shrink-0" />
                    <span className="truncate">Negatif</span>
                  </div>
                  <div className="text-xs font-mono-tabular font-semibold text-slate-900 mt-0.5 truncate">
                    {row.negPct}%{' '}
                    <span className="font-normal text-slate-500 text-[11px]">
                      ({row.neg})
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Offscreen crisp SVG kept in sync for PNG chart export */}
      <div className="sr-only pointer-events-none" aria-hidden="true">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="img"
          aria-label="Grafik perbandingan sentimen berita dan media sosial"
        >
          <defs>
            <clipPath id="tone-bar-clip-0">
              <rect x={0} y={10} width={barW} height={14} rx={7} />
            </clipPath>
            <clipPath id="tone-bar-clip-1">
              <rect x={0} y={10} width={barW} height={14} rx={7} />
            </clipPath>
          </defs>
          {rows.map((row, idx) => {
            const yOffset = idx * 92;
            const posW = row.total > 0 ? (row.posPct / 100) * barW : 0;
            const neuW = row.total > 0 ? (row.neuPct / 100) * barW : 0;
            const negW = row.total > 0 ? Math.max(0, barW - posW - neuW) : 0;

            return (
              <g key={row.label} transform={`translate(12, ${yOffset + 18})`}>
                {row.kind === 'berita' ? (
                  <g transform="translate(0, -10)">
                    <rect x={0} y={0} width={12} height={11} rx={2} fill="#B91C1C" />
                    <line x1={2.5} y1={3.5} x2={9.5} y2={3.5} stroke="#FFFFFF" strokeWidth={1.2} />
                    <line x1={2.5} y1={6.8} x2={7.5} y2={6.8} stroke="#FFFFFF" strokeWidth={1.2} />
                  </g>
                ) : (
                  <g transform="translate(0, -10)">
                    <path
                      d="M 1.8 0 H 10.2 A 1.8 1.8 0 0 1 12 1.8 V 7 A 1.8 1.8 0 0 1 10.2 8.8 H 5.5 L 2.2 11.4 V 8.8 H 1.8 A 1.8 1.8 0 0 1 0 7 V 1.8 A 1.8 1.8 0 0 1 1.8 0 Z"
                      fill="#064CFA"
                    />
                  </g>
                )}

                <text x={18} y={0} fill="#0F172A" fontSize="12" fontWeight="600">
                  {row.label}
                </text>
                <text x={barW} y={0} textAnchor="end" fill="#64748B" fontSize="11">
                  {row.total} entri
                </text>

                <rect x={0} y={10} width={barW} height={14} rx={7} fill="#E2E8F0" />
                {row.total > 0 && (
                  <g clipPath={`url(#tone-bar-clip-${idx})`}>
                    <rect x={0} y={10} width={posW} height={14} fill="#059669" />
                    <rect x={posW} y={10} width={neuW} height={14} fill="#94A3B8" />
                    <rect x={posW + neuW} y={10} width={negW} height={14} fill="#DC2626" />
                  </g>
                )}

                <g transform="translate(0, 44)">
                  <text x={0} y={0} fill="#047857" fontSize="11" fontWeight="600">
                    Positif: {row.posPct}% ({row.pos})
                  </text>
                  <text x={136} y={0} fill="#475569" fontSize="11" fontWeight="600">
                    Netral: {row.neuPct}% ({row.neu})
                  </text>
                  <text x={272} y={0} fill="#B91C1C" fontSize="11" fontWeight="600">
                    Negatif: {row.negPct}% ({row.neg})
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

interface SourceLeaderboardProps {
  items: MediaItem[];
  emptyMessage?: string;
  chartTitle?: string;
}

const getSourceBadgeColor = (
  name: string
): { bg: string; abbr: string; kind?: 'ig' | 'tiktok' | 'x' | 'fb' | 'news' } => {
  const s = name.toLowerCase();
  if (s.includes('instagram') || s === 'ig') return { bg: '#DD2A7B', abbr: 'IG', kind: 'ig' };
  if (s.includes('tiktok')) return { bg: '#27272A', abbr: 'TT', kind: 'tiktok' };
  if (s === 'x' || s.includes('twitter')) return { bg: '#000000', abbr: 'X', kind: 'x' };
  if (s.includes('facebook') || s === 'fb') return { bg: '#1877F2', abbr: 'FB', kind: 'fb' };
  if (s.includes('youtube') || s === 'yt') return { bg: '#DC2626', abbr: 'YT' };
  return { bg: '#B91C1C', abbr: name.slice(0, 2).toUpperCase(), kind: 'news' };
};

export const SourceLeaderboardChart: React.FC<SourceLeaderboardProps> = ({
  items,
  emptyMessage = 'Belum ada data sumber untuk ditampilkan.',
  chartTitle = 'Distribusi Sumber Media / Platform',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const ranked = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    for (const item of items) {
      const key = item.source || 'Lainnya';
      const cur = map.get(key) || { name: key, count: 0 };
      cur.count += 1;
      map.set(key, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [items]);

  if (ranked.length === 0) {
    return <p className="text-sm text-slate-500 py-4">{emptyMessage}</p>;
  }

  const totalCount = Math.max(1, items.length);
  const maxCount = Math.max(1, ...ranked.map((r) => r.count));
  const svgW = 480;
  const rowH = 40;
  const svgH = ranked.length * rowH + 8;
  const barW = svgW - 16;

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <CopyChartImageButton
          svgRef={svgRef}
          title={chartTitle}
          subtitle="Top 6 sumber aktif"
          filename="grafik-sumber-brin.png"
        />
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full h-auto overflow-visible print:overflow-hidden select-none"
        role="img"
        aria-label={chartTitle}
      >
        <defs>
          <linearGradient id="src-ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F58529" />
            <stop offset="35%" stopColor="#E1306C" />
            <stop offset="65%" stopColor="#DD2A7B" />
            <stop offset="100%" stopColor="#8134AF" />
          </linearGradient>
          <linearGradient id="src-tiktok-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#18181B" />
            <stop offset="70%" stopColor="#3F3F46" />
            <stop offset="100%" stopColor="#52525B" />
          </linearGradient>
        </defs>
        {ranked.map((entry, idx) => {
          const y = idx * rowH + 14;
          const w = Math.max(12, Math.round((entry.count / maxCount) * barW));
          const sharePct = Math.round((entry.count / totalCount) * 100);
          const displayName =
            entry.name.length > 30 ? `${entry.name.slice(0, 29)}…` : entry.name;
          const badge = getSourceBadgeColor(entry.name);
          const isIg = badge.kind === 'ig';
          const isTikTok = badge.kind === 'tiktok';
          const isHovered = hoveredIdx === idx;
          const barFill = isIg
            ? 'url(#src-ig-grad)'
            : isTikTok
              ? 'url(#src-tiktok-grad)'
              : badge.bg;

          return (
            <g
              key={entry.name}
              transform={`translate(8, ${y})`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              opacity={hoveredIdx === null || isHovered ? 1 : 0.65}
              className="cursor-pointer transition-opacity duration-150"
            >
              {/* Rank # badge */}
              <rect
                x={0}
                y={-11}
                width={17}
                height={14}
                rx={3.5}
                fill={idx === 0 ? '#0F172A' : '#F1F5F9'}
              />
              <text
                x={8.5}
                y={-0.5}
                textAnchor="middle"
                fill={idx === 0 ? '#FFFFFF' : '#475569'}
                fontSize="8.5"
                fontWeight="700"
              >
                {idx + 1}
              </text>

              {/* Platform or Newspaper badge */}
              <rect
                x={21}
                y={-11}
                width={20}
                height={14}
                rx={3.5}
                fill={isIg ? 'url(#src-ig-grad)' : isTikTok ? '#FFFFFF' : badge.bg}
                stroke={isTikTok ? '#000000' : undefined}
                strokeWidth={isTikTok ? 1.2 : undefined}
              />
              {badge.kind === 'news' ? (
                <g transform="translate(26.5, -8)">
                  <rect x={0} y={0} width={9} height={8} rx={1} fill="none" stroke="#FFFFFF" strokeWidth={1.1} />
                  <line x1={2} y1={2.6} x2={7} y2={2.6} stroke="#FFFFFF" strokeWidth={1} />
                  <line x1={2} y1={5.2} x2={5.5} y2={5.2} stroke="#FFFFFF" strokeWidth={1} />
                </g>
              ) : (
                <text
                  x={31}
                  y={-0.5}
                  textAnchor="middle"
                  fill={isTikTok ? '#000000' : '#FFFFFF'}
                  fontSize="8"
                  fontWeight="700"
                >
                  {badge.abbr}
                </text>
              )}

              <text
                x={47}
                y={0}
                fill={isIg ? '#C11B65' : badge.kind === 'news' ? '#0F172A' : badge.bg}
                fontSize="12"
                fontWeight="600"
              >
                {displayName}
              </text>
              <text x={barW} y={0} textAnchor="end" fill="#475569" fontSize="11">
                {entry.count} entri ({sharePct}%)
              </text>
              <rect x={0} y={8} width={barW} height={9.5} rx={4.75} fill="#F1F5F9" />
              <rect
                x={0}
                y={8}
                width={w}
                height={9.5}
                rx={4.75}
                fill={barFill}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
};
