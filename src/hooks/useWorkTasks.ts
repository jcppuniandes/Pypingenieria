import { useState, useEffect } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { User } from 'firebase/auth';
import { DOC_TYPES } from '../lib/academic-constants';

interface WorkTasksState {
  user: User | null;
  setTopic: (t: string) => void;
  setPageCount: (p: string) => void;
  setCustomRequirements: (r: string | ((prev: string) => string)) => void;
  setDocType: (t: keyof typeof DOC_TYPES) => void;
}

export function useWorkTasks(state: WorkTasksState) {
  const [activeTasks, setActiveTasks] = useState<any[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);

  const fetchActiveTasks = async () => {
    if (!state.user) return;
    setIsLoadingTasks(true);
    try {
      const q = query(
        collection(db, `users/${state.user.uid}/workTasks`),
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

  useEffect(() => {
    if (state.user) {
      fetchActiveTasks();
    }
  }, [state.user]);

  const loadFromTask = (taskId: string) => {
    const task = activeTasks.find(t => t.id === taskId);
    if (!task) return;

    const fullText = `${task.emailSubject}\n${task.emailBody}`;

    const extractValue = (text: string, key: string) => {
      const regex = new RegExp(`${key}\\s*[:\\t]\\s*(.*)`, 'i');
      const match = text.match(regex);
      return match ? match[1].trim() : null;
    };

    if (task.metadata) {
      state.setTopic(task.metadata.topic + (task.metadata.career ? `\nCarrera/Disciplina: ${task.metadata.career}` : ''));
      if (task.metadata.pages) state.setPageCount(task.metadata.pages.toString());
      if (task.metadata.format) state.setCustomRequirements(`Formato/Normativa: ${task.metadata.format}\n\n`);
      
      const matchedDocType = Object.keys(DOC_TYPES).find(key => 
        DOC_TYPES[key as keyof typeof DOC_TYPES].name.toLowerCase().includes(task.metadata.docType?.toLowerCase() || '')
      );
      if (matchedDocType) state.setDocType(matchedDocType as keyof typeof DOC_TYPES);
    } else {
      const extractedTopic = extractValue(fullText, 'Tema del proyecto') || extractValue(fullText, 'Tema');
      const extractedCareer = extractValue(fullText, 'Carrera');
      const extractedPages = extractValue(fullText, 'Número de páginas') || extractValue(fullText, 'Páginas');
      const extractedFormat = extractValue(fullText, 'Tipo de bibliografía') || extractValue(fullText, 'Formato');
      const extractedDocType = extractValue(fullText, 'Tipo de documento');
      const extractedReference = extractValue(fullText, 'REFERENCIA');
      const extractedDeliveryDate = extractValue(fullText, 'Fecha final de entrega');
      const extractedSpecificDates = extractValue(fullText, '¿Cuáles son las fechas específicas?');

      if (extractedTopic) {
        state.setTopic(extractedTopic + (extractedCareer ? `\nCarrera/Disciplina: ${extractedCareer}` : ''));
      } else {
        state.setTopic(task.title || task.emailSubject || '');
      }

      if (extractedPages) {
        const pages = parseInt(extractedPages);
        if (!isNaN(pages)) state.setPageCount(pages.toString());
      }

      let requirements = "";
      if (extractedFormat) requirements += `Formato/Normativa: ${extractedFormat}\n`;
      if (extractedReference) requirements += `Referencia del Proyecto: ${extractedReference}\n`;
      if (extractedDeliveryDate) requirements += `Fecha Final de Entrega: ${extractedDeliveryDate}\n`;
      if (extractedSpecificDates) requirements += `Cronograma de Entregas: ${extractedSpecificDates}\n`;

      requirements += `\nREQUISITOS DE FORMATO:\n- Fuente: Times New Roman 12 pts\n- Interlineado: 1.5 líneas\n- Normas: APA 7ª Edición\n`;

      if (requirements) {
        state.setCustomRequirements(requirements + "\n");
      }

      if (extractedDocType) {
        const matched = Object.keys(DOC_TYPES).find(key => 
          DOC_TYPES[key as keyof typeof DOC_TYPES].name.toLowerCase().includes(extractedDocType.toLowerCase())
        );
        if (matched) state.setDocType(matched as keyof typeof DOC_TYPES);
      }
    }

    state.setCustomRequirements(prev => prev + `
>>> ENCARGO DETALLADO <<<
Referencia: ${extractValue(fullText, 'REFERENCIA') || 'N/A'}
`);
    
    setSelectedTaskId(taskId);
  };

  return {
    activeTasks,
    selectedTaskId,
    isLoadingTasks,
    fetchActiveTasks,
    loadFromTask
  };
}
