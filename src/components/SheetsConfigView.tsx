import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  ChannelType,
  ColumnMapping,
  SheetSourceConfig,
  SyncIntervalMinutes,
} from '../types/monitoring';
import {
  downloadCsvTemplate,
  OFFICIAL_BRIN_SHEETS,
} from '../services/sheetsService';
import { copyTextToClipboard } from '../utils/exportHelpers';

interface SheetsConfigViewProps {
  medsosConfig: SheetSourceConfig;
  beritaConfig: SheetSourceConfig;
  syncInterval: SyncIntervalMinutes;
  isSyncing: boolean;
  onChangeSyncInterval: (val: SyncIntervalMinutes) => void;
  onConnectSpreadsheet: (
    channel: ChannelType,
    rawInput: string,
    preferredTab?: string
  ) => Promise<void>;
  onSelectTab: (channel: ChannelType, tabName: string) => Promise<void>;
  onUpdateMapping: (channel: ChannelType, mapping: ColumnMapping) => Promise<void>;
  onSyncAll: () => Promise<void>;
  onDisconnectSheet: (channel: ChannelType) => void;
  readOnly?: boolean;
}

const SINGLE_MAPPING_FIELDS: Array<{
  key: keyof Omit<ColumnMapping, 'platformFlags'>;
  label: string;
}> = [
  { key: 'crawledAt', label: 'Tanggal Crawling' },
  { key: 'publishedAt', label: 'Tanggal Rilis / Terbit' },
  { key: 'title', label: 'Judul Berita / Judul Konten' },
  { key: 'source', label: 'Sumber Media / Platform (kolom tunggal)' },
  { key: 'author', label: 'Nama Akun / Penulis' },
  { key: 'url', label: 'URL Utama (Link Asli / URL Konten)' },
  { key: 'fallbackUrl', label: 'URL Cadangan (Link Aggregator)' },
];

