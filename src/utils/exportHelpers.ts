import { DailyBriefTopic, MediaItem } from '../types/monitoring';

export const sanitizeHttpUrl = (rawUrl?: string | null): string => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return '';
  } catch {
    return '';
  }
};

export const copyTextToClipboard = async (text: string): Promise<boolean> => {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to textarea fallback
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
};

export interface CopyChartOptions {
  svgElement: SVGSVGElement;
  title: string;
  subtitle?: string;
  legendLabels?: Array<{ label: string; color: string }>;
  filename?: string;
}

export const copyChartSvgToClipboardOrDownload = async ({
  svgElement,
  title,
  subtitle,
  legendLabels = [],
  filename = 'grafik-brin-monitoring.png',
}: CopyChartOptions): Promise<'copied' | 'downloaded' | 'failed'> => {
  try {
    const clone = svgElement.cloneNode(true) as SVGSVGElement;
    const viewBox = svgElement.getAttribute('viewBox');
    let svgW = 760;
    let svgH = 240;

    if (viewBox) {
      const parts = viewBox.split(/\s+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        svgW = parts[2];
        svgH = parts[3];
      }
    } else {
      const rect = svgElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        svgW = rect.width;
        svgH = rect.height;
      }
    }

    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(svgW));
    clone.setAttribute('height', String(svgH));

    // Inline computed font family for SVG text elements so canvas renders crisply
    clone.querySelectorAll('text').forEach((txt) => {
      txt.setAttribute('font-family', 'ui-monospace, SFMono-Regular, Menlo, sans-serif');
      if (!txt.getAttribute('fill')) {
        txt.setAttribute('fill', '#64748B');
      }
    });

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(clone);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);

    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = (e) => reject(e);
      img.src = svgUrl;
    });

    const scale = 2;
    const padX = 28;
    const headerH = subtitle ? 64 : 46;
    const legendH = legendLabels.length > 0 ? 28 : 0;
    const footerH = 26;
    const canvasW = svgW + padX * 2;
    const canvasH = headerH + legendH + svgH + footerH + 16;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW * scale;
    canvas.height = canvasH * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      URL.revokeObjectURL(svgUrl);
      return 'failed';
    }

    ctx.scale(scale, scale);

    // Background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Subtle border
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, canvasW - 1, canvasH - 1);

    // Title
    ctx.fillStyle = '#0F172A';
    ctx.font = '600 15px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(title, padX, 28);

    if (subtitle) {
      ctx.fillStyle = '#64748B';
      ctx.font = '400 12px "DM Sans", Arial, sans-serif';
      ctx.fillText(subtitle, padX, 46);
    }

    // Legend
    if (legendLabels.length > 0) {
      let lx = padX;
      const ly = headerH + 8;
      ctx.font = '500 11px "DM Sans", Arial, sans-serif';
      for (const item of legendLabels) {
        ctx.fillStyle = item.color;
        ctx.fillRect(lx, ly - 5, 12, 3);
        ctx.fillStyle = '#475569';
        ctx.fillText(item.label, lx + 17, ly);
        lx += ctx.measureText(item.label).width + 38;
      }
    }

    // Draw SVG chart
    ctx.drawImage(img, padX, headerH + legendH, svgW, svgH);
    URL.revokeObjectURL(svgUrl);

    // Footer attribution
    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 10px "DM Sans", Arial, sans-serif';
    ctx.fillText(
      'BRIN Media Monitoring · Tim Produksi Media Sosial BRIN',
      padX,
      canvasH - 10
    );

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png')
    );
    if (!pngBlob) return 'failed';

    if (
      navigator.clipboard &&
      typeof ClipboardItem !== 'undefined' &&
      window.isSecureContext
    ) {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': pngBlob }),
        ]);
        return 'copied';
      } catch {
        // Fallback to download if clipboard write for PNG is blocked by iframe policy
      }
    }

    const dlUrl = URL.createObjectURL(pngBlob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(dlUrl);
    return 'downloaded';
  } catch {
    return 'failed';
  }
};

const fmtPct = (n: number): string => `${n.toFixed(1).replace('.', ',')}%`;

