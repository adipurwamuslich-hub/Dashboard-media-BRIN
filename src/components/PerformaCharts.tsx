import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bookmark,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Film,
  FlaskConical,
  Frown,
  Hand,
  Heart,
  Layers,
  LayoutGrid,
  Megaphone,
  Meh,
  MessageCircle,
  Newspaper,
  Share2,
  Smile,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ChannelErBenchmark,
  FollowerGranularity,
  RawContentRow,
  SocialChannelKey,
} from '../types/monitoring';
import {
  CategoryBreakdownItem,
  ChannelTopViewsGroup,
  ChannelUploadShare,
  FollowerTrendPoint,
  PostTrendPoint,
  ProduksiKawasanStats,
  SOCIAL_CHANNEL_BRANDS,
  SentimentSummaryResult,
  buildAvailablePeriodOptions,
  computePillarBreakdownStats,
  computePostTrendSeries,
  matchesPeriodFilter,
} from '../services/contentPerformanceService';
import { copyChartSvgToClipboardOrDownload } from '../utils/exportHelpers';

const fmtInt = (n: number): string => Math.round(n).toLocaleString('id-ID');
const fmtDec = (n: number, digits = 2): string =>
  n.toFixed(digits).replace('.', ',');

// ---------------------------------------------------------------------------
// Shared Social Media Brand Glyphs & Domain Motifs (Pure SVG + UI Wrappers)
// ---------------------------------------------------------------------------

/** Pure SVG brand glyph centered at (0,0) with nominal radius ~8, safe for PNG export */
export const SvgPlatformGlyph: React.FC<{
  channel: SocialChannelKey;
  color?: string;
  scale?: number;
}> = ({ channel, color = '#FFFFFF', scale = 1 }) => {
  if (channel === 'ig') {
    return (
      <g transform={`scale(${scale})`}>
        <rect
          x={-6.5}
          y={-6.5}
          width={13}
          height={13}
          rx={3.8}
          fill="none"
          stroke={color}
          strokeWidth={1.6}
        />
        <circle
          cx={0}
          cy={0}
          r={3.1}
          fill="none"
          stroke={color}
          strokeWidth={1.5}
        />
        <circle cx={3.8} cy={-3.8} r={0.95} fill={color} />
      </g>
    );
  }
  if (channel === 'tiktok') {
    return (
      <g transform={`scale(${scale})`}>
        <path
          d="M 1.2 -6.4 L 1.2 2.4 A 3.1 3.1 0 1 1 -2.1 -0.6 L -2.1 1.4 A 1.35 1.35 0 1 0 -0.5 2.7 L -0.5 -6.4 L 1.4 -6.4 C 1.8 -4.4 3.4 -3.1 5.2 -2.9 L 5.2 -1.1 C 3.4 -1.2 2.1 -1.9 1.2 -2.9 Z"
          fill={color}
        />
      </g>
    );
  }
  if (channel === 'x') {
    return (
      <g transform={`scale(${scale})`}>
        <path
          d="M -5.4 -5.8 L -1.8 -5.8 L 0.5 -2.4 L 3.4 -5.8 L 5.1 -5.8 L 1.3 -1.3 L 5.6 5.8 L 2.0 5.8 L -0.6 2.0 L -3.9 5.8 L -5.6 5.8 L -1.4 0.9 Z M -3.2 -4.6 L 2.7 4.6 L 3.6 4.6 L -2.3 -4.6 Z"
          fill={color}
        />
      </g>
    );
  }
  // fb
  return (
    <g transform={`scale(${scale})`}>
      <path
        d="M 1.2 6.8 L 1.2 0.7 L 3.3 0.7 L 3.7 -1.6 L 1.2 -1.6 L 1.2 -3.0 C 1.2 -3.8 1.6 -4.3 2.6 -4.3 L 3.9 -4.3 L 3.9 -6.4 C 3.5 -6.5 2.7 -6.6 1.8 -6.6 C -0.4 -6.6 -1.5 -5.3 -1.5 -3.1 L -1.5 -1.6 L -3.6 -1.6 L -3.6 0.7 L -1.5 0.7 L -1.5 6.8 Z"
        fill={color}
      />
    </g>
  );
};

export const SocialPlatformBadge: React.FC<{
  channel: SocialChannelKey;
  color?: string;
  size?: 'sm' | 'md';
}> = ({ channel, size = 'md' }) => {
  const dim = size === 'sm' ? 'w-6 h-6' : 'w-8 h-8';
  const brand = SOCIAL_CHANNEL_BRANDS[channel];
  const isTikTok = channel === 'tiktok';
  return (
    <span
      className={`${dim} rounded-md inline-flex items-center justify-center shrink-0`}
      style={{
        background: brand.cssFill,
        border: isTikTok ? '1.5px solid #000000' : undefined,
      }}
      aria-hidden="true"
    >
      <svg viewBox="-10 -10 20 20" className="w-4 h-4">
        <SvgPlatformGlyph
          channel={channel}
          color={isTikTok ? '#000000' : '#FFFFFF'}
          scale={1.05}
        />
      </svg>
    </span>
  );
};

/** Pure SVG "Add Friend / +Follow" node rendered at the tip of follower curves */
const SvgAddFriendNode: React.FC<{
  cx: number;
  cy: number;
  color: string;
  channel?: SocialChannelKey;
  active?: boolean;
}> = ({ cx, cy, color, channel, active = true }) => {
  const isTikTok = channel === 'tiktok';
  const strokeCol = isTikTok ? '#000000' : color;
  return (
    <g transform={`translate(${cx}, ${cy})`} opacity={active ? 1 : 0.35}>
      <circle r={10.5} fill="#FFFFFF" stroke={strokeCol} strokeWidth={2} />
      <circle cx={-1.5} cy={-2.6} r={2.3} fill={strokeCol} />
      <path
        d="M -5.4 4.2 C -5.4 1.8 -3.7 0.7 -1.5 0.7 C 0.7 0.7 2.4 1.8 2.4 4.2"
        fill="none"
        stroke={strokeCol}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      {/* + sign */}
      <circle
        cx={4.8}
        cy={-3.4}
        r={3.6}
        fill={isTikTok ? '#FFFFFF' : strokeCol}
        stroke={isTikTok ? '#000000' : '#FFFFFF'}
        strokeWidth={1.1}
      />
      <line
        x1={3.3}
        y1={-3.4}
        x2={6.3}
        y2={-3.4}
        stroke={isTikTok ? '#000000' : '#FFFFFF'}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
      <line
        x1={4.8}
        y1={-4.9}
        x2={4.8}
        y2={-1.9}
        stroke={isTikTok ? '#000000' : '#FFFFFF'}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
    </g>
  );
};

/** Pure SVG person silhouette for follower crowd pictogram */
const SvgPersonIcon: React.FC<{
  color: string;
  channel?: SocialChannelKey;
  opacity?: number;
}> = ({ color, channel, opacity = 1 }) => {
  const isTikTok = channel === 'tiktok';
  const isIg = channel === 'ig';
  return (
    <svg viewBox="0 0 20 22" className="w-4 h-4.5 shrink-0" aria-hidden="true">
      {isIg && (
        <defs>
          <linearGradient id="person-ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F58529" />
            <stop offset="35%" stopColor="#E1306C" />
            <stop offset="65%" stopColor="#DD2A7B" />
            <stop offset="100%" stopColor="#8134AF" />
          </linearGradient>
        </defs>
      )}
      <circle
        cx={10}
        cy={6}
        r={3.6}
        fill={isIg ? 'url(#person-ig-grad)' : isTikTok ? '#000000' : color}
        opacity={opacity}
      />
      <path
        d="M 3.5 19.5 C 3.5 14.5 6.4 12 10 12 C 13.6 12 16.5 14.5 16.5 19.5 Z"
        fill={isIg ? 'url(#person-ig-grad)' : isTikTok ? '#FFFFFF' : color}
        stroke={isTikTok ? '#000000' : undefined}
        strokeWidth={isTikTok ? 1.5 : undefined}
        opacity={opacity}
      />
    </svg>
  );
};

const inferContentIcon = (label: string, sizeClass = 'w-3.5 h-3.5') => {
  const s = label.toLowerCase();
  if (/(video|reel|shorts|animasi|motion|dokumenter|vlog|youtube)/.test(s)) {
    return <Film className={sizeClass} />;
  }
  if (/(infografis|carousel|slide|grafis|poster|desain|visual)/.test(s)) {
    return <Layers className={sizeClass} />;
  }
  if (/(foto|gambar|meme|galeri|potret|kamera)/.test(s)) {
    return <Camera className={sizeClass} />;
  }
  if (/(riset|inovasi|sains|teknologi|peneliti|lab|temuan|paten|ilmu)/.test(s)) {
    return <FlaskConical className={sizeClass} />;
  }
  if (/(edukasi|tips|trivia|kuis|literasi|pengetahuan|fun fact)/.test(s)) {
    return <Sparkles className={sizeClass} />;
  }
  if (/(agenda|acara|event|webinar|seminar|jadwal|live)/.test(s)) {
    return <Calendar className={sizeClass} />;
  }
  if (/(berita|rilis|pers|artikel|kabar|publikasi|liputan)/.test(s)) {
    return <Newspaper className={sizeClass} />;
  }
  if (/(informasi|layanan|publik|imbauan|pengumuman|kampanye|ucapan)/.test(s)) {
    return <Megaphone className={sizeClass} />;
  }
  return <LayoutGrid className={sizeClass} />;
};

/** Pure SVG social motif for Donut center hubs so exported PNG also keeps the emblem */
const SvgCenterSocialEmblem: React.FC<{
  kind: 'feed' | 'response' | 'content';
  color?: string;
}> = ({ kind, color = '#0F172A' }) => {
  if (kind === 'response') {
    return (
      <g transform="translate(0, -18)">
        {/* Heart */}
        <path
          d="M -7 -1 C -7 -3.4 -4.4 -4.6 -2.6 -2.6 C -0.8 -4.6 1.8 -3.4 1.8 -1 C 1.8 1.6 -2.6 4.4 -2.6 4.4 C -2.6 4.4 -7 1.6 -7 -1 Z"
          fill="#E11D48"
        />
        {/* Comment speech bubble */}
        <path
          d="M 3.5 -4.2 H 10.5 A 2 2 0 0 1 12.5 -2.2 V 1.6 A 2 2 0 0 1 10.5 3.6 H 6.6 L 4.2 5.4 V 3.6 H 3.5 A 2 2 0 0 1 1.5 1.6 V -2.2 A 2 2 0 0 1 3.5 -4.2 Z"
          fill="none"
          stroke={color}
          strokeWidth={1.3}
        />
      </g>
    );
  }
  if (kind === 'feed') {
    return (
      <g transform="translate(0, -18)">
        <rect x={-7} y={-6} width={6} height={6} rx={1.2} fill={color} opacity={0.85} />
        <rect x={1} y={-6} width={6} height={6} rx={1.2} fill={color} opacity={0.45} />
        <rect x={-7} y={2} width={6} height={6} rx={1.2} fill={color} opacity={0.45} />
        <rect x={1} y={2} width={6} height={6} rx={1.2} fill="#064CFA" opacity={0.85} />
      </g>
    );
  }
  return (
    <g transform="translate(0, -18)">
      <rect
        x={-8}
        y={-6}
        width={16}
        height={12}
        rx={2.5}
        fill="none"
        stroke={color}
        strokeWidth={1.4}
      />
      <polygon points="-2,-2.5 4,0 -2,2.5" fill={color} />
    </g>
  );
};

const channelColorMap: Record<SocialChannelKey, string> = {
  ig: SOCIAL_CHANNEL_BRANDS.ig.color,
  tiktok: SOCIAL_CHANNEL_BRANDS.tiktok.color,
  x: SOCIAL_CHANNEL_BRANDS.x.color,
  fb: SOCIAL_CHANNEL_BRANDS.fb.color,
};

interface CopyPngBtnProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  title: string;
  subtitle?: string;
  legendLabels?: Array<{ label: string; color: string }>;
  filename: string;
}

const CopyPngBtn: React.FC<CopyPngBtnProps> = ({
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
      onClick={(e) => {
        e.stopPropagation();
        void handleCopy();
      }}
      className="no-print inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
      title="Salin grafik sebagai gambar PNG"
    >
      {status === 'copied' ? (
        <>
          <Check className="w-3.5 h-3.5 text-emerald-700" />
          <span className="text-emerald-700">Tersalin</span>
        </>
      ) : status === 'downloaded' ? (
        <>
          <Download className="w-3.5 h-3.5 text-slate-800" />
          <span>PNG Diunduh</span>
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5" />
          <span>Salin PNG</span>
        </>
      )}
    </button>
  );
};

// Helper for SVG Donut arc wedge path
const buildDonutArcPath = (
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  startAngle: number,
  endAngle: number
): string => {
  const angle = endAngle - startAngle;
  if (angle >= Math.PI * 1.999) {
    return [
      `M ${cx} ${cy - rOuter}`,
      `A ${rOuter} ${rOuter} 0 1 1 ${cx - 0.01} ${cy - rOuter}`,
      `L ${cx - 0.01} ${cy - rInner}`,
      `A ${rInner} ${rInner} 0 1 0 ${cx} ${cy - rInner}`,
      'Z',
    ].join(' ');
  }
  const ox1 = cx + rOuter * Math.cos(startAngle);
  const oy1 = cy + rOuter * Math.sin(startAngle);
  const ox2 = cx + rOuter * Math.cos(endAngle);
  const oy2 = cy + rOuter * Math.sin(endAngle);
  const ix2 = cx + rInner * Math.cos(endAngle);
  const iy2 = cy + rInner * Math.sin(endAngle);
  const ix1 = cx + rInner * Math.cos(startAngle);
  const iy1 = cy + rInner * Math.sin(startAngle);
  const largeArc = angle > Math.PI ? 1 : 0;

  return [
    `M ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)}`,
    `L ${ix2.toFixed(2)} ${iy2.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    'Z',
  ].join(' ');
};

// ---------------------------------------------------------------------------
// 1. Social Feed Donut Ring: Proporsi Unggahan per Kanal (IG, TikTok, X, FB)
// ---------------------------------------------------------------------------

export const ChannelUploadPieChart: React.FC<{
  items: ChannelUploadShare[];
  totalPosts: number;
  periodLabel: string;
  variant?: 'dashboard' | 'deck';
}> = ({ items, totalPosts, periodLabel, variant = 'dashboard' }) => {
  const isDeck = variant === 'deck';
  const svgRef = useRef<SVGSVGElement | null>(null);

  const slices = useMemo(() => {
    if (totalPosts <= 0) return [];
    let currentAngle = -Math.PI / 2;
    const cx = 130;
    const cy = 130;
    const rOuter = 94;
    const rInner = 50;

    return items
      .filter((it) => it.posts > 0)
      .map((it) => {
        const angle = (it.posts / totalPosts) * Math.PI * 2;
        const startAngle = currentAngle;
        const endAngle = currentAngle + angle;
        currentAngle = endAngle;

        const midAngle = startAngle + angle / 2;
        const labelR = (rOuter + rInner) / 2;
        const lx = cx + labelR * Math.cos(midAngle);
        const ly = cy + labelR * Math.sin(midAngle);

        // Orbit badge position on the outer rim
        const badgeR = rOuter + 12;
        const bx = cx + badgeR * Math.cos(midAngle);
        const by = cy + badgeR * Math.sin(midAngle);

        return {
          ...it,
          path: buildDonutArcPath(cx, cy, rOuter, rInner, startAngle, endAngle),
          lx,
          ly,
          bx,
          by,
          midAngle,
        };
      });
  }, [items, totalPosts]);

  const topChannel = useMemo(
    () => [...items].sort((a, b) => b.posts - a.posts)[0] ?? null,
    [items]
  );

  if (totalPosts === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-slate-500">
        Belum ada data unggahan pada periode ini.
      </div>
    );
  }

  const centerSlice = topChannel;

  return (
    <div className={isDeck ? 'space-y-5' : 'space-y-4'}>
      {!isDeck && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900">
              1. Proporsi Unggahan per Kanal
            </h3>
          </div>
          <CopyPngBtn
            svgRef={svgRef}
            title="Proporsi Unggahan per Kanal BRIN"
            subtitle={`Persentase distribusi unggahan 4 kanal · ${periodLabel}`}
            legendLabels={items.map((i) => ({
              label: `${i.label} (${fmtDec(i.pct, 1)}%)`,
              color: i.color,
            }))}
            filename="brin-proporsi-unggahan-kanal.png"
          />
        </div>
      )}

      <div className={`flex flex-col sm:flex-row print:flex-row items-center ${isDeck ? 'gap-9' : 'gap-6 print:gap-5'}`}>
        <div className="relative shrink-0">
          <svg
            ref={svgRef}
            viewBox="0 0 260 260"
            className={isDeck ? 'w-[320px] h-[320px] select-none' : 'w-60 h-60 print:w-52 print:h-52 select-none'}
            role="img"
            aria-label="Donut chart proporsi unggahan per kanal media sosial BRIN"
          >
            <defs>
              <linearGradient id="pie-ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#F58529" />
                <stop offset="35%" stopColor="#E1306C" />
                <stop offset="65%" stopColor="#DD2A7B" />
                <stop offset="100%" stopColor="#8134AF" />
              </linearGradient>
              <linearGradient id="pie-tiktok-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#18181B" />
                <stop offset="55%" stopColor="#3F3F46" />
                <stop offset="100%" stopColor="#27272A" />
              </linearGradient>
            </defs>

            {/* Outer subtle social orbit ring */}
            <circle
              cx={130}
              cy={130}
              r={106}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth={1}
              strokeDasharray="3 4"
            />

            {slices.map((s) => {
              const sliceFill =
                s.key === 'ig'
                  ? 'url(#pie-ig-grad)'
                  : s.key === 'tiktok'
                    ? 'url(#pie-tiktok-grad)'
                    : s.color;
              const isTikTok = s.key === 'tiktok';
              return (
                <g key={s.key}>
                  <path
                    d={s.path}
                    fill={sliceFill}
                    stroke="#FFFFFF"
                    strokeWidth={2.5}
                  />
                  {isTikTok && (
                    <path
                      d={s.path}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeOpacity={0.38}
                      strokeWidth={1.2}
                      transform="translate(130, 130) scale(0.92) translate(-130, -130)"
                      pointerEvents="none"
                    />
                  )}
                  {s.pct >= 8 && (
                    <text
                      x={s.lx}
                      y={s.ly + 4}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight="700"
                      fill="#FFFFFF"
                    >
                      {fmtDec(s.pct, 1)}%
                    </text>
                  )}

                  {/* Platform emblem medallion riding the outer rim */}
                  {s.pct >= 5 && (
                    <g transform={`translate(${s.bx}, ${s.by})`}>
                      <circle
                        r={10.5}
                        fill={
                          s.key === 'ig'
                            ? 'url(#pie-ig-grad)'
                            : isTikTok
                              ? '#FFFFFF'
                              : s.color
                        }
                        stroke={isTikTok ? '#000000' : '#FFFFFF'}
                        strokeWidth={2}
                      />
                      <SvgPlatformGlyph
                        channel={s.key}
                        color={isTikTok ? '#000000' : '#FFFFFF'}
                        scale={0.78}
                      />
                    </g>
                  )}
                </g>
              );
            })}

            {/* Center interactive social feed hub (no Total Unggahan count) */}
            {centerSlice && (
              <g transform="translate(130, 130)">
                <g transform="translate(0, -21)">
                  <circle
                    r={11}
                    fill={
                      centerSlice.key === 'ig'
                        ? 'url(#pie-ig-grad)'
                        : centerSlice.key === 'tiktok'
                          ? '#FFFFFF'
                          : centerSlice.color
                    }
                    stroke={centerSlice.key === 'tiktok' ? '#000000' : undefined}
                    strokeWidth={centerSlice.key === 'tiktok' ? 1.6 : undefined}
                  />
                  <SvgPlatformGlyph
                    channel={centerSlice.key}
                    color={centerSlice.key === 'tiktok' ? '#000000' : '#FFFFFF'}
                    scale={0.85}
                  />
                </g>
                <text
                  x={0}
                  y={5}
                  textAnchor="middle"
                  fontSize="16"
                  fontWeight="700"
                  fill="#0F172A"
                >
                  {fmtDec(centerSlice.pct, 1)}%
                </text>
                <text
                  x={0}
                  y={20}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="600"
                  fill={SOCIAL_CHANNEL_BRANDS[centerSlice.key].textColor}
                >
                  {centerSlice.label}
                </text>
              </g>
            )}
          </svg>
        </div>

        <div className="flex-1 min-w-0 w-full divide-y divide-slate-100">
          {items.map((it) => {
            const brand = SOCIAL_CHANNEL_BRANDS[it.key];
            return (
              <div
                key={it.key}
                className={`${isDeck ? 'py-4 text-base' : 'py-2.5 text-sm'} first:pt-0 last:pb-0 flex items-center justify-between gap-3 rounded px-1.5 -mx-1.5`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <SocialPlatformBadge channel={it.key} color={it.color} size={isDeck ? 'md' : 'sm'} />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`${isDeck ? 'text-[17px]' : ''} font-semibold truncate`}
                      style={{ color: brand.textColor }}
                    >
                      {it.label}
                    </div>
                    <div className={`w-full ${isDeck ? 'h-2.5 mt-1.5' : 'h-1.5 mt-1'} bg-slate-100 rounded-full overflow-hidden`}>
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${Math.max(2, it.pct)}%`,
                          background: brand.cssGradientOrPattern,
                          boxShadow: brand.isMonochromeBW
                            ? 'inset 0 -1px 0 rgba(255,255,255,0.45)'
                            : undefined,
                        }}
                      />
                    </div>
                  </div>
                </div>
                <div className="shrink-0 font-mono-tabular text-right">
                  <span
                    className={`${isDeck ? 'text-[17px]' : 'text-sm'} font-bold`}
                    style={{ color: brand.textColor }}
                  >
                    {fmtInt(it.posts)} unggahan
                  </span>
                </div>
              </div>
            );
          })}
          <div className={`${isDeck ? 'pt-4 text-[15px]' : 'pt-2.5 text-xs'} flex items-center justify-between text-slate-500`}>
            <span>Total Unggahan Terhitung</span>
            <span className={`font-mono-tabular font-bold text-slate-900 ${isDeck ? 'text-[17px]' : ''}`}>
              {fmtInt(totalPosts)} unggahan
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. Tren Peningkatan Followers 4 Kanal (1 Grafik Bersama, Tanpa Akumulasi)
//    Dengan Motif Ikon Orang / Followers, Tombol "+ Ikuti / Add Friend", & Piktogram Massa
// ---------------------------------------------------------------------------

