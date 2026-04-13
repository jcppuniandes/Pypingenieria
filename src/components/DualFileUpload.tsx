import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload, FileText, X, Loader2, AlertCircle, ShieldCheck, Layers } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import JSZip from 'jszip';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface DualFileUploadProps {
  onFileAnalyzed: (result: any) => void;
  isAnalyzing: boolean;
  analysisStep?: string;
}

export const DualFileUpload: React.FC<DualFileUploadProps> = ({ onFileAnalyzed, isAnalyzing, analysisStep }) => {
  const [mainFiles, setMainFiles] = useState<File[]>([]);
  const [counterFiles, setCounterFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [useRag, setUseRag] = useState(true);

  const onDropMain = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      setMainFiles(prev => [...prev, ...acceptedFiles]);
      setError(null);
    }
  }, []);

  const onDropCounter = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      setCounterFiles(prev => [...prev, ...acceptedFiles]);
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

  const totalMainSize = mainFiles.reduce((acc, file) => acc + file.size, 0);
  const totalCounterSize = counterFiles.reduce((acc, file) => acc + file.size, 0);

  const { getRootProps: getMainProps, getInputProps: getMainInputProps, isDragActive: isMainDragActive } = useDropzone({
    onDrop: onDropMain,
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

  const { getRootProps: getCounterProps, getInputProps: getCounterInputProps, isDragActive: isCounterDragActive } = useDropzone({
    onDrop: onDropCounter,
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

  const removeMainFile = (index: number) => setMainFiles(prev => prev.filter((_, i) => i !== index));
  const removeCounterFile = (index: number) => setCounterFiles(prev => prev.filter((_, i) => i !== index));

  const processFiles = async (files: File[], prefix: string) => {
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
              name: `${prefix} - ${filename}`,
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
          name: `${prefix} - ${file.name}`,
          base64: fileData as string,
          mimeType: file.type || 'application/pdf'
        });
      }
    }
    return processedFiles;
  };

  const handleAnalyze = async () => {
    if (mainFiles.length === 0 || counterFiles.length === 0) {
      setError("Debes subir al menos un informe principal y un informe de la contraparte.");
      return;
    }

    setIsProcessing(true);
    try {
      const processedMain = await processFiles(mainFiles, "[INFORME PRINCIPAL]");
      const processedCounter = await processFiles(counterFiles, "[INFORME CONTRAPARTE]");
      
      const allProcessedFiles = [...processedMain, ...processedCounter];

      if (allProcessedFiles.length === 0) {
        throw new Error("No se encontraron archivos procesables en la selección.");
      }

      onFileAnalyzed({ 
        multipleFiles: allProcessedFiles,
        fileName: `Cruce de ${mainFiles.length} principal(es) vs ${counterFiles.length} contraparte(s)`,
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
    <div className="w-full max-w-4xl mx-auto space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Main Report Dropzone */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-zinc-800 flex items-center gap-2">
            <ShieldCheck size={16} className="text-indigo-600" />
            1. Informe Principal (A Blindar)
          </h3>
          <div
            {...getMainProps()}
            className={cn(
              "relative border-2 border-dashed rounded-2xl p-8 transition-all duration-300 cursor-pointer group min-h-[200px] flex flex-col items-center justify-center",
              isMainDragActive ? "border-indigo-500 bg-indigo-50/50" : "border-zinc-200 hover:border-indigo-400 hover:bg-zinc-50",
              isAnalyzing && "opacity-50 cursor-not-allowed"
            )}
          >
            <input {...getMainInputProps()} />
            <div className="flex flex-col items-center justify-center space-y-3 text-center">
              <div className={cn(
                "p-3 rounded-full bg-zinc-100 text-zinc-500 group-hover:text-indigo-500 group-hover:bg-indigo-100 transition-colors",
                isMainDragActive && "bg-indigo-100 text-indigo-500"
              )}>
                <Upload size={24} />
              </div>
              <div>
                <p className="text-sm font-medium text-zinc-900">
                  {mainFiles.length > 0 ? `${mainFiles.length} archivos seleccionados (${formatSize(totalMainSize)})` : "Arrastra tu informe principal aquí"}
                </p>
              </div>
            </div>
          </div>
          
          {/* Main Files List */}
          {mainFiles.length > 0 && !isAnalyzing && (
            <div className="max-h-32 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
              {mainFiles.map((f, idx) => (
                <div key={`main-${idx}`} className="flex items-center justify-between p-2 bg-white border border-zinc-200 rounded-lg shadow-sm">
                  <div className="flex items-center space-x-2 truncate">
                    <FileText size={14} className="text-indigo-500 shrink-0" />
                    <p className="text-xs font-medium text-zinc-900 truncate">{f.name}</p>
                  </div>
                  <button onClick={() => removeMainFile(idx)} className="p-1 text-zinc-400 hover:text-red-500">
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Counterparty Report Dropzone */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-zinc-800 flex items-center gap-2">
            <Layers size={16} className="text-rose-600" />
            2. Informes de la Contraparte
          </h3>
          <div
            {...getCounterProps()}
            className={cn(
              "relative border-2 border-dashed rounded-2xl p-8 transition-all duration-300 cursor-pointer group min-h-[200px] flex flex-col items-center justify-center",
              isCounterDragActive ? "border-rose-500 bg-rose-50/50" : "border-zinc-200 hover:border-rose-400 hover:bg-zinc-50",
              isAnalyzing && "opacity-50 cursor-not-allowed"
            )}
          >
            <input {...getCounterInputProps()} />
            <div className="flex flex-col items-center justify-center space-y-3 text-center">
              <div className={cn(
                "p-3 rounded-full bg-zinc-100 text-zinc-500 group-hover:text-rose-500 group-hover:bg-rose-100 transition-colors",
                isCounterDragActive && "bg-rose-100 text-rose-500"
              )}>
                <Upload size={24} />
              </div>
              <div>
                <p className="text-sm font-medium text-zinc-900">
                  {counterFiles.length > 0 ? `${counterFiles.length} archivos seleccionados (${formatSize(totalCounterSize)})` : "Arrastra los informes de la contraparte aquí"}
                </p>
              </div>
            </div>
          </div>

          {/* Counter Files List */}
          {counterFiles.length > 0 && !isAnalyzing && (
            <div className="max-h-32 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
              {counterFiles.map((f, idx) => (
                <div key={`counter-${idx}`} className="flex items-center justify-between p-2 bg-white border border-zinc-200 rounded-lg shadow-sm">
                  <div className="flex items-center space-x-2 truncate">
                    <FileText size={14} className="text-rose-500 shrink-0" />
                    <p className="text-xs font-medium text-zinc-900 truncate">{f.name}</p>
                  </div>
                  <button onClick={() => removeCounterFile(idx)} className="p-1 text-zinc-400 hover:text-red-500">
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 px-2">
        <input
          type="checkbox"
          id="useRag"
          checked={useRag}
          onChange={(e) => setUseRag(e.target.checked)}
          className="w-4 h-4 text-indigo-600 rounded border-zinc-300 focus:ring-indigo-500"
        />
        <label htmlFor="useRag" className="text-sm text-zinc-700 cursor-pointer select-none">
          Indexar documentos en Base de Conocimientos RAG (JSON Estructurado) para consultas rápidas
        </label>
      </div>

      <AnimatePresence>
        {(mainFiles.length > 0 || counterFiles.length > 0) && !isAnalyzing && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="flex items-center justify-end space-x-2 pt-4 border-t border-zinc-100"
          >
            <button
              onClick={() => { setMainFiles([]); setCounterFiles([]); }}
              className="px-4 py-2 text-zinc-500 text-sm font-medium hover:text-zinc-700 transition-colors"
            >
              Limpiar todo
            </button>
            <button
              onClick={handleAnalyze}
              disabled={mainFiles.length === 0 || counterFiles.length === 0}
              className="px-6 py-2 bg-indigo-600 text-white text-sm font-bold rounded-lg hover:bg-indigo-700 transition-colors shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cruzar Información y Blindar
            </button>
          </motion.div>
        )}

        {isProcessing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center p-8 space-y-4 text-zinc-600"
          >
            <div className="flex items-center space-x-3">
              <Loader2 className="animate-spin text-indigo-500" size={32} />
              <span className="font-bold text-lg">Procesando documentos...</span>
            </div>
            <p className="text-sm text-zinc-400 animate-pulse text-center max-w-md">
              Preparando el cruce de información. Esto puede tardar unos segundos...
            </p>
          </motion.div>
        )}

        {isAnalyzing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center p-8 space-y-4 text-zinc-600"
          >
            <div className="flex items-center space-x-3">
              <Loader2 className="animate-spin text-indigo-500" size={32} />
              <span className="font-bold text-lg">Analizando Cruce de Información...</span>
            </div>
            <p className="text-sm text-zinc-400 animate-pulse text-center max-w-md">
              {analysisStep || "Comparando argumentos y buscando vulnerabilidades. Por favor, espere..."}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors text-sm font-medium border border-red-200 mt-4"
            >
              Cancelar Análisis
            </button>
          </motion.div>
        )}

        {error && (
          <motion.div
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
