import React from 'react';
import { FileText, X, BookOpen, History, Trash2, Download } from 'lucide-react';
import { SavedDoc } from '../types';

interface LibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  savedDocs: SavedDoc[];
  onLoadDocument: (doc: SavedDoc) => void;
  onDeleteDocument: (docId: string) => void;
}

export const LibraryModal: React.FC<LibraryModalProps> = ({
  isOpen,
  onClose,
  savedDocs,
  onLoadDocument,
  onDeleteDocument
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <FileText className="text-indigo-600" /> Mis Documentos Generados
          </h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200 transition-colors">
            <X size={20} />
          </button>
        </div>
        <div className="p-6 overflow-y-auto flex-1 bg-slate-50/50">
          {savedDocs.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <BookOpen size={48} className="mx-auto mb-4 opacity-20" />
              <p className="text-sm font-medium">No tienes documentos guardados aún.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {savedDocs.map(doc => {
                const dateStr = new Date(doc.updatedAt).toLocaleString('es-CO', { 
                  timeZone: 'America/Bogota',
                  day: '2-digit', month: '2-digit', year: '2-digit', 
                  hour: '2-digit', minute: '2-digit' 
                });
                return (
                  <div key={doc.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow flex justify-between items-center">
                    <div>
                      <h4 className="font-bold text-slate-900 mb-1 line-clamp-1">{doc.topic || 'Sin tema'}</h4>
                      <div className="flex items-center gap-4 text-xs text-slate-500 font-medium">
                        <span className="flex items-center gap-1"><History size={14} /> {doc.versions.length} versión(es)</span>
                        <span>Actualizado: {dateStr}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => onLoadDocument(doc)}
                        className="px-4 py-2 bg-indigo-50 text-indigo-600 font-bold text-xs rounded-xl hover:bg-indigo-100 transition-colors"
                      >
                        Cargar
                      </button>
                      <button 
                        onClick={() => onDeleteDocument(doc.id)}
                        className="p-2 text-rose-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                        title="Eliminar documento"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
