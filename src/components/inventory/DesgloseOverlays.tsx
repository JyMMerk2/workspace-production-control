import React from 'react';
import { Loader2 } from 'lucide-react';

interface DesgloseOverlaysProps {
  syncLockState: {
    active: boolean;
    message: string;
    updatedBy: string;
  };
  showUnlockSyncPin: boolean;
  unlockSyncPinInput: string;
  unlockSyncPinError: boolean;
  onShowUnlockSyncPin: () => void;
  onUnlockSyncPinInputChange: (val: string) => void;
  onCancelUnlockSyncPin: () => void;
  onForceUnlockSyncLock: () => void;
  isSavingOverlayActive: boolean;
  savingOverlayLabel: string;
}

export const DesgloseOverlays: React.FC<DesgloseOverlaysProps> = ({
  syncLockState,
  showUnlockSyncPin,
  unlockSyncPinInput,
  unlockSyncPinError,
  onShowUnlockSyncPin,
  onUnlockSyncPinInputChange,
  onCancelUnlockSyncPin,
  onForceUnlockSyncLock,
  isSavingOverlayActive,
  savingOverlayLabel,
}) => {
  return (
    <>
      {syncLockState.active && (
        <div className="fixed inset-0 z-[130] bg-[#0b0e14]/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="p-6 rounded-2xl bg-[#12161f] border border-amber-400/50 shadow-[0_0_40px_rgba(245,158,11,0.3)] flex flex-col items-center gap-4 max-w-md w-full text-center">
            <div className="p-3 rounded-full bg-amber-500/15 border border-amber-400/40">
              <Loader2 className="w-9 h-9 text-amber-400 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-sm font-black uppercase text-amber-300 tracking-wide">
                Actualización de NetSuite en Curso
              </h3>
              <p className="text-xs text-gray-200 leading-relaxed">{syncLockState.message}</p>
              <p className="text-[11px] text-gray-400">
                Iniciado por: <strong className="text-white">{syncLockState.updatedBy}</strong>. La edición se reactivará automáticamente al finalizar.
              </p>
            </div>
            {!showUnlockSyncPin ? (
              <button
                type="button"
                onClick={onShowUnlockSyncPin}
                className="text-[10px] font-bold text-gray-500 hover:text-amber-300 underline cursor-pointer"
              >
                Desbloqueo manual de emergencia (PIN)
              </button>
            ) : (
              <div className="w-full space-y-2 pt-2 border-t border-white/10">
                <input
                  type="password"
                  maxLength={6}
                  value={unlockSyncPinInput}
                  onChange={(e) => onUnlockSyncPinInputChange(e.target.value)}
                  placeholder="PIN Maestro"
                  className="w-full text-center tracking-[0.35em] py-1.5 rounded-xl bg-[#0d1017] border border-amber-400/40 text-white text-xs font-mono outline-none"
                  onKeyDown={(e) => e.key === 'Enter' && onForceUnlockSyncLock()}
                />
                {unlockSyncPinError && (
                  <p className="text-[10px] text-rose-400 font-bold">PIN incorrecto.</p>
                )}
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={onCancelUnlockSyncPin}
                    className="px-3 py-1 rounded-lg border border-white/10 text-[10px] text-gray-300 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={onForceUnlockSyncLock}
                    className="px-3 py-1 rounded-lg bg-amber-500 text-black text-[10px] font-black cursor-pointer"
                  >
                    Desbloquear
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {isSavingOverlayActive && (
        <div className="fixed inset-0 z-[120] bg-[#0b0e14]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="p-5 rounded-2xl bg-[#12161f] border border-emerald-500/40 shadow-[0_0_30px_rgba(16,185,129,0.25)] flex flex-col items-center gap-3 max-w-xs w-full text-center">
            <Loader2 className="w-9 h-9 text-emerald-400 animate-spin" />
            <div className="space-y-1">
              <p className="text-sm font-black text-white">{savingOverlayLabel}</p>
              <p className="text-[11px] text-gray-400">
                No cierres ni hagas clic hasta que termine.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
