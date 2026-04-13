import React from 'react';
import { BookOpen, X } from 'lucide-react';

interface CitationModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: string;
}

export const CitationModal: React.FC<CitationModalProps> = ({ isOpen, onClose, report }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-orange-50">
          <h2 className="text-lg font-black text-orange-700 flex items-center gap-2">
            <BookOpen size={20} /> Auditoría de Citas APA 7
          </h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200 transition-colors">
            <X size={20} />
          </button>
        </div>
        <div className="p-6 overflow-y-auto bg-slate-50/50 prose prose-slate max-w-none text-sm">
          <div dangerouslySetInnerHTML={{ __html: report.replace(/\n/g, '<br/>') }} />
        </div>
      </div>
    </div>
  );
};
