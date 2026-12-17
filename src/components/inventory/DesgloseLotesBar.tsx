import React from 'react';
import {
  Users,
  Plus,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  X,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { LoteActivo, SheetRowItem, UserColorTheme } from './desgloseTypes';

export interface ParsedLoteActivo extends LoteActivo {
  theme: UserColorTheme;
  initials: string;
  targetQty: number | null;
  targetLocation: string | null;
  matchedRows: SheetRowItem[];
  matchCount: number;
}

interface DesgloseLotesBarProps {
  parsedLotesActivos: ParsedLoteActivo[];
  operadorNombre: string;
  onOperadorNombreChange: (val: string) => void;
  loteInput: string;
  onLoteInputChange: (val: string) => void;
  claimingLote: boolean;
  onClaimLote: () => void;
  releasingLoteId: string | null;
  onReleaseLote: (id: string) => void;
  activeMatchIndices: Record<string, number>;
  onJumpToMatch: (
    loteId: string,
    matchedRows: SheetRowItem[],
    direction: -1 | 1
  ) => void;
  lotesBarPosition: 'top' | 'bottom';
  onToggleLotesBarPosition: () => void;
}

export const DesgloseLotesBar: React.FC<DesgloseLotesBarProps> = ({
  parsedLotesActivos,
  operadorNombre,
  onOperadorNombreChange,
  loteInput,
  onLoteInputChange,
  claimingLote,
  onClaimLote,
  releasingLoteId,
  onReleaseLote,
  activeMatchIndices,
  onJumpToMatch,
  lotesBarPosition,
  onToggleLotesBarPosition,
}) => {
  return (
    <>
      {/* Ventana Colaborativa de Lotes / Grupos Activos en Tiempo Real */}
      <div className="bg-[#12161f] border border-cyan-500/25 rounded-2xl p-3.5 shadow-lg space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#00f2fe]/10 border border-[#00f2fe]/30 text-[#00f2fe]">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-black uppercase text-white tracking-wide flex items-center gap-2">
                <span>Lotes en Proceso (Equipo en Vivo)</span>
                <span className="text-[10px] font-mono font-bold text-[#00f2fe] bg-[#00f2fe]/10 px-2 py-0.5 rounded-full border border-[#00f2fe]/25">
                  {parsedLotesActivos.length}{' '}
                  {parsedLotesActivos.length === 1 ? 'activo' : 'activos'}
                </span>
              </h3>
              <p className="text-[11px] text-gray-400">
                Anota la cantidad fija o grupo que estás pasando a Newsoft (ej. 14 o Cant. 12 A-11) para resaltarlo por color
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Tu nombre..."
              value={operadorNombre}
              onChange={(e) => onOperadorNombreChange(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-[#0d1017] border border-white/15 text-xs text-white placeholder-gray-500 focus:border-[#00f2fe] outline-none w-32 sm:w-36 font-bold"
            />
            <input
              type="text"
              placeholder="Cantidad o Grupo (ej. 14 o 12 B-7)..."
              value={loteInput}
              onChange={(e) => onLoteInputChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onClaimLote()}
              className="px-3 py-1.5 rounded-xl bg-[#0d1017] border border-white/15 text-xs text-white placeholder-gray-500 focus:border-[#00f2fe] outline-none w-52 sm:w-64"
            />
            <button
              type="button"
              onClick={onClaimLote}
              disabled={claimingLote || !operadorNombre.trim() || !loteInput.trim()}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {claimingLote ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>Tomar Lote</span>
            </button>
          </div>
        </div>

        {parsedLotesActivos.length === 0 && (
          <div className="text-[11px] text-gray-500 pt-1 border-t border-white/5">
            Ningún lote registrado en este momento. Escribe tu nombre y la cantidad fija que estás trabajando para avisar al equipo.
          </div>
        )}
      </div>

      {/* Barra Flotante Fija con Selector Arriba / Abajo para Todas las Píldoras Activas del Equipo */}
      {parsedLotesActivos.length > 0 && (
        <div
          className={
            lotesBarPosition === 'top'
              ? 'sticky top-[108px] 2xl:top-[74px] z-40 bg-[#0d1017]/95 backdrop-blur-md border border-cyan-500/35 rounded-2xl px-3.5 py-2.5 shadow-[0_8px_25px_rgba(0,0,0,0.65)] flex flex-wrap items-center justify-between gap-2'
              : 'fixed bottom-4 left-4 right-4 lg:left-72 z-40 bg-[#0d1017]/95 backdrop-blur-md border border-cyan-500/45 rounded-2xl px-3.5 py-2.5 shadow-[0_-8px_30px_rgba(0,0,0,0.85)] flex flex-wrap items-center justify-between gap-2 max-w-[1600px] mx-auto'
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase text-[#00f2fe] pr-1">
              <Users className="w-3.5 h-3.5" />
              <span>En Proceso ({parsedLotesActivos.length}):</span>
            </div>

            {parsedLotesActivos.map((itemLote) => {
              const isReleasing = releasingLoteId === itemLote.id;
              const { theme } = itemLote;
              const currentMatchIdx = Math.min(
                activeMatchIndices[itemLote.id] ?? 0,
                Math.max(0, itemLote.matchCount - 1)
              );

              return (
                <div
                  key={itemLote.id}
                  className={`inline-flex items-center gap-2 px-3 py-1 rounded-xl border text-xs transition-all ${theme.chipBg} ${theme.chipBorder}`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${theme.dotBg} animate-pulse shrink-0`}
                  />
                  <span className={`font-black ${theme.chipText}`}>
                    {itemLote.usuario} ({itemLote.initials}):
                  </span>
                  <span className="font-black text-white">{itemLote.lote}</span>
                  {itemLote.targetQty !== null && (
                    <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/40 border border-white/15 text-[10px] font-mono font-black text-emerald-300">
                      <span>
                        {itemLote.matchCount > 0
                          ? `${currentMatchIdx + 1}/${itemLote.matchCount} ${
                              itemLote.matchCount === 1 ? 'ítem' : 'ítems'
                            }`
                          : '0 ítems'}
                      </span>
                      {itemLote.matchCount > 0 && (
                        <div className="inline-flex items-center border-l border-white/15 pl-1 ml-0.5 gap-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToMatch(
                                itemLote.id,
                                itemLote.matchedRows,
                                -1
                              )
                            }
                            title="Ir al ítem anterior de este lote"
                            className="p-0.5 rounded hover:bg-white/15 text-gray-200 hover:text-white cursor-pointer"
                          >
                            <ChevronUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToMatch(
                                itemLote.id,
                                itemLote.matchedRows,
                                1
                              )
                            }
                            title="Ir al siguiente ítem de este lote"
                            className="p-0.5 rounded hover:bg-white/15 text-gray-200 hover:text-white cursor-pointer"
                          >
                            <ChevronDown className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  <span className="text-[10px] font-mono text-gray-300/80">
                    ({itemLote.hora})
                  </span>
                  <button
                    type="button"
                    disabled={isReleasing}
                    onClick={() => onReleaseLote(itemLote.id)}
                    title="Liberar lote al terminar"
                    className="ml-0.5 p-0.5 rounded-md text-gray-300 hover:text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isReleasing ? (
                      <RefreshCw className="w-3 h-3 animate-spin" />
                    ) : (
                      <X className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleLotesBarPosition}
            title={
              lotesBarPosition === 'top'
                ? 'Fijar esta barra en la parte inferior de la pantalla'
                : 'Fijar esta barra en la parte superior de la pantalla'
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-cyan-500/20 text-gray-300 hover:text-cyan-200 border border-white/15 hover:border-cyan-400/40 text-[10px] font-bold transition-colors cursor-pointer shrink-0"
          >
            {lotesBarPosition === 'top' ? (
              <>
                <ArrowDown className="w-3 h-3 text-cyan-400" />
                <span>Abajo</span>
              </>
            ) : (
              <>
                <ArrowUp className="w-3 h-3 text-cyan-400" />
                <span>Arriba</span>
              </>
            )}
          </button>
        </div>
      )}
    </>
  );
};
