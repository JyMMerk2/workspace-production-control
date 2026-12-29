import React, { useState, useCallback } from 'react';
import { X, Copy, Check } from 'lucide-react';
import { SheetRowItem } from './desgloseTypes';

interface DesglosePreviewCopyModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTabLabel: string;
  items: SheetRowItem[];
}

export const DesglosePreviewCopyModal: React.FC<DesglosePreviewCopyModalProps> = ({
  isOpen,
  onClose,
  activeTabLabel,
  items,
}) => {
  const [copiedPreviewTable, setCopiedPreviewTable] = useState(false);

  const handleCopyPreviewTable = useCallback(async () => {
    const header = ['Código Componente', 'Item', 'Ubicación', 'Cantidad', 'Estado'].join('\t');
    const lines = items.map((row) => {
      const estado =
        row.validado && row.candado
          ? 'Cerrado'
          : row.enRevision
          ? 'Revisión'
          : row.validado
          ? 'Validado OK'
          : 'Pendiente';
      return [
        row.codigo || '',
        row.item || '',
        row.ubicacion || '-',
        Number(row.newsoft) || 0,
        estado,
      ].join('\t');
    });
    const tsv = [header, ...lines].join('\n');
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(tsv);
      } else {
        const ta = document.createElement('textarea');
        ta.value = tsv;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedPreviewTable(true);
      setTimeout(() => setCopiedPreviewTable(false), 1800);
    } catch {}
  }, [items]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="bg-[#12161f] border border-cyan-400/50 rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-black uppercase text-cyan-300">
              Vista Previa / Copiar — {activeTabLabel} ({items.length.toLocaleString()} ítems)
            </h3>
            <p className="text-[11px] text-gray-400">
              Copia la tabla en formato compatible con Excel, Google Sheets o Slack.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto custom-scrollbar border border-white/10 rounded-xl bg-[#0d1017]">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-[#12161f] border-b border-white/10 text-gray-300 uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Código Componente</th>
                <th className="py-2.5 px-3">Item</th>
                <th className="py-2.5 px-3">Ubicación</th>
                <th className="py-2.5 px-3 text-right">Cantidad</th>
                <th className="py-2.5 px-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {items.map((row) => {
                const estado =
                  row.validado && row.candado
                    ? 'Cerrado'
                    : row.enRevision
                    ? 'Revisión'
                    : row.validado
                    ? 'Validado OK'
                    : 'Pendiente';
                return (
                  <tr key={row.rowNumber} className="hover:bg-white/5">
                    <td className="py-2 px-3 font-mono font-bold text-cyan-300">
                      {row.codigo}
                    </td>
                    <td className="py-2 px-3 text-gray-200">{row.item}</td>
                    <td className="py-2 px-3 font-mono text-amber-300">
                      {row.ubicacion || '-'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-white">
                      {(Number(row.newsoft) || 0).toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-gray-300">{estado}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={handleCopyPreviewTable}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs cursor-pointer"
          >
            {copiedPreviewTable ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>¡Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar para validar</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
