import React from 'react';
import {
  Download,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  PackagePlus,
  RefreshCw,
} from 'lucide-react';

interface DesgloseTopBarProps {
  totalSinSoloNs: number;
  soloNetSuite: number;
  nave7Count: number;
  cerradosCount: number;
  lastSync: string;
  loading: boolean;
  onOpenNewItem: () => void;
  onDownloadNave7: () => void;
  onDownloadCerrados: () => void;
  onRefresh: () => void;
  onOpenPinModal: () => void;
}

export const DesgloseTopBar: React.FC<DesgloseTopBarProps> = ({
  totalSinSoloNs,
  soloNetSuite,
  nave7Count,
  cerradosCount,
  lastSync,
  loading,
  onOpenNewItem,
  onDownloadNave7,
  onDownloadCerrados,
  onRefresh,
  onOpenPinModal,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-[#12161f] p-3.5 rounded-2xl border border-white/10 shadow-lg">
      <div className="flex items-center gap-2.5">
        <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
          <FileSpreadsheet className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-black uppercase text-white tracking-wide flex items-center gap-2">
            <span>DESGLOSE OPERATIVO COMPLETO (NAVE 6)</span>
            <span className="flex items-center gap-1.5 text-[10px] font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
              En Vivo (2s)
            </span>
          </h2>
          <span className="text-xs text-gray-400">
            Registros Totales: {totalSinSoloNs.toLocaleString()} artículos
            {soloNetSuite > 0 ? ` (+${soloNetSuite.toLocaleString()} Solo en NetSuite)` : ''}
            {lastSync ? ` • Sincronizado: ${lastSync}` : ''}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onOpenNewItem}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_15px_rgba(0,242,254,0.25)]"
        >
          <PackagePlus className="w-4 h-4" />
          <span>Nuevo Ítem</span>
        </button>
        <button
          type="button"
          onClick={onDownloadNave7}
          disabled={nave7Count === 0}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500 hover:text-white text-purple-300 font-black text-xs border border-purple-500/40 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Descargar Nave 7 ({nave7Count.toLocaleString()})</span>
        </button>
        <button
          type="button"
          onClick={onDownloadCerrados}
          disabled={cerradosCount === 0}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 hover:text-black text-emerald-300 font-black text-xs border border-emerald-500/40 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Descargar Cerrados ({cerradosCount.toLocaleString()})</span>
        </button>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-bold text-xs border border-white/10 transition-all cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#00f2fe]' : ''}`} />
          <span>{loading ? 'Actualizando...' : 'Actualizar'}</span>
        </button>
        <button
          type="button"
          onClick={onOpenPinModal}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500 hover:text-black font-black text-xs transition-all cursor-pointer shadow-[0_0_15px_rgba(245,158,11,0.2)]"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Abrir Sheet (1501)</span>
          <ExternalLink className="w-3.5 h-3.5 ml-0.5" />
        </button>
      </div>
    </div>
  );
};
