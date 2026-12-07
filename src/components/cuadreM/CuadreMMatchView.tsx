import React, { useState, useMemo, useEffect } from 'react';
import { RefreshCw, Search, Printer, X, Filter } from 'lucide-react';
import {
  DIAS_SEMANA,
  LINEAS_PRODUCCION,
  DiaSemana,
  LineaProduccion,
  CuadreLineBlock,
  SupervisorSheetData,
  ParsedSupervisorView,
  MatchFilterStateM,
  MatchCategoryFilterM,
  MatchCapturedItemM,
  MatchReportedItemM,
  MatchBlockM,
  classifyBgColorM,
  classifyOrderCategoryM,
  detectsTeamSpirit,
} from './cuadreMTypes';
import { printCuadreMMatch } from './cuadreMPrintUtils';

interface CuadreMMatchViewProps {
  supervisorSheet: SupervisorSheetData | null;
  supervisorTabName: string;
  selectedLine: LineaProduccion;
  selectedDay: DiaSemana;
  weekData: Partial<Record<DiaSemana, Record<string, CuadreLineBlock>>>;
  parsedSupervisor: ParsedSupervisorView | null;
  loadingSupervisor: boolean;
  authenticatedUser?: string | null;
  onBlockedPopup: () => void;
}

export const CuadreMMatchView: React.FC<CuadreMMatchViewProps> = ({
  supervisorSheet,
  supervisorTabName,
  selectedLine,
  selectedDay,
  weekData,
  parsedSupervisor,
  loadingSupervisor,
  authenticatedUser,
  onBlockedPopup,
}) => {
  const [matchFilter, setMatchFilter] = useState<MatchFilterStateM>('ALL');
  const [matchCategoryFilter, setMatchCategoryFilter] = useState<MatchCategoryFilterM>('ALL');
  const [matchSelectedStyles, setMatchSelectedStyles] = useState<string[]>([]);
  const [matchSearchTerm, setMatchSearchTerm] = useState<string>('');

  useEffect(() => {
    setMatchSelectedStyles([]);
  }, [selectedDay, selectedLine]);

  const matchBlock = useMemo<MatchBlockM | null>(() => {
    if (!supervisorSheet || !supervisorSheet.values || supervisorSheet.values.length < 8) {
      return null;
    }
    const vals = supervisorSheet.values;
    const bgs = supervisorSheet.backgrounds || [];

    const poInfoFromWeek = new Map<string, { estilo: string; color: string; isTS: boolean }>();
    for (const dayKey of DIAS_SEMANA) {
      const dayBlocks = weekData[dayKey];
      if (!dayBlocks) continue;
      for (const lKey of LINEAS_PRODUCCION) {
        const blk = dayBlocks[lKey];
        if (!blk) continue;
        for (const r of blk.rows) {
          const poUp = (r.orden || '').trim().toUpperCase();
          if (!poUp) continue;
          const isTs = detectsTeamSpirit(r.orden, r.comentario, r.estilo);
          const prev = poInfoFromWeek.get(poUp);
          poInfoFromWeek.set(poUp, {
            estilo: (r.estilo || prev?.estilo || '').trim(),
            color: (r.color || prev?.color || '').trim(),
            isTS: isTs || Boolean(prev?.isTS),
          });
        }
      }
    }

    if (parsedSupervisor) {
      parsedSupervisor.orderRows.forEach((or) => {
        const poUp = (or.shippingPo || or.contrato || '').trim().toUpperCase();
        if (!poUp) return;
        const prev = poInfoFromWeek.get(poUp);
        poInfoFromWeek.set(poUp, {
          estilo: (or.shippingStyle || prev?.estilo || '').trim(),
          color: (or.shippingColor || prev?.color || '').trim(),
          isTS: Boolean(prev?.isTS),
        });
      });
    }

    const headerRow7 = vals[6] || [];
    const colXHeader = String(headerRow7[23] || '').trim().toUpperCase();
    const hasReportedStyleCol = colXHeader.includes('ESTILO');

    const capturedRows: MatchCapturedItemM[] = [];
    const reportedRows: MatchReportedItemM[] = [];
    const capMetaByPo = new Map<string, { estilo: string; color: string; ts: string }>();

    for (let r = 7; r < vals.length; r++) {
      const row = vals[r] || [];
      const bgRow = bgs[r] || [];

      const tsVal = (row[17] || '').trim();
      const capPo = (row[18] || '').trim();
      const capStyle = (row[19] || '').trim();
      const capColor = (row[20] || '').trim();
      const capQty = (row[21] || '').trim();

      if (capPo && !capPo.toUpperCase().startsWith('PO')) {
        const bgType = classifyBgColorM(bgRow[18] || '');
        const cat = classifyOrderCategoryM(capColor, tsVal, capPo, capStyle);
        capMetaByPo.set(capPo.toUpperCase(), {
          estilo: capStyle,
          color: capColor,
          ts: tsVal,
        });
        capturedRows.push({
          id: `${selectedLine}_cap_${r}_${capPo}`,
          ts: tsVal,
          po: capPo,
          estilo: capStyle,
          color: capColor,
          capturado: capQty,
          status: bgType === 'GREEN' ? 'MATCHED' : 'ONLY_CAPTURED',
          category: cat,
        });
      }
    }

    for (let r = 7; r < vals.length; r++) {
      const row = vals[r] || [];
      const bgRow = bgs[r] || [];

      const repPo = (row[22] || '').trim();
      const repStyleRaw = hasReportedStyleCol ? (row[23] || '').trim() : '';
      const repQty = hasReportedStyleCol ? (row[24] || '').trim() : (row[23] || '').trim();

      if (
        repPo &&
        !repPo.toUpperCase().startsWith('PO') &&
        !repPo.toUpperCase().includes('REPORTADO')
      ) {
        const bgType = classifyBgColorM(bgRow[22] || '');
        const poUp = repPo.toUpperCase();
        const fromCap = capMetaByPo.get(poUp);
        const fromWeek = poInfoFromWeek.get(poUp);
        const effStyle = repStyleRaw || fromCap?.estilo || fromWeek?.estilo || '';
        const effColor = fromCap?.color || fromWeek?.color || '';
        const effTs = fromCap?.ts || (fromWeek?.isTS ? 'TS' : '');
        const cat = classifyOrderCategoryM(effColor, effTs, repPo, effStyle);

        reportedRows.push({
          id: `${selectedLine}_rep_${r}_${repPo}`,
          po: repPo,
          estilo: effStyle,
          color: effColor,
          qty: repQty,
          status: bgType === 'GREEN' ? 'MATCHED' : 'ONLY_REPORTED',
          category: cat,
        });
      }
    }

    const totalCapturado = (vals[4]?.[22] || '0').trim();
    const personalizadas = hasReportedStyleCol
      ? (vals[4]?.[24] || '0').trim()
      : (vals[4]?.[23] || '0').trim();
    const stock = hasReportedStyleCol
      ? (vals[4]?.[25] || '0').trim()
      : (vals[4]?.[24] || '0').trim();
    const meta = hasReportedStyleCol
      ? (vals[5]?.[26] || '0').trim()
      : (vals[5]?.[25] || '0').trim();
    const falta = hasReportedStyleCol
      ? (vals[5]?.[27] || '0').trim()
      : (vals[5]?.[26] || '0').trim();
    const percent = hasReportedStyleCol
      ? (vals[6]?.[27] || '0%').trim()
      : (vals[6]?.[26] || '0%').trim();

    return {
      title: selectedLine,
      hasReportedStyleCol,
      totalCapturado,
      personalizadas,
      stock,
      meta,
      falta,
      percent,
      capturedRows,
      reportedRows,
    };
  }, [supervisorSheet, selectedLine, weekData, parsedSupervisor]);

  const availableMatchStyles = useMemo(() => {
    if (!matchBlock) return [];
    const stylesSet = new Set<string>();
    matchBlock.capturedRows.forEach((c) => {
      if (c.estilo) stylesSet.add(c.estilo.toUpperCase());
    });
    matchBlock.reportedRows.forEach((r) => {
      if (r.estilo) stylesSet.add(r.estilo.toUpperCase());
    });
    return Array.from(stylesSet).sort();
  }, [matchBlock]);

  const toggleMatchStyle = (styleUpper: string) => {
    setMatchSelectedStyles((prev) =>
      prev.includes(styleUpper)
        ? prev.filter((s) => s !== styleUpper)
        : [...prev, styleUpper]
    );
  };

  const filteredMatchCaptured = useMemo(() => {
    if (!matchBlock) return [];
    const q = matchSearchTerm.trim().toLowerCase();
    return matchBlock.capturedRows.filter((item) => {
      if (
        q &&
        !item.po.toLowerCase().includes(q) &&
        !item.estilo.toLowerCase().includes(q) &&
        !item.color.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (matchFilter === 'MATCHED' && item.status !== 'MATCHED') return false;
      if (matchFilter === 'ONLY_CAPTURED' && item.status !== 'ONLY_CAPTURED') return false;
      if (matchFilter === 'ONLY_REPORTED') return false;
      if (matchCategoryFilter !== 'ALL' && item.category !== matchCategoryFilter) return false;
      if (
        matchSelectedStyles.length > 0 &&
        !matchSelectedStyles.includes(item.estilo.toUpperCase())
      ) {
        return false;
      }
      return true;
    });
  }, [matchBlock, matchSearchTerm, matchFilter, matchCategoryFilter, matchSelectedStyles]);

  const filteredMatchReported = useMemo(() => {
    if (!matchBlock) return [];
    const q = matchSearchTerm.trim().toLowerCase();
    return matchBlock.reportedRows.filter((item) => {
      if (
        q &&
        !item.po.toLowerCase().includes(q) &&
        !item.estilo.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (matchFilter === 'MATCHED' && item.status !== 'MATCHED') return false;
      if (matchFilter === 'ONLY_REPORTED' && item.status !== 'ONLY_REPORTED') return false;
      if (matchFilter === 'ONLY_CAPTURED') return false;
      if (matchCategoryFilter !== 'ALL' && item.category !== matchCategoryFilter) return false;
      if (
        matchSelectedStyles.length > 0 &&
        !matchSelectedStyles.includes(item.estilo.toUpperCase())
      ) {
        return false;
      }
      return true;
    });
  }, [matchBlock, matchSearchTerm, matchFilter, matchCategoryFilter, matchSelectedStyles]);

  return (
    <div className="space-y-4">
      <div className="bg-[#0d1017] p-3 rounded-xl border border-white/10 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMatchFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                matchFilter === 'ALL'
                  ? 'bg-[#00f2fe] text-[#0b0e14]'
                  : 'bg-white/5 text-gray-300 hover:text-white'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setMatchFilter('MATCHED')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                matchFilter === 'MATCHED'
                  ? 'bg-emerald-500 text-black'
                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25'
              }`}
            >
              🟢 Reportado y Capturado
            </button>
            <button
              type="button"
              onClick={() => setMatchFilter('ONLY_CAPTURED')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                matchFilter === 'ONLY_CAPTURED'
                  ? 'bg-amber-400 text-black'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25'
              }`}
            >
              🟡 Solo Capturado
            </button>
            <button
              type="button"
              onClick={() => setMatchFilter('ONLY_REPORTED')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                matchFilter === 'ONLY_REPORTED'
                  ? 'bg-slate-200 text-black'
                  : 'bg-white/10 text-gray-200 border border-white/20 hover:bg-white/15'
              }`}
            >
              ⚪ Falta por Capturar
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Filtrar PO o Estilo en Match..."
                value={matchSearchTerm}
                onChange={(e) => setMatchSearchTerm(e.target.value)}
                className="pl-8 pr-7 py-1.5 rounded-lg bg-[#12161f] border border-white/15 focus:border-[#00f2fe] text-xs text-white placeholder-gray-500 outline-none w-52"
              />
              {matchSearchTerm && (
                <button
                  type="button"
                  onClick={() => setMatchSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                if (!matchBlock) return;
                printCuadreMMatch({
                  matchBlock,
                  supervisorTabName,
                  authenticatedUser,
                  matchFilter,
                  matchCategoryFilter,
                  matchSelectedStyles,
                  matchSearchTerm,
                  onBlockedPopup,
                });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_12px_rgba(0,242,254,0.25)]"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir Match</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-gray-400 mr-1">
            <Filter className="w-3 h-3 text-[#00f2fe]" />
            <span>Categoría:</span>
          </span>
          <button
            type="button"
            onClick={() => setMatchCategoryFilter('ALL')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
              matchCategoryFilter === 'ALL'
                ? 'bg-white text-black'
                : 'bg-white/5 text-gray-300 hover:text-white'
            }`}
          >
            Todas
          </button>
          <button
            type="button"
            onClick={() => setMatchCategoryFilter('CUSTOM')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
              matchCategoryFilter === 'CUSTOM'
                ? 'bg-emerald-400 text-black'
                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25'
            }`}
          >
            Personalizadas (CTM)
          </button>
          <button
            type="button"
            onClick={() => setMatchCategoryFilter('SIZING_PACK')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
              matchCategoryFilter === 'SIZING_PACK'
                ? 'bg-purple-400 text-black'
                : 'bg-purple-500/15 text-purple-300 border border-purple-500/35 hover:bg-purple-500/25'
            }`}
          >
            Sizing Packs
          </button>
          <button
            type="button"
            onClick={() => setMatchCategoryFilter('STOCK')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
              matchCategoryFilter === 'STOCK'
                ? 'bg-indigo-400 text-black'
                : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/35 hover:bg-indigo-500/25'
            }`}
          >
            Stock
          </button>
          <button
            type="button"
            onClick={() => setMatchCategoryFilter('TS')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
              matchCategoryFilter === 'TS'
                ? 'bg-sky-400 text-black'
                : 'bg-sky-500/15 text-sky-300 border border-sky-500/35 hover:bg-sky-500/25'
            }`}
          >
            TS (Team Spirit)
          </button>
        </div>

        {availableMatchStyles.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
            <span className="text-[10px] font-black uppercase text-gray-400 mr-1">
              Estilos ({matchSelectedStyles.length > 0 ? `${matchSelectedStyles.length} sel.` : 'Todos'}):
            </span>
            {matchSelectedStyles.length > 0 && (
              <button
                type="button"
                onClick={() => setMatchSelectedStyles([])}
                className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 text-[10px] font-black cursor-pointer"
              >
                Limpiar ({matchSelectedStyles.length})
              </button>
            )}
            {availableMatchStyles.map((st) => {
              const active = matchSelectedStyles.includes(st);
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => toggleMatchStyle(st)}
                  className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-bold transition-all cursor-pointer border ${
                    active
                      ? 'bg-[#00f2fe] text-[#0b0e14] border-[#00f2fe] font-black'
                      : 'bg-[#12161f] text-gray-300 border-white/10 hover:border-white/30'
                  }`}
                >
                  {st}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loadingSupervisor ? (
        <div className="py-12 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-[#00f2fe]" />
          <span>Cargando tabla de Auditoría / Match de {supervisorTabName}...</span>
        </div>
      ) : matchBlock ? (
        <div className="rounded-2xl border border-white/15 bg-[#0d1017] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-lg bg-blue-600/30 border border-blue-400/40 text-blue-200 font-black text-xs uppercase">
                {matchBlock.title}
              </span>
              <span className="text-[11px] font-mono text-gray-400">
                Capturados: <strong className="text-white">{matchBlock.capturedRows.length}</strong> • Reportados:{' '}
                <strong className="text-white">{matchBlock.reportedRows.length}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-gray-300">
                Total Cap: <strong className="text-emerald-300">{matchBlock.totalCapturado}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                Pers: <strong>{matchBlock.personalizadas}</strong> ({matchBlock.percent})
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
                Stock: <strong>{matchBlock.stock}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300">
                Meta: <strong>{matchBlock.meta}</strong> • Falta: <strong>{matchBlock.falta}</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-7 overflow-auto max-h-[50vh] custom-scrollbar rounded-xl border border-white/10">
              <div className="bg-blue-800/60 text-white font-black uppercase text-[11px] px-3 py-1.5 text-center tracking-wider">
                CAPTURADO EN NEWSOFT ({filteredMatchCaptured.length})
              </div>
              <table className="w-full text-center text-xs font-mono border-collapse">
                <thead className="sticky top-0 bg-[#161c28] text-[10px] text-gray-300 uppercase">
                  <tr className="border-b border-white/10">
                    <th className="py-2 px-2 w-12">TS</th>
                    <th className="py-2 px-2.5">PO CAPTURADO</th>
                    <th className="py-2 px-2.5">ESTILO</th>
                    <th className="py-2 px-2.5">COLOR</th>
                    <th className="py-2 px-2.5 text-right"># CAPTURADO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredMatchCaptured.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-gray-500 text-xs">
                        Sin registros con el filtro seleccionado.
                      </td>
                    </tr>
                  ) : (
                    filteredMatchCaptured.map((c) => {
                      const isMatched = c.status === 'MATCHED';
                      return (
                        <tr
                          key={c.id}
                          className={
                            isMatched
                              ? 'bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/25'
                              : 'bg-amber-500/20 text-amber-100 hover:bg-amber-500/25'
                          }
                        >
                          <td className="py-1.5 px-2 font-black">
                            {c.ts ? (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500 text-black text-[9px]">
                                {c.ts}
                              </span>
                            ) : (
                              ''
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 font-black">{c.po}</td>
                          <td className="py-1.5 px-2.5 font-bold">{c.estilo}</td>
                          <td className="py-1.5 px-2.5">{c.color}</td>
                          <td className="py-1.5 px-2.5 text-right font-black">
                            {c.capturado}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="xl:col-span-5 overflow-auto max-h-[50vh] custom-scrollbar rounded-xl border border-white/10">
              <div className="bg-indigo-800/60 text-white font-black uppercase text-[11px] px-3 py-1.5 text-center tracking-wider">
                REPORTADO POR SUPERVISOR ({filteredMatchReported.length})
              </div>
              <table className="w-full text-center text-xs font-mono border-collapse">
                <thead className="sticky top-0 bg-[#161c28] text-[10px] text-gray-300 uppercase">
                  <tr className="border-b border-white/10">
                    <th className="py-2 px-2.5">PO REPORTADO</th>
                    <th className="py-2 px-2.5">ESTILO</th>
                    <th className="py-2 px-2.5 text-right">QTY REPORTADA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredMatchReported.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-gray-500 text-xs">
                        Sin registros con el filtro seleccionado.
                      </td>
                    </tr>
                  ) : (
                    filteredMatchReported.map((r) => {
                      const isMatched = r.status === 'MATCHED';
                      return (
                        <tr
                          key={r.id}
                          className={
                            isMatched
                              ? 'bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/25'
                              : 'bg-white/[0.04] text-gray-100 hover:bg-white/10'
                          }
                        >
                          <td className="py-1.5 px-2.5 font-black">{r.po}</td>
                          <td className="py-1.5 px-2.5 font-bold">{r.estilo || '—'}</td>
                          <td className="py-1.5 px-2.5 text-right font-black">
                            {r.qty}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="py-10 text-center text-xs text-gray-500">
          No se encontraron datos de Match en {supervisorTabName}.
        </div>
      )}
    </div>
  );
};