export const formatDailyAnalysisCopyText = (params: {
  dateDisplay: string;
  signalLevel: string;
  positiveNeutralPct: number;
  negativePct: number;
  beritaCount: number;
  medsosCount: number;
  summarySentence: string;
  prominentIssue?: {
    topic: string;
    count: number;
    uniqueMediaCount: number;
    description: string;
  };
  topMedia?: Array<{ name: string; count: number }>;
  topSocialPlatforms?: Array<{ name: string; count: number }>;
  positiveSummary?: { berita: string; medsos: string };
  negativeSummary?: { berita: string; medsos: string };
  toneCounts?: { Positif: number; Netral: number; Negatif: number };
  tonePercentages?: { Positif: number; Netral: number; Negatif: number };
  triggeredRuleTitles: string[];
  isCrisisDismissed?: boolean;
  originalSignalLevel?: string;
  topTopics: DailyBriefTopic[];
  recommendations?: string[];
  highlightsBerita?: MediaItem[];
  highlightsMedsos?: MediaItem[];
}): string => {
  const lines: string[] = [
    `ANALISIS HARIAN MEDIA BRIN — ${params.dateDisplay}`,
    `Volume: ${params.beritaCount} Berita, ${params.medsosCount} Konten Media Sosial`,
  ];

  if (params.tonePercentages && params.toneCounts) {
    lines.push(
      `Persentase Sentimen: Positif ${fmtPct(params.tonePercentages.Positif)} (${params.toneCounts.Positif}) | Netral ${fmtPct(params.tonePercentages.Netral)} (${params.toneCounts.Netral}) | Negatif ${fmtPct(params.tonePercentages.Negatif)} (${params.toneCounts.Negatif})`
    );
  }

  const crisisLabel = params.isCrisisDismissed
    ? `${params.signalLevel} (Terverifikasi Manual · Tidak Terjadi Krisis)`
    : params.signalLevel;

  lines.push(
    `Status Krisis: ${crisisLabel} (Positif+Netral ${fmtPct(params.positiveNeutralPct)} | Negatif ${fmtPct(params.negativePct)})`
  );

  if (!params.isCrisisDismissed && params.triggeredRuleTitles.length > 0) {
    lines.push(
      `Indikator Krisis RapidMiner Terpicu: ${params.triggeredRuleTitles.join('; ')}`
    );
  }

  if (params.prominentIssue) {
    lines.push(
      '',
      `Isu Paling Menonjol: ${params.prominentIssue.topic}.`,
      params.prominentIssue.description
    );
  } else {
    lines.push('', 'Ringkasan:', params.summarySentence);
  }

  if (params.topMedia && params.topMedia.length > 0) {
    lines.push(
      '',
      `Media Berita Teraktif: ${params.topMedia
        .map((m) => `${m.name} (${m.count} berita)`)
        .join(', ')}`
    );
  }

  if (params.topSocialPlatforms && params.topSocialPlatforms.length > 0) {
    lines.push(
      `Media Sosial Teraktif: ${params.topSocialPlatforms
        .map((p) => `${p.name} (${p.count} konten)`)
        .join(', ')}`
    );
  }

  if (params.positiveSummary) {
    lines.push(
      '',
      'Risalah Sentimen Positif:',
      `- ${params.positiveSummary.berita}`,
      `- ${params.positiveSummary.medsos}`
    );
  }

  if (params.negativeSummary) {
    lines.push(
      '',
      'Risalah Sentimen Negatif:',
      `- ${params.negativeSummary.berita}`,
      `- ${params.negativeSummary.medsos}`
    );
  }

  if (params.topTopics.length > 0) {
    lines.push('', 'Klaster Topik Dominan:');
    for (const t of params.topTopics) {
      const mediaInfo =
        t.uniqueBeritaMediaCount > 0
          ? `${t.uniqueBeritaMediaCount} media berita`
          : `${t.uniqueMediaCount} kanal`;
      lines.push(`- ${t.topic}: ${mediaInfo} (${t.count} item)`);
    }
  }

  if (params.recommendations && params.recommendations.length > 0) {
    lines.push('', 'Rekomendasi:');
    params.recommendations.forEach((rec, idx) => {
      lines.push(`${idx + 1}. ${rec}`);
    });
  }

  if (params.highlightsBerita && params.highlightsBerita.length > 0) {
    lines.push('', `Sorotan ${params.highlightsBerita.length} Judul Berita:`);
    params.highlightsBerita.forEach((b, idx) => {
      lines.push(`${idx + 1}. [${b.source} | ${b.tone}] ${b.title}`);
    });
  }

  if (params.highlightsMedsos && params.highlightsMedsos.length > 0) {
    lines.push('', `Sorotan ${params.highlightsMedsos.length} Konten Media Sosial:`);
    params.highlightsMedsos.forEach((m, idx) => {
      const acct = m.author !== '-' ? ` · ${m.author}` : '';
      lines.push(`${idx + 1}. [${m.source}${acct} | ${m.tone}] ${m.title}`);
    });
  }

  lines.push(
    '',
    '_Pantauan dan analisis oleh Tim Produksi Media Sosial BRIN_',
    'Selengkapnya pada dashboard utama'
  );
  return lines.join('\n');
};

