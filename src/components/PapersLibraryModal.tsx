import React from 'react';
import { Library, X, Trash2, ExternalLink } from 'lucide-react';
import { AcademicReference } from '../types';

interface PapersLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  library: AcademicReference[];
  onRemoveFromLibrary: (id: string) => void;
}

export const PapersLibraryModal: React.FC<PapersLibraryModalProps> = ({
  isOpen,
  onClose,
  library,
  onRemoveFromLibrary
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
      <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-emerald-50/50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-100 rounded-xl text-emerald-600">
              <Library size={24} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-800 uppercase tracking-tight">Biblioteca de Papers</h2>
              <p className="text-xs text-emerald-600 font-medium">Papers guardados para fundamentar tus documentos</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white rounded-full transition-colors text-slate-400 hover:text-slate-600">
            <X size={24} />
          </button>
        </div>
        
        <div className="p-6 overflow-y-auto custom-scrollbar flex-1 bg-slate-50/30">
          {library.length > 0 ? (
            <div className="grid gap-4">
              {library.map((ref) => (
                <div key={ref.id} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm hover:border-emerald-200 transition-all group">
                  <div className="flex justify-between items-start gap-4 mb-2">
                    <h4 className="font-bold text-slate-800 leading-tight flex-1">{ref.title}</h4>
                    <button 
                      onClick={() => onRemoveFromLibrary(ref.id)}
                      className="p-2 text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all"
                      title="Eliminar de la biblioteca"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 mb-3">
                    <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">
                      {ref.year}
                    </span>
                    <span className="text-[10px] bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full font-bold truncate max-w-[200px]">
                      {ref.authors}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-3 italic mb-3">
                    {ref.abstract}
                  </p>
                  {ref.doi && (
                    <a 
                      href={ref.doi.startsWith('http') ? ref.doi : `https://doi.org/${ref.doi}`} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-[10px] text-indigo-500 hover:underline flex items-center gap-1"
                    >
                      <ExternalLink size={10} /> Ver fuente original
                    </a>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 text-slate-400">
              <Library size={48} className="mx-auto mb-4 opacity-20" />
              <p className="text-sm font-medium">Tu biblioteca está vacía.</p>
              <p className="text-xs mt-2">Busca papers y guárdalos aquí para usarlos como contexto.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