export const SheetsConfigView: React.FC<SheetsConfigViewProps> = ({
  medsosConfig,
  beritaConfig,
  syncInterval,
  isSyncing,
  onChangeSyncInterval,
  onConnectSpreadsheet,
  onSelectTab,
  onUpdateMapping,
  onSyncAll,
  onDisconnectSheet,
  readOnly = false,
}) => {
  const [medsosInput, setMedsosInput] = useState(medsosConfig.rawInput);
  const [beritaInput, setBeritaInput] = useState(beritaConfig.rawInput);
  const [loadingChannel, setLoadingChannel] = useState<ChannelType | null>(null);
  const [openMapper, setOpenMapper] = useState<ChannelType | null>(null);
  const [copiedLinkChannel, setCopiedLinkChannel] = useState<ChannelType | null>(null);

  useEffect(() => {
    setMedsosInput(medsosConfig.rawInput);
  }, [medsosConfig.rawInput]);

  useEffect(() => {
    setBeritaInput(beritaConfig.rawInput);
  }, [beritaConfig.rawInput]);

  const handleConnect = async (channel: ChannelType, overrideValue?: string) => {
    const val =
      overrideValue !== undefined
        ? overrideValue
        : channel === 'medsos'
          ? medsosInput
          : beritaInput;
    setLoadingChannel(channel);
    try {
      await onConnectSpreadsheet(channel, val);
    } finally {
      setLoadingChannel(null);
    }
  };

  const handleCopyOfficialLink = async (channel: ChannelType) => {
    const ok = await copyTextToClipboard(OFFICIAL_BRIN_SHEETS[channel].url);
    if (ok) {
      setCopiedLinkChannel(channel);
      window.setTimeout(() => setCopiedLinkChannel(null), 2000);
    }
  };

  const handleUseOfficialLink = (channel: ChannelType) => {
    const officialUrl = OFFICIAL_BRIN_SHEETS[channel].url;
    if (channel === 'medsos') {
      setMedsosInput(officialUrl);
    } else {
      setBeritaInput(officialUrl);
    }
    void handleConnect(channel, officialUrl);
  };

  const renderSheetPanel = (
    channel: ChannelType,
    label: string,
    subtitle: string,
    config: SheetSourceConfig,
    inputValue: string,
    setInputValue: (val: string) => void
  ) => {
    const isConnected = Boolean(config.spreadsheetId && config.sheetName);
    const isBusy = loadingChannel === channel;
    const official = OFFICIAL_BRIN_SHEETS[channel];

    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{label}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
          {isConnected ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Terhubung · {config.rowCount} baris</span>
            </span>
          ) : (
            <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
              Belum terhubung
            </span>
          )}
        </div>

        {/* Input URL / ID */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-700">
            URL atau ID Google Sheets
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={inputValue}
              disabled={readOnly}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="flex-1 px-3 py-2 text-sm bg-white border border-slate-200 rounded-md font-mono-tabular focus:outline-none focus:border-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
            />
            {!readOnly && (
              <button
                type="button"
                onClick={() => handleConnect(channel)}
                disabled={isBusy || !inputValue.trim()}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isBusy ? 'Memuat...' : isConnected ? 'Muat Ulang' : 'Hubungkan'}
              </button>
            )}
          </div>
          <div className="text-xs text-slate-500 space-y-1">
            <p>
              Tempel tautan Google Sheets atau ID spreadsheet-nya (akses tanpa login, pastikan Share diatur ke &ldquo;Anyone with the link can view&rdquo;).
            </p>
            <p className="text-slate-600">
              Link resmi untuk kolom ini:{' '}
              <span className="font-mono-tabular text-slate-800 break-all select-all">
                {official.url}
              </span>
            </p>
          </div>
        </div>

        {config.error && (
          <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{config.error}</span>
          </div>
        )}

        {/* Connected metadata & tab selection */}
        {isConnected && (
          <div className="space-y-4 pt-3 border-t border-slate-100">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-slate-500">Nama File Spreadsheet</div>
                <div className="text-sm font-medium text-slate-900 mt-0.5 truncate">
                  {config.spreadsheetTitle}
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Tab Worksheet Aktif
                </label>
                <select
                  value={config.sheetName}
                  disabled={readOnly}
                  onChange={(e) => onSelectTab(channel, e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
                >
                  {config.availableTabs.map((tab) => (
                    <option key={tab} value={tab}>
                      {tab}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {config.mapping.platformFlags.length > 0 && (
              <div className="text-xs text-slate-600">
                Kolom indikator platform terdeteksi:{' '}
                <span className="font-mono-tabular text-slate-900">
                  {config.mapping.platformFlags.join(', ')}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-500 font-mono-tabular">
                {config.lastSyncedAt
                  ? `Terakhir sinkron: ${config.lastSyncedAt}`
                  : 'Belum disinkronkan'}
              </div>

              {!readOnly && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMapper(openMapper === channel ? null : channel)
                    }
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    {openMapper === channel ? 'Tutup Pemetaan Kolom' : 'Atur Pemetaan Kolom'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDisconnectSheet(channel)}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 whitespace-nowrap shrink-0"
                  >
                    Putuskan
                  </button>
                </div>
              )}
            </div>

            {/* Column Mapper */}
            {!readOnly && openMapper === channel && config.headers.length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="text-xs font-medium text-slate-700">
                  Pemetaan Kolom Otomatis (Ubah jika header sheet berbeda)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SINGLE_MAPPING_FIELDS.map((field) => (
                    <div key={field.key}>
                      <label className="block text-xs text-slate-500 mb-1">
                        {field.label}
                      </label>
                      <select
                        value={config.mapping[field.key]}
                        onChange={(e) => {
                          const updated: ColumnMapping = {
                            ...config.mapping,
                            [field.key]: e.target.value,
                          };
                          onUpdateMapping(channel, updated);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
                      >
                        <option value="">-- Tidak dipetakan --</option>
                        {config.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Template helper */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">
            Struktur kolom mengikuti sheet crawling BRIN
          </span>
          <button
            type="button"
            onClick={() => downloadCsvTemplate(channel)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Contoh CSV</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {readOnly && (
        <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-lg text-xs text-blue-900">
          Mode Hanya Lihat (Tim Produksi Media Sosial): Anda dapat menyinkronkan ulang data yang sudah terhubung, sedangkan perubahan tautan atau pemetaan Google Sheets hanya dapat dilakukan oleh pemilik dasbor.
        </div>
      )}

      {/* Direct Sync & Auto-Refresh Bar (No Google Sign-In required) */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-slate-900">
            Sinkronisasi Langsung Google Sheets
          </h3>
          <p className="text-sm text-slate-600">
            Dashboard membaca langsung kedua Google Sheets BRIN. Pastikan kedua spreadsheet tetap berstatus berbagi{' '}
            <span className="font-medium text-slate-900">
              Anyone with the link can view
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!readOnly && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="sync-interval"
                className="text-xs text-slate-600 whitespace-nowrap"
              >
                Pembaruan Otomatis:
              </label>
              <select
                id="sync-interval"
                value={syncInterval}
                onChange={(e) =>
                  onChangeSyncInterval(Number(e.target.value) as SyncIntervalMinutes)
                }
                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
              >
                <option value={0}>Manual</option>
                <option value={5}>Setiap 5 menit</option>
                <option value={15}>Setiap 15 menit</option>
                <option value={60}>Setiap 1 jam</option>
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={onSyncAll}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
            />
            <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Kedua Sheet'}</span>
          </button>
        </div>
      </div>

      {/* Reference Links for Shared Team Usage (Copas Langsung) */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Panduan &amp; Daftar 2 Link Google Sheets untuk Tim (Siap Salin / Copas)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Kedua tautan di bawah ini otomatis terhubung saat dashboard dibuka. Jika sewaktu-waktu terputus atau ingin disalin ulang, gunakan tautan berikut untuk{' '}
            <span className="font-medium text-slate-700">Sheet 1: Media Sosial</span> dan{' '}
            <span className="font-medium text-slate-700">Sheet 2: Media Berita</span>.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {(['medsos', 'berita'] as const).map((ch) => {
            const info = OFFICIAL_BRIN_SHEETS[ch];
            const isCopied = copiedLinkChannel === ch;
            return (
              <div
                key={ch}
                className="py-3 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="text-xs font-semibold text-slate-900">
                    {info.order}. Untuk dicopas ke &ldquo;{info.targetLabel}&rdquo;{' '}
                    <span className="font-normal text-slate-500">
                      ({info.description})
                    </span>
                  </div>
                  <div className="text-xs font-mono-tabular text-slate-700 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 break-all select-all">
                    {info.url}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyOfficialLink(ch)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span className="text-emerald-700">Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>

                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleUseOfficialLink(ch)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <span>
                        {`Isi & Hubungkan ${info.order === 1 ? 'Sheet 1' : 'Sheet 2'}`}
                      </span>
                    </button>
                  )}

                  <a
                    href={info.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    <span>Buka</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Two Google Sheets Panels */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {renderSheetPanel(
          'medsos',
          'Sheet 1: Media Sosial',
          'Mendukung kolom Timestamp Tarik, Tanggal Publikasi, indikator Instagram/TikTok/X/Facebook, Nama Akun, Judul/Cuplikan Konten Lengkap, dan URL Konten.',
          medsosConfig,
          medsosInput,
          setMedsosInput
        )}

        {renderSheetPanel(
          'berita',
          'Sheet 2: Media Berita',
          'Mendukung kolom Waktu Crawling, Tanggal Terbit, Judul Berita, Sumber Media, Link Berita, dan Link Asli Berita.',
          beritaConfig,
          beritaInput,
          setBeritaInput
        )}
      </div>
    </div>
  );
};