export const formatPerformaLaporanCopyText = (params: {
  periodLabel: string;
  sections: Array<{
    id?: string;
    number: string;
    title: string;
    narrative: string;
    metaNote?: string;
  }>;
  top3Posts: Array<{
    rank: number;
    topic: string;
    category: string;
    dateRaw: string;
    totalRespon: number;
  }>;
  topViewsByChannel?: Array<{
    label: string;
    totalChannelViews: number;
    items: Array<{
      rank: number;
      topic: string;
      category: string;
      dateRaw: string;
      views: number;
    }>;
  }>;
  produksiKawasan?: {
    produksiItems: Array<{ label: string; pct: number; count: number }>;
    kawasanItems: Array<{ name: string; pct: number }>;
    unitItems: Array<{ name: string; group: string; sharePct: number }>;
    unitByAvgRespon: Array<{ name: string; group: string; avgRespon: number }>;
  };
  positivePointers?: string[];
  negativePointers?: string[];
  annualEngagement?: {
    totalPosts: number;
    totalViews: number;
    combined: { current: number; baseline: number; diffPct: number; ratioPct: number };
    items: Array<{
      label: string;
      current: number;
      baseline: number;
      diffPct: number;
      ratioPct: number;
    }>;
  };
}): string => {
  const fmtN = (n: number) => Math.round(n).toLocaleString('id-ID');
  const fmtP = (n: number) => n.toFixed(1).replace('.', ',');
  const fmtSignedP = (n: number) => `${n >= 0 ? '+' : ''}${fmtP(n)}%`;

  const lines: string[] = [
    `LAPORAN PERFORMA KONTEN & MONITOR EKSTERNAL BRIN`,
    `Periode Analisis: ${params.periodLabel}`,
    '',
  ];

  if (params.annualEngagement) {
    const ae = params.annualEngagement;
    lines.push('RINGKASAN CAPAIAN INTERAKSI TAHUNAN (vs 2025)');
    lines.push(
      `Total Interaksi: ${fmtN(ae.combined.current)} (${fmtSignedP(ae.combined.diffPct)} vs 2025 | Capaian ${fmtP(ae.combined.ratioPct)}% dari ${fmtN(ae.combined.baseline)})`
    );
    for (const item of ae.items) {
      lines.push(
        `- ${item.label}: ${fmtN(item.current)} (${fmtSignedP(item.diffPct)} vs 2025 | Capaian ${fmtP(item.ratioPct)}% dari ${fmtN(item.baseline)})`
      );
    }
    if (ae.totalPosts > 0 || ae.totalViews > 0) {
      lines.push(
        `Total Unggahan: ${fmtN(ae.totalPosts)} · Total Penayangan: ${fmtN(ae.totalViews)}`
      );
    }
    lines.push('');
  }

  for (const sec of params.sections) {
    lines.push(`${sec.number}. ${sec.title}`);
    if (sec.metaNote) lines.push(`(${sec.metaNote})`);
    lines.push(sec.narrative);
    if ((sec.id === 'top3Konten' || sec.number === '4') && params.top3Posts.length > 0) {
      lines.push('Rincian Top 3 (Berdasarkan akumulasi seluruh metrik):');
      for (const p of params.top3Posts) {
        lines.push(
          `${p.rank}. ${p.topic} [${p.category} · ${p.dateRaw}] — ${Math.round(p.totalRespon).toLocaleString('id-ID')} respon`
        );
      }
    }
    if (
      (sec.id === 'topViewsKanal' || sec.number === '5') &&
      params.topViewsByChannel &&
      params.topViewsByChannel.length > 0
    ) {
      lines.push('Rincian Top Views 1, 2, 3 per Kanal:');
      for (const ch of params.topViewsByChannel) {
        if (ch.items.length === 0) continue;
        lines.push(`${ch.label}:`);
        for (const it of ch.items) {
          lines.push(
            `  Top ${it.rank}. ${it.topic} [${it.category} · ${it.dateRaw}] — ${Math.round(it.views).toLocaleString('id-ID')} views`
          );
        }
      }
    }
    if (sec.id === 'sentimenIsi' || sec.number === '7') {
      if (params.positivePointers && params.positivePointers.length > 0) {
        lines.push('Substansi Apresiasi Audiens (Positif):');
        for (const ptr of params.positivePointers) {
          lines.push(`- ${ptr}`);
        }
      }
      if (params.negativePointers && params.negativePointers.length > 0) {
        lines.push('Substansi Kritik & Sorotan (Negatif):');
        for (const ptr of params.negativePointers) {
          lines.push(`- ${ptr}`);
        }
      }
    }
    if (sec.id === 'produksiKawasan' && params.produksiKawasan) {
      const pk = params.produksiKawasan;
      if (pk.produksiItems.some((i) => i.count > 0)) {
        lines.push(
          `Skema Produksi: ${pk.produksiItems
            .map((i) => `${i.label} ${fmtPct(i.pct)}`)
            .join(' | ')}`
        );
      }
      if (pk.kawasanItems.length > 0) {
        lines.push(
          `Proporsi Kontribusi Kawasan: ${pk.kawasanItems
            .map((k) => `${k.name} ${fmtPct(k.pct)}`)
            .join(', ')}`
        );
      }
      if (pk.unitItems.length > 0) {
        lines.push(
          `Proporsi OR/Kedeputian Teratas: ${pk.unitItems
            .slice(0, 5)
            .map((u) => `${u.name} ${fmtPct(u.sharePct)}`)
            .join(', ')}`
        );
        lines.push(
          `Rata-Rata Respon OR/Kedeputian Tertinggi: ${pk.unitByAvgRespon
            .slice(0, 5)
            .map((u) => `${u.name} (${Math.round(u.avgRespon).toLocaleString('id-ID')} respon/konten)`)
            .join(', ')}`
        );
      }
    }
    lines.push('');
  }

  lines.push('Disusun melalui Dasbor Media Sosial BRIN · Tim Produksi Media Sosial BRIN');
  return lines.join('\n');
};