const CHANNEL_SERIES_META: Array<{
  key: SocialChannelKey;
  label: string;
  short: string;
  tag: string;
  color: string;
}> = [
  { key: 'ig', label: 'Instagram', short: 'Instagram', tag: 'IG', color: SOCIAL_CHANNEL_BRANDS.ig.color },
  { key: 'tiktok', label: 'TikTok', short: 'TikTok', tag: 'TT', color: SOCIAL_CHANNEL_BRANDS.tiktok.color },
  { key: 'x', label: 'X / Twitter', short: 'X (Twitter)', tag: 'X', color: SOCIAL_CHANNEL_BRANDS.x.color },
  { key: 'fb', label: 'Facebook BRIN', short: 'Facebook BRIN', tag: 'FB', color: SOCIAL_CHANNEL_BRANDS.fb.color },
];

const SHORT_MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const formatMonthKeyLabel = (monthKey: string): string => {
  const m = Number(monthKey.slice(5, 7));
  const y = monthKey.slice(2, 4);
  if (m >= 1 && m <= 12 && monthKey.length >= 7) {
    return `${SHORT_MONTH_LABELS[m - 1]} ${y}`;
  }
  return monthKey;
};

export const FollowerMultiLineChart: React.FC<{
  series: FollowerTrendPoint[];
  granularity?: FollowerGranularity;
  onChangeGranularity?: (g: FollowerGranularity) => void;
  dailySeries?: FollowerTrendPoint[];
  compact?: boolean;
}> = ({
  series,
  granularity,
  onChangeGranularity,
  dailySeries,
  compact = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [focusedChannel, setFocusedChannel] = useState<SocialChannelKey | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const sourceSeries = useMemo(
    () => (dailySeries && dailySeries.length > 0 ? dailySeries : series),
    [dailySeries, series]
  );

  const dashboardSeries = useMemo(
    () => (series && series.length > 0 ? series : sourceSeries),
    [series, sourceSeries]
  );

  // Latest follower snapshot & total delta across the active period
  const latestSummary = useMemo(() => {
    return CHANNEL_SERIES_META.map((ch) => {
      let firstVal: number | null = null;
      let lastVal: number | null = null;
      for (const pt of sourceSeries) {
        const v = pt[ch.key];
        if (v !== null) {
          if (firstVal === null) firstVal = v;
          lastVal = v;
        }
      }
      const delta =
        firstVal !== null && lastVal !== null ? lastVal - firstVal : null;
      const pctChange =
        firstVal !== null && firstVal > 0 && lastVal !== null
          ? ((lastVal - firstVal) / firstVal) * 100
          : null;
      return {
        ...ch,
        firstVal,
        lastVal,
        delta,
        pctChange,
      };
    });
  }, [sourceSeries]);

  // Month-over-Month net follower difference (selisih tiap bulan) per channel
  const monthlyDeltaData = useMemo(() => {
    const byMonth = new Map<
      string,
      {
        monthKey: string;
        label: string;
        first: Record<SocialChannelKey, number | null>;
        last: Record<SocialChannelKey, number | null>;
      }
    >();

    const sorted = [...sourceSeries].sort((a, b) => a.key.localeCompare(b.key));
    for (const pt of sorted) {
      const mKey = pt.key.slice(0, 7);
      const bucket = byMonth.get(mKey) || {
        monthKey: mKey,
        label: formatMonthKeyLabel(mKey),
        first: { ig: null, tiktok: null, x: null, fb: null },
        last: { ig: null, tiktok: null, x: null, fb: null },
      };
      for (const ch of CHANNEL_SERIES_META) {
        const v = pt[ch.key];
        if (v !== null && v > 0) {
          if (bucket.first[ch.key] === null) bucket.first[ch.key] = v;
          bucket.last[ch.key] = v;
        }
      }
      byMonth.set(mKey, bucket);
    }

    const months = Array.from(byMonth.values()).sort((a, b) =>
      a.monthKey.localeCompare(b.monthKey)
    );

    const prevLast: Record<SocialChannelKey, number | null> = {
      ig: null,
      tiktok: null,
      x: null,
      fb: null,
    };

    const rows: Array<{
      monthKey: string;
      label: string;
      totals: Record<SocialChannelKey, number | null>;
      deltas: Record<SocialChannelKey, number | null>;
    }> = [];

    for (const m of months) {
      const totals: Record<SocialChannelKey, number | null> = {
        ig: m.last.ig,
        tiktok: m.last.tiktok,
        x: m.last.x,
        fb: m.last.fb,
      };
      const deltas: Record<SocialChannelKey, number | null> = {
        ig: null,
        tiktok: null,
        x: null,
        fb: null,
      };
      let hasAnyTotal = false;
      for (const ch of CHANNEL_SERIES_META) {
        const curr = m.last[ch.key];
        if (curr === null) continue;
        hasAnyTotal = true;
        const prev = prevLast[ch.key];
        if (prev !== null) {
          deltas[ch.key] = curr - prev;
        } else if (m.first[ch.key] !== null && m.first[ch.key] !== curr) {
          deltas[ch.key] = curr - (m.first[ch.key] as number);
        }
        prevLast[ch.key] = curr;
      }
      if (hasAnyTotal) {
        rows.push({
          monthKey: m.monthKey,
          label: m.label,
          totals,
          deltas,
        });
      }
    }

    return rows;
  }, [sourceSeries]);

  // Proportional 20-person crowd pictogram across latest followers
  const crowdPictogram = useMemo(() => {
    const totalLatest = latestSummary.reduce(
      (acc, ch) => acc + (ch.lastVal || 0),
      0
    );
    if (totalLatest <= 0) return [];
    const totalSlots = 20;
    const rawCounts = latestSummary.map((ch) => ({
      key: ch.key,
      short: ch.short,
      color: ch.color,
      exact: ((ch.lastVal || 0) / totalLatest) * totalSlots,
    }));
    const floors = rawCounts.map((r) => Math.floor(r.exact));
    const remainder = totalSlots - floors.reduce((a, b) => a + b, 0);
    const byFrac = rawCounts
      .map((r, i) => ({ i, frac: r.exact - floors[i] }))
      .sort((a, b) => b.frac - a.frac);
    for (let k = 0; k < remainder; k++) {
      floors[byFrac[k].i] += 1;
    }
    const icons: Array<{ key: SocialChannelKey; short: string; color: string }> = [];
    rawCounts.forEach((r, idx) => {
      for (let n = 0; n < floors[idx]; n++) {
        icons.push({ key: r.key, short: r.short, color: r.color });
      }
    });
    return icons;
  }, [latestSummary]);

  const activeChannels = useMemo(
    () =>
      focusedChannel
        ? CHANNEL_SERIES_META.filter((c) => c.key === focusedChannel)
        : CHANNEL_SERIES_META,
    [focusedChannel]
  );

  const fmtAxisTotal = (val: number, span: number): string => {
    const abs = Math.abs(val);
    if (abs < 0.5) return '0';
    if (abs >= 1_000_000) {
      const dec = span < 80_000 ? 3 : 2;
      return `${(val / 1_000_000).toFixed(dec).replace('.', ',')} jt`;
    }
    if (abs >= 1_000) {
      if (span < 12_000) {
        return `${(val / 1_000).toFixed(1).replace('.', ',')} rb`;
      }
      return `${Math.round(val / 1_000).toLocaleString('id-ID')} rb`;
    }
    return fmtInt(Math.round(val));
  };

  const chartGeom = useMemo(() => {
    const W = 840;
    const padL = 74;
    const padR = 48;
    const padT = 18;
    const plotH = compact ? 158 : 196;
    const axisY = padT + plotH + 19;
    const dividerY = axisY + 10;
    const deltaRowStep = compact ? 16 : 17;
    const deltaStartY = dividerY + (compact ? 15.5 : 16.5);
    const padB = (axisY - (padT + plotH)) + 18 + activeChannels.length * deltaRowStep + 10;
    const H = padT + plotH + padB;
    const plotW = W - padL - padR;

    const allVals: number[] = [];
    for (const row of monthlyDeltaData) {
      for (const ch of activeChannels) {
        const v = row.totals[ch.key];
        if (v !== null) allVals.push(v);
      }
    }

    let minY = allVals.length > 0 ? Math.min(...allVals) : 0;
    let maxY = allVals.length > 0 ? Math.max(...allVals) : 100;
    if (!focusedChannel) minY = 0;
    if (minY === maxY) {
      const pad = Math.max(10, Math.abs(minY) * 0.02);
      minY = Math.max(0, minY - pad);
      maxY += pad;
    }
    const span = maxY - minY || 1;
    const paddedMax = maxY + span * 0.14;
    const paddedMin = !focusedChannel ? 0 : Math.max(0, minY - span * 0.14);
    const totalSpan = paddedMax - paddedMin || 1;

    // Inset edge points so centered delta numbers below month 1 never collide with left channel labels
    const innerPad =
      monthlyDeltaData.length <= 1
        ? 0
        : Math.min(28, plotW / (monthlyDeltaData.length * 2));
    const usableW = Math.max(10, plotW - innerPad * 2);
    const xFor = (i: number) =>
      monthlyDeltaData.length <= 1
        ? padL + plotW / 2
        : padL + innerPad + (i / (monthlyDeltaData.length - 1)) * usableW;

    const yFor = (val: number) =>
      padT + plotH - ((val - paddedMin) / totalSpan) * plotH;
    const baseY = padT + plotH;

    const tickCount = 4;
    const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => {
      const val = paddedMin + (i / tickCount) * totalSpan;
      return {
        val,
        y: yFor(val),
        label: fmtAxisTotal(val, totalSpan),
      };
    });

    const lines = activeChannels.map((ch) => {
      const pts: Array<{ idx: number; x: number; y: number; val: number; label: string }> = [];
      let d = '';
      monthlyDeltaData.forEach((row, mIdx) => {
        const val = row.totals[ch.key];
        if (val !== null) {
          const x = xFor(mIdx);
          const y = yFor(val);
          d += `${pts.length === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)} `;
          pts.push({ idx: mIdx, x, y, val, label: row.label });
        }
      });
      const firstPt = pts[0] || null;
      const lastPt = pts[pts.length - 1] || null;
      const areaD =
        pts.length >= 2 && firstPt && lastPt
          ? `${d.trim()} L ${lastPt.x.toFixed(1)} ${baseY.toFixed(1)} L ${firstPt.x.toFixed(1)} ${baseY.toFixed(1)} Z`
          : '';
      return {
        ...ch,
        d: d.trim(),
        areaD,
        pts,
        lastPt,
      };
    });

    // Anti-collision vertical spacing for right-side endpoint channel tags
    const endLabels = lines
      .filter((l) => l.lastPt !== null)
      .map((l) => ({
        key: l.key,
        tag: l.tag,
        color: SOCIAL_CHANNEL_BRANDS[l.key].textColor,
        x: (l.lastPt as { x: number; y: number }).x + 10,
        y: (l.lastPt as { x: number; y: number }).y,
      }))
      .sort((a, b) => a.y - b.y);

    const minGap = 13;
    for (let i = 1; i < endLabels.length; i++) {
      if (endLabels[i].y - endLabels[i - 1].y < minGap) {
        endLabels[i].y = endLabels[i - 1].y + minGap;
      }
    }
    const maxAllowedY = padT + plotH;
    for (let i = endLabels.length - 1; i >= 0; i--) {
      if (endLabels[i].y > maxAllowedY) {
        endLabels[i].y = maxAllowedY;
        if (i > 0 && endLabels[i].y - endLabels[i - 1].y < minGap) {
          endLabels[i - 1].y = endLabels[i].y - minGap;
        }
      }
    }

    return {
      W,
      H,
      padL,
      padR,
      padT,
      plotW,
      plotH,
      axisY,
      dividerY,
      deltaRowStep,
      deltaStartY,
      baseY,
      yTicks,
      xFor,
      lines,
      endLabels,
    };
  }, [monthlyDeltaData, activeChannels, focusedChannel, compact]);

  const dashboardGeom = useMemo(() => {
    const W = 840;
    const H = 300;
    const padL = 74;
    const padR = 48;
    const padT = 22;
    const padB = 42;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baseY = padT + plotH;

    const allVals: number[] = [];
    for (const pt of dashboardSeries) {
      for (const ch of activeChannels) {
        const v = pt[ch.key];
        if (v !== null && v > 0) allVals.push(v);
      }
    }

    let minY = allVals.length > 0 ? Math.min(...allVals) : 0;
    let maxY = allVals.length > 0 ? Math.max(...allVals) : 100;
    if (!focusedChannel) minY = 0;
    if (minY === maxY) {
      const pad = Math.max(10, Math.abs(minY) * 0.02);
      minY = Math.max(0, minY - pad);
      maxY += pad;
    }
    const span = maxY - minY || 1;
    const paddedMax = maxY + span * 0.1;
    const paddedMin = !focusedChannel ? 0 : Math.max(0, minY - span * 0.14);
    const totalSpan = paddedMax - paddedMin || 1;

    const xFor = (i: number) =>
      dashboardSeries.length <= 1
        ? padL + plotW / 2
        : padL + (i / (dashboardSeries.length - 1)) * plotW;
    const yFor = (val: number) =>
      padT + plotH - ((val - paddedMin) / totalSpan) * plotH;

    const tickCount = 4;
    const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => {
      const val = paddedMin + (i / tickCount) * totalSpan;
      return { val, y: yFor(val), label: fmtAxisTotal(val, totalSpan) };
    });

    const maxXLabels = 12;
    const step =
      dashboardSeries.length <= maxXLabels
        ? 1
        : Math.ceil(dashboardSeries.length / maxXLabels);

    const lines = activeChannels.map((ch) => {
      const pts: Array<{
        idx: number;
        x: number;
        y: number;
        val: number;
        delta: number | null;
        label: string;
      }> = [];
      let d = '';
      let prevVal: number | null = null;
      dashboardSeries.forEach((pt, idx) => {
        const val = pt[ch.key];
        if (val !== null && val > 0) {
          const x = xFor(idx);
          const y = yFor(val);
          const delta = prevVal !== null ? val - prevVal : null;
          d += `${pts.length === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)} `;
          pts.push({ idx, x, y, val, delta, label: pt.label });
          prevVal = val;
        }
      });
      const firstPt = pts[0] || null;
      const lastPt = pts[pts.length - 1] || null;
      const areaD =
        pts.length >= 2 && firstPt && lastPt
          ? `${d.trim()} L ${lastPt.x.toFixed(1)} ${baseY.toFixed(1)} L ${firstPt.x.toFixed(1)} ${baseY.toFixed(1)} Z`
          : '';
      return { ...ch, d: d.trim(), areaD, pts, lastPt };
    });

    // Previous non-null lookup for hover delta per index
    const prevValueMap: Record<SocialChannelKey, Array<number | null>> = {
      ig: [],
      tiktok: [],
      x: [],
      fb: [],
    };
    for (const ch of CHANNEL_SERIES_META) {
      let prev: number | null = null;
      prevValueMap[ch.key] = dashboardSeries.map((pt) => {
        const cur = pt[ch.key];
        const out = prev;
        if (cur !== null && cur > 0) prev = cur;
        return out;
      });
    }

    const endLabels = lines
      .filter((l) => l.lastPt !== null)
      .map((l) => ({
        key: l.key,
        tag: l.tag,
        color: SOCIAL_CHANNEL_BRANDS[l.key].textColor,
        x: (l.lastPt as { x: number; y: number }).x + 10,
        y: (l.lastPt as { x: number; y: number }).y,
      }))
      .sort((a, b) => a.y - b.y);

    const minGap = 13;
    for (let i = 1; i < endLabels.length; i++) {
      if (endLabels[i].y - endLabels[i - 1].y < minGap) {
        endLabels[i].y = endLabels[i - 1].y + minGap;
      }
    }
    for (let i = endLabels.length - 1; i >= 0; i--) {
      if (endLabels[i].y > baseY) {
        endLabels[i].y = baseY;
        if (i > 0 && endLabels[i].y - endLabels[i - 1].y < minGap) {
          endLabels[i - 1].y = endLabels[i].y - minGap;
        }
      }
    }

    return {
      W,
      H,
      padL,
      padR,
      padT,
      plotW,
      plotH,
      baseY,
      yTicks,
      step,
      xFor,
      yFor,
      lines,
      prevValueMap,
      endLabels,
    };
  }, [dashboardSeries, activeChannels, focusedChannel]);

  const hoveredPoint =
    !compact && hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < dashboardSeries.length
      ? dashboardSeries[hoveredIdx]
      : null;

  const focusedSummary = useMemo(
    () => (focusedChannel ? latestSummary.find((c) => c.key === focusedChannel) || null : null),
    [focusedChannel, latestSummary]
  );

  const deltaFontSize = compact
    ? (monthlyDeltaData.length >= 11 ? 9.4 : monthlyDeltaData.length >= 8 ? 10 : 10.8)
    : (monthlyDeltaData.length >= 11 ? 8.4 : monthlyDeltaData.length >= 8 ? 9 : 9.6);

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3.5'}>
      {!compact && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              2. Tren Pertumbuhan Followers per Bulan (4 Kanal)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Arahkan kursor pada grafik untuk melihat jumlah followers dan selisih perubahan tiap kanal.
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
            {granularity && onChangeGranularity && (
              <div
                className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
                role="group"
                aria-label="Granularitas Tren Followers"
              >
                {(
                  [
                    { key: 'daily', label: 'Harian' },
                    { key: 'weekly', label: 'Mingguan' },
                    { key: 'monthly', label: 'Bulanan' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setHoveredIdx(null);
                      onChangeGranularity(opt.key);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      granularity === opt.key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <CopyPngBtn
              svgRef={svgRef}
              title={
                focusedSummary
                  ? `Tren Followers ${focusedSummary.short}`
                  : 'Tren Followers 4 Kanal BRIN'
              }
              subtitle="Akumulasi jumlah followers dan dinamika perubahan per kanal"
              legendLabels={(focusedSummary ? [focusedSummary] : CHANNEL_SERIES_META).map((c) => ({
                label: c.short,
                color: c.color,
              }))}
              filename={
                focusedSummary
                  ? `brin-tren-followers-${focusedSummary.key}.png`
                  : 'brin-tren-followers.png'
              }
            />
          </div>
        </div>
      )}

      {/* Interactive Social Follower Profile Cards (filter channel inside chart, no pop-up) */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 ${compact ? 'grid-cols-4 gap-2.5' : 'gap-3'}`}>
        {latestSummary.map((ch) => {
          const isFocused = focusedChannel === ch.key;
          const isDimmed = focusedChannel !== null && !isFocused;
          const brand = SOCIAL_CHANNEL_BRANDS[ch.key];
          return (
            <button
              key={ch.key}
              type="button"
              onClick={() =>
                setFocusedChannel((prev) => (prev === ch.key ? null : ch.key))
              }
              className={`text-left border rounded-lg ${compact ? 'px-3.5 py-2' : 'px-3.5 py-2.5'} transition-colors ${
                isFocused
                  ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              } ${isDimmed ? 'opacity-55' : 'opacity-100'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <SocialPlatformBadge channel={ch.key} color={ch.color} size="sm" />
                  <span
                    className={`${compact ? 'text-[13.5px]' : 'text-xs'} font-bold truncate`}
                    style={{ color: brand.textColor }}
                  >
                    {ch.short}
                  </span>
                </div>
                {!compact && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium shrink-0 ${
                      brand.isMonochromeBW
                        ? 'bg-white text-[#000000] border border-[#000000]'
                        : 'text-white'
                    }`}
                    style={{
                      background: brand.isMonochromeBW ? '#FFFFFF' : brand.cssFill,
                    }}
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>{isFocused ? 'Disorot' : '+ Ikuti'}</span>
                  </span>
                )}
              </div>

              <div className={`${compact ? 'mt-1.5' : 'mt-2'} flex items-end justify-between gap-2`}>
                <div className="flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className={`${compact ? 'text-[17px]' : 'text-sm'} font-bold text-slate-900 font-mono-tabular`}>
                    {ch.lastVal !== null ? fmtInt(ch.lastVal) : '-'}
                  </span>
                </div>

                {ch.delta !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 ${compact ? 'text-[13px]' : 'text-xs'} font-mono-tabular font-bold ${
                      ch.delta >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {ch.delta >= 0 ? (
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5" />
                    )}
                    {ch.delta >= 0 ? '+' : ''}
                    {fmtInt(ch.delta)}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Crowd Pictogram Scale */}
      {crowdPictogram.length > 0 && (
        <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${compact ? 'px-3.5 py-1.5' : 'px-3.5 py-2'} bg-slate-50/70 border border-slate-200/80 rounded-lg`}>
          <div className={`flex items-center gap-2 ${compact ? 'text-[12.5px]' : 'text-[11px] sm:text-xs'} text-slate-600`}>
            <Users className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Peta Massa Followers Saat Ini (1 ikon ≈ 5% total audiens):</span>
          </div>
          <div className="flex flex-wrap items-center gap-1" aria-label="Piktogram sebaran massa followers per kanal">
            {crowdPictogram.map((p, idx) => (
              <span
                key={`${p.key}-${idx}`}
                onClick={() =>
                  setFocusedChannel((prev) => (prev === p.key ? null : p.key))
                }
                className="cursor-pointer"
              >
                <SvgPersonIcon
                  color={p.color}
                  channel={p.key}
                  opacity={focusedChannel && focusedChannel !== p.key ? 0.25 : 1}
                />
              </span>
            ))}
          </div>
        </div>
      )}

      {!compact ? (
        dashboardSeries.length === 0 ? (
          <div className="h-36 flex items-center justify-center text-sm text-slate-500">
            Belum tersedia data followers pada periode ini.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_250px] gap-4 items-stretch">
            <div
              className="relative min-w-0"
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <svg
                ref={svgRef}
                viewBox={`0 0 ${dashboardGeom.W} ${dashboardGeom.H}`}
                className="w-full h-auto max-h-[340px] select-none overflow-visible"
                role="img"
                aria-label="Grafik tren pertumbuhan followers 4 kanal dengan pop-up selisih"
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (rect.width <= 0 || dashboardSeries.length === 0) return;
                  const svgX = ((e.clientX - rect.left) / rect.width) * dashboardGeom.W;
                  if (dashboardSeries.length === 1) {
                    setHoveredIdx(0);
                    return;
                  }
                  const ratio = (svgX - dashboardGeom.padL) / dashboardGeom.plotW;
                  const clamped = Math.max(0, Math.min(1, ratio));
                  const idx = Math.round(clamped * (dashboardSeries.length - 1));
                  setHoveredIdx(idx);
                }}
              >
                <defs>
                  <linearGradient id="follower-dash-ig" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#F58529" />
                    <stop offset="35%" stopColor="#E1306C" />
                    <stop offset="68%" stopColor="#DD2A7B" />
                    <stop offset="100%" stopColor="#8134AF" />
                  </linearGradient>
                  {CHANNEL_SERIES_META.map((ch) => (
                    <linearGradient
                      key={`dash-grad-${ch.key}`}
                      id={`follower-dash-grad-${ch.key}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0%" stopColor={ch.color} stopOpacity="0.16" />
                      <stop offset="100%" stopColor={ch.color} stopOpacity="0.01" />
                    </linearGradient>
                  ))}
                </defs>

                {/* Horizontal grid lines */}
                {dashboardGeom.yTicks.map((t, i) => (
                  <g key={i}>
                    <line
                      x1={dashboardGeom.padL}
                      x2={dashboardGeom.W - dashboardGeom.padR}
                      y1={t.y}
                      y2={t.y}
                      stroke={i === 0 ? '#94A3B8' : '#E2E8F0'}
                      strokeDasharray={i === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={dashboardGeom.padL - 8}
                      y={t.y + 4}
                      textAnchor="end"
                      fontSize="10.5"
                      fill="#64748B"
                    >
                      {t.label}
                    </text>
                  </g>
                ))}

                {/* Area washes */}
                {dashboardGeom.lines.map((l) =>
                  l.areaD ? (
                    <path
                      key={`d-area-${l.key}`}
                      d={l.areaD}
                      fill={`url(#follower-dash-grad-${l.key})`}
                      opacity={focusedChannel === l.key ? 0.9 : 0.45}
                    />
                  ) : null
                )}

                {/* Hover vertical crosshair */}
                {hoveredIdx !== null && (
                  <line
                    x1={dashboardGeom.xFor(hoveredIdx)}
                    x2={dashboardGeom.xFor(hoveredIdx)}
                    y1={dashboardGeom.padT}
                    y2={dashboardGeom.baseY}
                    stroke="#94A3B8"
                    strokeWidth={1.2}
                    strokeDasharray="4 3"
                  />
                )}

                {/* Channel lines & points */}
                {dashboardGeom.lines.map((l) => {
                  const isIg = l.key === 'ig';
                  const isTikTok = l.key === 'tiktok';
                  const strokePaint = isIg
                    ? 'url(#follower-dash-ig)'
                    : isTikTok
                      ? '#18181B'
                      : l.color;
                  return (
                    <g key={`d-line-${l.key}`}>
                      {l.d && l.pts.length >= 2 && (
                        <>
                          <path
                            d={l.d}
                            fill="none"
                            stroke={strokePaint}
                            strokeWidth={isTikTok ? 3.2 : 2.5}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          {isTikTok && (
                            <path
                              d={l.d}
                              fill="none"
                              stroke="#FFFFFF"
                              strokeWidth={1.3}
                              strokeDasharray="5 4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          )}
                        </>
                      )}
                      {l.pts.map((pt) => {
                        const isHovered = hoveredIdx === pt.idx;
                        const showDot =
                          isHovered || l.pts.length <= 18;
                        if (!showDot) return null;
                        return (
                          <g key={`d-${l.key}-${pt.idx}`}>
                            {isHovered && (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={7.5}
                                fill={isIg ? '#DD2A7B' : l.color}
                                opacity={0.18}
                              />
                            )}
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={isHovered ? 4.6 : 2.8}
                              fill={isTikTok ? '#18181B' : '#FFFFFF'}
                              stroke={isTikTok ? '#18181B' : l.color}
                              strokeWidth={isHovered ? 2.2 : 1.7}
                            />
                            {isTikTok && (
                              <circle cx={pt.x} cy={pt.y} r={1.1} fill="#FFFFFF" />
                            )}
                          </g>
                        );
                      })}
                    </g>
                  );
                })}

                {/* Right-side endpoint tags */}
                {dashboardGeom.endLabels.map((lbl) => (
                  <text
                    key={`d-tag-${lbl.key}`}
                    x={lbl.x}
                    y={lbl.y + 4}
                    fontSize="10.5"
                    fontWeight="700"
                    fill={lbl.color}
                  >
                    {lbl.tag}
                  </text>
                ))}

                {/* X-axis labels */}
                {dashboardSeries.map((pt, idx) => {
                  const isLast = idx === dashboardSeries.length - 1;
                  if (idx % dashboardGeom.step !== 0 && !isLast) return null;
                  return (
                    <text
                      key={`d-lbl-${pt.key}`}
                      x={dashboardGeom.xFor(idx)}
                      y={dashboardGeom.baseY + 20}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight={hoveredIdx === idx ? '700' : '500'}
                      fill={hoveredIdx === idx ? '#0F172A' : '#64748B'}
                    >
                      {pt.label}
                    </text>
                  );
                })}
              </svg>

              {/* Floating Hover Pop-up showing exact followers & selisih (+/-) per channel */}
              {hoveredPoint && hoveredIdx !== null && (() => {
                const xPct = (dashboardGeom.xFor(hoveredIdx) / dashboardGeom.W) * 100;
                const alignRight = xPct > 62;
                return (
                  <div
                    className="no-print pointer-events-none absolute top-3 z-20 w-60 rounded-lg border border-slate-200 bg-white/95 backdrop-blur-xs shadow-lg p-3 space-y-2"
                    style={
                      alignRight
                        ? { right: `calc(${Math.max(2, 100 - xPct)}% + 12px)` }
                        : { left: `calc(${Math.max(2, xPct)}% + 12px)` }
                    }
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                      <span className="text-xs font-bold text-slate-900">
                        {hoveredPoint.label}
                      </span>
                      <span className="text-[10px] font-medium text-slate-400">
                        Selisih vs titik sblm
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {activeChannels.map((ch) => {
                        const val = hoveredPoint[ch.key];
                        const prev = dashboardGeom.prevValueMap[ch.key][hoveredIdx];
                        const delta =
                          val !== null && val > 0 && prev !== null && prev > 0
                            ? val - prev
                            : null;
                        const brand = SOCIAL_CHANNEL_BRANDS[ch.key];
                        return (
                          <div
                            key={`tip-${ch.key}`}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ background: brand.cssFill, border: brand.isMonochromeBW ? '1px solid #18181B' : undefined }}
                              />
                              <span className="font-medium text-slate-700 truncate">
                                {ch.tag}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 font-mono-tabular shrink-0">
                              <span className="font-bold text-slate-900">
                                {val !== null ? fmtInt(val) : '—'}
                              </span>
                              <span
                                className={`text-[11px] font-semibold min-w-[46px] text-right ${
                                  delta === null
                                    ? 'text-slate-300'
                                    : delta > 0
                                      ? 'text-emerald-700'
                                      : delta < 0
                                        ? 'text-red-700'
                                        : 'text-slate-500'
                                }`}
                              >
                                {delta === null
                                  ? '—'
                                  : `${delta > 0 ? '+' : ''}${fmtInt(delta)}`}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Right-side panel: Persentase Perubahan Followers per Kanal */}
            <aside className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Perubahan Periode
                    </div>
                    <div className="text-xs font-medium text-slate-700 mt-0.5">
                      {focusedSummary ? focusedSummary.short : 'Persentase 4 Kanal'}
                    </div>
                  </div>
                  {focusedSummary && (
                    <button
                      type="button"
                      onClick={() => setFocusedChannel(null)}
                      className="no-print text-[11px] font-medium text-blue-700 hover:text-blue-900 underline underline-offset-2 shrink-0"
                    >
                      Semua
                    </button>
                  )}
                </div>

                {focusedSummary ? (() => {
                  const brand = SOCIAL_CHANNEL_BRANDS[focusedSummary.key];
                  const isUp = (focusedSummary.delta ?? 0) > 0;
                  const isDown = (focusedSummary.delta ?? 0) < 0;
                  return (
                    <div className="space-y-3 py-1">
                      <div className="flex items-center gap-2">
                        <SocialPlatformBadge
                          channel={focusedSummary.key}
                          color={focusedSummary.color}
                          size="sm"
                        />
                        <span
                          className="text-sm font-bold"
                          style={{ color: brand.textColor }}
                        >
                          {focusedSummary.short}
                        </span>
                      </div>

                      <div className="rounded-lg bg-white border border-slate-200 p-3.5 space-y-1.5">
                        <div className="text-[11px] font-medium text-slate-500">
                          Persentase {isDown ? 'Pengurangan' : 'Penambahan'}
                        </div>
                        <div
                          className={`inline-flex items-center gap-1 font-display text-3xl font-bold font-mono-tabular leading-none ${
                            isUp
                              ? 'text-emerald-700'
                              : isDown
                                ? 'text-red-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {isUp ? (
                            <ArrowUpRight className="w-6 h-6 shrink-0" />
                          ) : isDown ? (
                            <ArrowDownRight className="w-6 h-6 shrink-0" />
                          ) : null}
                          <span>
                            {focusedSummary.pctChange !== null
                              ? `${focusedSummary.pctChange > 0 ? '+' : ''}${fmtDec(focusedSummary.pctChange, 2)}%`
                              : '—'}
                          </span>
                        </div>

                        {focusedSummary.delta !== null && (
                          <div
                            className={`text-xs font-mono-tabular font-semibold pt-1 ${
                              isUp
                                ? 'text-emerald-700'
                                : isDown
                                  ? 'text-red-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {focusedSummary.delta > 0 ? '+' : ''}
                            {fmtInt(focusedSummary.delta)} followers
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5 text-xs px-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Awal periode</span>
                          <span className="font-mono-tabular font-semibold text-slate-800">
                            {focusedSummary.firstVal !== null
                              ? fmtInt(focusedSummary.firstVal)
                              : '—'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Akhir periode</span>
                          <span className="font-mono-tabular font-semibold text-slate-900">
                            {focusedSummary.lastVal !== null
                              ? fmtInt(focusedSummary.lastVal)
                              : '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })() : (
                  <div className="space-y-2">
                    {latestSummary.map((ch) => {
                      const brand = SOCIAL_CHANNEL_BRANDS[ch.key];
                      const isUp = (ch.delta ?? 0) > 0;
                      const isDown = (ch.delta ?? 0) < 0;
                      return (
                        <button
                          key={`side-${ch.key}`}
                          type="button"
                          onClick={() => setFocusedChannel(ch.key)}
                          className="w-full text-left rounded-lg bg-white border border-slate-200 px-3 py-2 hover:border-slate-300 transition-colors"
                          title={`Klik untuk fokus ke ${ch.short}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  background: brand.cssFill,
                                  border: brand.isMonochromeBW
                                    ? '1px solid #18181B'
                                    : undefined,
                                }}
                              />
                              <span className="text-xs font-semibold text-slate-800 truncate">
                                {ch.short}
                              </span>
                            </div>
                            <span
                              className={`inline-flex items-center gap-0.5 text-xs font-bold font-mono-tabular shrink-0 ${
                                isUp
                                  ? 'text-emerald-700'
                                  : isDown
                                    ? 'text-red-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {isUp ? (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              ) : isDown ? (
                                <ArrowDownRight className="w-3.5 h-3.5" />
                              ) : null}
                              {ch.pctChange !== null
                                ? `${ch.pctChange > 0 ? '+' : ''}${fmtDec(ch.pctChange, 2)}%`
                                : '—'}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-mono-tabular text-slate-500">
                            <span>
                              {ch.firstVal !== null ? fmtInt(ch.firstVal) : '—'} →{' '}
                              {ch.lastVal !== null ? fmtInt(ch.lastVal) : '—'}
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
                              {ch.delta !== null
                                ? `${ch.delta > 0 ? '+' : ''}${fmtInt(ch.delta)}`
                                : '—'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200/80 text-[11px] text-slate-500 leading-snug">
                {focusedSummary
                  ? 'Klik kanal lain di atas atau tombol Semua untuk membandingkan.'
                  : 'Klik salah satu kanal untuk menampilkan rincian persentase.'}
              </div>
            </aside>
          </div>
        )
      ) : monthlyDeltaData.length === 0 ? (
        <div className="h-36 flex items-center justify-center text-sm text-slate-500">
          Belum tersedia data followers bulanan pada periode ini.
        </div>
      ) : (
        <svg
          ref={svgRef}
          viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`}
          className={`w-full h-auto ${compact ? 'max-h-[305px]' : 'max-h-[360px]'} select-none overflow-hidden`}
          role="img"
          aria-label="Grafik garis akumulasi jumlah followers per bulan beserta angka selisih bulanan tiap kanal"
        >
          <defs>
            <linearGradient id="follower-line-ig" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F58529" />
              <stop offset="35%" stopColor="#E1306C" />
              <stop offset="68%" stopColor="#DD2A7B" />
              <stop offset="100%" stopColor="#8134AF" />
            </linearGradient>
            {CHANNEL_SERIES_META.map((ch) => (
              <linearGradient
                key={`total-grad-${ch.key}`}
                id={`follower-total-grad-${ch.key}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={ch.color} stopOpacity="0.14" />
                <stop offset="100%" stopColor={ch.color} stopOpacity="0.01" />
              </linearGradient>
            ))}
          </defs>

          {/* Horizontal grid lines */}
          {chartGeom.yTicks.map((t, i) => (
            <g key={i}>
              <line
                x1={chartGeom.padL}
                x2={chartGeom.W - chartGeom.padR}
                y1={t.y}
                y2={t.y}
                stroke={i === 0 ? '#94A3B8' : '#E2E8F0'}
                strokeDasharray={i === 0 ? undefined : '3 3'}
              />
              <text
                x={chartGeom.padL - 8}
                y={t.y + 4}
                textAnchor="end"
                fontSize={compact ? '11' : '10'}
                fontWeight={compact ? '600' : '400'}
                fill="#64748B"
              >
                {t.label}
              </text>
            </g>
          ))}

          {/* Faint vertical alignment guides from each month down into the delta rows */}
          {monthlyDeltaData.map((row, mIdx) => {
            const x = chartGeom.xFor(mIdx);
            return (
              <line
                key={`guide-${row.monthKey}`}
                x1={x}
                x2={x}
                y1={chartGeom.padT}
                y2={chartGeom.H - 4}
                stroke="#F1F5F9"
                strokeWidth={1}
              />
            );
          })}

          {/* Soft area washes */}
          {chartGeom.lines.map((l) =>
            l.areaD ? (
              <path
                key={`area-${l.key}`}
                d={l.areaD}
                fill={`url(#follower-total-grad-${l.key})`}
                opacity={focusedChannel === l.key ? 0.9 : 0.45}
              />
            ) : null
          )}

          {/* Accumulated follower lines + monthly dots */}
          {chartGeom.lines.map((l) => {
            const isIg = l.key === 'ig';
            const isTikTok = l.key === 'tiktok';
            const strokePaint = isIg
              ? 'url(#follower-line-ig)'
              : isTikTok
                ? '#18181B'
                : l.color;
            return (
              <g key={`line-${l.key}`}>
                {l.d && l.pts.length >= 2 && (
                  <>
                    <path
                      d={l.d}
                      fill="none"
                      stroke={strokePaint}
                      strokeWidth={isTikTok ? 3.2 : 2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {isTikTok && (
                      <path
                        d={l.d}
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth={1.3}
                        strokeDasharray="5 4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                  </>
                )}
                {l.pts.map((pt) => (
                  <g key={`${l.key}-${pt.idx}`}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={l.pts.length === 1 ? 4.8 : 3}
                      fill={isTikTok ? '#18181B' : '#FFFFFF'}
                      stroke={isTikTok ? '#18181B' : l.color}
                      strokeWidth={1.9}
                    />
                    {isTikTok && (
                      <circle cx={pt.x} cy={pt.y} r={1.1} fill="#FFFFFF" />
                    )}
                    {(l.pts.length === 1 || (focusedChannel !== null && monthlyDeltaData.length <= 6)) && (
                      <text
                        x={pt.x}
                        y={pt.y - 8}
                        textAnchor="middle"
                        fontSize="9"
                        fontWeight="700"
                        fill={SOCIAL_CHANNEL_BRANDS[l.key].textColor}
                      >
                        {fmtAxisTotal(pt.val, 100_000)}
                      </text>
                    )}
                  </g>
                ))}
              </g>
            );
          })}

          {/* Right-side non-overlapping channel tags */}
          {chartGeom.endLabels.map((lbl) => (
            <text
              key={`tag-${lbl.key}`}
              x={lbl.x}
              y={lbl.y + 4}
              fontSize={compact ? '11.5' : '10'}
              fontWeight="700"
              fill={lbl.color}
            >
              {lbl.tag}
            </text>
          ))}

          {/* X-axis month labels */}
          {monthlyDeltaData.map((row, mIdx) => (
            <text
              key={`lbl-${row.monthKey}`}
              x={chartGeom.xFor(mIdx)}
              y={chartGeom.axisY}
              textAnchor="middle"
              fontSize={compact ? '11.5' : '10'}
              fontWeight="700"
              fill="#334155"
            >
              {row.label}
            </text>
          ))}

          {/* Subtle divider separating Month X-axis and Selisih (+/-) rows */}
          <text
            x={chartGeom.padL - 8}
            y={chartGeom.axisY}
            textAnchor="end"
            fontSize={compact ? '9.8' : '8.5'}
            fontWeight="600"
            fill="#94A3B8"
          >
            Selisih/Bln
          </text>
          <line
            x1={10}
            x2={chartGeom.W - chartGeom.padR + 34}
            y1={chartGeom.dividerY}
            y2={chartGeom.dividerY}
            stroke="#CBD5E1"
            strokeWidth={0.9}
          />

          {/* Aligned monthly net addition/reduction rows right below the month X-axis */}
          {activeChannels.map((ch, rIdx) => {
            const rowY = chartGeom.deltaStartY + rIdx * chartGeom.deltaRowStep;
            const brand = SOCIAL_CHANNEL_BRANDS[ch.key];
            return (
              <g key={`delta-row-${ch.key}`}>
                <rect
                  x={chartGeom.padL - 38}
                  y={rowY - 7.5}
                  width={8}
                  height={8}
                  rx={1.5}
                  fill={ch.key === 'ig' ? '#E1306C' : ch.color}
                />
                <text
                  x={chartGeom.padL - 8}
                  y={rowY}
                  textAnchor="end"
                  fontSize={compact ? '10.5' : '9'}
                  fontWeight="700"
                  fill={brand.textColor}
                >
                  {ch.tag}
                </text>

                {monthlyDeltaData.map((row, mIdx) => {
                  const v = row.deltas[ch.key];
                  const fill =
                    v === null
                      ? '#CBD5E1'
                      : v > 0
                        ? '#047857'
                        : v < 0
                          ? '#B91C1C'
                          : '#64748B';
                  const text =
                    v === null ? '—' : `${v > 0 ? '+' : ''}${fmtInt(v)}`;
                  return (
                    <text
                      key={`${ch.key}-${row.monthKey}`}
                      x={chartGeom.xFor(mIdx)}
                      y={rowY}
                      textAnchor="middle"
                      fontSize={deltaFontSize}
                      fontWeight={v === null ? '400' : '700'}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      fill={fill}
                    >
                      {text}
                    </text>
                  );
                })}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3 & 4. Produksi Konten berdasarkan Kategori (C) dan Kemasan/Heuristik (D)
//        — Social Content Donut Pie Chart Persentase
// ---------------------------------------------------------------------------

const PIE_PALETTE = [
  '#0F172A',
  '#064CFA',
  '#B91C1C',
  '#0D9488',
  '#D97706',
  '#7C3AED',
  '#475569',
  '#059669',
];

interface PieSliceDatum {
  name: string;
  value: number;
  pct: number;
  secondaryText?: string;
  color: string;
}

const PercentagePieBlock: React.FC<{
  data: PieSliceDatum[];
  title: string;
  subtitle?: string;
  totalLabel: string;
  valueFormatter: (v: number) => string;
  unitLabel: string;
  pngFilename: string;
  ariaLabel: string;
  centerEmblem?: 'content' | 'response';
}> = ({
  data,
  title,
  subtitle,
  totalLabel,
  valueFormatter,
  unitLabel,
  pngFilename,
  ariaLabel,
  centerEmblem = 'content',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const totalValue = useMemo(
    () => data.reduce((acc, d) => acc + Math.max(0, d.value), 0),
    [data]
  );

  const slices = useMemo(() => {
    if (totalValue <= 0) return [];
    let currentAngle = -Math.PI / 2;
    const cx = 120;
    const cy = 120;
    const rOuter = 92;
    const rInner = 49;

    return data
      .filter((d) => d.value > 0)
      .map((d, idx) => {
        const angle = (d.value / totalValue) * Math.PI * 2;
        const startAngle = currentAngle;
        const endAngle = currentAngle + angle;
        currentAngle = endAngle;

        const midAngle = startAngle + angle / 2;
        const labelR = (rOuter + rInner) / 2;
        const lx = cx + labelR * Math.cos(midAngle);
        const ly = cy + labelR * Math.sin(midAngle);

        return {
          ...d,
          origIdx: idx,
          path: buildDonutArcPath(cx, cy, rOuter, rInner, startAngle, endAngle),
          lx,
          ly,
          midAngle,
        };
      });
  }, [data, totalValue]);

  const spotlight = data[0];

  const shortCenterName = spotlight
    ? spotlight.name.length > 15
      ? `${spotlight.name.slice(0, 14)}…`
      : spotlight.name
    : '';

  return (
    <div className="space-y-4 min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-base font-semibold text-slate-900 truncate" title={title}>
            {title}
          </h4>
          {subtitle && (
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          )}
        </div>
        <CopyPngBtn
          svgRef={svgRef}
          title={title}
          subtitle={subtitle ? `${totalLabel} · ${subtitle}` : totalLabel}
          legendLabels={data.map((d) => ({
            label: `${d.name} (${fmtDec(d.pct, 1)}%)`,
            color: d.color,
          }))}
          filename={pngFilename}
        />
      </div>

      {totalValue <= 0 ? (
        <p className="text-sm text-slate-500 py-8 text-center">
          Tidak ada data pada periode terpilih.
        </p>
      ) : (
        <div className="flex flex-col items-center gap-4 min-w-0">
          <div className="shrink-0 flex justify-center w-full">
            <svg
              ref={svgRef}
              viewBox="0 0 240 240"
              className="w-48 h-48 select-none"
              role="img"
              aria-label={ariaLabel}
            >
              {/* Subtle outer orbital studio guide */}
              <circle
                cx={120}
                cy={120}
                r={101}
                fill="none"
                stroke="#E2E8F0"
                strokeWidth={1}
                strokeDasharray="2 4"
              />

              {slices.map((s) => {
                return (
                  <g key={s.name}>
                    <path
                      d={s.path}
                      fill={s.color}
                      stroke="#FFFFFF"
                      strokeWidth={2.5}
                    />
                    {s.pct >= 7 && (
                      <text
                        x={s.lx}
                        y={s.ly + 4}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill="#FFFFFF"
                      >
                        {fmtDec(s.pct, 1)}%
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Center Interactive Spotlight Hub */}
              {spotlight && (
                <g transform="translate(120, 120)">
                  <SvgCenterSocialEmblem
                    kind={centerEmblem}
                    color={spotlight.color}
                  />
                  <text
                    x={0}
                    y={4}
                    textAnchor="middle"
                    fontSize="15"
                    fontWeight="700"
                    fill="#0F172A"
                  >
                    {fmtDec(spotlight.pct, 1)}%
                  </text>
                  <text
                    x={0}
                    y={19}
                    textAnchor="middle"
                    fontSize="8.8"
                    fill="#64748B"
                  >
                    {shortCenterName}
                  </text>
                </g>
              )}
            </svg>
          </div>

          <div className="w-full min-w-0 divide-y divide-slate-100 border-t border-slate-100 pt-2">
            {data.map((d) => {
              return (
                <div
                  key={d.name}
                  className="py-2 first:pt-1 last:pb-0 flex items-center justify-between gap-2 text-xs min-w-0 rounded px-1 -mx-1"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className="w-5 h-5 rounded inline-flex items-center justify-center shrink-0 text-white"
                      style={{ backgroundColor: d.color }}
                      aria-hidden="true"
                    >
                      {inferContentIcon(d.name, 'w-3 h-3')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-800 truncate" title={d.name}>
                        {d.name}
                      </div>
                      <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden mt-1">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(2, d.pct)}%`,
                            backgroundColor: d.color,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 font-mono-tabular">
                    <span className="text-slate-500">
                      {valueFormatter(d.value)} {unitLabel}
                    </span>
                    <span className="font-semibold text-slate-900 w-12 text-right">
                      {fmtDec(d.pct, 1)}%
                    </span>
                  </div>
                </div>
              );
            })}
            <div className="pt-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>Total</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {totalLabel} (100%)
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const BreakdownPieCard: React.FC<{
  title: string;
  subtitle?: string;
  items: CategoryBreakdownItem[];
  paletteOffset?: number;
  pngFilename?: string;
}> = ({
  title,
  subtitle,
  items,
  paletteOffset = 0,
  pngFilename = 'brin-distribusi-pie.png',
}) => {
  const totalCount = items.reduce((a, b) => a + b.count, 0);
  const data: PieSliceDatum[] = items.map((item, idx) => ({
    name: item.name,
    value: item.count,
    pct: item.sharePct,
    color: PIE_PALETTE[(idx + paletteOffset) % PIE_PALETTE.length],
  }));

  return (
    <PercentagePieBlock
      data={data}
      title={title}
      subtitle={subtitle}
      totalLabel={`${fmtInt(totalCount)} konten`}
      valueFormatter={fmtInt}
      unitLabel="konten"
      pngFilename={pngFilename}
      ariaLabel={title}
      centerEmblem="content"
    />
  );
};

// ---------------------------------------------------------------------------
// 5. Analisis Respon Audiens (Total Respon AZ vs Kategori C & Kemasan D)
//    — Social Interaction Donut + Virality Feed Table
// ---------------------------------------------------------------------------

export const AudienceResponsePanel: React.FC<{
  byCategory: CategoryBreakdownItem[];
  byHeuristic: CategoryBreakdownItem[];
  topPosts: RawContentRow[];
}> = ({ byCategory, byHeuristic, topPosts }) => {
  const [metricMode, setMetricMode] = useState<'total' | 'avg'>('total');

  const toPieData = (
    arr: CategoryBreakdownItem[],
    offset: number
  ): { data: PieSliceDatum[]; totalLabel: string } => {
    const sorted = [...arr].sort((a, b) =>
      metricMode === 'avg' ? b.avgRespon - a.avgRespon : b.totalRespon - a.totalRespon
    );
    const sumMetric = sorted.reduce(
      (acc, i) => acc + (metricMode === 'avg' ? i.avgRespon : i.totalRespon),
      0
    );
    const data: PieSliceDatum[] = sorted.map((item, idx) => {
      const value = metricMode === 'avg' ? item.avgRespon : item.totalRespon;
      const pct =
        metricMode === 'total'
          ? item.responSharePct
          : sumMetric > 0
            ? (item.avgRespon / sumMetric) * 100
            : 0;
      return {
        name: `${item.name} (${item.count})`,
        value,
        pct,
        color: PIE_PALETTE[(idx + offset) % PIE_PALETTE.length],
      };
    });
    const totalLabel =
      metricMode === 'total'
        ? `${fmtInt(sumMetric)} respon`
        : `${fmtInt(sumMetric)} bobot rata-rata`;
    return { data, totalLabel };
  };

  const catPie = useMemo(() => toPieData(byCategory, 1), [byCategory, metricMode]);
  const heurPie = useMemo(() => toPieData(byHeuristic, 2), [byHeuristic, metricMode]);
  const maxTopPostRespon = Math.max(1, topPosts[0]?.totalRespon || 1);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            5. Analisis Respon Audiens
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>Gabungan sinyal interaksi audiens:</span>
            <span className="inline-flex items-center gap-1 text-rose-600 font-medium">
              <Heart className="w-3 h-3" /> Suka
            </span>
            <span className="inline-flex items-center gap-1 text-blue-600 font-medium">
              <MessageCircle className="w-3 h-3" /> Komentar
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <Share2 className="w-3 h-3" /> Bagikan
            </span>
            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
              <Bookmark className="w-3 h-3" /> Simpan
            </span>
          </div>
        </div>

        <div
          className="no-print flex items-center gap-1 p-0.5 bg-slate-100 rounded-md self-start sm:self-auto"
          role="group"
          aria-label="Mode metrik respon audiens"
        >
          <button
            type="button"
            onClick={() => setMetricMode('total')}
            className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
              metricMode === 'total'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Proporsi Total Respon (%)
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('avg')}
            className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
              metricMode === 'avg'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rata-rata Respon / Konten
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 print:grid-cols-1 gap-6 xl:gap-8 print:gap-4 xl:divide-x print:divide-x-0 print:divide-y xl:divide-slate-100 print-avoid-break">
        <PercentagePieBlock
          data={catPie.data}
          title="Respon Audiens per Kategori"
          totalLabel={catPie.totalLabel}
          valueFormatter={fmtInt}
          unitLabel={metricMode === 'avg' ? '/konten' : 'respon'}
          pngFilename="brin-respon-kategori-pie.png"
          ariaLabel="Pie chart persentase respon audiens per kategori"
          centerEmblem="response"
        />

        <div className="pt-6 border-t border-slate-100 xl:pt-0 xl:border-t-0 xl:pl-8 print:pt-4 print:pl-0 min-w-0">
          <PercentagePieBlock
            data={heurPie.data}
            title="Respon Audiens per Kemasan"
            totalLabel={heurPie.totalLabel}
            valueFormatter={fmtInt}
            unitLabel={metricMode === 'avg' ? '/konten' : 'respon'}
            pngFilename="brin-respon-kemasan-pie.png"
            ariaLabel="Pie chart persentase respon audiens per kemasan"
            centerEmblem="response"
          />
        </div>
      </div>

      {/* Top 5 Konten Respon Tertinggi with Social Viral Meter */}
      {topPosts.length > 0 && (
        <div className="pt-4 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-2.5">
            <Hand className="w-3.5 h-3.5 text-[#064CFA]" />
            <span>5 Konten dengan Gelombang Respon Audiens Tertinggi</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 pr-3 font-medium w-8">#</th>
                  <th className="py-2 pr-3 font-medium">Tanggal</th>
                  <th className="py-2 pr-3 font-medium">Judul / Topik</th>
                  <th className="py-2 pr-3 font-medium">Kategori</th>
                  <th className="py-2 pr-3 font-medium">Kemasan</th>
                  <th className="py-2 text-right font-medium min-w-[140px] print:min-w-0">Total Respon</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topPosts.slice(0, 5).map((p, idx) => {
                  const pctOfTop = Math.max(
                    6,
                    Math.round((p.totalRespon / maxTopPostRespon) * 100)
                  );
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2 pr-3 font-mono-tabular font-semibold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2 pr-3 font-mono-tabular text-slate-500 whitespace-nowrap print:whitespace-normal">
                        {p.dateRaw}
                      </td>
                      <td className="py-2 pr-3 text-slate-900 font-medium max-w-md print:max-w-none">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-slate-400 shrink-0">
                            {inferContentIcon(p.heuristic || p.category, 'w-3.5 h-3.5')}
                          </span>
                          <span className="truncate print:whitespace-normal">{p.topic}</span>
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-slate-600 whitespace-nowrap print:whitespace-normal">
                        {p.category}
                      </td>
                      <td className="py-2 pr-3 text-slate-600 whitespace-nowrap print:whitespace-normal">
                        {p.heuristic}
                      </td>
                      <td className="py-2 text-right font-mono-tabular whitespace-nowrap">
                        <div className="inline-flex flex-col items-end gap-1 w-28 print:w-20">
                          <span className="font-semibold text-slate-900 inline-flex items-center gap-1">
                            <Hand className="w-3 h-3 text-[#064CFA]" />
                            {fmtInt(p.totalRespon)}
                          </span>
                          <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#064CFA] rounded-full"
                              style={{ width: `${pctOfTop}%` }}
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3 & 4 (Gabungan 5). Perbandingan Alur: Produksi (%) vs Rata-rata Respon / Konten
// ---------------------------------------------------------------------------

interface FlowBlockRect {
  name: string;
  y0: number;
  y1: number;
  mid: number;
  height: number;
  labelY: number;
  rank: number;
  item: CategoryBreakdownItem;
  color: string;
}

const resolveFlowLabelYs = (
  items: Array<{ desiredY: number }>,
  minY: number,
  maxY: number,
  minGap: number
): number[] => {
  if (items.length === 0) return [];
  const ys = items.map((d) => d.desiredY);
  // Forward pass: push down overlaps
  for (let i = 1; i < ys.length; i++) {
    if (ys[i] - ys[i - 1] < minGap) {
      ys[i] = ys[i - 1] + minGap;
    }
  }
  // If overflowed bottom, shift up
  if (ys[ys.length - 1] > maxY) {
    ys[ys.length - 1] = maxY;
    for (let i = ys.length - 2; i >= 0; i--) {
      if (ys[i + 1] - ys[i] < minGap) {
        ys[i] = ys[i + 1] - minGap;
      }
    }
  }
  // Clamp top
  if (ys[0] < minY) {
    ys[0] = minY;
    for (let i = 1; i < ys.length; i++) {
      if (ys[i] - ys[i - 1] < minGap) {
        ys[i] = Math.min(maxY, ys[i - 1] + minGap);
      }
    }
  }
  return ys;
};

const computeFlowColumn = (
  sortedItems: CategoryBreakdownItem[],
  valueGetter: (item: CategoryBreakdownItem) => number,
  colorMap: Map<string, string>,
  topY: number,
  totalHeight: number,
  gap: number
): FlowBlockRect[] => {
  const n = sortedItems.length;
  if (n === 0) return [];
  const effectiveGap = n > 1 ? Math.min(gap, (totalHeight * 0.28) / (n - 1)) : 0;
  const availH = Math.max(20, totalHeight - effectiveGap * (n - 1));
  const rawVals = sortedItems.map((i) => Math.max(0, valueGetter(i)));
  const totalVal = rawVals.reduce((a, b) => a + b, 0);

  // Assign proportional heights with a small floor so every category stays visible & hoverable
  const minBlockH = Math.min(14, availH / (n * 1.4));
  let heights: number[];
  if (totalVal <= 0) {
    heights = sortedItems.map(() => availH / n);
  } else {
    const rawH = rawVals.map((v) => (v / totalVal) * availH);
    const smallFlags = rawH.map((h) => h < minBlockH);
    const fixedSum = smallFlags.reduce((acc, f) => acc + (f ? minBlockH : 0), 0);
    const largeSum = rawH.reduce((acc, h, idx) => acc + (smallFlags[idx] ? 0 : h), 0);
    const remainH = Math.max(0, availH - fixedSum);
    heights = rawH.map((h, idx) =>
      smallFlags[idx]
        ? minBlockH
        : largeSum > 0
          ? (h / largeSum) * remainH
          : availH / n
    );
  }

  const blocks: FlowBlockRect[] = [];
  let cursorY = topY;
  for (let i = 0; i < n; i++) {
    const item = sortedItems[i];
    const h = heights[i];
    const y0 = cursorY;
    const y1 = cursorY + h;
    blocks.push({
      name: item.name,
      y0,
      y1,
      mid: (y0 + y1) / 2,
      height: h,
      labelY: (y0 + y1) / 2,
      rank: i + 1,
      item,
      color: colorMap.get(item.name) || PIE_PALETTE[i % PIE_PALETTE.length],
    });
    cursorY = y1 + effectiveGap;
  }

  const minLabelGap = Math.min(24, Math.max(17, totalHeight / Math.max(1, n)));
  const labelYs = resolveFlowLabelYs(
    blocks.map((b) => ({ desiredY: b.mid })),
    topY + 6,
    topY + totalHeight - 6,
    minLabelGap
  );
  for (let i = 0; i < blocks.length; i++) {
    blocks[i].labelY = labelYs[i];
  }
  return blocks;
};

const truncateLabel = (s: string, maxLen: number): string =>
  s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;

interface PillarFlowSlice {
  name: string;
  pillarKey: string;
  pillarName: string;
  pillarColor: string;
  color: string;
  count: number;
  sharePct: number;
  avgRespon: number;
  respPct: number;
  y0: number;
  y1: number;
  height: number;
  mid: number;
  labelY: number;
  rank: number;
}

interface PillarFlowGroupRect {
  pillarKey: string;
  pillarName: string;
  color: string;
  count: number;
  sharePct: number;
  avgRespon: number;
  respPct: number;
  y0: number;
  y1: number;
  mid: number;
  labelY: number;
}

const resolveFlowLabels = <T extends { mid: number }>(
  items: T[],
  topY: number,
  bottomY: number,
  minSpacing: number
): Array<T & { labelY: number }> => {
  const result = items.map((it) => ({ ...it, labelY: it.mid }));
  for (let i = 1; i < result.length; i++) {
    if (result[i].labelY - result[i - 1].labelY < minSpacing) {
      result[i].labelY = result[i - 1].labelY + minSpacing;
    }
  }
  const last = result[result.length - 1];
  if (last && last.labelY > bottomY) {
    last.labelY = bottomY;
    for (let i = result.length - 2; i >= 0; i--) {
      if (result[i + 1].labelY - result[i].labelY < minSpacing) {
        result[i].labelY = result[i + 1].labelY - minSpacing;
      }
    }
  }
  if (result[0] && result[0].labelY < topY) {
    result[0].labelY = topY;
    for (let i = 1; i < result.length; i++) {
      if (result[i].labelY - result[i - 1].labelY < minSpacing) {
        result[i].labelY = result[i - 1].labelY + minSpacing;
      }
    }
  }
  return result;
};

export const PillarContentComparisonChart: React.FC<{
  title: string;
  categoryItems: CategoryBreakdownItem[];
  pngFilename?: string;
  compact?: boolean;
}> = ({
  title,
  categoryItems,
  pngFilename = 'brin-produksi-vs-respon-pilar.png',
  compact = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activeTarget, setActiveTarget] = useState<
    { type: 'pillar'; key: string } | { type: 'cat'; name: string } | null
  >(null);

  const prepared = useMemo(() => {
    const grouped = computePillarBreakdownStats(categoryItems);
    const allCats = grouped.pillars.flatMap((p) =>
      p.categories.map((c) => ({ ...c, pillarKey: p.key, pillarName: p.name, pillarColor: p.color }))
    );
    const sumCatAvgRespon = allCats.reduce((acc, c) => acc + Math.max(0, c.avgRespon), 0);

    const topY = 26;
    const totalH = 344;
    const innerGap = 1.8;
    const pillarGap = 9;

    const globalRespOrder = [...allCats].sort(
      (a, b) => b.avgRespon - a.avgRespon || b.count - a.count
    );
    const respRankMap = new Map<string, number>();
    globalRespOrder.forEach((c, i) => respRankMap.set(c.name, i + 1));

    const buildGroupedColumn = (
      side: 'left' | 'right'
    ): { slices: PillarFlowSlice[]; groups: PillarFlowGroupRect[] } => {
      const sortedPillars = [...grouped.pillars].sort((a, b) =>
        side === 'left'
          ? b.count - a.count || b.avgRespon - a.avgRespon
          : b.avgRespon - a.avgRespon || b.count - a.count
      );

      const orderedSlices: Array<{
        pillar: (typeof grouped.pillars)[number];
        cat: (typeof grouped.pillars)[number]['categories'][number];
        val: number;
      }> = [];

      let totalInnerGaps = 0;
      for (const p of sortedPillars) {
        const sortedMembers = [...p.categories].sort((a, b) =>
          side === 'left'
            ? b.count - a.count || b.avgRespon - a.avgRespon
            : b.avgRespon - a.avgRespon || b.count - a.count
        );
        totalInnerGaps += Math.max(0, sortedMembers.length - 1) * innerGap;
        for (const cat of sortedMembers) {
          orderedSlices.push({
            pillar: p,
            cat,
            val: side === 'left' ? Math.max(0, cat.count) : Math.max(0, cat.avgRespon),
          });
        }
      }

      const totalPillarGaps = Math.max(0, sortedPillars.length - 1) * pillarGap;
      const availH = Math.max(96, totalH - totalInnerGaps - totalPillarGaps);
      const valSum = orderedSlices.reduce((acc, s) => acc + s.val, 0) || 1;
      const minH = 16;

      const rawHeights = orderedSlices.map((s) => (s.val / valSum) * availH);
      const heights = rawHeights.map((h) => Math.max(minH, h));
      const hSum = heights.reduce((acc, h) => acc + h, 0) || 1;
      const scale = availH / hSum;
      const finalHeights = heights.map((h) => h * scale);

      const slices: PillarFlowSlice[] = [];
      const groups: PillarFlowGroupRect[] = [];
      let y = topY;
      let idx = 0;

      for (let pIdx = 0; pIdx < sortedPillars.length; pIdx++) {
        const p = sortedPillars[pIdx];
        const pStartY = y;
        let pRespPct = 0;

        for (let mIdx = 0; mIdx < p.categories.length; mIdx++) {
          const entry = orderedSlices[idx];
          const h = finalHeights[idx];
          const y0 = y;
          const y1 = y0 + h;
          const respPct =
            sumCatAvgRespon > 0
              ? (Math.max(0, entry.cat.avgRespon) / sumCatAvgRespon) * 100
              : 0;
          pRespPct += respPct;

          slices.push({
            name: entry.cat.name,
            pillarKey: p.key,
            pillarName: p.name,
            pillarColor: p.color,
            color: entry.cat.subColor,
            count: entry.cat.count,
            sharePct: entry.cat.sharePct,
            avgRespon: entry.cat.avgRespon,
            respPct,
            y0,
            y1,
            height: h,
            mid: (y0 + y1) / 2,
            labelY: (y0 + y1) / 2,
            rank: side === 'right' ? (respRankMap.get(entry.cat.name) ?? idx + 1) : idx + 1,
          });

          y = y1 + (mIdx < p.categories.length - 1 ? innerGap : 0);
          idx++;
        }

        groups.push({
          pillarKey: p.key,
          pillarName: p.name,
          color: p.color,
          count: p.count,
          sharePct: p.sharePct,
          avgRespon: p.avgRespon,
          respPct: pRespPct,
          y0: pStartY,
          y1: y,
          mid: (pStartY + y) / 2,
          labelY: (pStartY + y) / 2,
        });

        y += pIdx < sortedPillars.length - 1 ? pillarGap : 0;
      }

      const adjustedSlices = resolveFlowLabels(slices, topY + 6, topY + totalH - 6, 15.5);
      const adjustedGroups = resolveFlowLabels(groups, topY + 14, topY + totalH - 14, 30);

      return { slices: adjustedSlices, groups: adjustedGroups };
    };

    const leftCol = buildGroupedColumn('left');
    const rightCol = buildGroupedColumn('right');

    const leftMap = new Map<string, PillarFlowSlice>();
    const rightMap = new Map<string, PillarFlowSlice>();
    leftCol.slices.forEach((s) => leftMap.set(s.name, s));
    rightCol.slices.forEach((s) => rightMap.set(s.name, s));

    const leftGroupMap = new Map<string, PillarFlowGroupRect>();
    const rightGroupMap = new Map<string, PillarFlowGroupRect>();
    leftCol.groups.forEach((g) => leftGroupMap.set(g.pillarKey, g));
    rightCol.groups.forEach((g) => rightGroupMap.set(g.pillarKey, g));

    let topClimber: PillarFlowSlice | null = null;
    for (const ls of leftCol.slices) {
      const rs = rightMap.get(ls.name);
      if (!rs) continue;
      if (
        !topClimber ||
        rs.avgRespon > topClimber.avgRespon
      ) {
        topClimber = ls;
      }
    }

    return {
      pillars: grouped.pillars,
      totalCount: grouped.totalCount,
      leftCol,
      rightCol,
      leftMap,
      rightMap,
      leftGroupMap,
      rightGroupMap,
      topY,
      totalH,
      topClimber,
    };
  }, [categoryItems]);

  if (prepared.pillars.length === 0) {
    return (
      <div className="space-y-2">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <p className="text-sm text-slate-500 py-8 text-center">
          Belum ada data pada periode terpilih.
        </p>
      </div>
    );
  }

  const svgW = 940;
  const xL0 = 322;
  const colW = 92;
  const xL1 = xL0 + colW;
  const xR0 = 526;
  const xR1 = xR0 + colW;
  const mx = (xL1 + xR0) / 2;
  const leftBracketX = 122;
  const rightBracketX = 818;
  const bottomY = prepared.topY + prepared.totalH;
  const svgH = bottomY + 46;

  const isSliceFocused = (s: PillarFlowSlice): boolean => {
    if (!activeTarget) return false;
    if (activeTarget.type === 'cat') return activeTarget.name === s.name;
    return activeTarget.key === s.pillarKey;
  };
  const hasFocus = activeTarget !== null;

  // Compact single-line highlight strip (same style as section 4)
  const spotlight = (() => {
    if (activeTarget?.type === 'pillar') {
      const lg = prepared.leftGroupMap.get(activeTarget.key);
      const rg = prepared.rightGroupMap.get(activeTarget.key);
      if (lg && rg) {
        return {
          label: `Pilar ${lg.pillarName}`,
          color: lg.color,
          prodPct: lg.sharePct,
          prodCount: lg.count,
          respPct: rg.respPct,
          avgRespon: lg.avgRespon,
          isHover: true,
        };
      }
    }
    const targetSlice =
      activeTarget?.type === 'cat'
        ? prepared.leftMap.get(activeTarget.name)
        : prepared.topClimber;
    if (!targetSlice) return null;
    return {
      label: `${targetSlice.name} (${targetSlice.pillarName})`,
      color: targetSlice.color,
      prodPct: targetSlice.sharePct,
      prodCount: targetSlice.count,
      respPct: targetSlice.respPct,
      avgRespon: targetSlice.avgRespon,
      isHover: activeTarget !== null,
    };
  })();

  return (
    <div className={compact ? 'space-y-2' : 'space-y-4'}>
      {/* Header */}
      {!compact && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          </div>
          <CopyPngBtn
            svgRef={svgRef}
            title={title}
            subtitle="Produksi Konten vs Rata-rata Respon / Konten"
            legendLabels={prepared.leftCol.groups.map((g) => ({
              label: `${g.pillarName}: ${fmtDec(g.sharePct, 1)}% | ${fmtDec(g.respPct, 1)}%`,
              color: g.color,
            }))}
            filename={pngFilename}
          />
        </div>
      )}

      {/* Single compact interactive highlight strip */}
      {spotlight && (
        <div className={`bg-slate-50/80 border border-slate-200 rounded-md px-4 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 ${compact ? 'text-[13.5px]' : 'text-xs'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ background: spotlight.color }}
            />
            <span className="text-slate-500 shrink-0">
              {spotlight.isHover ? 'Detail:' : 'Sorotan:'}
            </span>
            <span className="font-semibold text-slate-900 truncate">
              {spotlight.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular">
            <span className="text-slate-600">
              Produksi:{' '}
              <strong className="text-slate-900">
                {fmtDec(spotlight.prodPct, 1)}%
              </strong>{' '}
              <span className="text-slate-400">
                ({fmtInt(spotlight.prodCount)})
              </span>
            </span>
            <span className="text-slate-300">→</span>
            <span className="text-slate-600">
              Respon:{' '}
              <strong className="text-slate-900">
                {fmtDec(spotlight.respPct, 1)}%
              </strong>{' '}
              <span className="text-slate-400">
                ({fmtInt(spotlight.avgRespon)}/konten)
              </span>
            </span>
          </div>
        </div>
      )}

      {/* Side-by-Side Grouped Pillar Flow SVG */}
      <div className="w-full overflow-x-auto print:overflow-visible">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className={
            compact
              ? 'w-full h-auto max-h-[380px] select-none'
              : 'w-full h-auto min-w-[620px] print:min-w-0 select-none'
          }
          role="img"
          aria-label={title}
          onMouseLeave={() => setActiveTarget(null)}
        >
          {/* Top Column 100% Indicators */}
          <text
            x={(xL0 + xL1) / 2}
            y={14}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="600"
            fill="#64748B"
          >
            100%
          </text>
          <text
            x={(xR0 + xR1) / 2}
            y={14}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="600"
            fill="#64748B"
          >
            100%
          </text>

          {/* Connecting S-Curve Ribbons */}
          {[...prepared.leftCol.slices]
            .sort((a, b) => {
              const fa = isSliceFocused(a) ? 1 : 0;
              const fb = isSliceFocused(b) ? 1 : 0;
              if (fa !== fb) return fa - fb;
              return b.count - a.count;
            })
            .map((ls) => {
              const rs = prepared.rightMap.get(ls.name);
              if (!rs) return null;
              const focused = isSliceFocused(ls);
              const dimmed = hasFocus && !focused;
              const d = [
                `M ${xL1} ${ls.y0.toFixed(1)}`,
                `C ${mx} ${ls.y0.toFixed(1)}, ${mx} ${rs.y0.toFixed(1)}, ${xR0} ${rs.y0.toFixed(1)}`,
                `L ${xR0} ${rs.y1.toFixed(1)}`,
                `C ${mx} ${rs.y1.toFixed(1)}, ${mx} ${ls.y1.toFixed(1)}, ${xL1} ${ls.y1.toFixed(1)}`,
                'Z',
              ].join(' ');
              return (
                <path
                  key={`ribbon-${ls.name}`}
                  d={d}
                  fill={ls.color}
                  fillOpacity={focused ? 0.72 : dimmed ? 0.08 : 0.3}
                  stroke={ls.color}
                  strokeOpacity={focused ? 0.95 : dimmed ? 0.06 : 0.22}
                  strokeWidth={focused ? 1.2 : 0.6}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setActiveTarget({ type: 'cat', name: ls.name })}
                  onClick={() =>
                    setActiveTarget((prev) =>
                      prev?.type === 'cat' && prev.name === ls.name
                        ? null
                        : { type: 'cat', name: ls.name }
                    )
                  }
                >
                  <title>
                    {`${ls.pillarName} · ${ls.name} — Produksi: ${fmtDec(ls.sharePct, 1)}% (${fmtInt(ls.count)}) · Respon: ${fmtDec(ls.respPct, 1)}% (${fmtInt(ls.avgRespon)}/konten)`}
                  </title>
                </path>
              );
            })}

          {/* Left Pillar Brackets & Pillar Labels */}
          {prepared.leftCol.groups.map((g) => {
            const focused =
              activeTarget?.type === 'pillar' && activeTarget.key === g.pillarKey;
            const dimmed =
              hasFocus &&
              !(
                (activeTarget?.type === 'pillar' && activeTarget.key === g.pillarKey) ||
                (activeTarget?.type === 'cat' &&
                  prepared.leftMap.get(activeTarget.name)?.pillarKey === g.pillarKey)
              );
            const bTop = g.y0 + 1;
            const bBot = g.y1 - 1;
            return (
              <g
                key={`lg-${g.pillarKey}`}
                className="cursor-pointer transition-opacity duration-150"
                opacity={dimmed ? 0.3 : 1}
                onMouseEnter={() =>
                  setActiveTarget({ type: 'pillar', key: g.pillarKey })
                }
                onClick={() =>
                  setActiveTarget((prev) =>
                    prev?.type === 'pillar' && prev.key === g.pillarKey
                      ? null
                      : { type: 'pillar', key: g.pillarKey }
                  )
                }
              >
                <path
                  d={`M ${leftBracketX + 4} ${bTop} L ${leftBracketX} ${bTop} L ${leftBracketX} ${bBot} L ${leftBracketX + 4} ${bBot}`}
                  fill="none"
                  stroke={g.color}
                  strokeWidth={focused ? 2.2 : 1.5}
                  strokeLinecap="round"
                />
                <text
                  x={leftBracketX - 8}
                  y={g.labelY - 2}
                  textAnchor="end"
                  fontSize="11.5"
                  fontWeight="700"
                  fill={g.color}
                >
                  {g.pillarName}
                </text>
                <text
                  x={leftBracketX - 8}
                  y={g.labelY + 11}
                  textAnchor="end"
                  fontSize="9.8"
                  fontWeight="600"
                  fill="#64748B"
                >
                  {fmtDec(g.sharePct, 1)}% ({fmtInt(g.count)})
                </text>
              </g>
            );
          })}

          {/* Left Column Slices (Produksi) */}
          {prepared.leftCol.slices.map((ls) => {
            const focused = isSliceFocused(ls);
            const dimmed = hasFocus && !focused;
            const needsTick = Math.abs(ls.labelY - ls.mid) > 3;
            return (
              <g
                key={`ls-${ls.name}`}
                className="cursor-pointer transition-opacity duration-150"
                opacity={dimmed ? 0.32 : 1}
                onMouseEnter={() => setActiveTarget({ type: 'cat', name: ls.name })}
                onClick={() =>
                  setActiveTarget((prev) =>
                    prev?.type === 'cat' && prev.name === ls.name
                      ? null
                      : { type: 'cat', name: ls.name }
                  )
                }
              >
                <rect
                  x={xL0}
                  y={ls.y0}
                  width={colW}
                  height={ls.height}
                  rx={1.5}
                  fill={ls.color}
                  stroke={focused ? '#0F172A' : '#FFFFFF'}
                  strokeWidth={focused ? 1.5 : 0.7}
                />
                <text
                  x={(xL0 + xL1) / 2}
                  y={ls.mid + (ls.height >= 20 ? 3.8 : 3)}
                  textAnchor="middle"
                  fontSize={ls.height >= 34 ? '11.5' : ls.height >= 20 ? '9.5' : '8.5'}
                  fontWeight="700"
                  fill="#FFFFFF"
                  pointerEvents="none"
                >
                  {fmtDec(ls.sharePct, 1)}%
                </text>
                {needsTick && (
                  <path
                    d={`M ${xL0 - 1} ${ls.mid.toFixed(1)} L ${xL0 - 6} ${ls.labelY.toFixed(1)}`}
                    stroke="#CBD5E1"
                    strokeWidth={0.9}
                    fill="none"
                  />
                )}
                <text
                  x={xL0 - 9}
                  y={ls.labelY + 3.5}
                  textAnchor="end"
                  fontSize="10.2"
                  fontWeight={focused ? '700' : '500'}
                  fill={focused ? '#0F172A' : '#334155'}
                >
                  {truncateLabel(ls.name, 28)} ({fmtInt(ls.count)})
                </text>
              </g>
            );
          })}

          {/* Right Column Slices (Rata-rata Respon) */}
          {prepared.rightCol.slices.map((rs) => {
            const focused = isSliceFocused(rs);
            const dimmed = hasFocus && !focused;
            const showTwoLines = rs.height >= 32;
            const needsTick = Math.abs(rs.labelY - rs.mid) > 3;
            return (
              <g
                key={`rs-${rs.name}`}
                className="cursor-pointer transition-opacity duration-150"
                opacity={dimmed ? 0.32 : 1}
                onMouseEnter={() => setActiveTarget({ type: 'cat', name: rs.name })}
                onClick={() =>
                  setActiveTarget((prev) =>
                    prev?.type === 'cat' && prev.name === rs.name
                      ? null
                      : { type: 'cat', name: rs.name }
                  )
                }
              >
                <rect
                  x={xR0}
                  y={rs.y0}
                  width={colW}
                  height={rs.height}
                  rx={1.5}
                  fill={rs.color}
                  stroke={focused ? '#0F172A' : '#FFFFFF'}
                  strokeWidth={focused ? 1.5 : 0.7}
                />
                {showTwoLines ? (
                  <g pointerEvents="none">
                    <text
                      x={(xR0 + xR1) / 2}
                      y={rs.mid - 1}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill="#FFFFFF"
                    >
                      Top {rs.rank}
                    </text>
                    <text
                      x={(xR0 + xR1) / 2}
                      y={rs.mid + 10.5}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="600"
                      fill="#FFFFFF"
                      fillOpacity={0.88}
                    >
                      {fmtDec(rs.respPct, 1)}%
                    </text>
                  </g>
                ) : (
                  <text
                    x={(xR0 + xR1) / 2}
                    y={rs.mid + (rs.height >= 20 ? 3.5 : 3)}
                    textAnchor="middle"
                    fontSize={rs.height >= 20 ? '9.5' : '8.5'}
                    fontWeight="700"
                    fill="#FFFFFF"
                    pointerEvents="none"
                  >
                    Top {rs.rank}
                  </text>
                )}
                {needsTick && (
                  <path
                    d={`M ${xR1 + 1} ${rs.mid.toFixed(1)} L ${xR1 + 6} ${rs.labelY.toFixed(1)}`}
                    stroke="#CBD5E1"
                    strokeWidth={0.9}
                    fill="none"
                  />
                )}
                <text
                  x={xR1 + 9}
                  y={rs.labelY + 3.5}
                  textAnchor="start"
                  fontSize="10.2"
                  fontWeight={focused ? '700' : '500'}
                  fill={focused ? '#0F172A' : '#334155'}
                >
                  {truncateLabel(rs.name, 28)} ({fmtInt(rs.avgRespon)})
                </text>
              </g>
            );
          })}

          {/* Right Pillar Brackets & Pillar Labels */}
          {prepared.rightCol.groups.map((g) => {
            const focused =
              activeTarget?.type === 'pillar' && activeTarget.key === g.pillarKey;
            const dimmed =
              hasFocus &&
              !(
                (activeTarget?.type === 'pillar' && activeTarget.key === g.pillarKey) ||
                (activeTarget?.type === 'cat' &&
                  prepared.leftMap.get(activeTarget.name)?.pillarKey === g.pillarKey)
              );
            const bTop = g.y0 + 1;
            const bBot = g.y1 - 1;
            return (
              <g
                key={`rg-${g.pillarKey}`}
                className="cursor-pointer transition-opacity duration-150"
                opacity={dimmed ? 0.3 : 1}
                onMouseEnter={() =>
                  setActiveTarget({ type: 'pillar', key: g.pillarKey })
                }
                onClick={() =>
                  setActiveTarget((prev) =>
                    prev?.type === 'pillar' && prev.key === g.pillarKey
                      ? null
                      : { type: 'pillar', key: g.pillarKey }
                  )
                }
              >
                <path
                  d={`M ${rightBracketX - 4} ${bTop} L ${rightBracketX} ${bTop} L ${rightBracketX} ${bBot} L ${rightBracketX - 4} ${bBot}`}
                  fill="none"
                  stroke={g.color}
                  strokeWidth={focused ? 2.2 : 1.5}
                  strokeLinecap="round"
                />
                <text
                  x={rightBracketX + 8}
                  y={g.labelY - 2}
                  textAnchor="start"
                  fontSize="11.5"
                  fontWeight="700"
                  fill={g.color}
                >
                  {g.pillarName}
                </text>
                <text
                  x={rightBracketX + 8}
                  y={g.labelY + 11}
                  textAnchor="start"
                  fontSize="9.8"
                  fontWeight="600"
                  fill="#64748B"
                >
                  {fmtDec(g.respPct, 1)}% ({fmtInt(g.avgRespon)})
                </text>
              </g>
            );
          })}

          {/* Bottom Column Titles */}
          <text
            x={(xL0 + xL1) / 2}
            y={bottomY + 24}
            textAnchor="middle"
            fontSize="11.5"
            fontWeight="700"
            fill="#0F172A"
          >
            Produksi Konten
          </text>
          <text
            x={(xR0 + xR1) / 2}
            y={bottomY + 24}
            textAnchor="middle"
            fontSize="11.5"
            fontWeight="700"
            fill="#0F172A"
          >
            Rata-rata Respon / Konten
          </text>
        </svg>
      </div>
    </div>
  );
};

export const ProductionVsResponseFlowChart: React.FC<{
  title: string;
  items: CategoryBreakdownItem[];
  leftColumnLabel?: string;
  rightColumnLabel?: string;
  paletteOffset?: number;
  pngFilename?: string;
  compact?: boolean;
}> = ({
  title,
  items,
  leftColumnLabel = 'Produksi Konten',
  rightColumnLabel = 'Rata-rata Respon / Konten',
  paletteOffset = 0,
  pngFilename = 'brin-produksi-vs-respon-flow.png',
  compact = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activeName, setActiveName] = useState<string | null>(null);

  const prepared = useMemo(() => {
    const valid = items.filter((i) => i.count > 0);
    const byProd = [...valid].sort(
      (a, b) => b.count - a.count || b.avgRespon - a.avgRespon
    );
    const byResp = [...valid].sort(
      (a, b) => b.avgRespon - a.avgRespon || b.count - a.count
    );

    const colorMap = new Map<string, string>();
    byProd.forEach((item, idx) => {
      colorMap.set(
        item.name,
        PIE_PALETTE[(idx + paletteOffset) % PIE_PALETTE.length]
      );
    });

    const totalCount = byProd.reduce((acc, i) => acc + i.count, 0);
    const sumAvgRespon = byResp.reduce((acc, i) => acc + Math.max(0, i.avgRespon), 0);
    const respPctMap = new Map<string, number>();
    for (const item of byResp) {
      respPctMap.set(
        item.name,
        sumAvgRespon > 0 ? (Math.max(0, item.avgRespon) / sumAvgRespon) * 100 : 0
      );
    }

    const topY = 26;
    const totalH = Math.max(250, Math.min(360, byProd.length * 42 + 40));
    const gap = 5;

    const leftBlocks = computeFlowColumn(
      byProd,
      (i) => i.count,
      colorMap,
      topY,
      totalH,
      gap
    );
    const rightBlocks = computeFlowColumn(
      byResp,
      (i) => i.avgRespon,
      colorMap,
      topY,
      totalH,
      gap
    );

    const leftMap = new Map<string, FlowBlockRect>();
    const rightMap = new Map<string, FlowBlockRect>();
    leftBlocks.forEach((b) => leftMap.set(b.name, b));
    rightBlocks.forEach((b) => rightMap.set(b.name, b));

    // Identify standout positive rank climber for default highlight insight
    let topClimber: {
      name: string;
      prodRank: number;
      respRank: number;
      shift: number;
      item: CategoryBreakdownItem;
      color: string;
    } | null = null;
    for (const lb of leftBlocks) {
      const rb = rightMap.get(lb.name);
      if (!rb) continue;
      const shift = lb.rank - rb.rank;
      if (
        !topClimber ||
        shift > topClimber.shift ||
        (shift === topClimber.shift && rb.item.avgRespon > topClimber.item.avgRespon)
      ) {
        topClimber = {
          name: lb.name,
          prodRank: lb.rank,
          respRank: rb.rank,
          shift,
          item: lb.item,
          color: lb.color,
        };
      }
    }

    return {
      byProd,
      leftBlocks,
      rightBlocks,
      leftMap,
      rightMap,
      respPctMap,
      totalCount,
      topY,
      totalH,
      topClimber,
    };
  }, [items, paletteOffset]);

  if (prepared.byProd.length === 0) {
    return (
      <div className="space-y-2">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <p className="text-sm text-slate-500 py-8 text-center">
          Belum ada data pada periode terpilih.
        </p>
      </div>
    );
  }

  const svgW = 840;
  const xL0 = 245;
  const colW = 104;
  const xL1 = xL0 + colW;
  const xR0 = 491;
  const xR1 = xR0 + colW;
  const mx = (xL1 + xR0) / 2;
  const bottomY = prepared.topY + prepared.totalH;
  const svgH = bottomY + 48;

  const focusedName = activeName;
  const focusedLeft = focusedName ? prepared.leftMap.get(focusedName) : undefined;
  const focusedRight = focusedName ? prepared.rightMap.get(focusedName) : undefined;

  const spotlightInfo =
    focusedLeft && focusedRight
      ? {
          name: focusedLeft.name,
          prodRank: focusedLeft.rank,
          respRank: focusedRight.rank,
          shift: focusedLeft.rank - focusedRight.rank,
          item: focusedLeft.item,
          color: focusedLeft.color,
          isHover: true,
        }
      : prepared.topClimber
        ? { ...prepared.topClimber, isHover: false }
        : null;

  return (
    <div className={compact ? 'space-y-2' : 'space-y-4'}>
      {/* Header */}
      {!compact && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          </div>
          <CopyPngBtn
            svgRef={svgRef}
            title={title}
            subtitle={`${leftColumnLabel} vs ${rightColumnLabel}`}
            legendLabels={prepared.leftBlocks.map((b) => ({
              label: `${b.name}: ${fmtDec(b.item.sharePct, 1)}% | ${fmtDec(prepared.respPctMap.get(b.name) ?? 0, 1)}%`,
              color: b.color,
            }))}
            filename={pngFilename}
          />
        </div>
      )}

      {/* Interactive Comparison Highlight Strip */}
      {spotlightInfo && (
        <div className={`bg-slate-50/80 border border-slate-200 rounded-md px-4 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 ${compact ? 'text-[13.5px]' : 'text-xs'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ background: spotlightInfo.color }}
            />
            <span className="text-slate-500 shrink-0">
              {spotlightInfo.isHover ? 'Detail:' : 'Sorotan:'}
            </span>
            <span className="font-semibold text-slate-900 truncate">
              {spotlightInfo.name}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular">
            <span className="text-slate-600">
              Produksi:{' '}
              <strong className="text-slate-900">
                {fmtDec(spotlightInfo.item.sharePct, 1)}%
              </strong>{' '}
              <span className="text-slate-400">
                ({fmtInt(spotlightInfo.item.count)})
              </span>
            </span>
            <span className="text-slate-300">→</span>
            <span className="text-slate-600">
              Respon:{' '}
              <strong className="text-slate-900">
                {fmtDec(prepared.respPctMap.get(spotlightInfo.name) ?? 0, 1)}%
              </strong>{' '}
              <span className="text-slate-400">
                ({fmtInt(spotlightInfo.item.avgRespon)}/konten)
              </span>
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${compact ? 'text-[12px]' : 'text-[11px]'} border ${
                spotlightInfo.shift > 0
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                  : spotlightInfo.shift < 0
                    ? 'text-amber-800 bg-amber-50 border-amber-200'
                    : 'text-slate-600 bg-white border-slate-200'
              }`}
            >
              {spotlightInfo.shift > 0 ? (
                <>↑ #{spotlightInfo.prodRank} → #{spotlightInfo.respRank}</>
              ) : spotlightInfo.shift < 0 ? (
                <>↓ #{spotlightInfo.prodRank} → #{spotlightInfo.respRank}</>
              ) : (
                <>= #{spotlightInfo.prodRank}</>
              )}
            </span>
          </div>
        </div>
      )}

      {/* Side-by-Side Flow Comparison SVG */}
      <div className="w-full overflow-x-auto print:overflow-visible">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className={
            compact
              ? 'w-full h-auto max-h-[380px] select-none'
              : 'w-full h-auto min-w-[540px] print:min-w-0 select-none'
          }
          role="img"
          aria-label={title}
          onMouseLeave={() => setActiveName(null)}
        >
          {/* Subtle Top Column Labels */}
          <text
            x={(xL0 + xL1) / 2}
            y={14}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="600"
            fill="#64748B"
          >
            100%
          </text>
          <text
            x={(xR0 + xR1) / 2}
            y={14}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="600"
            fill="#64748B"
          >
            100%
          </text>

          {/* Connecting S-Curve Ribbons (drawn behind hovered ribbon) */}
          {[...prepared.leftBlocks]
            .sort((a, b) => {
              if (a.name === focusedName) return 1;
              if (b.name === focusedName) return -1;
              return b.item.count - a.item.count;
            })
            .map((lb) => {
              const rb = prepared.rightMap.get(lb.name);
              if (!rb) return null;
              const isFocused = focusedName === lb.name;
              const isDimmed = focusedName !== null && !isFocused;
              const d = [
                `M ${xL1} ${lb.y0.toFixed(1)}`,
                `C ${mx} ${lb.y0.toFixed(1)}, ${mx} ${rb.y0.toFixed(1)}, ${xR0} ${rb.y0.toFixed(1)}`,
                `L ${xR0} ${rb.y1.toFixed(1)}`,
                `C ${mx} ${rb.y1.toFixed(1)}, ${mx} ${lb.y1.toFixed(1)}, ${xL1} ${lb.y1.toFixed(1)}`,
                'Z',
              ].join(' ');
              return (
                <path
                  key={`ribbon-${lb.name}`}
                  d={d}
                  fill={lb.color}
                  fillOpacity={isFocused ? 0.72 : isDimmed ? 0.08 : 0.28}
                  stroke={lb.color}
                  strokeOpacity={isFocused ? 0.95 : isDimmed ? 0.06 : 0.22}
                  strokeWidth={isFocused ? 1.25 : 0.6}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setActiveName(lb.name)}
                  onClick={() =>
                    setActiveName((prev) => (prev === lb.name ? null : lb.name))
                  }
                >
                  <title>
                    {`${lb.name} — Produksi: ${fmtDec(lb.item.sharePct, 1)}% (${fmtInt(lb.item.count)} konten) · Rata-rata respon: ${fmtDec(prepared.respPctMap.get(lb.name) ?? 0, 1)}% (${fmtInt(lb.item.avgRespon)}/konten)`}
                  </title>
                </path>
              );
            })}

          {/* Left Column Blocks (Produksi %) */}
          {prepared.leftBlocks.map((lb) => {
            const isFocused = focusedName === lb.name;
            const isDimmed = focusedName !== null && !isFocused;
            const showInsidePct = lb.height >= 21;
            const needsTick = Math.abs(lb.labelY - lb.mid) > 3;
            return (
              <g
                key={`left-${lb.name}`}
                className="cursor-pointer"
                opacity={isDimmed ? 0.35 : 1}
                onMouseEnter={() => setActiveName(lb.name)}
                onClick={() =>
                  setActiveName((prev) => (prev === lb.name ? null : lb.name))
                }
              >
                <rect
                  x={xL0}
                  y={lb.y0}
                  width={colW}
                  height={lb.height}
                  rx={3}
                  fill={lb.color}
                  stroke="#FFFFFF"
                  strokeWidth={1.2}
                />
                {showInsidePct && (
                  <text
                    x={(xL0 + xL1) / 2}
                    y={lb.mid + 4}
                    textAnchor="middle"
                    fontSize={lb.height >= 34 ? '12.5' : '10.5'}
                    fontWeight="700"
                    fill="#FFFFFF"
                  >
                    {fmtDec(lb.item.sharePct, 1)}%
                  </text>
                )}
                {/* Leader hairline */}
                <line
                  x1={xL0 - 3}
                  y1={lb.mid}
                  x2={xL0 - (needsTick ? 11 : 7)}
                  y2={lb.labelY}
                  stroke={isFocused ? lb.color : '#CBD5E1'}
                  strokeWidth={isFocused ? 1.5 : 1}
                />
                {/* Outside Left Label */}
                <text
                  x={xL0 - (needsTick ? 14 : 10)}
                  y={lb.labelY + 3.5}
                  textAnchor="end"
                  fontSize="11"
                  fontWeight={isFocused ? '700' : '500'}
                  fill={isFocused ? '#0F172A' : '#334155'}
                >
                  {truncateLabel(lb.name, showInsidePct ? 26 : 19)}
                  <tspan fill="#64748B" fontWeight="600">
                    {showInsidePct
                      ? ` (${fmtInt(lb.item.count)})`
                      : ` · ${fmtDec(lb.item.sharePct, 1)}% (${fmtInt(lb.item.count)})`}
                  </tspan>
                </text>
              </g>
            );
          })}

          {/* Right Column Blocks (Rata-rata Respon / Konten in %) */}
          {prepared.rightBlocks.map((rb) => {
            const isFocused = focusedName === rb.name;
            const isDimmed = focusedName !== null && !isFocused;
            const showInsideVal = rb.height >= 21;
            const needsTick = Math.abs(rb.labelY - rb.mid) > 3;
            const respPct = prepared.respPctMap.get(rb.name) ?? 0;
            return (
              <g
                key={`right-${rb.name}`}
                className="cursor-pointer"
                opacity={isDimmed ? 0.35 : 1}
                onMouseEnter={() => setActiveName(rb.name)}
                onClick={() =>
                  setActiveName((prev) => (prev === rb.name ? null : rb.name))
                }
              >
                <rect
                  x={xR0}
                  y={rb.y0}
                  width={colW}
                  height={rb.height}
                  rx={3}
                  fill={rb.color}
                  stroke="#FFFFFF"
                  strokeWidth={1.2}
                />
                {rb.height >= 32 ? (
                  <g pointerEvents="none">
                    <text
                      x={(xR0 + xR1) / 2}
                      y={rb.mid - 1}
                      textAnchor="middle"
                      fontSize="11.5"
                      fontWeight="700"
                      fill="#FFFFFF"
                    >
                      Top {rb.rank}
                    </text>
                    <text
                      x={(xR0 + xR1) / 2}
                      y={rb.mid + 11}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="600"
                      fill="#FFFFFF"
                      fillOpacity={0.88}
                    >
                      {fmtDec(respPct, 1)}%
                    </text>
                  </g>
                ) : (
                  <text
                    x={(xR0 + xR1) / 2}
                    y={rb.mid + (rb.height >= 20 ? 3.5 : 3)}
                    textAnchor="middle"
                    fontSize={rb.height >= 20 ? '9.5' : '8.5'}
                    fontWeight="700"
                    fill="#FFFFFF"
                    pointerEvents="none"
                  >
                    Top {rb.rank}
                  </text>
                )}
                {/* Leader hairline */}
                <line
                  x1={xR1 + 3}
                  y1={rb.mid}
                  x2={xR1 + (needsTick ? 11 : 7)}
                  y2={rb.labelY}
                  stroke={isFocused ? rb.color : '#CBD5E1'}
                  strokeWidth={isFocused ? 1.5 : 1}
                />
                {/* Outside Right Label */}
                <text
                  x={xR1 + (needsTick ? 14 : 10)}
                  y={rb.labelY + 3.5}
                  textAnchor="start"
                  fontSize="11"
                  fontWeight={isFocused ? '700' : '500'}
                  fill={isFocused ? '#0F172A' : '#334155'}
                >
                  {truncateLabel(rb.name, showInsideVal ? 26 : 19)}
                  <tspan fill="#64748B" fontWeight="600">
                    {showInsideVal
                      ? ` (${fmtInt(rb.item.avgRespon)})`
                      : ` · ${fmtDec(respPct, 1)}% (${fmtInt(rb.item.avgRespon)})`}
                  </tspan>
                </text>
              </g>
            );
          })}

          {/* Bottom Column Titles */}
          <text
            x={(xL0 + xL1) / 2}
            y={bottomY + 28}
            textAnchor="middle"
            fontSize="12.5"
            fontWeight="700"
            fill="#0F172A"
          >
            {leftColumnLabel}
          </text>
          <text
            x={(xR0 + xR1) / 2}
            y={bottomY + 28}
            textAnchor="middle"
            fontSize="12.5"
            fontWeight="700"
            fill="#0F172A"
          >
            {rightColumnLabel}
          </text>
        </svg>
      </div>
    </div>
  );
};

export const TopResponPostsTable: React.FC<{
  topPosts: RawContentRow[];
  compact?: boolean;
}> = ({ topPosts, compact = false }) => {
  if (topPosts.length === 0) return null;
  const maxTopPostRespon = Math.max(1, topPosts[0]?.totalRespon || 1);

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2">
          <Hand className={`${compact ? 'w-5 h-5' : 'w-4 h-4'} text-[#064CFA] shrink-0`} />
          <h3 className={`${compact ? 'text-[17px]' : 'text-base'} font-bold text-slate-900`}>
            {compact ? 'Top 5 Konten dengan Respon Audiens Tertinggi' : '5. Konten dengan Respon Audiens Tertinggi'}
          </h3>
        </div>
        <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${compact ? 'text-[13px]' : 'text-xs'} text-slate-500`}>
          <span className="inline-flex items-center gap-1 text-rose-600 font-medium">
            <Heart className="w-3.5 h-3.5" /> Suka
          </span>
          <span className="inline-flex items-center gap-1 text-blue-600 font-medium">
            <MessageCircle className="w-3.5 h-3.5" /> Komentar
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
            <Share2 className="w-3.5 h-3.5" /> Bagikan
          </span>
          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
            <Bookmark className="w-3.5 h-3.5" /> Simpan
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className={`w-full ${compact ? 'text-[14.5px]' : 'text-xs'}`}>
          <thead>
            <tr className="border-b-2 border-slate-200 text-slate-500 text-left">
              <th className={`${compact ? 'py-2.5' : 'py-2'} pr-3 font-semibold w-9`}>#</th>
              <th className={`${compact ? 'py-2.5' : 'py-2'} pr-3 font-semibold`}>Tanggal</th>
              <th className={`${compact ? 'py-2.5' : 'py-2'} pr-3 font-semibold`}>Judul / Topik</th>
              <th className={`${compact ? 'py-2.5' : 'py-2'} pr-3 font-semibold`}>Kategori</th>
              <th className={`${compact ? 'py-2.5' : 'py-2'} pr-3 font-semibold`}>Kemasan</th>
              <th className={`${compact ? 'py-2.5' : 'py-2'} text-right font-semibold min-w-[145px] print:min-w-0`}>
                Total Respon
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {topPosts.slice(0, 5).map((p, idx) => {
              const pctOfTop = Math.max(
                6,
                Math.round((p.totalRespon / maxTopPostRespon) * 100)
              );
              return (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className={`${compact ? 'py-3.5 text-base' : 'py-2'} pr-3 font-mono-tabular font-bold text-[#064CFA]`}>
                    {idx + 1}
                  </td>
                  <td className={`${compact ? 'py-3.5' : 'py-2'} pr-3 font-mono-tabular text-slate-500 whitespace-nowrap print:whitespace-normal`}>
                    {p.dateRaw}
                  </td>
                  <td className={`${compact ? 'py-3.5' : 'py-2'} pr-3 text-slate-900 font-semibold max-w-md print:max-w-none`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-slate-400 shrink-0">
                        {inferContentIcon(p.heuristic || p.category, compact ? 'w-4 h-4' : 'w-3.5 h-3.5')}
                      </span>
                      <span className={compact ? 'line-clamp-2 leading-snug' : 'truncate print:whitespace-normal'}>{p.topic}</span>
                    </div>
                  </td>
                  <td className={`${compact ? 'py-3.5' : 'py-2'} pr-3 text-slate-600 whitespace-nowrap print:whitespace-normal`}>
                    {p.category}
                  </td>
                  <td className={`${compact ? 'py-3.5' : 'py-2'} pr-3 text-slate-600 whitespace-nowrap print:whitespace-normal`}>
                    {p.heuristic}
                  </td>
                  <td className={`${compact ? 'py-3.5' : 'py-2'} text-right font-mono-tabular whitespace-nowrap`}>
                    <div className={`inline-flex flex-col items-end gap-1.5 ${compact ? 'w-36' : 'w-28 print:w-20'}`}>
                      <span className={`font-bold text-slate-900 inline-flex items-center gap-1.5 ${compact ? 'text-[16px]' : ''}`}>
                        <Hand className={`${compact ? 'w-4 h-4' : 'w-3 h-3'} text-[#064CFA]`} />
                        {fmtInt(p.totalRespon)}
                      </span>
                      <div className={`w-full ${compact ? 'h-1.5' : 'h-1'} bg-slate-100 rounded-full overflow-hidden`}>
                        <div
                          className="h-full bg-[#064CFA] rounded-full"
                          style={{ width: `${pctOfTop}%` }}
                        />
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 6. Rata-rata Engagement Rate per Kanal vs Batas Ideal (Speedometer Arc + Target Gauge)
// ---------------------------------------------------------------------------

const describeArc = (
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(startDeg));
  const y1 = cy + r * Math.sin(rad(startDeg));
  const x2 = cx + r * Math.cos(rad(endDeg));
  const y2 = cy + r * Math.sin(rad(endDeg));
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

export const EngagementRateGaugeGrid: React.FC<{
  benchmarks: ChannelErBenchmark[];
  variant?: 'dashboard' | 'deck';
}> = ({ benchmarks, variant = 'dashboard' }) => {
  const isDeck = variant === 'deck';
  return (
    <div className={isDeck ? 'space-y-3' : 'space-y-4'}>
      {!isDeck && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              6. Rata-rata Engagement Rate (ER) per Kanal vs Batas Ideal
            </h3>
          </div>
        </div>
      )}

      <div className={`grid ${isDeck ? 'grid-cols-2 gap-3' : 'grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4 print:gap-3'}`}>
        {benchmarks.map((b) => {
          const maxScale = Math.max(
            b.idealMax * 1.4,
            b.avgEr !== null ? b.avgEr * 1.15 : b.idealMax * 1.4
          );

          // Map value [0..maxScale] -> angle [-180..0] degrees (left to right upper semicircle)
          const valToDeg = (v: number) =>
            -180 + Math.min(1, Math.max(0, v / maxScale)) * 180;

          const idealStartDeg = valToDeg(b.idealMin);
          const idealEndDeg = valToDeg(b.idealMax);
          const avgDeg = b.avgEr !== null ? valToDeg(b.avgEr) : -180;
          const medianDeg = b.medianEr !== null ? valToDeg(b.medianEr) : null;

          const cx = 100;
          const cy = 96;
          const r = 72;
          const needleLen = 58;
          const avgRad = (avgDeg * Math.PI) / 180;
          const nx = cx + needleLen * Math.cos(avgRad);
          const ny = cy + needleLen * Math.sin(avgRad);

          const tipX = cx + r * Math.cos(avgRad);
          const tipY = cy + r * Math.sin(avgRad);

          const statusTone =
            b.status === 'Dalam Batas Ideal'
              ? 'text-emerald-700'
              : b.status === 'Di Atas Batas Ideal'
                ? 'text-blue-700'
                : b.status === 'Di Bawah Batas Ideal'
                  ? 'text-amber-700'
                  : 'text-slate-500';

          return (
            <div
              key={b.key}
              className={`border border-slate-200 rounded-xl bg-white print-avoid-break ${isDeck ? 'px-4 py-2.5 space-y-1' : 'p-4 space-y-3'}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <SocialPlatformBadge channel={b.key} color={b.color} size={isDeck ? 'md' : 'sm'} />
                  <div>
                    <div
                      className={`${isDeck ? 'text-base font-bold leading-tight' : 'text-sm font-semibold'}`}
                      style={{ color: SOCIAL_CHANNEL_BRANDS[b.key].textColor }}
                    >
                      {b.label}
                    </div>
                    <div className={`${isDeck ? 'text-[12.5px]' : 'text-xs'} text-slate-500 font-mono-tabular`}>
                      Target Ideal: {b.idealLabel}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div
                    className={`inline-flex items-center gap-1 ${isDeck ? 'text-[12.5px] font-semibold' : 'text-xs font-medium'} ${statusTone}`}
                  >
                    {b.status === 'Dalam Batas Ideal' ||
                    b.status === 'Di Atas Batas Ideal' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : b.status === 'Di Bawah Batas Ideal' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    ) : null}
                    <span>{b.status}</span>
                  </div>
                </div>
              </div>

              {/* Semi-Circular Social Signal Speedometer Gauge */}
              <div className="flex flex-col items-center">
                <svg
                  viewBox="0 0 200 112"
                  className={isDeck ? 'w-[178px] h-auto select-none' : 'w-56 h-auto select-none'}
                  role="img"
                  aria-label={`Speedometer ER ${b.label}`}
                >
                  {b.key === 'ig' && (
                    <defs>
                      <linearGradient id="gauge-ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#F58529" />
                        <stop offset="38%" stopColor="#E1306C" />
                        <stop offset="68%" stopColor="#DD2A7B" />
                        <stop offset="100%" stopColor="#8134AF" />
                      </linearGradient>
                    </defs>
                  )}

                  {/* Base track arc */}
                  <path
                    d={describeArc(cx, cy, r, -180, 0)}
                    fill="none"
                    stroke="#F1F5F9"
                    strokeWidth={14}
                    strokeLinecap="round"
                  />

                  {/* Ideal green zone arc */}
                  <path
                    d={describeArc(cx, cy, r, idealStartDeg, idealEndDeg)}
                    fill="none"
                    stroke="#A7F3D0"
                    strokeWidth={14}
                  />
                  <path
                    d={describeArc(cx, cy, r + 8, idealStartDeg, idealEndDeg)}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth={2}
                  />

                  {/* Median marker tick */}
                  {medianDeg !== null && (() => {
                    const mRad = (medianDeg * Math.PI) / 180;
                    const x1 = cx + (r - 10) * Math.cos(mRad);
                    const y1 = cy + (r - 10) * Math.sin(mRad);
                    const x2 = cx + (r + 9) * Math.cos(mRad);
                    const y2 = cy + (r + 9) * Math.sin(mRad);
                    return (
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke="#64748B"
                        strokeWidth={2}
                      />
                    );
                  })()}

                  {/* Needle + Beacon at Actual Avg ER */}
                  {b.avgEr !== null && (
                    <>
                      <line
                        x1={cx}
                        y1={cy}
                        x2={nx}
                        y2={ny}
                        stroke={b.key === 'ig' ? 'url(#gauge-ig-grad)' : b.color}
                        strokeWidth={2.8}
                        strokeLinecap="round"
                      />
                      <circle
                        cx={tipX}
                        cy={tipY}
                        r={5}
                        fill={
                          b.key === 'ig'
                            ? 'url(#gauge-ig-grad)'
                            : b.key === 'tiktok'
                              ? '#FFFFFF'
                              : b.color
                        }
                        stroke={b.key === 'tiktok' ? '#000000' : '#FFFFFF'}
                        strokeWidth={2}
                      />
                      <circle cx={cx} cy={cy} r={4.5} fill="#0F172A" />
                    </>
                  )}

                  {/* Center Value Readout */}
                  <text
                    x={cx}
                    y={cy - 14}
                    textAnchor="middle"
                    fontSize="18"
                    fontWeight="700"
                    fill="#0F172A"
                  >
                    {b.avgEr !== null ? `${fmtDec(b.avgEr, 2)}%` : '-'}
                  </text>

                  {/* Scale ends */}
                  <text x={22} y={108} textAnchor="middle" fontSize="9.5" fill="#94A3B8">
                    0%
                  </text>
                  <text x={178} y={108} textAnchor="middle" fontSize="9.5" fill="#94A3B8">
                    {fmtDec(maxScale, 0)}%
                  </text>
                </svg>

                <div className={`${isDeck ? 'text-[13px]' : 'text-[11px]'} text-slate-500 font-mono-tabular -mt-1`}>
                  Zona hijau: {b.idealLabel} · Median:{' '}
                  {b.medianEr !== null ? `${fmtDec(b.medianEr, 2)}%` : '-'}
                </div>
              </div>

              <div className={`${isDeck ? 'text-[12.5px] pt-1.5' : 'text-[11px] pt-2'} text-slate-500 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100`}>
                <span className="font-mono-tabular">
                  {b.validErCount} unggahan terukur
                </span>
                {b.excludedAnomalyCount > 0 && (
                  <span className="text-amber-700">
                    {b.excludedAnomalyCount} nilai anomali (&gt;1000%) dikecualikan
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 7. Rata-rata Proporsi Sentimen (Sheet Sentimen) + Motif Reaksi Medsos
// ---------------------------------------------------------------------------

export const SentimentMonthlyPanel: React.FC<{
  summary: SentimentSummaryResult;
  availableMonths: Array<{ key: string; label: string }>;
  selectedMonth: string;
  onSelectMonth: (monthKey: string) => void;
  compact?: boolean;
}> = ({ summary, availableMonths, selectedMonth, onSelectMonth, compact = false }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const { years, quarters } = useMemo(
    () => buildAvailablePeriodOptions(availableMonths),
    [availableMonths]
  );

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-5'}>
      {!compact && (
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            7. Proporsi Komentar
          </h3>
        </div>

        {availableMonths.length > 0 && (
          <div className="no-print flex items-center gap-2 shrink-0">
            <label
              htmlFor="sentimen-month-select"
              className="text-xs text-slate-600 whitespace-nowrap"
            >
              Pilih Periode:
            </label>
            <select
              id="sentimen-month-select"
              value={selectedMonth}
              onChange={(e) => onSelectMonth(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
            >
              <option value="all">Semua Periode</option>
              {years.length > 0 && (
                <optgroup label="Tahunan">
                  {years.map((y) => (
                    <option key={y.key} value={y.key}>
                      {y.label}
                    </option>
                  ))}
                </optgroup>
              )}
              {quarters.length > 0 && (
                <optgroup label="Triwulan">
                  {quarters.map((q) => (
                    <option key={q.key} value={q.key}>
                      {q.label}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Bulanan">
                {availableMonths.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        )}
      </div>
      )}

      {/* 3 Reaction Metric Cards with Social Emoji Motif */}
      <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
        <div className={`grid ${compact ? 'grid-cols-3 gap-3.5' : 'grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-3'}`}>
          <div className={`border border-slate-200 rounded-lg ${compact ? 'px-4 py-2.5' : 'p-3.5'} flex items-center justify-between gap-3`}>
            <div>
              <div className={`${compact ? 'text-[13px]' : 'text-xs'} text-slate-500`}>Komentar Positif</div>
              <div className="mt-0.5 flex items-baseline gap-2.5">
                <span className={`${compact ? 'text-2xl font-bold' : 'text-xl font-semibold'} text-emerald-700 font-mono-tabular`}>
                  {fmtDec(summary.posPct, 1)}%
                </span>
                <span className={`${compact ? 'text-[13px]' : 'text-xs'} text-slate-500 font-mono-tabular`}>
                  {fmtInt(summary.totalPos)} kom
                </span>
              </div>
            </div>
            <div className={`${compact ? 'w-10 h-10' : 'w-10 h-10'} rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0`}>
              <Smile className="w-5 h-5" />
            </div>
          </div>

          <div className={`border border-slate-200 rounded-lg ${compact ? 'px-4 py-2.5' : 'p-3.5'} flex items-center justify-between gap-3`}>
            <div>
              <div className={`${compact ? 'text-[13px]' : 'text-xs'} text-slate-500`}>Komentar Netral</div>
              <div className="mt-0.5 flex items-baseline gap-2.5">
                <span className={`${compact ? 'text-2xl font-bold' : 'text-xl font-semibold'} text-slate-700 font-mono-tabular`}>
                  {fmtDec(summary.netPct, 1)}%
                </span>
                <span className={`${compact ? 'text-[13px]' : 'text-xs'} text-slate-500 font-mono-tabular`}>
                  {fmtInt(summary.totalNet)} kom
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
              <Meh className="w-5 h-5" />
            </div>
          </div>

          <div className={`border border-slate-200 rounded-lg ${compact ? 'px-4 py-2.5' : 'p-3.5'} flex items-center justify-between gap-3`}>
            <div>
              <div className={`${compact ? 'text-[13px]' : 'text-xs'} text-slate-500`}>Komentar Negatif</div>
              <div className="mt-0.5 flex items-baseline gap-2.5">
                <span className={`${compact ? 'text-2xl font-bold' : 'text-xl font-semibold'} text-red-700 font-mono-tabular`}>
                  {fmtDec(summary.negPct, 1)}%
                </span>
                <span className={`${compact ? 'text-[13px]' : 'text-xs'} text-slate-500 font-mono-tabular`}>
                  {fmtInt(summary.totalNeg)} kom
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-full bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
              <Frown className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Full stacked ratio bar with rounded reaction capsule look */}
        {summary.totalComments > 0 && (
          <div className="space-y-1.5">
            <div className="w-full h-5 rounded-full overflow-hidden flex bg-slate-100 p-0.5 gap-0.5">
              {summary.posPct > 0 && (
                <div
                  style={{ width: `${summary.posPct}%` }}
                  className="bg-emerald-600 h-full rounded-l-full flex items-center justify-center text-[10px] font-semibold text-white"
                  title={`Positif: ${fmtDec(summary.posPct, 1)}%`}
                >
                  {summary.posPct >= 14 ? `+${fmtDec(summary.posPct, 0)}%` : ''}
                </div>
              )}
              {summary.netPct > 0 && (
                <div
                  style={{ width: `${summary.netPct}%` }}
                  className="bg-slate-400 h-full flex items-center justify-center text-[10px] font-semibold text-white"
                  title={`Netral: ${fmtDec(summary.netPct, 1)}%`}
                >
                  {summary.netPct >= 14 ? `${fmtDec(summary.netPct, 0)}%` : ''}
                </div>
              )}
              {summary.negPct > 0 && (
                <div
                  style={{ width: `${summary.negPct}%` }}
                  className="bg-red-600 h-full rounded-r-full flex items-center justify-center text-[10px] font-semibold text-white"
                  title={`Negatif: ${fmtDec(summary.negPct, 1)}%`}
                >
                  {summary.negPct >= 14 ? `-${fmtDec(summary.negPct, 0)}%` : ''}
                </div>
              )}
            </div>
            <div className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 font-mono-tabular">
              <span>
                Total {fmtInt(summary.totalComments)} komentar dari {fmtInt(summary.postCount)} konten
              </span>
              <span>Positif · Netral · Negatif</span>
            </div>
          </div>
        )}
      </div>

      {/* Breakdown per platform & monthly trend */}
      <div className={`grid ${compact ? 'grid-cols-2 gap-5 pt-2.5' : 'grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-6 print:gap-4 pt-3'} border-t border-slate-100`}>
        {/* Per Platform with brand badges */}
        <div className={compact ? 'space-y-2' : 'space-y-3'}>
          <div className={`${compact ? 'text-[13.5px]' : 'text-xs'} font-semibold text-slate-700`}>
            Rincian Komentar per Kanal
          </div>
          <div className={compact ? 'space-y-2' : 'space-y-3'}>
            {summary.byChannel.map((ch) => {
              const lower = ch.label.toLowerCase();
              const chKey: SocialChannelKey = lower.includes('ig') || lower.includes('instagram')
                ? 'ig'
                : lower.includes('tik')
                  ? 'tiktok'
                  : lower.includes('fb') || lower.includes('face')
                    ? 'fb'
                    : 'x';
              return (
                <div key={ch.label} className="space-y-1">
                  <div className={`flex items-center justify-between ${compact ? 'text-[13px]' : 'text-xs'} gap-2`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <SocialPlatformBadge
                        channel={chKey}
                        color={channelColorMap[chKey]}
                        size="sm"
                      />
                      <span
                        className="font-semibold truncate"
                        style={{ color: SOCIAL_CHANNEL_BRANDS[chKey].textColor }}
                      >
                        {ch.label}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-slate-600 shrink-0">
                      <span className="text-emerald-700 font-semibold">+{fmtDec(ch.posPct, 1)}%</span>
                      {' · '}
                      <span>{fmtDec(ch.netPct, 1)}%</span>
                      {' · '}
                      <span className="text-red-700 font-semibold">-{fmtDec(ch.negPct, 1)}%</span>
                      {' · '}
                      <span className="text-slate-400">({fmtInt(ch.total)})</span>
                    </span>
                  </div>
                  <div className={`w-full ${compact ? 'h-2.5' : 'h-2.5'} bg-slate-100 rounded-full overflow-hidden flex`}>
                    <div style={{ width: `${ch.posPct}%` }} className="bg-emerald-600" />
                    <div style={{ width: `${ch.netPct}%` }} className="bg-slate-400" />
                    <div style={{ width: `${ch.negPct}%` }} className="bg-red-600" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Monthly stacked bar + Net Positivity Momentum curve */}
        <div className={compact ? 'space-y-2' : 'space-y-3'}>
          <div className="flex items-center justify-between gap-2">
            <span className={`${compact ? 'text-[13.5px]' : 'text-xs'} font-semibold text-slate-700`}>
              {compact ? 'Tren Reaksi Komentar per Bulan' : 'Tren Reaksi Komentar per Bulan (Klik bulan untuk filter)'}
            </span>
            {!compact && (
              <CopyPngBtn
                svgRef={svgRef}
                title="Tren Proporsi Komentar Bulanan BRIN"
                subtitle="Persentase Positif, Netral, Negatif per bulan"
                legendLabels={[
                  { label: 'Positif', color: '#059669' },
                  { label: 'Netral', color: '#94A3B8' },
                  { label: 'Negatif', color: '#DC2626' },
                ]}
                filename="brin-sentimen-bulanan.png"
              />
            )}
          </div>

          {summary.monthlyTrend.length > 0 && (
            <svg
              ref={svgRef}
              viewBox="0 0 460 178"
              className={compact ? 'w-full h-auto max-h-[146px] select-none' : 'w-full h-auto select-none'}
              role="img"
              aria-label="Grafik batang proporsi komentar bulanan"
            >
              {summary.monthlyTrend.map((m, idx) => {
                const count = summary.monthlyTrend.length;
                const slotW = 420 / Math.max(1, count);
                const barW = Math.min(24, slotW * 0.6);
                const x = 22 + idx * slotW + (slotW - barW) / 2;
                const chartH = 118;
                const posH = (m.posPct / 100) * chartH;
                const netH = (m.netPct / 100) * chartH;
                const negH = (m.negPct / 100) * chartH;
                const isSelected =
                  selectedMonth !== 'all' &&
                  matchesPeriodFilter(m.monthKey, selectedMonth);

                return (
                  <g
                    key={m.monthKey}
                    onClick={() =>
                      onSelectMonth(
                        selectedMonth === m.monthKey ? 'all' : m.monthKey
                      )
                    }
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <rect
                        x={x - 3}
                        y={10}
                        width={barW + 6}
                        height={chartH + 4}
                        fill="#F1F5F9"
                        stroke="#0F172A"
                        strokeWidth={1.2}
                        rx={4}
                      />
                    )}
                    {/* Negatif top, Netral middle, Positif bottom */}
                    <rect
                      x={x}
                      y={12}
                      width={barW}
                      height={negH}
                      rx={2}
                      fill="#DC2626"
                    />
                    <rect
                      x={x}
                      y={12 + negH}
                      width={barW}
                      height={netH}
                      fill="#94A3B8"
                    />
                    <rect
                      x={x}
                      y={12 + negH + netH}
                      width={barW}
                      height={posH}
                      rx={2}
                      fill="#059669"
                    />
                    {/* Smile indicator dot at top of positive boundary */}
                    <circle
                      cx={x + barW / 2}
                      cy={12 + negH + netH}
                      r={2.5}
                      fill="#FFFFFF"
                      stroke="#047857"
                      strokeWidth={1.2}
                    />
                    <text
                      x={x + barW / 2}
                      y={152}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight={isSelected ? '700' : '400'}
                      fill={isSelected ? '#0F172A' : '#64748B'}
                    >
                      {m.label}
                    </text>
                  </g>
                );
              })}

              {/* Positivity Momentum Line connecting Positif boundary across months */}
              {summary.monthlyTrend.length >= 2 && (
                <path
                  d={summary.monthlyTrend
                    .map((m, idx) => {
                      const count = summary.monthlyTrend.length;
                      const slotW = 420 / Math.max(1, count);
                      const barW = Math.min(24, slotW * 0.6);
                      const cx = 22 + idx * slotW + slotW / 2;
                      const chartH = 118;
                      const posY = 12 + chartH - (m.posPct / 100) * chartH;
                      return `${idx === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${posY.toFixed(1)}`;
                    })
                    .join(' ')}
                  fill="none"
                  stroke="#047857"
                  strokeWidth={1.5}
                  strokeDasharray="3 2"
                  pointerEvents="none"
                />
              )}
            </svg>
          )}
        </div>
      </div>
    </div>
  );
};

const fmtCompactViews = (n: number): string => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace('.', ',')} jt`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1).replace('.', ',')} rb`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace('.', ',')} rb`;
  return fmtInt(n);
};

// ---------------------------------------------------------------------------
// 5B. Top Views Konten per Kanal (Podium 1, 2, 3 dalam 1 Baris Horizontal)
// ---------------------------------------------------------------------------

export const TopViewsByChannelPanel: React.FC<{
  groups: ChannelTopViewsGroup[];
  periodLabel?: string;
  variant?: 'dashboard' | 'report' | 'deck';
}> = ({ groups, periodLabel, variant = 'dashboard' }) => {

  const hasAnyViews = useMemo(
    () => groups.some((g) => g.items.length > 0),
    [groups]
  );

  const isReport = variant === 'report';
  const isDeck = variant === 'deck';

  return (
    <div className={isDeck ? 'space-y-3' : 'space-y-4'}>
      {!isReport && !isDeck && (
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Top Views Konten per Kanal
          </h3>
        </div>
      )}

      {!hasAnyViews ? (
        <p className="text-sm text-slate-500 py-6 text-center">
          Belum tersedia data penayangan (views) konten per kanal pada periode terpilih.
        </p>
      ) : (
        <div className={`grid ${isDeck ? 'grid-cols-4 gap-4' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 gap-3.5 print:gap-3'} items-stretch`}>
          {groups.map((g) => {
            const brand = SOCIAL_CHANNEL_BRANDS[g.key];
            const item1 = g.items[0];
            const item2 = g.items[1];
            const item3 = g.items[2];

            // Compute stepped podium heights: rank #1 tallest, #2 medium, #3 lowest
            const h1 = isDeck ? 96 : 80;
            const rawH2 = item2 && item1 ? Math.round((item2.views / item1.views) * (isDeck ? 84 : 72)) : 0;
            const h2 = item2 ? Math.max(isDeck ? 46 : 40, Math.min(isDeck ? 74 : 62, rawH2)) : 0;
            const rawH3 = item3 && item1 ? Math.round((item3.views / item1.views) * (isDeck ? 76 : 68)) : 0;
            const h3 = item3 ? Math.max(isDeck ? 30 : 24, Math.min(h2 ? h2 - 12 : 44, rawH3)) : 0;

            const podiumOrder = [
              { item: item2, rank: 2, heightPx: h2 },
              { item: item1, rank: 1, heightPx: h1 },
              { item: item3, rank: 3, heightPx: h3 },
            ];

            return (
              <div
                key={g.key}
                className={`relative overflow-hidden bg-white border border-slate-200 rounded-xl flex flex-col print-avoid-break ${
                  isReport
                    ? 'print:border print:border-slate-200 print:rounded-lg'
                    : ''
                }`}
              >
                <div
                  className={`${isDeck ? 'h-[4px]' : 'h-[3px]'} w-full shrink-0`}
                  style={{ background: brand.cssGradientOrPattern }}
                />

                {/* Channel Title Bar */}
                <div className={`${isDeck ? 'px-4 py-3' : 'px-3.5 py-2.5'} border-b border-slate-100 flex items-center gap-2.5`}>
                  <SocialPlatformBadge
                    channel={g.key}
                    color={g.color}
                    size={isDeck ? 'md' : 'sm'}
                  />
                  <span
                    className={`${isDeck ? 'text-[16px]' : 'text-sm print:text-[13.5px]'} font-bold truncate`}
                    style={{ color: brand.textColor }}
                  >
                    {g.label}
                  </span>
                </div>

                {g.items.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center p-5 text-xs text-slate-400 text-center">
                    Belum ada data penayangan pada kanal ini.
                  </div>
                ) : (
                  <>
                    {/* Visual Podium Stage (2 - 1 - 3) */}
                    <div className={`px-3 pt-4 pb-0 bg-slate-50/75 border-b border-slate-200/80`}>
                      <div className={`grid grid-cols-3 gap-1.5 items-end ${isDeck ? 'h-[132px]' : 'h-[112px]'}`}>
                        {podiumOrder.map((slot) => {
                          if (!slot.item) {
                            return <div key={slot.rank} className="h-full" />;
                          }
                          const isFirst = slot.rank === 1;
                          const isSecond = slot.rank === 2;
                          return (
                            <div
                              key={slot.rank}
                              className="flex flex-col items-center justify-end h-full select-none"
                            >
                              <span
                                className={`font-mono-tabular ${isDeck ? 'text-[12.5px] mb-1.5' : 'text-[10.5px] print:text-[10px] mb-1.5'} leading-none whitespace-nowrap ${
                                  isFirst
                                    ? 'font-bold'
                                    : isSecond
                                      ? 'font-semibold text-slate-700'
                                      : 'font-medium text-slate-500'
                                }`}
                                style={isFirst ? { color: brand.textColor } : undefined}
                              >
                                {fmtCompactViews(slot.item.views)}
                              </span>

                              <div
                                className="w-full rounded-t-md flex flex-col items-center justify-start pt-2"
                                style={{
                                  height: `${slot.heightPx}px`,
                                  background: isFirst
                                    ? brand.cssGradientOrPattern
                                    : isSecond
                                      ? '#CBD5E1'
                                      : '#E2E8F0',
                                }}
                              >
                                <span
                                  className={`font-display font-extrabold leading-none font-mono-tabular ${
                                    isFirst
                                      ? isDeck ? 'text-2xl text-white' : 'text-lg text-white'
                                      : isSecond
                                        ? isDeck ? 'text-lg text-slate-800' : 'text-sm text-slate-800'
                                        : isDeck ? 'text-sm text-slate-600' : 'text-xs text-slate-600'
                                  }`}
                                >
                                  {slot.rank}
                                </span>
                                {isFirst && (
                                  <span className={`mt-1 ${isDeck ? 'text-[10px]' : 'text-[8.5px]'} font-semibold uppercase tracking-wider text-white/85`}>
                                    Top 1
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Top 1, 2, 3 Content Names & Views */}
                    <div className={`${isDeck ? 'p-3.5' : 'p-3'} divide-y divide-slate-100 flex-1 flex flex-col justify-start`}>
                      {g.items.map((item) => {
                        const isFirst = item.rank === 1;
                        return (
                          <div
                            key={item.id}
                            className={`${isDeck ? 'py-2.5' : 'py-2'} first:pt-0 last:pb-0 rounded px-1 -mx-1`}
                          >
                            <div className="flex items-start gap-2">
                              <span
                                className={`font-mono-tabular ${isDeck ? 'text-[13.5px]' : 'text-[11px] print:text-[11.5px]'} font-bold shrink-0 w-4 pt-0.5 ${
                                  isFirst ? '' : 'text-slate-400'
                                }`}
                                style={isFirst ? { color: brand.textColor } : undefined}
                              >
                                {item.rank}.
                              </span>
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div
                                  className={`${isDeck ? 'text-[13.5px] leading-[1.32]' : 'text-[12px] print:text-[12px] leading-snug'} ${
                                    isFirst
                                      ? 'font-bold text-slate-900'
                                      : 'font-medium text-slate-800'
                                  }`}
                                >
                                  {item.topic}
                                </div>
                                <div className={`${isDeck ? 'text-[12px]' : 'text-[10.5px] print:text-[11px]'} text-slate-500 font-mono-tabular flex flex-wrap items-center gap-x-1.5`}>
                                  <span className="font-semibold text-slate-700">
                                    {fmtInt(item.views)} views
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.dateRaw}</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 9. Produksi dan Kawasan (Kolom BE, BF, BG/BH vs AZ)
// ---------------------------------------------------------------------------

const buildSolidPieSlicePath = (
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string => {
  const x1 = cx + r * Math.cos(startAngle);
  const y1 = cy + r * Math.sin(startAngle);
  const x2 = cx + r * Math.cos(endAngle);
  const y2 = cy + r * Math.sin(endAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
};

export const ProduksiKawasanPanel: React.FC<{
  stats: ProduksiKawasanStats;
  periodLabel?: string;
  variant?: 'dashboard' | 'report' | 'deck';
}> = ({ stats, periodLabel, variant = 'dashboard' }) => {
  const produksiSvgRef = useRef<SVGSVGElement | null>(null);
  const kawasanSvgRef = useRef<SVGSVGElement | null>(null);
  const unitShareSvgRef = useRef<SVGSVGElement | null>(null);
  const unitResponSvgRef = useRef<SVGSVGElement | null>(null);

  const [unitFilter, setUnitFilter] = useState<'all' | 'OR' | 'Kedeputian'>('all');

  const isReport = variant === 'report';
  const isDeck = variant === 'deck';

  // Pie slices for Produksi (Kolom BE)
  const prodSlices = useMemo(() => {
    const total = stats.produksiRecordedTotal;
    if (total <= 0) return [];
    let currentAngle = -Math.PI / 2;
    const cx = 115;
    const cy = 115;
    const r = 92;

    return stats.produksiItems
      .filter((it) => it.count > 0)
      .map((it, idx) => {
        const angle = (it.count / total) * Math.PI * 2;
        const startAngle = currentAngle;
        const endAngle = currentAngle + angle;
        currentAngle = endAngle;
        const midAngle = startAngle + angle / 2;
        const isFull = angle >= Math.PI * 1.999;
        return {
          ...it,
          origIdx: idx,
          isFull,
          path: isFull ? '' : buildSolidPieSlicePath(cx, cy, r, startAngle, endAngle),
          lx: isFull ? cx : cx + r * 0.62 * Math.cos(midAngle),
          ly: isFull ? cy : cy + r * 0.62 * Math.sin(midAngle),
          midAngle,
        };
      });
  }, [stats]);

  const filteredUnitShare = useMemo(
    () =>
      unitFilter === 'all'
        ? stats.unitItems
        : stats.unitItems.filter((u) => u.group === unitFilter),
    [stats.unitItems, unitFilter]
  );

  const filteredUnitRespon = useMemo(
    () =>
      unitFilter === 'all'
        ? stats.unitByAvgRespon
        : stats.unitByAvgRespon.filter((u) => u.group === unitFilter),
    [stats.unitByAvgRespon, unitFilter]
  );

  const maxKawasanPct = Math.max(1, ...stats.kawasanItems.map((k) => k.pct));
  const maxUnitSharePct = Math.max(1, ...filteredUnitShare.map((u) => u.sharePct));
  const maxUnitAvgRespon = Math.max(1, ...filteredUnitRespon.map((u) => u.avgRespon));

  // Shared horizontal bar chart geometry constants
  const displayKawasan = isDeck ? stats.kawasanItems.slice(0, 7) : stats.kawasanItems;
  const displayUnitShare = isDeck ? filteredUnitShare.slice(0, 7) : filteredUnitShare;
  const displayUnitRespon = isDeck ? filteredUnitRespon.slice(0, 7) : filteredUnitRespon;

  const barChartW = 500;
  const labelW = 114;
  const valueColW = 62;
  const plotLeft = labelW + 8;
  const plotW = barChartW - plotLeft - valueColW - 8;
  const rowStep = isDeck ? 20 : 24;
  const truncLabel = (s: string, max = 16) =>
    s.length > max ? `${s.slice(0, max - 1)}…` : s;

  const kawasanSvgH = Math.max(isDeck ? 96 : 120, displayKawasan.length * rowStep + 14);
  const unitShareSvgH = Math.max(isDeck ? 96 : 120, displayUnitShare.length * rowStep + 14);
  const unitResponSvgH = Math.max(isDeck ? 96 : 120, displayUnitRespon.length * rowStep + 14);

  return (
    <div className={isDeck ? 'space-y-4' : isReport ? 'space-y-6 print:space-y-5' : 'space-y-7'}>
      {!isReport && !isDeck && (
        <div className="border-b border-slate-100 pb-4">
          <h3 className="text-base font-semibold text-slate-900">
            9. Produksi dan Kawasan
          </h3>
        </div>
      )}

      {/* Row 1: Pie Chart Produksi + Grafik Proporsi Humas Kawasan */}
      <div className={`grid ${isDeck ? 'grid-cols-2 gap-6 divide-x' : 'grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-6 print:gap-5 lg:divide-x print:divide-x'} divide-slate-100 print-avoid-break`}>
        {/* 1. Pie Chart Proporsi Produksi */}
        <div className={`${isDeck ? 'space-y-2.5' : 'space-y-4'} min-w-0`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h4 className={isDeck ? 'text-[15px] font-bold text-slate-900' : 'text-sm font-semibold text-slate-900'}>
                Proporsi Skema Produksi Konten
              </h4>
            </div>
            {!isDeck && stats.produksiRecordedTotal > 0 && (
              <CopyPngBtn
                svgRef={produksiSvgRef}
                title="Proporsi Skema Produksi Konten BRIN"
                subtitle={`Internal, Kolaborasi, dan Eksternal · ${periodLabel || 'periode aktif'}`}
                legendLabels={stats.produksiItems.map((i) => ({
                  label: `${i.label} (${fmtDec(i.pct, 1)}%)`,
                  color: i.color,
                }))}
                filename="brin-proporsi-skema-produksi.png"
              />
            )}
          </div>

          {stats.produksiRecordedTotal === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Belum ada data skema produksi pada periode terpilih.
            </p>
          ) : (
            <div className={`flex flex-col sm:flex-row print:flex-row items-center ${isDeck ? 'gap-5' : 'gap-5'}`}>
              <div className="shrink-0">
                <svg
                  ref={produksiSvgRef}
                  viewBox="0 0 230 230"
                  className={isDeck ? 'w-[152px] h-[152px] select-none' : 'w-48 h-48 print:w-44 print:h-44 select-none'}
                  role="img"
                  aria-label="Pie chart proporsi produksi Internal, Kolaborasi, dan Eksternal"
                >
                  {prodSlices.map((s) => {
                    return (
                      <g key={s.key}>
                        {s.isFull ? (
                          <circle
                            cx={115}
                            cy={115}
                            r={92}
                            fill={s.color}
                            stroke="#FFFFFF"
                            strokeWidth={2}
                          />
                        ) : (
                          <path
                            d={s.path}
                            fill={s.color}
                            stroke="#FFFFFF"
                            strokeWidth={2.5}
                          />
                        )}
                        {s.pct >= 5.5 && (
                          <text
                            x={s.lx}
                            y={s.ly + 4}
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight="700"
                            fill="#FFFFFF"
                          >
                            {fmtDec(s.pct, 1)}%
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="flex-1 min-w-0 w-full divide-y divide-slate-100">
                {stats.produksiItems.map((item) => {
                  return (
                    <div
                      key={item.key}
                      className={`${isDeck ? 'py-1.5' : 'py-2.5'} first:pt-0 last:pb-0 flex items-start justify-between gap-3 rounded px-1.5 -mx-1.5`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={`${isDeck ? 'w-3 h-3' : 'w-2.5 h-2.5'} rounded-xs shrink-0 mt-1`}
                          style={{ backgroundColor: item.color }}
                        />
                        <div className="min-w-0">
                          <div className={`${isDeck ? 'text-[14.5px]' : 'text-xs'} font-semibold text-slate-900`}>
                            {item.label}
                          </div>
                          {!isDeck && (
                            <div className="text-[11px] text-slate-500 leading-snug">
                              {item.description}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="text-right font-mono-tabular shrink-0">
                        <div className={`${isDeck ? 'text-[16px]' : 'text-sm'} font-bold text-slate-900`}>
                          {fmtDec(item.pct, 1)}%
                        </div>
                        {!isDeck && (
                          <div className="text-[11px] text-slate-500">
                            {fmtInt(item.count)} konten
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 2. Kontribusi Humas Kawasan — Hanya Proporsi Persen */}
        <div className={`${isDeck ? 'space-y-2.5 pl-6' : 'space-y-4 pt-5 border-t border-slate-100 lg:pt-0 lg:border-t-0 lg:pl-6 print:pt-0 print:border-t-0 print:pl-5'} min-w-0`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h4 className={isDeck ? 'text-[15px] font-bold text-slate-900' : 'text-sm font-semibold text-slate-900'}>
                Kontribusi Humas Kawasan dalam Produksi
              </h4>
            </div>
            {!isDeck && stats.kawasanItems.length > 0 && (
              <CopyPngBtn
                svgRef={kawasanSvgRef}
                title="Proporsi Kontribusi Humas Kawasan"
                subtitle={`Persentase keterlibatan kawasan dalam produksi konten · ${periodLabel || 'periode aktif'}`}
                filename="brin-kontribusi-kawasan-persen.png"
              />
            )}
          </div>

          {stats.kawasanItems.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Belum ada data humas kawasan pada periode terpilih.
            </p>
          ) : (
            <svg
              ref={kawasanSvgRef}
              viewBox={`0 0 ${barChartW} ${kawasanSvgH}`}
              className={isDeck ? 'w-full h-auto max-h-[158px] select-none' : 'w-full h-auto select-none'}
              role="img"
              aria-label="Grafik proporsi persentase kontribusi produksi konten per humas kawasan"
            >
              {displayKawasan.map((k, idx) => {
                const y = (isDeck ? 5 : 10) + idx * rowStep;
                const barW = Math.max(4, (k.pct / maxKawasanPct) * plotW);
                const isTop = idx === 0;
                return (
                  <g key={k.name}>
                    <text
                      x={labelW}
                      y={y + 13}
                      textAnchor="end"
                      fontSize={isDeck ? '12.5' : '11'}
                      fontWeight={isTop ? '700' : '500'}
                      fill={isTop ? '#0F172A' : '#334155'}
                    >
                      {truncLabel(k.name)}
                    </text>
                    <rect
                      x={plotLeft}
                      y={y + 3}
                      width={plotW}
                      height={12}
                      rx={2}
                      fill="#F1F5F9"
                    />
                    <rect
                      x={plotLeft}
                      y={y + 3}
                      width={barW}
                      height={12}
                      rx={2}
                      fill={isTop ? '#064CFA' : '#3B82F6'}
                    />
                    <text
                      x={barChartW - 4}
                      y={y + 13}
                      textAnchor="end"
                      fontSize="11"
                      fontWeight="700"
                      fill="#0F172A"
                    >
                      {fmtDec(k.pct, 1)}%
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>

      {/* Row 2: Organisasi Riset & Kedeputian (Kolom BG / BH vs Kolom AZ) */}
      <div className={`${isDeck ? 'pt-3.5 space-y-2.5' : 'pt-5 space-y-4'} border-t border-slate-100 print-avoid-break`}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h4 className={isDeck ? 'text-[15px] font-bold text-slate-900' : 'text-sm font-semibold text-slate-900'}>
              Proporsi Konten &amp; Rata-Rata Respon per Organisasi Riset / Kedeputian
            </h4>
            <div className={`${isDeck ? 'mt-0 text-[12.5px]' : 'mt-1 text-[11px]'} flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500`}>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#064CFA] inline-block" />
                <span>Organisasi Riset</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0D9488] inline-block" />
                <span>Kedeputian</span>
              </span>
            </div>
          </div>

          {!isReport && !isDeck && stats.unitItems.length > 0 && (
            <div
              className="no-print flex items-center gap-1 p-0.5 bg-slate-100 rounded-md self-start sm:self-auto"
              role="group"
              aria-label="Filter jenis unit Organisasi Riset atau Kedeputian"
            >
              {(
                [
                  { id: 'all', label: 'Semua (OR & Kedeputian)' },
                  { id: 'OR', label: 'Organisasi Riset' },
                  { id: 'Kedeputian', label: 'Kedeputian' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setUnitFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    unitFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {stats.unitItems.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            Belum ada data Organisasi Riset atau Kedeputian pada periode terpilih.
          </p>
        ) : (
          <div className={`grid ${isDeck ? 'grid-cols-2 gap-6 divide-x' : 'grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-6 print:gap-5 lg:divide-x print:divide-x'} divide-slate-100`}>
            {/* 3A. Jumlah Konten (%) vs OR/Kedeputian */}
            <div className={`${isDeck ? 'space-y-1.5' : 'space-y-3'} min-w-0`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className={`${isDeck ? 'text-[13.5px]' : 'text-xs'} font-semibold text-slate-800`}>
                    Proporsi Produksi Konten vs OR / Kedeputian (%)
                  </div>
                </div>
                {!isDeck && (
                  <CopyPngBtn
                    svgRef={unitShareSvgRef}
                    title="Proporsi Produksi Konten per OR & Kedeputian"
                    subtitle={`Persentase kontribusi unit · ${periodLabel || 'periode aktif'}`}
                    legendLabels={[
                      { label: 'Organisasi Riset', color: '#064CFA' },
                      { label: 'Kedeputian', color: '#0D9488' },
                    ]}
                    filename="brin-proporsi-or-kedeputian.png"
                  />
                )}
              </div>

              <svg
                ref={unitShareSvgRef}
                viewBox={`0 0 ${barChartW} ${unitShareSvgH}`}
                className={isDeck ? 'w-full h-auto max-h-[158px] select-none' : 'w-full h-auto select-none'}
                role="img"
                aria-label="Grafik proporsi persentase produksi konten per OR dan Kedeputian"
              >
                {displayUnitShare.map((u, idx) => {
                  const y = (isDeck ? 5 : 8) + idx * rowStep;
                  const barW = Math.max(4, (u.sharePct / maxUnitSharePct) * plotW);
                  const barColor = u.group === 'OR' ? '#064CFA' : '#0D9488';
                  return (
                    <g key={`${u.group}-${u.name}`}>
                      <text
                        x={labelW}
                        y={y + 13}
                        textAnchor="end"
                        fontSize={isDeck ? '12' : '10.5'}
                        fontWeight={idx === 0 ? '700' : '500'}
                        fill={idx === 0 ? '#0F172A' : '#334155'}
                      >
                        {truncLabel(u.name)}
                      </text>
                      <rect
                        x={plotLeft}
                        y={y + 3}
                        width={plotW}
                        height={12}
                        rx={2}
                        fill="#F1F5F9"
                      />
                      <rect
                        x={plotLeft}
                        y={y + 3}
                        width={barW}
                        height={12}
                        rx={2}
                        fill={barColor}
                      />
                      <text
                        x={barChartW - 4}
                        y={y + 13}
                        textAnchor="end"
                        fontSize={isDeck ? '12' : '10.5'}
                        fontWeight="700"
                        fill="#0F172A"
                      >
                        {fmtDec(u.sharePct, 1)}%
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* 3B. Rata-rata Respon vs OR/Kedeputian */}
            <div className={`${isDeck ? 'space-y-1.5 pl-6' : 'space-y-3 pt-5 border-t border-slate-100 lg:pt-0 lg:border-t-0 lg:pl-6 print:pt-0 print:border-t-0 print:pl-5'} min-w-0`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className={`${isDeck ? 'text-[13.5px]' : 'text-xs'} font-semibold text-slate-800`}>
                    Rata-Rata Respon Audiens vs OR / Kedeputian
                  </div>
                </div>
                {!isDeck && (
                  <CopyPngBtn
                    svgRef={unitResponSvgRef}
                    title="Rata-Rata Respon Audiens per OR & Kedeputian"
                    subtitle={`Rata-rata interaksi per unit · ${periodLabel || 'periode aktif'}`}
                    legendLabels={[
                      { label: 'Organisasi Riset', color: '#064CFA' },
                      { label: 'Kedeputian', color: '#0D9488' },
                    ]}
                    filename="brin-rata-respon-or-kedeputian.png"
                  />
                )}
              </div>

              <svg
                ref={unitResponSvgRef}
                viewBox={`0 0 ${barChartW} ${unitResponSvgH}`}
                className={isDeck ? 'w-full h-auto max-h-[158px] select-none' : 'w-full h-auto select-none'}
                role="img"
                aria-label="Grafik rata-rata respon audiens per OR dan Kedeputian"
              >
                {displayUnitRespon.map((u, idx) => {
                  const y = (isDeck ? 5 : 8) + idx * rowStep;
                  const barW = Math.max(4, (u.avgRespon / maxUnitAvgRespon) * plotW);
                  const barColor = u.group === 'OR' ? '#064CFA' : '#0D9488';
                  return (
                    <g key={`${u.group}-${u.name}`}>
                      <text
                        x={labelW}
                        y={y + 13}
                        textAnchor="end"
                        fontSize={isDeck ? '12' : '10.5'}
                        fontWeight={idx === 0 ? '700' : '500'}
                        fill={idx === 0 ? '#0F172A' : '#334155'}
                      >
                        {truncLabel(u.name)}
                      </text>
                      <rect
                        x={plotLeft}
                        y={y + 3}
                        width={plotW}
                        height={12}
                        rx={2}
                        fill="#F1F5F9"
                      />
                      <rect
                        x={plotLeft}
                        y={y + 3}
                        width={barW}
                        height={12}
                        rx={2}
                        fill={barColor}
                      />
                      <text
                        x={barChartW - 4}
                        y={y + 13}
                        textAnchor="end"
                        fontSize={isDeck ? '12' : '10.5'}
                        fontWeight="700"
                        fill="#0F172A"
                      >
                        {fmtInt(u.avgRespon)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Modal Tren Postingan per Hari / Minggu / Bulan (4 Kanal)
// ---------------------------------------------------------------------------

export const PostTrendLineChartModal: React.FC<{
  rows: RawContentRow[];
  periodLabel: string;
  onClose: () => void;
}> = ({ rows, periodLabel, onClose }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [granularity, setGranularity] = useState<FollowerGranularity>('monthly');
  const [focusedChannel, setFocusedChannel] = useState<SocialChannelKey | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const series: PostTrendPoint[] = useMemo(
    () => computePostTrendSeries(rows, granularity),
    [rows, granularity]
  );

  const channelTotals = useMemo(() => {
    const totals: Record<SocialChannelKey, number> = {
      ig: 0,
      tiktok: 0,
      x: 0,
      fb: 0,
    };
    let grand = 0;
    for (const pt of series) {
      totals.ig += pt.ig;
      totals.tiktok += pt.tiktok;
      totals.x += pt.x;
      totals.fb += pt.fb;
      grand += pt.ig + pt.tiktok + pt.x + pt.fb;
    }
    return CHANNEL_SERIES_META.map((ch) => ({
      ...ch,
      total: totals[ch.key],
      pct: grand > 0 ? (totals[ch.key] / grand) * 100 : 0,
      avg: series.length > 0 ? totals[ch.key] / series.length : 0,
    }));
  }, [series]);

  const activeChannels = useMemo(
    () =>
      focusedChannel
        ? CHANNEL_SERIES_META.filter((c) => c.key === focusedChannel)
        : CHANNEL_SERIES_META,
    [focusedChannel]
  );

  const geom = useMemo(() => {
    const W = 760;
    const H = 300;
    const padL = 48;
    const padR = 46;
    const padT = 20;
    const padB = 38;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baseY = padT + plotH;

    let maxVal = 0;
    for (const pt of series) {
      for (const ch of activeChannels) {
        if (pt[ch.key] > maxVal) maxVal = pt[ch.key];
      }
    }
    const yMax = Math.max(4, Math.ceil((maxVal * 1.15) / 2) * 2);

    const xFor = (idx: number) =>
      series.length <= 1
        ? padL + plotW / 2
        : padL + (idx / (series.length - 1)) * plotW;
    const yFor = (val: number) => baseY - (val / yMax) * plotH;

    const tickCount = 4;
    const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => {
      const val = Math.round((yMax / tickCount) * i);
      return { val, y: yFor(val) };
    });

    const step =
      series.length <= 12
        ? 1
        : Math.max(1, Math.ceil(series.length / 10));

    const lines = activeChannels.map((ch) => {
      const pts = series.map((pt, idx) => ({
        idx,
        x: xFor(idx),
        y: yFor(pt[ch.key]),
        val: pt[ch.key],
      }));
      const d = pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      const areaD =
        pts.length >= 2
          ? `${d} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`
          : '';
      return { ...ch, pts, d, areaD };
    });

    const endLabels = lines
      .filter((l) => l.pts.length > 0)
      .map((l) => {
        const last = l.pts[l.pts.length - 1];
        return {
          key: l.key,
          tag: l.tag,
          color: l.color,
          x: last.x + 8,
          y: last.y,
        };
      })
      .sort((a, b) => a.y - b.y);

    const minGap = 13;
    for (let i = 1; i < endLabels.length; i++) {
      if (endLabels[i].y - endLabels[i - 1].y < minGap) {
        endLabels[i].y = endLabels[i - 1].y + minGap;
      }
    }
    for (let i = endLabels.length - 1; i >= 0; i--) {
      if (endLabels[i].y > baseY) {
        endLabels[i].y = baseY;
        if (i > 0 && endLabels[i].y - endLabels[i - 1].y < minGap) {
          endLabels[i - 1].y = endLabels[i].y - minGap;
        }
      }
    }

    return { W, H, padL, padR, padT, plotW, baseY, yTicks, step, xFor, lines, endLabels };
  }, [series, activeChannels]);

  const hoveredPoint =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < series.length
      ? series[hoveredIdx]
      : null;

  const granularityLabel =
    granularity === 'daily'
      ? 'Harian'
      : granularity === 'weekly'
        ? 'Mingguan'
        : 'Bulanan';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-trend-modal-title"
    >
      <div
        className="relative overflow-hidden bg-white border border-slate-200 rounded-xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="h-[3px] w-full shrink-0"
          style={{
            background:
              'linear-gradient(90deg, #F58529 0%, #DD2A7B 35%, #18181B 68%, #1877F2 100%)',
          }}
        />

        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3
              id="post-trend-modal-title"
              className="text-base sm:text-lg font-semibold text-slate-900"
            >
              Tren Postingan per Kanal ({granularityLabel})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {periodLabel} · Arahkan kursor pada grafik untuk melihat jumlah unggahan tiap kanal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
              role="group"
              aria-label="Granularitas Tren Postingan"
            >
              {(
                [
                  { key: 'daily', label: 'Harian' },
                  { key: 'weekly', label: 'Mingguan' },
                  { key: 'monthly', label: 'Bulanan' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setHoveredIdx(null);
                    setGranularity(opt.key);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                    granularity === opt.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <CopyPngBtn
              svgRef={svgRef}
              title={`Tren Postingan per Kanal (${granularityLabel})`}
              subtitle={`Distribusi jumlah unggahan 4 kanal · ${periodLabel}`}
              legendLabels={activeChannels.map((c) => ({
                label: c.short,
                color: c.color,
              }))}
              filename={`brin-tren-postingan-${granularity}.png`}
            />

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
              aria-label="Tutup pop-up tren postingan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Interactive channel filter summary cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {channelTotals.map((ch) => {
              const isFocused = focusedChannel === ch.key;
              const isDimmed = focusedChannel !== null && !isFocused;
              const brand = SOCIAL_CHANNEL_BRANDS[ch.key];
              return (
                <button
                  key={`pt-card-${ch.key}`}
                  type="button"
                  onClick={() =>
                    setFocusedChannel((prev) => (prev === ch.key ? null : ch.key))
                  }
                  className={`text-left border rounded-lg px-3.5 py-2.5 transition-colors ${
                    isFocused
                      ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  } ${isDimmed ? 'opacity-50' : 'opacity-100'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <SocialPlatformBadge
                        channel={ch.key}
                        color={ch.color}
                        size="sm"
                      />
                      <span
                        className="text-xs font-bold truncate"
                        style={{ color: brand.textColor }}
                      >
                        {ch.short}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono-tabular text-slate-500 shrink-0">
                      {fmtDec(ch.pct, 1)}%
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-lg font-bold font-mono-tabular text-slate-900">
                      {fmtInt(ch.total)}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono-tabular">
                      ~{fmtDec(ch.avg, 1)}/{granularity === 'daily' ? 'hr' : granularity === 'weekly' ? 'mg' : 'bln'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {series.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-500">
              Belum ada data postingan pada periode ini.
            </div>
          ) : (
            <div
              className="relative"
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <svg
                ref={svgRef}
                viewBox={`0 0 ${geom.W} ${geom.H}`}
                className="w-full h-auto max-h-[340px] select-none overflow-visible"
                role="img"
                aria-label={`Grafik garis tren postingan ${granularityLabel} untuk 4 kanal`}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (rect.width <= 0 || series.length === 0) return;
                  const svgX = ((e.clientX - rect.left) / rect.width) * geom.W;
                  if (series.length === 1) {
                    setHoveredIdx(0);
                    return;
                  }
                  const ratio = (svgX - geom.padL) / geom.plotW;
                  const clamped = Math.max(0, Math.min(1, ratio));
                  setHoveredIdx(Math.round(clamped * (series.length - 1)));
                }}
              >
                <defs>
                  <linearGradient id="post-trend-ig" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#F58529" />
                    <stop offset="35%" stopColor="#E1306C" />
                    <stop offset="68%" stopColor="#DD2A7B" />
                    <stop offset="100%" stopColor="#8134AF" />
                  </linearGradient>
                  {CHANNEL_SERIES_META.map((ch) => (
                    <linearGradient
                      key={`pt-grad-${ch.key}`}
                      id={`post-trend-grad-${ch.key}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0%" stopColor={ch.color} stopOpacity="0.14" />
                      <stop offset="100%" stopColor={ch.color} stopOpacity="0.01" />
                    </linearGradient>
                  ))}
                </defs>

                {geom.yTicks.map((t, i) => (
                  <g key={`pt-y-${i}`}>
                    <line
                      x1={geom.padL}
                      x2={geom.W - geom.padR}
                      y1={t.y}
                      y2={t.y}
                      stroke={i === 0 ? '#94A3B8' : '#E2E8F0'}
                      strokeDasharray={i === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={geom.padL - 8}
                      y={t.y + 4}
                      textAnchor="end"
                      fontSize="10.5"
                      fill="#64748B"
                    >
                      {fmtInt(t.val)}
                    </text>
                  </g>
                ))}

                {geom.lines.map((l) =>
                  l.areaD && focusedChannel === l.key ? (
                    <path
                      key={`pt-area-${l.key}`}
                      d={l.areaD}
                      fill={`url(#post-trend-grad-${l.key})`}
                      opacity={0.9}
                    />
                  ) : null
                )}

                {hoveredIdx !== null && (
                  <line
                    x1={geom.xFor(hoveredIdx)}
                    x2={geom.xFor(hoveredIdx)}
                    y1={geom.padT}
                    y2={geom.baseY}
                    stroke="#94A3B8"
                    strokeWidth={1.2}
                    strokeDasharray="4 3"
                  />
                )}

                {geom.lines.map((l) => {
                  const isIg = l.key === 'ig';
                  const isTikTok = l.key === 'tiktok';
                  const strokePaint = isIg
                    ? 'url(#post-trend-ig)'
                    : isTikTok
                      ? '#18181B'
                      : l.color;
                  return (
                    <g key={`pt-line-${l.key}`}>
                      {l.d && l.pts.length >= 2 && (
                        <>
                          <path
                            d={l.d}
                            fill="none"
                            stroke={strokePaint}
                            strokeWidth={isTikTok ? 3.2 : 2.5}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          {isTikTok && (
                            <path
                              d={l.d}
                              fill="none"
                              stroke="#FFFFFF"
                              strokeWidth={1.3}
                              strokeDasharray="5 4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          )}
                        </>
                      )}
                      {l.pts.map((pt) => {
                        const isHovered = hoveredIdx === pt.idx;
                        const showDot = isHovered || l.pts.length <= 16;
                        if (!showDot) return null;
                        return (
                          <g key={`pt-dot-${l.key}-${pt.idx}`}>
                            {isHovered && (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={7}
                                fill={isIg ? '#DD2A7B' : l.color}
                                opacity={0.18}
                              />
                            )}
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={isHovered ? 4.5 : 2.8}
                              fill={isTikTok ? '#18181B' : '#FFFFFF'}
                              stroke={isTikTok ? '#18181B' : l.color}
                              strokeWidth={isHovered ? 2.2 : 1.7}
                            />
                            {isTikTok && (
                              <circle cx={pt.x} cy={pt.y} r={1.1} fill="#FFFFFF" />
                            )}
                          </g>
                        );
                      })}
                    </g>
                  );
                })}

                {geom.endLabels.map((lbl) => (
                  <text
                    key={`pt-tag-${lbl.key}`}
                    x={lbl.x}
                    y={lbl.y + 4}
                    fontSize="10.5"
                    fontWeight="700"
                    fill={lbl.color}
                  >
                    {lbl.tag}
                  </text>
                ))}

                {series.map((pt, idx) => {
                  const isLast = idx === series.length - 1;
                  if (idx % geom.step !== 0 && !isLast) return null;
                  return (
                    <text
                      key={`pt-x-${pt.key}`}
                      x={geom.xFor(idx)}
                      y={geom.baseY + 20}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight={hoveredIdx === idx ? '700' : '500'}
                      fill={hoveredIdx === idx ? '#0F172A' : '#64748B'}
                    >
                      {pt.label}
                    </text>
                  );
                })}
              </svg>

              {hoveredPoint && hoveredIdx !== null && (() => {
                const xPct = (geom.xFor(hoveredIdx) / geom.W) * 100;
                const alignRight = xPct > 62;
                return (
                  <div
                    className="no-print pointer-events-none absolute top-3 z-20 w-56 rounded-lg border border-slate-200 bg-white/95 backdrop-blur-xs shadow-lg p-3 space-y-2"
                    style={
                      alignRight
                        ? { right: `calc(${Math.max(2, 100 - xPct)}% + 12px)` }
                        : { left: `calc(${Math.max(2, xPct)}% + 12px)` }
                    }
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                      <span className="text-xs font-bold text-slate-900">
                        {hoveredPoint.label}
                      </span>
                      <span className="text-[10px] font-medium text-slate-500 font-mono-tabular">
                        Total: {fmtInt(hoveredPoint.ig + hoveredPoint.tiktok + hoveredPoint.x + hoveredPoint.fb)}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {activeChannels.map((ch) => {
                        const brand = SOCIAL_CHANNEL_BRANDS[ch.key];
                        return (
                          <div
                            key={`pt-tip-${ch.key}`}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  background: brand.cssFill,
                                  border: brand.isMonochromeBW
                                    ? '1px solid #18181B'
                                    : undefined,
                                }}
                              />
                              <span className="font-medium text-slate-700 truncate">
                                {ch.short}
                              </span>
                            </div>
                            <span className="font-mono-tabular font-bold text-slate-900">
                              {fmtInt(hoveredPoint[ch.key])} post
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500">
            Klik kartu kanal di atas untuk menyorot satu kanal tertentu.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};

