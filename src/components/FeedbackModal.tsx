import React, { useState } from 'react';
import { BrainCircuit, X, MessageSquare, Trash2, PlusCircle } from 'lucide-react';
import { FeedbackItem } from '../types';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  globalFeedback: FeedbackItem[];
  onDeleteFeedback: (id: string) => void;
  onAddFeedback?: (text: string) => void;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  isOpen,
  onClose,
  globalFeedback,
  onDeleteFeedback,
  onAddFeedback
}) => {
  const [newRule, setNewRule] = useState('');

  if (!isOpen) return null;

  const handleAdd = () => {
    if (!newRule.trim() || !onAddFeedback) return;
    onAddFeedback(newRule.trim());
    setNewRule('');
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-amber-50">
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <BrainCircuit className="text-amber-600" /> Repositorio de Estilo y Aprendizaje
          </h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200 transition-colors">
            <X size={20} />
          </button>
        </div>
        
        <div className="p-6 overflow-y-auto flex-1 bg-slate-50/50 custom-scrollbar">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6">
            <p className="text-xs text-amber-800 leading-relaxed">
              <strong>¿Cómo funciona?</strong> Estas reglas se envían a la IA en cada nueva generación. La IA "aprende" de tus preferencias para adaptarse a tu forma de escribir.
            </p>
          </div>

          {/* Manual Input */}
          <div className="mb-8 p-4 bg-white rounded-2xl border-2 border-dashed border-amber-200">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-xs font-black text-amber-700 uppercase tracking-widest flex items-center gap-2">
                <PlusCircle size={14} /> Añadir Regla de Estilo Manual
              </h3>
              <button 
                onClick={() => {
                  const rules = [
                    "Evitar frases cortas o cortantes. Mantener un ritmo de oraciones largas y complejas, unidas por subordinadas que justifiquen cada afirmación técnica.",
                    "Iniciar las transiciones de ideas con conectores formales (ej: 'Es de señalar que', 'Por lo anterior debidamente argumentado', 'Dicho lo anterior').",
                    "Ritmo de 'Contexto-Acción': Primero establecer la base normativa o el hecho previo dentro de la misma frase antes de llegar al núcleo de la reclamación.",
                    "Interpolar precisiones técnicas (como NITs, fechas o leyes) dentro del flujo de la frase sin romper la armonía del párrafo."
                  ];
                  rules.forEach(r => onAddFeedback && onAddFeedback(r));
                }}
                className="text-[10px] font-bold text-amber-600 hover:text-amber-700 underline"
              >
                Cargar mi ritmo personal
              </button>
            </div>
            <div className="flex gap-2">
              <input 
                type="text"
                value={newRule}
                onChange={(e) => setNewRule(e.target.value)}
                placeholder="Ej: 'Usa siempre la voz pasiva' o 'Evita la palabra importante'..."
                className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-sm outline-none focus:border-amber-400 transition-all"
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              />
              <button 
                onClick={handleAdd}
                disabled={!newRule.trim()}
                className="px-4 py-2 bg-amber-500 text-white rounded-xl text-xs font-bold hover:bg-amber-600 transition-all disabled:opacity-50"
              >
                Añadir
              </button>
            </div>
          </div>

          {globalFeedback.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <MessageSquare size={48} className="mx-auto mb-4 opacity-20" />
              <p className="text-sm font-medium">Aún no hay observaciones en el repositorio.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Reglas Guardadas</h3>
              {globalFeedback.map(item => {
                const dateStr = new Date(item.date).toLocaleDateString('es-CO', { 
                  day: '2-digit', month: '2-digit', year: '2-digit'
                });
                return (
                  <div key={item.id} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm relative group hover:border-amber-200 transition-all">
                    <div className="flex justify-between items-start mb-2">
                      <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded uppercase tracking-wider">
                        {item.source === 'Manual' ? 'Regla Manual' : `Aprendizaje: ${dateStr}`}
                      </span>
                      <button 
                        onClick={() => onDeleteFeedback(item.id)}
                        className="text-slate-300 hover:text-rose-500 transition-colors"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <p className="text-sm text-slate-700 italic leading-relaxed">"{item.text}"</p>
                    {item.source !== 'Manual' && (
                      <div className="mt-2 pt-2 border-t border-slate-50 text-[10px] text-slate-400 font-medium">
                        Origen: {item.source}
                      </div>
                    )}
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
