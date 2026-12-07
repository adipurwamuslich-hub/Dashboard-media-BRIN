import React, { useState } from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';
import { OWNER_EMAIL } from '../services/firebase';

interface OwnerUnlockModalProps {
  isOpen: boolean;
  userEmail: string;
  onUnlockWithPassword: (
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onBypassWithGoogle: () => void;
  onStayReadOnly: () => void;
}

export const OwnerUnlockModal: React.FC<OwnerUnlockModalProps> = ({
  isOpen,
  userEmail,
  onUnlockWithPassword,
  onBypassWithGoogle,
  onStayReadOnly,
}) => {
  const [passwordInput, setPasswordInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    setBusy(true);
    try {
      const res = await onUnlockWithPassword(passwordInput);
      if (!res.ok) {
        setErrorText(res.error || 'Password pemilik tidak cocok.');
      } else {
        setPasswordInput('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      onClick={onStayReadOnly}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-red-50/40">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#B91C1C] text-white inline-flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </span>
            <div>
              <h2 className="font-display font-bold text-sm text-slate-900">
                Verifikasi Password Pemilik
              </h2>
              <p className="text-[11px] text-slate-500">{userEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onStayReadOnly}
            className="p-1 text-slate-500 hover:text-slate-900 rounded-md"
            aria-label="Tutup dan tetap baca-saja"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Masukkan password tambahan pemilik untuk membuka tombol edit Full Akses. Saat ini dasbor tetap dapat dilihat dalam mode Hanya Lihat.
          </p>

          <div className="space-y-2">
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Masukkan password pemilik..."
              autoFocus
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
            />
            {errorText && (
              <p className="text-xs text-red-700 font-medium">{errorText}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onStayReadOnly}
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Tetap Hanya Lihat
            </button>
            <button
              type="submit"
              disabled={busy || !passwordInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{busy ? 'Memeriksa...' : 'Buka Full Akses'}</span>
            </button>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Lupa password tambahan?</span>
            <button
              type="button"
              onClick={onBypassWithGoogle}
              className="font-semibold text-[#B91C1C] hover:underline"
            >
              Masuk via Akun Google ({OWNER_EMAIL})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
