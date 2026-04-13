import React, { useState, useEffect } from 'react';
import { X, Mic, Calendar, Copy, Plus, Loader2, AlertCircle } from 'lucide-react';
import { auth, db } from '../firebase';
import { collection, query, orderBy, getDocs } from 'firebase/firestore';

interface CallSummary {
  id: string;
  date: number;
  summary: string;
  uid: string;
}

interface CallSummariesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsert: (summary: string) => void;
}

export const CallSummariesModal: React.FC<CallSummariesModalProps> = ({ isOpen, onClose, onInsert }) => {
  const [summaries, setSummaries] = useState<CallSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && auth.currentUser) {
      fetchSummaries();
    }
  }, [isOpen]);

  const fetchSummaries = async () => {
    if (!auth.currentUser) return;
    setIsLoading(true);
    setError(null);
    try {
      const q = query(
        collection(db, `users/${auth.currentUser.uid}/callSummaries`),
        orderBy('date', 'desc')
      );
      const querySnapshot = await getDocs(q);
      const data = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CallSummary));
      setSummaries(data);
    } catch (err: any) {
      console.error("Error fetching summaries:", err);
      setError("Error al cargar los resúmenes.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
          <div>
            <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
              <Mic className="text-rose-500" /> Repositorio de Resúmenes
            </h2>
            <p className="text-xs text-slate-500 mt-1 font-medium">
              Historial de reuniones grabadas y resumidas por la IA.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-full transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center h-64 text-slate-400">
              <Loader2 className="w-8 h-8 animate-spin mb-4 text-rose-500" />
              <p className="text-sm font-medium">Cargando resúmenes...</p>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center h-64 text-rose-500">
              <AlertCircle className="w-12 h-12 mb-4 opacity-50" />
              <p className="text-sm font-bold">{error}</p>
            </div>
          ) : summaries.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-slate-400">
              <Mic className="w-12 h-12 mb-4 opacity-20" />
              <p className="text-sm font-bold text-slate-600">No hay resúmenes guardados</p>
              <p className="text-xs mt-2">Usa el Grabador de Reuniones en el Monitor de Encargos para crear uno.</p>
            </div>
          ) : (
            <div className="grid gap-6">
              {summaries.map((summary) => (
                <div key={summary.id} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex justify-between items-start mb-4">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-lg">
                      <Calendar size={14} className="text-slate-500" />
                      {new Date(summary.date).toLocaleString()}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleCopy(summary.id, summary.summary)}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition-colors flex items-center gap-2"
                      >
                        {copiedId === summary.id ? <span className="text-emerald-600">¡Copiado!</span> : <><Copy size={14} /> Copiar</>}
                      </button>
                      <button
                        onClick={() => {
                          onInsert(summary.summary);
                          onClose();
                        }}
                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-2 shadow-sm"
                      >
                        <Plus size={14} />
                        Usar en Redacción
                      </button>
                    </div>
                  </div>
                  <div className="prose prose-sm prose-slate max-w-none bg-slate-50 p-4 rounded-xl border border-slate-100 whitespace-pre-wrap">
                    {summary.summary}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
