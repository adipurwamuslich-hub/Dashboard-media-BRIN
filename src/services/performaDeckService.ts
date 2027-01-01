import { PerformaLaporanBundle } from './performaReportService';

export type DeckSlideId =
  | 'cover'
  | 'interaksiTahunan'
  | 'proporsiKonten'
  | 'pertumbuhanFollowers'
  | 'pilarKonten'
  | 'kemasanKonten'
  | 'topRespon'
  | 'topViews'
  | 'engagementRate'
  | 'sentimenIsi'
  | 'produksiKawasan'
  | 'monitorEksternal'
  | 'temuanRekomendasi';

export type DeckInsightKey =
  | 'interaksiTahunan'
  | 'proporsiKonten'
  | 'pertumbuhanFollowers'
  | 'pilarKonten'
  | 'kemasanKonten'
  | 'topRespon'
  | 'topViews'
  | 'engagementRate'
  | 'sentimenIsi'
  | 'produksiKawasan'
  | 'monitorEksternal'
  | 'temuanPenting'
  | 'rekomendasi';

export const DECK_OVERRIDE_PREFIX = 'deck:';

export const deckSectionStorageKey = (key: DeckInsightKey): string =>
  `${DECK_OVERRIDE_PREFIX}${key}`;

const fmtInt = (n: number): string => Math.round(n).toLocaleString('id-ID');
const fmtDec = (n: number, digits = 1): string =>
  n.toFixed(digits).replace('.', ',');
const fmtSignedPct = (n: number, digits = 1): string =>
  `${n >= 0 ? '+' : ''}${fmtDec(n, digits)}%`;

