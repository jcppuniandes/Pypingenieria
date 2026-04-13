import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload, FileText, X, Loader2, AlertCircle, CheckCircle2, Archive, FileSearch } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import JSZip from 'jszip';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface FileUploadProps {
  onFileAnalyzed: (result: any) => void;
  isAnalyzing: boolean;
  analysisStep?: string;
}

export const FileUpload: React.FC<FileUploadProps> = ({ onFileAnalyzed, isAnalyzing, analysisStep }) => {
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [useRag, setUseRag] = useState(true);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      setFiles(prev => [...prev, ...acceptedFiles]);
      setError(null);
    }
  }, []);

  const onDropRejected = useCallback((fileRejections: any) => {
    const errors = fileRejections.map((rej: any) => {
      if (rej.errors[0].code === 'file-too-large') return `El archivo ${rej.file.name} es demasiado grande (máx 500MB).`;
      return `Error en ${rej.file.name}: ${rej.errors[0].message}`;
    });
    setError(errors.join(' '));
  }, []);

  const formatSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const totalSize = files.reduce((acc, file) => acc + file.size, 0);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    onDropRejected,
    accept: {
      'application/pdf': ['.pdf'],
      'application/json': ['.json'],
      'application/zip': ['.zip', '.x-zip-compressed'],
      'application/msword': ['.doc'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
      'text/plain': ['.txt']
    },
    multiple: true,
    disabled: isAnalyzing || isProcessing,
    maxSize: 500 * 1024 * 1024 // 500MB limit per file
  } as any);

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleAnalyze = async () => {
    if (files.length === 0) return;

    setIsProcessing(true);
    try {
      const processedFiles = [];
      
      for (const file of files) {
        if (file.name.endsWith('.zip')) {
          const zip = new JSZip();
          const contents = await zip.loadAsync(file);
          
          for (const [filename, zipEntry] of Object.entries(contents.files)) {
            if (zipEntry.dir) continue;
            const isTarget = filename.toLowerCase().endsWith('.pdf') || 
                            filename.toLowerCase().endsWith('.doc') || 
                            filename.toLowerCase().endsWith('.docx') ||
                            filename.toLowerCase().endsWith('.txt');
            
            if (isTarget) {
              const blob = await zipEntry.async('blob');
              const reader = new FileReader();
              const fileData = await new Promise((resolve) => {
                reader.onload = () => resolve(reader.result as string);
                reader.readAsDataURL(blob);
              });
              
              processedFiles.push({
                name: filename,
                base64: fileData as string,
                mimeType: filename.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'text/plain'
              });
            }
          }
        } else {
          const reader = new FileReader();
          const fileData = await new Promise((resolve) => {
            reader.onload = () => resolve(reader.result as string);
            reader.readAsDataURL(file);
          });
          
          processedFiles.push({
            name: file.name,
            base64: fileData as string,
            mimeType: file.type || 'application/pdf'
          });
        }
      }

      if (processedFiles.length === 0) {
        throw new Error("No se encontraron archivos procesables (.pdf, .doc, .docx, .txt) en la selección.");
      }

      onFileAnalyzed({ 
        multipleFiles: processedFiles,
        fileName: files.length === 1 ? files[0].name : `${files.length} documentos combinados`,
        useRag
      });
      
      setIsProcessing(false);
    } catch (err) {
      console.error("Processing error:", err);
      setError("Error al procesar los archivos. Asegúrate de que no estén dañados.");
      setIsProcessing(false);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4">
      <div
        {...getRootProps()}
        className={cn(
          "relative border-2 border-dashed rounded-2xl p-12 transition-all duration-300 cursor-pointer group",
          isDragActive ? "border-emerald-500 bg-emerald-50/50" : "border-zinc-200 hover:border-emerald-400 hover:bg-zinc-50",
          isAnalyzing && "opacity-50 cursor-not-allowed"
        )}
      >
        <input {...getInputProps()} />
        <div className="flex flex-col items-center justify-center space-y-4 text-center">
          <div className={cn(
            "p-4 rounded-full bg-zinc-100 text-zinc-500 group-hover:text-emerald-500 group-hover:bg-emerald-100 transition-colors",
            isDragActive && "bg-emerald-100 text-emerald-500"
          )}>
            <Upload size={32} />
          </div>
          <div>
            <p className="text-lg font-medium text-zinc-900">
              {files.length > 0 ? `${files.length} archivos seleccionados (${formatSize(totalSize)})` : "Arrastra y suelta informes, cronogramas u oficios"}
            </p>
            <p className="text-sm text-zinc-500 mt-1">
              Soporta múltiples PDF, DOC, ZIP, MPP, XER (Análisis forense de correspondencia)
            </p>
          </div>
        </div>
      </div>
      
      <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-xl flex items-start gap-3">
        <FileSearch size={18} className="text-emerald-600 shrink-0 mt-0.5" />
        <div className="text-xs text-emerald-800 leading-relaxed">
          <b>Capacidad Forense Multi-Documento:</b> Puedes subir múltiples oficios, cartas y minutas. El motor cruzará la información de todos los documentos para identificar eventos con mérito de reclamo.
        </div>
      </div>

      <div className="flex items-center gap-2 px-2">
        <input
          type="checkbox"
          id="useRag"
          checked={useRag}
          onChange={(e) => setUseRag(e.target.checked)}
          className="w-4 h-4 text-emerald-600 rounded border-zinc-300 focus:ring-emerald-500"
        />
        <label htmlFor="useRag" className="text-sm text-zinc-700 cursor-pointer select-none">
          Indexar documentos en Base de Conocimientos RAG (JSON Estructurado) para consultas rápidas
        </label>
      </div>

      <AnimatePresence>
        {files.length > 0 && !isAnalyzing && (
          <motion.div
            key="file-list-container"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="space-y-2"
          >
            <div className="max-h-48 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
              {files.map((f, idx) => (
                <div key={`upload-file-${f.name}-${idx}`} className="flex items-center justify-between p-3 bg-white border border-zinc-200 rounded-xl shadow-sm">
                  <div className="flex items-center space-x-3 truncate">
                    <div className="p-2 bg-emerald-100 text-emerald-600 rounded-lg shrink-0">
                      <FileText size={16} />
                    </div>
                    <div className="truncate">
                      <p className="text-xs font-medium text-zinc-900 truncate">{f.name}</p>
                      <p className="text-[10px] text-zinc-500">{(f.size / 1024 / 1024).toFixed(2)} MB</p>
                    </div>
                  </div>
                  <button
                    onClick={() => removeFile(idx)}
                    className="p-1.5 text-zinc-400 hover:text-red-500 transition-colors"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </div>
            
            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                onClick={() => setFiles([])}
                className="px-4 py-2 text-zinc-500 text-sm font-medium hover:text-zinc-700 transition-colors"
              >
                Limpiar todo
              </button>
              <button
                onClick={handleAnalyze}
                className="px-6 py-2 bg-zinc-900 text-white text-sm font-bold rounded-lg hover:bg-zinc-800 transition-colors shadow-lg"
              >
                Cargue e Identificación Forense
              </button>
            </div>
          </motion.div>
        )}

        {isProcessing && (
          <motion.div
            key="processing-container"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center p-8 space-y-4 text-zinc-600 relative"
          >
            <div className="flex items-center space-x-3">
              <Loader2 className="animate-spin text-blue-500" size={32} />
              <span className="font-bold text-lg">Procesando documentos...</span>
            </div>
            <p className="text-sm text-zinc-400 animate-pulse text-center max-w-md mb-4">
              Preparando el mega-documento para análisis forense. Esto puede tardar unos segundos...
            </p>
            <button
              onClick={() => {
                window.location.reload();
              }}
              className="px-4 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors text-sm font-medium border border-red-200"
            >
              Cancelar Procesamiento
            </button>
          </motion.div>
        )}

        {isAnalyzing && (
          <motion.div
            key="analyzing-container"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center p-8 space-y-4 text-zinc-600 relative"
          >
            <div className="flex items-center space-x-3">
              <Loader2 className="animate-spin text-emerald-500" size={32} />
              <span className="font-bold text-lg">Analizando Reclamaciones...</span>
            </div>
            <p className="text-sm text-zinc-400 animate-pulse text-center max-w-md mb-4">
              {analysisStep || "Procesando documento masivo (700+ páginas). Esto implica un escaneo profundo de datos contractuales y forenses. Por favor, espere..."}
            </p>
            <button
              onClick={() => {
                // We need to trigger a cancel event or just reload the page if it's deeply stuck,
                // but since we can't easily abort the Gemini API call from here without an AbortController,
                // we will just reload the window to ensure a clean state.
                window.location.reload();
              }}
              className="px-4 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors text-sm font-medium border border-red-200"
            >
              Cancelar Análisis
            </button>
          </motion.div>
        )}

        {error && (
          <motion.div
            key="error-container"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start space-x-3 text-amber-800"
          >
            <AlertCircle className="shrink-0 mt-0.5" size={18} />
            <p className="text-sm">{error}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
