import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, BookOpen, ShieldCheck, Zap, FileText, Search } from 'lucide-react';

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ isOpen, onClose }) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="bg-[#151619] border border-[#2A2B2F] rounded-xl w-full max-w-2xl max-h-[80vh] overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="p-6 border-b border-[#2A2B2F] flex items-center justify-between bg-[#1A1B1E]">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-500/10 rounded-lg">
                  <BookOpen className="w-5 h-5 text-blue-400" />
                </div>
                <h2 className="text-xl font-semibold text-white tracking-tight">Manual de Uso: AcademicWriter Pro</h2>
              </div>
              <button
                onClick={onClose}
                className="p-2 hover:bg-[#2A2B2F] rounded-full transition-colors text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-8 overflow-y-auto space-y-8 custom-scrollbar">
              <section>
                <h3 className="text-blue-400 font-medium mb-4 flex items-center gap-2">
                  <Zap className="w-4 h-4" /> 1. Pipeline de Generación Blindada
                </h3>
                <p className="text-gray-400 text-sm leading-relaxed mb-4">
                  El sistema utiliza un proceso de 4 etapas para maximizar la aprobación:
                </p>
                <ul className="space-y-3 text-sm text-gray-300">
                  <li className="flex gap-3">
                    <span className="text-blue-500 font-bold">01.</span>
                    <span><strong>Análisis RAG:</strong> Extrae contexto técnico de fuentes externas para evitar alucinaciones.</span>
                  </li>
                  <li className="flex gap-3">
                    <span className="text-blue-500 font-bold">02.</span>
                    <span><strong>Blueprinting:</strong> Diseña una estructura académica estricta (Introducción, Marco Teórico, Análisis, Conclusiones).</span>
                  </li>
                  <li className="flex gap-3">
                    <span className="text-blue-500 font-bold">03.</span>
                    <span><strong>Redacción Atómica:</strong> Genera cada sección con alta densidad de citas APA 7 y variabilidad sintáctica (Anti-IA).</span>
                  </li>
                  <li className="flex gap-3">
                    <span className="text-blue-500 font-bold">04.</span>
                    <span><strong>Auditoría de Calidad:</strong> Evalúa el documento final y aplica humanización automática si el riesgo de rechazo es alto.</span>
                  </li>
                </ul>
              </section>

              <section>
                <h3 className="text-green-400 font-medium mb-4 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4" /> 2. Herramientas de Auditoría
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 bg-[#1A1B1E] border border-[#2A2B2F] rounded-lg">
                    <h4 className="text-white text-sm font-medium mb-2">Riesgo de Rechazo</h4>
                    <p className="text-gray-500 text-xs">Simula un revisor humano implacable. Detecta frases genéricas y falta de profundidad.</p>
                  </div>
                  <div className="p-4 bg-[#1A1B1E] border border-[#2A2B2F] rounded-lg">
                    <h4 className="text-white text-sm font-medium mb-2">Auditoría de Citas</h4>
                    <p className="text-gray-500 text-xs">Verifica que cada afirmación técnica esté respaldada por una cita en formato APA 7.</p>
                  </div>
                </div>
              </section>

              <section>
                <h3 className="text-orange-400 font-medium mb-4 flex items-center gap-2">
                  <Search className="w-4 h-4" /> 3. Consejos para el Éxito
                </h3>
                <div className="space-y-4 text-sm text-gray-400">
                  <div className="flex gap-3">
                    <div className="mt-1"><FileText className="w-4 h-4 text-orange-500" /></div>
                    <p><strong className="text-white">Contexto es Rey:</strong> Sube documentos PDF/DOCX previos en la sección de "Contexto" para que la IA aprenda tu estilo y terminología específica.</p>
                  </div>
                  <div className="flex gap-3">
                    <div className="mt-1"><Zap className="w-4 h-4 text-orange-500" /></div>
                    <p><strong className="text-white">Humanización Manual:</strong> Si el score de originalidad es bajo, usa el botón "Humanizar" para romper patrones de IA detectables.</p>
                  </div>
                </div>
              </section>

              <div className="pt-6 border-t border-[#2A2B2F]">
                <p className="text-[10px] text-gray-600 uppercase tracking-widest text-center">
                  Diseñado para entornos de validación estricta • v2.0
                </p>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