const clip = (s: string, max = 56): string => {
  const clean = (s || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trim()}…` : clean;
};

export const buildDeckInsights = (
  bundle: PerformaLaporanBundle
): Record<DeckInsightKey, string> => {
  // 1. Interaksi Tahunan (vs 2025)
  const b25 = bundle.baseline2025;
  const t = bundle.engagementTotals;
  const combinedCurr = t.likes + t.comments + t.shares + t.saves;
  const combinedBase = b25.likes + b25.comments + b25.shares + b25.saves;
  const pctDiff = (curr: number, base: number) =>
    base > 0 ? ((curr - base) / base) * 100 : 0;

  const isBaselineYear = bundle.selectedYear === '2025';
  const interaksiTahunan = isBaselineYear
    ? [
        `• Total interaksi tahun 2025 tercatat ${fmtInt(combinedCurr)} dari seluruh kanal.`,
        `• Rincian: Likes ${fmtInt(t.likes)}, Comments ${fmtInt(t.comments)}, Shares ${fmtInt(t.shares)}, Saves ${fmtInt(t.saves)}.`,
        `• Angka ini menjadi acuan dasar (baseline) evaluasi tahunan berikutnya.`,
      ].join('\n')
    : [
        `• Total interaksi mencapai ${fmtInt(combinedCurr)} (${fmtSignedPct(pctDiff(combinedCurr, combinedBase))} vs 2025).`,
        `• Lompatan terbesar pada Komentar (${fmtSignedPct(pctDiff(t.comments, b25.comments))}), Share (${fmtSignedPct(pctDiff(t.shares, b25.shares))}), dan Save (${fmtSignedPct(pctDiff(t.saves, b25.saves))}).`,
        `• Sinyal diskusi dan simpan tumbuh lebih cepat daripada Like (${fmtSignedPct(pctDiff(t.likes, b25.likes))}).`,
      ].join('\n');

  // 2. Proporsi Konten per Kanal
  const sortedCh = [...bundle.channelShare.items].sort((a, b) => b.posts - a.posts);
  const topCh = sortedCh[0];
  const lowCh = sortedCh[sortedCh.length - 1];
  const proporsiKonten = [
    topCh
      ? `• Distribusi tertinggi di ${topCh.label} (${fmtDec(topCh.pct, 1)}% dari total unggahan).`
      : '• Belum ada data unggahan pada periode ini.',
    lowCh && topCh && lowCh.key !== topCh.key
      ? `• Porsi paling rendah di ${lowCh.label} (${fmtDec(lowCh.pct, 1)}%), ruang optimasi distribusi masih terbuka.`
      : '• Sebaran lintas kanal terpantau merata.',
    bundle.monthlyPostShare.length >= 2
      ? `• Komposisi empat kanal tercatat konsisten sepanjang ${bundle.monthlyPostShare.length} bulan pantauan.`
      : `• Total ${fmtInt(bundle.channelShare.totalPosts)} unggahan tercatat pada ${bundle.periodLabel}.`,
  ].join('\n');

  // 3. Pertumbuhan Followers
  const growing = bundle.followerGrowth
    .filter((f) => (f.delta || 0) > 0)
    .sort((a, b) => (b.deltaPct || 0) - (a.deltaPct || 0));
  const declining = bundle.followerGrowth
    .filter((f) => (f.delta || 0) < 0)
    .sort((a, b) => (a.deltaPct || 0) - (b.deltaPct || 0));
  const pertumbuhanFollowers = [
    growing[0]
      ? `• Pertumbuhan tercepat di ${growing[0].label}: ${growing[0].deltaPct !== null ? fmtSignedPct(growing[0].deltaPct, 2) : '-'} (+${fmtInt(growing[0].delta || 0)}).`
      : '• Belum ada kanal dengan pertumbuhan bersih positif pada periode ini.',
    declining.length > 0
      ? `• Kanal mengalami koreksi: ${declining.map((d) => `${d.label} (${d.deltaPct !== null ? fmtSignedPct(d.deltaPct, 2) : '-'})`).join(', ')}.`
      : '• Seluruh kanal resmi berhasil menjaga tren positif.',
    `• Total pengikut gabungan kini mencapai ${fmtInt(bundle.latestFollowersTotal)}.`,
  ].join('\n');

  // 4. Pilar Konten vs Respon
  const pillarsByAvg = [...bundle.pillarStats].sort(
    (a, b) => b.avgRespon - a.avgRespon
  );
  const topPillar = pillarsByAvg[0];
  const lowPillar = pillarsByAvg[pillarsByAvg.length - 1];
  const repPillar = bundle.pillarStats.find((p) => p.key === 'reputasi');
  const eduPillar = bundle.pillarStats.find((p) => p.key === 'edukasi_sains');
  const pilarKonten = [
    topPillar
      ? `• Pilar ${topPillar.name} mencatat daya tarik tertinggi (${fmtInt(topPillar.avgRespon)} respon/konten).`
      : '• Belum tersedia pengelompokan pilar pada periode ini.',
    eduPillar && repPillar && repPillar.avgRespon > 0
      ? `• Edukasi Sains unggul ${fmtDec(eduPillar.avgRespon / repPillar.avgRespon, 1)}× dibanding rata-rata Pilar Reputasi.`
      : lowPillar && topPillar && lowPillar.key !== topPillar.key
        ? `• Pilar ${lowPillar.name} memiliki respon terendah (${fmtInt(lowPillar.avgRespon)} respon/konten).`
        : '• Evaluasi proporsi pilar untuk menjaga efektivitas feed utama.',
    repPillar
      ? `• Pilar Reputasi menyumbang ${fmtDec(repPillar.sharePct, 1)}% produksi — pertimbangkan selektivitas di feed.`
      : '• Fokuskan slot utama pada konten bernilai edukasi dan layanan publik.',
  ].join('\n');

  // 5. Kemasan Konten vs Respon
  const heuByAvg = [...bundle.heuristicStats].sort(
    (a, b) => b.avgRespon - a.avgRespon
  );
  const fungsional = bundle.heuristicStats.find((h) =>
    h.name.toLowerCase().includes('fungsional')
  );
  const topHeu = heuByAvg[0];
  const kemasanKonten = [
    fungsional
      ? `• Kemasan Fungsional mendominasi ${fmtDec(fungsional.sharePct, 1)}% produksi (${fmtInt(fungsional.avgRespon)} respon/konten).`
      : topHeu
        ? `• Kemasan teratas: ${topHeu.name} (${fmtInt(topHeu.avgRespon)} respon/konten).`
        : '• Belum ada rincian kemasan pada periode ini.',
    topHeu && fungsional && topHeu.name !== fungsional.name && fungsional.avgRespon > 0
      ? `• ${topHeu.name} (${fmtDec(topHeu.sharePct, 1)}% produksi) menghasilkan ${fmtDec(topHeu.avgRespon / fungsional.avgRespon, 1)}× respon Fungsional.`
      : '• Diversifikasi kemasan kontekstual dapat mendongkrak atensi publik.',
    '• Perbesar porsi isu aktual & budaya pop secara selektif dengan verifikasi ilmiah.',
  ].join('\n');

  // 6. Top Respon & Top Views Kanal (dedicated concise insights)
  const top1 = bundle.top3Posts[0];
  const top2 = bundle.top3Posts[1];
  const topRespon = [
    top1
      ? `• Peringkat 1: "${clip(top1.topic, 50)}" (${fmtInt(top1.totalRespon)} respon).`
      : '• Belum ada konten teratas pada periode ini.',
    top2
      ? `• Peringkat 2: "${clip(top2.topic, 50)}" (${fmtInt(top2.totalRespon)} respon).`
      : '• Fokuskan reproduksi format dari topik pemenang utama.',
    '• Konten paling responsif umumnya relevan dengan isu publik & edukasi praktis.',
  ].join('\n');

  const rankedViewChannels = [...bundle.topViewsByChannel]
    .filter((g) => g.items.length > 0)
    .sort((a, b) => (b.items[0]?.views || 0) - (a.items[0]?.views || 0));
  const topViewCh = rankedViewChannels[0];
  const secondViewCh = rankedViewChannels[1];
  const topViews = [
    topViewCh && topViewCh.items[0]
      ? `• Jangkauan tertinggi di ${topViewCh.label}: ${fmtInt(topViewCh.items[0].views)} views.`
      : '• Data views teratas per kanal akan tampil sesuai periode.',
    secondViewCh && secondViewCh.items[0]
      ? `• Disusul ${secondViewCh.label} (${fmtInt(secondViewCh.items[0].views)} views).`
      : '• Optimalkan hook 3 detik pertama untuk mengangkat penayangan organik.',
    '• Perhatikan perbedaan karakter topik viral antara kanal video & kanal teks.',
  ].join('\n');

  // 7. Engagement Rate vs Batas Ideal
  const aboveIdeal = bundle.erBenchmarks.filter(
    (b) => b.status === 'Di Atas Batas Ideal'
  );
  const inIdeal = bundle.erBenchmarks.filter(
    (b) => b.status === 'Dalam Batas Ideal'
  );
  const belowIdeal = bundle.erBenchmarks.filter(
    (b) => b.status === 'Di Bawah Batas Ideal'
  );
  const engagementRate = [
    aboveIdeal.length > 0
      ? `• Melampaui batas ideal: ${aboveIdeal.map((b) => `${b.label} (${b.avgEr !== null ? `${fmtDec(b.avgEr, 2)}%` : '-'})`).join(', ')}.`
      : inIdeal.length > 0
        ? `• Dalam rentang ideal: ${inIdeal.map((b) => b.label).join(', ')}.`
        : '• Belum ada kanal yang melampaui ambang batas ideal.',
    belowIdeal.length > 0
      ? `• Perlu penguatan: ${belowIdeal.map((b) => `${b.label} (${b.avgEr !== null ? `${fmtDec(b.avgEr, 2)}%` : '-'})`).join(', ')}.`
      : '• Seluruh kanal berada di dalam atau di atas rentang ideal.',
    '• Sesuaikan format hook & ritme visual agar ER kanal teks ikut terangkat.',
  ].join('\n');

  // 8. Sentimen Komentar
  const s = bundle.sentimentSummary;
  const sentimenIsi =
    s.totalComments > 0
      ? [
          `• Komposisi komentar: Positif ${fmtDec(s.posPct, 1)}%, Netral ${fmtDec(s.netPct, 1)}%, Negatif ${fmtDec(s.negPct, 1)}%.`,
          ...(bundle.selectedYear === '2025'
            ? ['• Data sentimen 2025 tersedia mulai Agustus 2025 (Sentimen start Agt).']
            : []),
          bundle.positiveSubstancePointers[0]
            ? `• Apresiasi utama: ${clip(bundle.positiveSubstancePointers[0], 68)}`
            : '• Publik mengapresiasi konten edukasi sains yang mudah dicerna.',
          bundle.negativeSubstancePointers[0]
            ? `• Sorotan kritik: ${clip(bundle.negativeSubstancePointers[0], 68)}`
            : '• Pantau ekspektasi publik dan siapkan klarifikasi cepat berbasis data.',
        ].join('\n')
      : '• Belum tersedia data sentimen komentar pada periode ini.';

  // 9. Produksi, Kawasan & Unit Riset
  const intItem = bundle.produksiKawasan.produksiItems.find(
    (i) => i.key === 'Internal'
  );
  const kolItem = bundle.produksiKawasan.produksiItems.find(
    (i) => i.key === 'Kolaborasi'
  );
  const topKaw = bundle.produksiKawasan.kawasanItems[0];
  const topAvgUnit = bundle.produksiKawasan.unitByAvgRespon[0];
  const produksiKawasan = [
    intItem
      ? `• Produksi Internal mendominasi ${fmtDec(intItem.pct, 1)}%${kolItem ? ` (Kolaborasi ${fmtDec(kolItem.pct, 1)}%)` : ''}.`
      : '• Skema produksi belum tercatat penuh pada periode ini.',
    topKaw
      ? `• Kontribusi kawasan tertinggi berasal dari ${topKaw.name} (${fmtDec(topKaw.pct, 1)}%).`
      : '• Perluas partisipasi humas kawasan lintas wilayah.',
    topAvgUnit
      ? `• Rata-rata respon unit tertinggi: ${clip(topAvgUnit.name, 38)} (${fmtInt(topAvgUnit.avgRespon)}/konten).`
      : '• Optimalkan kolaborasi bersama Organisasi Riset unggulan.',
  ].join('\n');

  // 10. Monitor Eksternal
  const ext = bundle.externalDigest;
  const monitorEksternal = ext.hasData
    ? [
        `• Terhimpun ${fmtInt(ext.totalRelevant)} eksposur (${fmtInt(ext.beritaCount)} berita, ${fmtInt(ext.medsosCount)} medsos).`,
        `• Sentimen eksternal: Positif ${fmtDec(ext.sentimentPct.Positif, 1)}%, Negatif ${fmtDec(ext.sentimentPct.Negatif, 1)}%.`,
        ext.topTopics[0]
          ? `• Topik paling dominan: ${ext.topTopics[0].topic} (${fmtDec(ext.topTopics[0].pct, 0)}%).`
          : '• Pemberitaan tersebar di berbagai topik riset dan kelembagaan.',
      ].join('\n')
    : '• Belum tersedia data Monitor Eksternal untuk periode ini.';

  // 11. Temuan Penting & Rekomendasi Strategis (ultra-ringkas untuk slide penutup)
  const temuanPoints: string[] = [];
  if (bundle.isAnnualReport && !isBaselineYear) {
    temuanPoints.push(
      `• Kualitas interaksi melonjak vs 2025: Komentar ${fmtSignedPct(pctDiff(t.comments, b25.comments))}, Share ${fmtSignedPct(pctDiff(t.shares, b25.shares))}, Save ${fmtSignedPct(pctDiff(t.saves, b25.saves))}.`
    );
  }
  if (topPillar && repPillar) {
    temuanPoints.push(
      `• ${topPillar.name} paling efektif; porsi Pilar Reputasi masih tinggi dengan respon rendah.`
    );
  }
  if (topHeu && fungsional && topHeu.name !== fungsional.name && fungsional.avgRespon > 0) {
    temuanPoints.push(
      `• Kemasan ${topHeu.name} menghasilkan ${fmtDec(topHeu.avgRespon / fungsional.avgRespon, 1)}× respon dibanding Fungsional.`
    );
  }
  if (growing[0] && declining[0]) {
    temuanPoints.push(
      `• Kanal visual (${growing.map((g) => g.label).join(' & ')}) tumbuh, sedangkan ${declining.map((d) => d.label).join(' & ')} melemah.`
    );
  }
  if (intItem) {
    temuanPoints.push(
      `• Beban produksi terpusat Internal (${fmtDec(intItem.pct, 1)}%), peluang kolaborasi unit masih besar.`
    );
  }

  const rekomendasi = [
    '• Realokasi slot feed dari seremoni ke Pilar Edukasi Sains & Informasi.',
    '• Naikkan kemasan Isu Viral/Sosial Kritis & Budaya Pop ke 15–20%/bulan.',
    '• Fokuskan video pendek di IG & TikTok; reposisi X & FB sesuai karakter.',
    '• Terapkan impact storytelling & SOP respon komentar kritis 2–4 jam.',
    '• Perluas kolaborasi dengan unit riset berdaya respon tinggi & humas kawasan.',
    '• Evaluasi KPI bulanan lewat Save, Share, ER ideal, dan kualitas sentimen.',
  ].join('\n');

  return {
    interaksiTahunan,
    proporsiKonten,
    pertumbuhanFollowers,
    pilarKonten,
    kemasanKonten,
    topRespon,
    topViews,
    engagementRate,
    sentimenIsi,
    produksiKawasan,
    monitorEksternal,
    temuanPenting: temuanPoints.join('\n') || '• Fokuskan strategi pada konten edukasi bernilai guna tinggi.',
    rekomendasi,
  };
};

export const parseInsightLines = (raw: string): string[] =>
  (raw || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
