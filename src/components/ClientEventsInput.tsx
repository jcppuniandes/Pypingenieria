import React, { useState, useCallback } from 'react';
import { ClipboardList, X, Plus, AlertCircle, Upload, FileText, Loader2 } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { extractTextFromPDF } from '../services/gemini';
import { cn } from '../lib/utils';
import * as mammoth from 'mammoth';

interface ClientEventsInputProps {
  onEventsChange: (events: string) => void;
  initialValue?: string;
}

export const ClientEventsInput: React.FC<ClientEventsInputProps> = ({ onEventsChange, initialValue = '' }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState(initialValue);
  const [isExtracting, setIsExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const extractTextFromDocx = async (file: File): Promise<string> => {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.extractRawText({ arrayBuffer });
      return result.value;
    } catch (err) {
      console.error("Error parsing docx with mammoth:", err);
      return "[Error al procesar archivo Word]";
    }
  };

  const MAX_FILE_SIZE_MB = 25;
  const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;

    const oversized = acceptedFiles.filter(f => f.size > MAX_FILE_SIZE_BYTES);
    if (oversized.length > 0) {
      setError(`Archivo(s) demasiado grande(s): ${oversized.map(f => f.name).join(', ')}. Máximo ${MAX_FILE_SIZE_MB} MB por archivo.`);
      return;
    }

    setIsExtracting(true);
    setError(null);

    try {
      let combinedText = '';
      for (const file of acceptedFiles) {
        if (file.type === 'application/pdf') {
          const reader = new FileReader();
          const base64 = await new Promise<string>((resolve) => {
            reader.onload = () => resolve((reader.result as string).split(',')[1]);
            reader.readAsDataURL(file);
          });
          const extracted = await extractTextFromPDF(base64, file.name);
          combinedText += `\n--- EVENTOS DESDE ${file.name} ---\n${extracted}\n`;
        } else if (file.type === 'text/plain' || file.name.endsWith('.txt')) {
          const content = await file.text();
          combinedText += `\n--- EVENTOS DESDE ${file.name} ---\n${content}\n`;
        } else if (file.name.endsWith('.docx')) {
          const content = await extractTextFromDocx(file);
          combinedText += `\n--- EVENTOS DESDE ${file.name} ---\n${content}\n`;
        } else {
          combinedText += `\n[Archivo ${file.name} no procesable automáticamente. Por favor copia el texto manualmente.]\n`;
        }
      }
      
      setText(prev => (prev ? prev + '\n' + combinedText : combinedText));
    } catch (err) {
      console.error("Error extracting text:", err);
      setError("Error al extraer texto del archivo. Intenta copiar y pegar.");
    } finally {
      setIsExtracting(false);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'text/plain': ['.txt'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx']
    },
    multiple: true
  });

  const handleSave = () => {
    onEventsChange(text);
    setIsOpen(false);
  };

  return (
    <div className="w-full max-w-2xl mx-auto mb-6">
      {!isOpen ? (
        <button
          onClick={() => setIsOpen(true)}
          className="w-full p-4 bg-white border border-zinc-200 rounded-2xl shadow-sm hover:border-blue-400 hover:bg-blue-50/30 transition-all flex items-center justify-between group"
        >
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 text-blue-600 rounded-lg group-hover:bg-blue-600 group-hover:text-white transition-colors">
              <ClipboardList size={20} />
            </div>
            <div className="text-left">
              <p className="text-sm font-bold text-zinc-900">Eventos Identificados por el Cliente (Opcional)</p>
              <p className="text-xs text-zinc-500">Agrega una lista o sube un archivo para compararlos con la IA.</p>
            </div>
          </div>
          {text ? (
            <span className="px-2 py-1 bg-blue-100 text-blue-700 text-[10px] font-bold rounded-full uppercase">Configurado</span>
          ) : (
            <Plus size={18} className="text-zinc-400" />
          )}
        </button>
      ) : (
        <div className="bg-white border border-blue-200 rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
          <div className="p-4 border-b border-zinc-100 bg-blue-50/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList size={18} className="text-blue-600" />
              <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-widest">Eventos del Cliente</h3>
            </div>
            <button onClick={() => setIsOpen(false)} className="text-zinc-400 hover:text-zinc-600">
              <X size={18} />
            </button>
          </div>
          <div className="p-4 space-y-4">
            <div className="p-3 bg-amber-50 border border-amber-100 rounded-xl flex items-start gap-2">
              <AlertCircle size={14} className="text-amber-500 shrink-0 mt-0.5" />
              <p className="text-[10px] text-amber-700 leading-tight">
                Ingresa los eventos manualmente o arrastra un archivo (PDF, Word o TXT) para extraerlos. La IA los validará contra el documento principal.
              </p>
            </div>

            {/* Dropzone */}
            <div
              {...getRootProps()}
              className={cn(
                "border-2 border-dashed rounded-xl p-6 transition-all cursor-pointer text-center",
                isDragActive ? "border-blue-500 bg-blue-50" : "border-zinc-200 hover:border-blue-300 hover:bg-zinc-50",
                isExtracting && "opacity-50 cursor-not-allowed"
              )}
            >
              <input {...getInputProps()} />
              {isExtracting ? (
                <div className="flex flex-col items-center gap-2">
                  <Loader2 size={24} className="text-blue-500 animate-spin" />
                  <p className="text-xs font-medium text-zinc-600">Extrayendo texto...</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Upload size={24} className="text-zinc-400" />
                  <p className="text-xs font-medium text-zinc-600">Sube un PDF, Word o TXT con tus eventos</p>
                  <p className="text-[10px] text-zinc-400">El texto se extraerá automáticamente al cuadro de abajo</p>
                </div>
              )}
            </div>

            {error && (
              <div className="p-2 bg-red-50 border border-red-100 rounded-lg text-[10px] text-red-600 flex items-center gap-2">
                <AlertCircle size={12} />
                {error}
              </div>
            )}

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ejemplo:&#10;1. Retraso por huelga de transporte en Mayo&#10;2. Falta de planos estructurales sector B..."
              className="w-full h-40 p-4 bg-zinc-50 border border-zinc-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none placeholder:text-zinc-400"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setText(''); onEventsChange(''); setIsOpen(false); }}
                className="px-4 py-2 text-xs font-bold text-zinc-500 hover:text-zinc-700"
              >
                Limpiar
              </button>
              <button
                onClick={handleSave}
                className="px-6 py-2 bg-blue-600 text-white text-xs font-bold rounded-lg hover:bg-blue-700 transition-colors shadow-md"
              >
                Guardar y Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

