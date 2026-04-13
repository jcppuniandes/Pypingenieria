import React, { useState, useRef } from 'react';
import { Mic, Square, Loader2, FileText, Copy, CheckCircle, AlertCircle, Save, Briefcase, RefreshCw } from 'lucide-react';
import { GoogleGenAI } from '../lib/gemini-monitor';
import { auth, db } from '../firebase';
import { collection, doc, setDoc, getDocs, query, where, updateDoc } from 'firebase/firestore';

export const CallRecorder: React.FC = () => {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [activeTasks, setActiveTasks] = useState<any[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const fetchActiveTasks = async () => {
    if (!auth.currentUser) return;
    setIsLoadingTasks(true);
    try {
      const q = query(
        collection(db, `users/${auth.currentUser.uid}/workTasks`),
        where('status', 'in', ['pending', 'in_progress'])
      );
      const querySnapshot = await getDocs(q);
      const tasks = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setActiveTasks(tasks);
    } catch (err) {
      console.error("Error fetching tasks:", err);
    } finally {
      setIsLoadingTasks(false);
    }
  };

  React.useEffect(() => {
    fetchActiveTasks();
  }, []);

  const startRecording = async () => {
    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        await processAudio(audioBlob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err: any) {
      console.error("Error accessing microphone:", err);
      setError("No se pudo acceder al micrófono. Verifica los permisos de tu navegador.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const processAudio = async (audioBlob: Blob) => {
    setIsProcessing(true);
    setError(null);
    try {
      // Convert blob to base64
      const reader = new FileReader();
      reader.readAsDataURL(audioBlob);
      
      reader.onloadend = async () => {
        const base64Audio = (reader.result as string).split(',')[1];
        
        try {
          // Initialize Gemini
          const apiKey = import.meta.env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY;
          if (!apiKey) {
            throw new Error("No se encontró la clave de API de Gemini.");
          }
          
          const ai = new GoogleGenAI({ apiKey });
          
          const prompt = `
Eres un asistente experto para un profesional que trabaja para "Zona Gestión".
Acabo de tener una "Conferencia inicial" (llamada tripartita) con un cliente y el operador telefónico.
Escucha la grabación de esta llamada y genera el "Resumen de la conferencia" OBLIGATORIO que debo enviar.

Según el Manual del Profesional de Zona Gestión, el resumen DEBE incluir la siguiente estructura (sin inventar datos, solo lo que escuches):
1. Fecha de la llamada (usa la fecha de hoy).
2. Detalle de las consultas realizadas y sus respuestas (del profesional y del cliente).
3. Registro de sugerencias y/o recomendaciones realizadas.
4. Compromisos asumidos por ambas partes.

REGLAS IMPORTANTES:
- NO incluyas el nombre de la empresa del cliente.
- NO incluyas nombres completos o datos personales del cliente.
- NO incluyas fechas de entrega exactas, ni pagos, honorarios o facturación.
- Redacta de forma profesional, en tercera persona del singular, con español neutro.

Genera el resumen listo para copiar y pegar en el formulario de Zona Gestión.
          `;

          const response = await ai.models.generateContent({
            model: "gemini-2.5-flash", // Using flash as it supports audio and is fast
            contents: [
              {
                parts: [
                  { text: prompt },
                  { inlineData: { data: base64Audio, mimeType: "audio/webm" } }
                ]
              }
            ]
          });

          setSummary(response.text || "No se pudo generar el resumen.");
        } catch (apiErr: any) {
          console.error("Gemini API Error:", apiErr);
          setError("Error al procesar el audio con IA: " + apiErr.message);
        } finally {
          setIsProcessing(false);
        }
      };
    } catch (err: any) {
      console.error("Error processing audio:", err);
      setError("Error al procesar la grabación.");
      setIsProcessing(false);
    }
  };

  const copyToClipboard = () => {
    if (summary) {
      navigator.clipboard.writeText(summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const saveToHistory = async () => {
    if (!summary || !auth.currentUser) return;
    setIsSaving(true);
    try {
      const summaryId = `summary_${Date.now()}`;
      const path = `users/${auth.currentUser.uid}/callSummaries/${summaryId}`;
      
      await setDoc(doc(db, path), {
        id: summaryId,
        date: Date.now(),
        summary: summary,
        uid: auth.currentUser.uid
      });

      // If a task is selected, link the summary to it
      if (selectedTaskId) {
        const taskPath = `users/${auth.currentUser.uid}/workTasks/${selectedTaskId}`;
        await updateDoc(doc(db, taskPath), {
          callSummary: summary,
          callDate: Date.now(),
          updatedAt: Date.now(),
          status: 'in_progress'
        });
        alert("Resumen vinculado al trabajo seleccionado.");
      }
      
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      console.error("Error saving summary:", err);
      setError("Error al guardar el resumen en el historial.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 mt-6">
      <h3 className="text-lg font-black text-slate-900 mb-2 flex items-center gap-2">
        <Mic className="text-rose-500" /> Grabador de Conferencias
      </h3>
      <p className="text-xs text-slate-500 mb-6">
        Graba la llamada tripartita con el cliente. La IA generará automáticamente el resumen con el formato exigido por Zona Gestión (Consultas, Sugerencias, Compromisos) omitiendo datos prohibidos.
      </p>

      <div className="mb-6">
        <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-2 block">
          Vincular a Trabajo Activo (Opcional)
        </label>
        <div className="flex gap-2">
          <select
            value={selectedTaskId}
            onChange={(e) => setSelectedTaskId(e.target.value)}
            className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="">-- No vincular --</option>
            {activeTasks.map(task => (
              <option key={task.id} value={task.id}>
                {task.title || task.emailSubject || 'Trabajo sin título'}
              </option>
            ))}
          </select>
          <button 
            onClick={fetchActiveTasks}
            disabled={isLoadingTasks}
            className="p-2 bg-slate-100 text-slate-500 rounded-xl hover:bg-slate-200 transition-all"
            title="Actualizar trabajos"
          >
            <RefreshCw size={16} className={isLoadingTasks ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-rose-700 text-xs">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      <div className="flex flex-col items-center justify-center p-8 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 mb-6">
        {!isRecording && !isProcessing && (
          <button
            onClick={startRecording}
            className="w-20 h-20 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center hover:bg-rose-200 hover:scale-105 transition-all shadow-sm"
            title="Iniciar Grabación"
          >
            <Mic size={32} />
          </button>
        )}

        {isRecording && (
          <div className="flex flex-col items-center">
            <div className="w-20 h-20 bg-rose-600 text-white rounded-full flex items-center justify-center animate-pulse shadow-lg shadow-rose-500/30 mb-4">
              <Mic size={32} />
            </div>
            <p className="text-xs font-bold text-rose-600 mb-4">Grabando conferencia...</p>
            <button
              onClick={stopRecording}
              className="px-6 py-2 bg-slate-800 text-white text-xs font-bold rounded-xl hover:bg-slate-700 transition-all flex items-center gap-2"
            >
              <Square size={14} /> Detener y Resumir
            </button>
          </div>
        )}

        {isProcessing && (
          <div className="flex flex-col items-center text-indigo-600">
            <Loader2 size={40} className="animate-spin mb-4" />
            <p className="text-xs font-bold">Procesando audio y generando resumen APA...</p>
          </div>
        )}
      </div>

      {summary && (
        <div className="bg-indigo-50/50 p-6 rounded-2xl border border-indigo-100">
          <div className="flex justify-between items-center mb-4">
            <h4 className="text-sm font-bold text-indigo-900 flex items-center gap-2">
              <FileText size={16} className="text-indigo-600" /> Resumen Generado
            </h4>
            <button
              onClick={copyToClipboard}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-indigo-200 text-indigo-700 text-xs font-bold rounded-lg hover:bg-indigo-50 transition-all"
            >
              {copied ? <CheckCircle size={14} className="text-emerald-500" /> : <Copy size={14} />}
              {copied ? 'Copiado' : 'Copiar para Formulario'}
            </button>
            <button
              onClick={saveToHistory}
              disabled={isSaving || saved}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white text-xs font-bold rounded-lg hover:bg-indigo-700 transition-all disabled:opacity-50"
            >
              {isSaving ? <Loader2 size={14} className="animate-spin" /> : saved ? <CheckCircle size={14} /> : <Save size={14} />}
              {saved ? 'Guardado' : 'Guardar en Historial'}
            </button>
          </div>
          <div className="prose prose-sm max-w-none text-slate-700 bg-white p-4 rounded-xl border border-slate-200 whitespace-pre-wrap">
            {summary}
          </div>
        </div>
      )}
    </div>
  );
};
