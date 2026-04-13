import React from 'react';
import { ShieldAlert, X, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import ReactMarkdown from 'react-markdown';

interface RiskAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: string;
}

export const RiskAuditModal: React.FC<RiskAuditModalProps> = ({ isOpen, onClose, report }) => {
  if (!isOpen) return null;

  // Extract risk level from report if possible for styling
  const riskLevel = report.toLowerCase().includes('riesgo alto') ? 'high' : 
                    report.toLowerCase().includes('riesgo medio') ? 'medium' : 'low';

  const riskColors = {
    high: 'bg-red-50 border-red-200 text-red-700',
    medium: 'bg-amber-50 border-amber-200 text-amber-700',
    low: 'bg-emerald-50 border-emerald-200 text-emerald-700'
  };

  const riskIcons = {
    high: <ShieldAlert className="text-red-600" />,
    medium: <AlertTriangle className="text-amber-600" />,
    low: <CheckCircle2 className="text-emerald-600" />
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[100] flex items-center justify-center p-4">
      <div className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh] border border-slate-200 animate-in fade-in zoom-in duration-300">
        <div className={`p-6 border-b flex justify-between items-center ${riskColors[riskLevel]}`}>
          <div className="flex items-center gap-3">
            {riskIcons[riskLevel]}
            <div>
              <h2 className="text-xl font-black uppercase tracking-tighter">
                Auditoría de Riesgo de Rechazo
              </h2>
              <p className="text-[10px] font-bold uppercase tracking-widest opacity-70">
                Análisis Crítico de Viabilidad Académica
              </p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-2 hover:bg-black/5 rounded-full transition-colors"
          >
            <X size={24} />
          </button>
        </div>
        
        <div className="p-8 overflow-y-auto bg-[#fdfdfc] custom-scrollbar">
          <div className="prose prose-slate max-w-none prose-sm prose-headings:font-black prose-headings:uppercase prose-headings:tracking-tighter prose-p:leading-relaxed prose-li:my-1">
            <ReactMarkdown>{report}</ReactMarkdown>
          </div>
          
          <div className="mt-8 p-4 bg-slate-100 rounded-2xl border border-slate-200 flex items-start gap-3">
            <Info size={18} className="text-slate-500 mt-0.5 shrink-0" />
            <p className="text-[11px] text-slate-600 leading-relaxed italic">
              Este reporte simula el criterio de un revisor humano estricto. Las correcciones sugeridas deben ser aplicadas manualmente o mediante el módulo de redacción para asegurar la aprobación final.
            </p>
          </div>
        </div>
        
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button 
            onClick={onClose}
            className="px-6 py-2 bg-slate-900 text-white rounded-xl font-bold text-xs hover:bg-slate-800 transition-all shadow-lg shadow-slate-900/20"
          >
            Cerrar Reporte
          </button>
        </div>
      </div>
    </div>
  );
};
