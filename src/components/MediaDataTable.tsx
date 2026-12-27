import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  Download,
  ExternalLink,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { LightweightTone, MediaItem } from '../types/monitoring';
import { exportItemsToCsv } from '../services/sheetsService';
import { sanitizeHttpUrl } from '../utils/exportHelpers';

interface MediaDataTableProps {
  items: MediaItem[];
  title: string;
  showChannelColumn?: boolean;
  exportFilename: string;
  hideNoise: boolean;
  onToggleHideNoise: () => void;
  onUpdateTone: (item: MediaItem, tone: LightweightTone) => void;
  onResetTone: (item: MediaItem) => void;
  onExcludeItem?: (item: MediaItem) => void;
  onRestoreItem?: (item: MediaItem) => void;
  readOnly?: boolean;
}

type SortKey = 'crawled' | 'published' | 'source';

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

export const MediaDataTable: React.FC<MediaDataTableProps> = ({
  items,
  title,
  showChannelColumn = false,
  exportFilename,
  hideNoise,
  onToggleHideNoise,
  onUpdateTone,
  onResetTone,
  onExcludeItem,
  onRestoreItem,
  readOnly = false,
}) => {
  const [search, setSearch] = useState('');
  const [toneFilter, setToneFilter] = useState<'Semua' | LightweightTone>('Semua');
  const [sourceFilter, setSourceFilter] = useState<string>('Semua');
  const [sortKey, setSortKey] = useState<SortKey>('crawled');
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);
  const [confirmExcludeId, setConfirmExcludeId] = useState<string | null>(null);

  const selectedItem = useMemo(
    () => (selectedItemId ? items.find((i) => i.id === selectedItemId) || null : null),
    [items, selectedItemId]
  );

  const noiseCount = useMemo(
    () => items.filter((i) => !i.isRelevantBrin).length,
    [items]
  );

  const excludedCount = useMemo(
    () => items.filter((i) => i.relevanceOverride === 'excluded').length,
    [items]
  );

  const verifiedCount = useMemo(
    () => items.filter((i) => i.isToneVerified).length,
    [items]
  );

  const uniqueSources = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (hideNoise && !item.isRelevantBrin) continue;
      if (item.source) set.add(item.source);
    }
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [items, hideNoise]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (hideNoise && !item.isRelevantBrin) return false;
      if (toneFilter !== 'Semua' && item.tone !== toneFilter) return false;
      if (sourceFilter !== 'Semua' && item.source !== sourceFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.source} ${item.author} ${item.topic} ${item.url}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let diff = 0;
      if (sortKey === 'crawled') {
        diff = a.crawledDateISO.localeCompare(b.crawledDateISO);
      } else if (sortKey === 'published') {
        diff = a.publishedDateISO.localeCompare(b.publishedDateISO);
      } else {
        diff = a.source.localeCompare(b.source);
      }
      return sortAsc ? diff : -diff;
    });
  }, [items, hideNoise, search, toneFilter, sourceFilter, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const renderToneText = (tone: LightweightTone) => {
    if (tone === 'Positif') {
      return <span className="text-emerald-700 font-medium">Positif</span>;
    }
    if (tone === 'Negatif') {
      return <span className="text-red-700 font-medium">Negatif</span>;
    }
    return <span className="text-slate-600">Netral</span>;
  };

  const renderToneToggle = (item: MediaItem, compact = true) => {
    if (readOnly) {
      return (
        <div className="space-y-0.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {renderToneText(item.tone)}
            {item.isToneVerified && (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-800 font-medium">
                <Check className="w-3 h-3 text-emerald-700" />
                <span>Terverifikasi</span>
              </span>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        className="space-y-1"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="print:hidden space-y-1">
          <div
            className="inline-flex items-center rounded border border-slate-200 bg-white overflow-hidden"
            role="group"
            aria-label={`Ubah sentimen untuk ${item.title.slice(0, 40)}`}
          >
          {TONE_OPTIONS.map((opt, idx) => {
            const isActive = item.tone === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateTone(item, opt.value)}
                className={`${compact ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'} whitespace-nowrap transition-colors ${
                  idx > 0 ? 'border-l border-slate-200' : ''
                } ${
                  isActive
                    ? opt.activeClass
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {compact ? opt.shortLabel : opt.value}
              </button>
            );
          })}
        </div>

        {!item.isRelevantBrin && onRestoreItem ? (
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                onRestoreItem(item);
                setConfirmExcludeId(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 whitespace-nowrap"
              title="Pulihkan item ini ke daftar relevan BRIN"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Pulihkan</span>
            </button>
          </div>
        ) : (
          onExcludeItem && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
              {confirmExcludeId === item.id ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-red-700 font-medium">Hapus item ini?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onExcludeItem(item);
                      setConfirmExcludeId(null);
                      if (selectedItemId === item.id) setSelectedItemId(null);
                    }}
                    className="px-1.5 py-0.5 font-semibold text-white bg-red-600 rounded hover:bg-red-700"
                  >
                    Ya
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmExcludeId(null)}
                    className="text-slate-500 hover:text-slate-800"
                  >
                    Batal
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmExcludeId(item.id)}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-red-700 whitespace-nowrap"
                  title="Keluarkan item ini secara manual jika validasi tidak sesuai"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Hapus</span>
                </button>
              )}
              {item.relevanceOverride === 'restored' && (
                <span className="text-emerald-700 font-medium">· Dipulihkan</span>
              )}
            </div>
          )
        )}

        {item.isToneVerified && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span
              className="inline-flex items-center gap-1 text-emerald-800 font-medium"
              title={
                item.verifiedAt
                  ? `Terekam sebagai status terupdate pada ${item.verifiedAt}`
                  : 'Terekam permanen sebagai status terupdate'
              }
            >
              <Check className="w-3 h-3 text-emerald-700" />
              <span>Terverifikasi · Status terupdate</span>
            </span>
            {!compact && (
              confirmResetId === item.id ? (
                <span className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onResetTone(item);
                      setConfirmResetId(null);
                    }}
                    className="inline-flex items-center gap-1 text-red-700 hover:text-red-900 font-medium underline"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Konfirmasi Kembalikan Otomatis</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetId(null)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    Batal
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetId(item.id)}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-800 underline"
                  title="Kembalikan ke klasifikasi otomatis"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Kembalikan ke Otomatis</span>
                </button>
              )
            )}
          </div>
        )}
      </div>

      <div className="hidden print:block text-[10px]">
        {renderToneText(item.tone)}
        {item.isToneVerified && (
          <span className="text-slate-500"> · Terverifikasi</span>
        )}
      </div>
    </div>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg">
      {/* Toolbar */}
      <div className="p-4 print:px-3 print:py-2.5 border-b border-slate-200 flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Menampilkan {filtered.length} dari {items.length} baris
              {verifiedCount > 0 && (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="text-slate-700">
                    {verifiedCount} sentimen terverifikasi manual
                  </span>
                </>
              )}
              {noiseCount > 0 && (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span>
                    {noiseCount} tersaring/noise
                    {excludedCount > 0 ? ` (${excludedCount} dihapus manual)` : ''}
                    <span className="print:hidden">
                      {' '}(
                      <button
                        type="button"
                        onClick={onToggleHideNoise}
                        className="underline hover:text-slate-900 font-medium"
                      >
                        {hideNoise ? 'tampilkan & pulihkan' : 'sembunyikan noise'}
                      </button>
                      )
                    </span>
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari judul berita, konten, akun..."
                className="pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md w-60 focus:outline-none focus:border-slate-900"
              />
            </div>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              aria-label="Filter Platform atau Media"
              className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
            >
              {uniqueSources.map((src) => (
                <option key={src} value={src}>
                  {src === 'Semua' ? 'Semua Platform/Media' : src}
                </option>
              ))}
            </select>

            <div
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
              role="group"
              aria-label="Filter Sentimen"
            >
              {(['Semua', 'Positif', 'Netral', 'Negatif'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setToneFilter(t)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    toneFilter === t
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => exportItemsToCsv(filtered, exportFilename)}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="py-12 px-6 text-center text-sm text-slate-500">
          Tidak ada data yang cocok dengan filter saat ini.
        </div>
      ) : (
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs print:text-[10px] font-medium text-slate-500">
                <th className="py-2.5 px-4 print:px-2 print:py-1.5 whitespace-nowrap print:whitespace-normal">
                  <button
                    type="button"
                    onClick={() => toggleSort('crawled')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Tgl Crawling</span>
                    <ArrowUpDown className="w-3 h-3 print:hidden" />
                  </button>
                </th>
                <th className="py-2.5 px-3 print:px-2 print:py-1.5 whitespace-nowrap print:whitespace-normal">
                  <button
                    type="button"
                    onClick={() => toggleSort('published')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Tgl Rilis</span>
                    <ArrowUpDown className="w-3 h-3 print:hidden" />
                  </button>
                </th>
                {showChannelColumn && (
                  <th className="py-2.5 px-3 print:px-2 print:py-1.5 whitespace-nowrap print:whitespace-normal">Kanal</th>
                )}
                <th className="py-2.5 px-3 print:px-2 print:py-1.5 whitespace-nowrap print:whitespace-normal">
                  <button
                    type="button"
                    onClick={() => toggleSort('source')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Platform / Media</span>
                    <ArrowUpDown className="w-3 h-3 print:hidden" />
                  </button>
                </th>
                <th className="py-2.5 px-3 print:px-2 print:py-1.5">Judul Berita / Konten</th>
                <th className="py-2.5 px-3 print:px-2 print:py-1.5 whitespace-nowrap print:whitespace-normal">Topik &amp; Sentimen</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap print:hidden">URL Berita / Konten</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm print:text-[11px]">
              {filtered.slice(0, 150).map((item) => (
                <tr
                  key={item.id}
                  onClick={() => setSelectedItemId(item.id)}
                  className={`hover:bg-slate-50/90 cursor-pointer transition-colors ${
                    !item.isRelevantBrin ? 'opacity-60 bg-slate-50/40' : ''
                  }`}
                >
                  <td className="py-3 px-4 print:px-2 print:py-1.5 text-xs print:text-[10px] text-slate-600 font-mono-tabular whitespace-nowrap print:whitespace-normal align-top">
                    {item.crawledAtRaw}
                  </td>
                  <td className="py-3 px-3 print:px-2 print:py-1.5 text-xs print:text-[10px] text-slate-600 font-mono-tabular whitespace-nowrap max-w-[190px] truncate print:max-w-[96px] print:whitespace-normal print:overflow-visible align-top">
                    {item.publishedDisplay}
                  </td>
                  {showChannelColumn && (
                    <td className="py-3 px-3 print:px-2 print:py-1.5 text-xs print:text-[10px] text-slate-600 whitespace-nowrap print:whitespace-normal align-top">
                      {item.channel === 'medsos' ? 'Konten Medsos' : 'Berita'}
                    </td>
                  )}
                  <td className="py-3 px-3 print:px-2 print:py-1.5 whitespace-nowrap print:whitespace-normal align-top">
                    <div className="text-xs print:text-[10px] font-medium text-slate-900">
                      {item.source}
                    </div>
                    {item.author && item.author !== '-' && (
                      <div className="text-xs print:text-[10px] text-slate-500 max-w-[140px] truncate print:max-w-[110px] print:whitespace-normal print:overflow-visible">
                        {item.author}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 print:px-2 print:py-1.5 min-w-[320px] max-w-2xl print:min-w-0 print:max-w-none align-top">
                    <div className="text-sm print:text-[11px] text-slate-900 font-medium whitespace-normal break-words leading-relaxed print:leading-snug">
                      {item.title}
                    </div>
                    {!item.isRelevantBrin && (
                      <div className="text-xs print:text-[10px] text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                        <span>
                          {item.relevanceOverride === 'excluded'
                            ? 'Dihapus manual (validasi tidak sesuai)'
                            : `Terindikasi noise: ${item.noiseReason}`}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 print:px-2 print:py-1.5 whitespace-nowrap print:whitespace-normal text-xs print:text-[10px] align-top space-y-1.5">
                    <div className="text-slate-700">{item.topic}</div>
                    {renderToneToggle(item, true)}
                  </td>
                  <td
                    className="py-3 px-4 text-right whitespace-nowrap align-top print:hidden"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {(() => {
                      const safePrimaryUrl = sanitizeHttpUrl(item.url);
                      const safeSecondaryUrl = sanitizeHttpUrl(item.secondaryUrl);
                      if (!safePrimaryUrl) {
                        return <span className="text-xs text-slate-300">-</span>;
                      }
                      return (
                        <div className="inline-flex items-center gap-3">
                          <a
                            href={safePrimaryUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-800 hover:text-[#B91C1C]"
                          >
                            <span>{item.channel === 'berita' ? 'URL Berita' : 'URL Konten'}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          {safeSecondaryUrl && (
                            <a
                              href={safeSecondaryUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-slate-500 hover:text-slate-900 underline"
                            >
                              Link Aggregator
                            </a>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > 150 && (
            <div className="px-4 py-2.5 border-t border-slate-100 text-xs text-slate-500">
              Menampilkan 150 entri teratas. Gunakan pencarian atau Ekspor CSV untuk mengunduh seluruh {filtered.length} baris.
            </div>
          )}
        </div>
      )}

      {/* Detail Modal */}
      {selectedItem && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/35 flex items-center justify-center p-4"
          onClick={() => setSelectedItemId(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-lg max-w-xl w-full p-6 space-y-5 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{selectedItem.channel === 'medsos' ? 'Konten Medsos' : 'Berita'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-700">{selectedItem.source}</span>
                  <span aria-hidden="true">·</span>
                  {renderToneText(selectedItem.tone)}
                </div>
                <h4 className="text-base font-semibold text-slate-900 leading-snug">
                  {selectedItem.channel === 'berita' ? 'Judul Berita' : 'Judul / Cuplikan Konten'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItemId(null)}
                aria-label="Tutup detail"
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap border-y border-slate-100 py-4 max-h-60 overflow-y-auto">
              {selectedItem.title}
            </div>

            {/* Manual Sentiment Verification Control */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-700">
                Verifikasi Manual Sentimen
              </div>
              {renderToneToggle(selectedItem, false)}
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
              <div>
                <div className="text-slate-500">Tanggal Crawling</div>
                <div className="font-mono-tabular text-slate-900 mt-0.5">
                  {selectedItem.crawledAtRaw}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Tanggal Rilis</div>
                <div className="font-mono-tabular text-slate-900 mt-0.5">
                  {selectedItem.publishedDisplay}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Akun / Sumber</div>
                <div className="text-slate-900 mt-0.5">
                  {selectedItem.author !== '-' ? selectedItem.author : selectedItem.source}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Klaster Topik Ringan</div>
                <div className="text-slate-900 mt-0.5">{selectedItem.topic}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-xs text-slate-400 font-mono-tabular">
                Baris Sheet #{selectedItem.rawRowIndex}
              </span>
              <div className="flex items-center gap-2">
                {(() => {
                  const safePrimaryUrl = sanitizeHttpUrl(selectedItem.url);
                  const safeSecondaryUrl = sanitizeHttpUrl(selectedItem.secondaryUrl);
                  return (
                    <>
                      {safeSecondaryUrl && (
                        <a
                          href={safeSecondaryUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                        >
                          <span>Link Berita</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {safePrimaryUrl && (
                        <a
                          href={safePrimaryUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                        >
                          <span>
                            {selectedItem.channel === 'berita'
                              ? 'Buka URL Berita'
                              : 'Buka URL Konten'}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
