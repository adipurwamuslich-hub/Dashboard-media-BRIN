import React, { useState } from 'react';
import { Eye, KeyRound, ShieldCheck, X } from 'lucide-react';
import { PasswordSlotConfigState } from '../types/access';
import { OWNER_EMAIL } from '../services/firebase';

interface OwnerAccessManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  passwordMeta: PasswordSlotConfigState;
  onSaveOwnerPassword: (newPassword: string) => Promise<void>;
  onDisableOwnerPassword: () => Promise<void>;
}

export const OwnerAccessManagerModal: React.FC<OwnerAccessManagerModalProps> = ({
  isOpen,
  onClose,
  passwordMeta,
  onSaveOwnerPassword,
  onDisableOwnerPassword,
}) => {
  const [ownerPwInput, setOwnerPwInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await onSaveOwnerPassword(ownerPwInput);
      setOwnerPwInput('');
      setFeedback({
        type: 'success',
        text: 'Password tambahan pemilik berhasil disimpan.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan password.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await onDisableOwnerPassword();
      setFeedback({
        type: 'success',
        text: 'Password tambahan pemilik dinonaktifkan. Login Google pemilik langsung membuka Full Akses.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menonaktifkan password.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-xl flex flex-col overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/60">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#B91C1C] text-white inline-flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </span>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Pengaturan Akses &amp; Password Pemilik
              </h2>
              <p className="text-xs text-slate-500">
                Khusus Pemilik ({OWNER_EMAIL})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
            aria-label="Tutup pengaturan akses"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Active Access Model Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="border border-emerald-200 bg-emerald-50/50 rounded-lg p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Pemilik: Full Akses</span>
              </div>
              <p className="text-[11px] text-slate-700 leading-relaxed">
                Hanya akun Anda ({OWNER_EMAIL}) yang dapat mengubah sentimen, mengedit narasi, mereset krisis, dan mengatur Google Sheets.
              </p>
            </div>
            <div className="border border-blue-200 bg-blue-50/40 rounded-lg p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#064CFA]">
                <Eye className="w-4 h-4 shrink-0" />
                <span>Selain Pemilik: Hanya Lihat</span>
              </div>
              <p className="text-[11px] text-slate-700 leading-relaxed">
                Tim dan publik langsung dapat membuka seluruh dasbor dalam mode baca-saja tanpa perlu login atau memasukkan password.
              </p>
            </div>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Optional Owner Password Lock */}
          <form
            onSubmit={handleSave}
            className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900">
                Kunci Password Tambahan Pemilik (Opsional)
              </div>
              <span
                className={`text-xs font-semibold ${
                  passwordMeta.ownerEnabled ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {passwordMeta.ownerEnabled ? '● Aktif' : '○ Nonaktif'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Jika diaktifkan, sesi masuk Google Anda tetap meminta password ini sebelum membuka tombol edit Full Akses. Jika nonaktif, login Google pemilik langsung membuka Full Akses.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={ownerPwInput}
                onChange={(e) => setOwnerPwInput(e.target.value)}
                placeholder="Password pemilik baru (min. 4 karakter)"
                className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
              <button
                type="submit"
                disabled={busy || ownerPwInput.trim().length < 4}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] disabled:opacity-50 whitespace-nowrap"
              >
                {busy
                  ? 'Menyimpan...'
                  : passwordMeta.ownerEnabled
                    ? 'Ganti Password'
                    : 'Aktifkan Password'}
              </button>
              {passwordMeta.ownerEnabled && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisable()}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap"
                >
                  Nonaktifkan
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
