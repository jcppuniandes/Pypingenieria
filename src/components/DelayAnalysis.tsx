import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { Upload, Calendar, Clock, AlertTriangle, FileText, Settings, Play, ChevronRight, CheckCircle2, Loader2, FileSpreadsheet, Network, Download, Database } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import * as XLSX from 'xlsx';
import { calculateCPM, addWorkingDays, Task as CPMTask, Calendar as CPMCalendar, ConstraintType } from '../utils/cpm';
import { extractTextFromPDF, parseScheduleWithGemini } from '../services/gemini';

interface DelayEvent {
  id: string;
  name: string;
  duration: number;
  assignedActivityId: string;
}

type AACE_Method = 'IAP' | 'TIA' | 'CAB' | 'APAB';

const SAMPLE_DATA = `ID\tNombre\tDuración\tPredecesoras
1\tInicio de Obra\t0\t
2\tExcavación\t10\t1
3\tCimentación\t15\t2
4\tEstructura Nivel 1\t20\t3
5\tEstructura Nivel 2\t20\t4
6\tInstalaciones\t15\t5
7\tAcabados\t25\t6
8\tFin de Obra\t0\t7`;

const GPMChart: React.FC<{ tasks: CPMTask[], projectDuration: number }> = ({ tasks, projectDuration }) => {
  const rowHeight = 65; // Increased to give plenty of room for text above and below
  const dayWidth = 12; // Slightly smaller to fit larger projects better
  const width = Math.max(projectDuration * dayWidth + 500, 1200);
  const height = tasks.length * rowHeight + 100;

  return (
    <div className="mt-8 overflow-x-auto w-full bg-white p-4 rounded-xl shadow-inner border border-slate-300 custom-scrollbar">
      <div className="flex items-center justify-between mb-4 sticky left-0">
        <h3 className="text-sm font-black text-slate-700 uppercase tracking-tighter flex items-center">
          <Network className="w-4 h-4 text-emerald-600 mr-2" />
          Diagrama GPM (Logic Diagramming Method)
        </h3>
      </div>
      <div style={{ width: `${width}px`, minWidth: `${width}px` }}>
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="bg-slate-50 rounded-lg" style={{ maxWidth: 'none' }}>
        {/* Grid */}
        {Array.from({ length: Math.ceil(projectDuration / 5) + 1 }).map((_, i) => (
          <g key={`grid-${i}`}>
            <line x1={i * 5 * dayWidth + 50} y1={30} x2={i * 5 * dayWidth + 50} y2={height - 20} stroke="#e2e8f0" strokeWidth="1" strokeDasharray="4 4" />
            <text x={i * 5 * dayWidth + 50} y={20} fontSize="10" fill="#64748b" textAnchor="middle" fontWeight="bold">D{i * 5}</text>
          </g>
        ))}
        
        {/* Links */}
        {tasks.map((task, i) => {
          return task.predecessors.map((pred, pIdx) => {
            const pTask = tasks.find(t => t.id === pred.id);
            if (!pTask) return null;
            const pIndex = tasks.findIndex(t => t.id === pred.id);
            
            const y1 = pIndex * rowHeight + 60;
            const y2 = i * rowHeight + 60;
            
            let x1 = 50;
            if (pred.type === 'FS' || pred.type === 'FF') x1 += (pTask.earlyFinish || 0) * dayWidth;
            else x1 += (pTask.earlyStart || 0) * dayWidth;
            
            let x2 = 50;
            if (pred.type === 'FS' || pred.type === 'SS') x2 += (task.earlyStart || 0) * dayWidth;
            else x2 += (task.earlyFinish || 0) * dayWidth;

            const isCritical = task.isCritical && pTask.isCritical;
            const color = isCritical ? '#ef4444' : '#94a3b8';
            
            const midY = y1 + (y2 - y1) / 2;
            const hasGap = Math.abs(x2 - x1) > 2;
            
            return (
              <g key={`link-${task.id}-${pred.id}-${pIdx}`}>
                <path 
                  d={`M ${x1} ${y1 + 6} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2 - 8}`} 
                  fill="none" 
                  stroke={color} 
                  strokeWidth="1.5" 
                  strokeDasharray={isCritical ? "none" : "3 3"}
                  markerEnd={isCritical ? "url(#arrowhead-crit)" : "url(#arrowhead)"}
                />
                {hasGap && (
                  <rect x={Math.min(x1, x2) + Math.abs(x2 - x1)/2 - 14} y={midY - 8} width="28" height="16" fill="#f8fafc" rx="4" />
                )}
                {hasGap && (
                  <text x={(x1 + x2) / 2} y={midY + 3} fontSize="9" fill={color} textAnchor="middle" className="font-mono font-bold">
                    {pred.type}{pred.lag ? (pred.lag > 0 ? `+${pred.lag}` : pred.lag) : ''}
                  </text>
                )}
              </g>
            );
          });
        })}

        {/* Tasks */}
        {tasks.map((task, i) => {
          const y = i * rowHeight + 60;
          const x1 = 50 + (task.earlyStart || 0) * dayWidth;
          const x2 = 50 + (task.earlyFinish || 0) * dayWidth;
          const isMilestone = task.duration === 0;
          const color = task.isCritical ? '#ef4444' : '#3b82f6';

          return (
            <g key={`task-${task.id}`}>
              {!isMilestone ? (
                <>
                  <line x1={x1} y1={y} x2={x2} y2={y} stroke={color} strokeWidth="5" strokeLinecap="round" />
                  <circle cx={x1} cy={y} r="5" fill="white" stroke={color} strokeWidth="2" />
                  <circle cx={x2} cy={y} r="5" fill="white" stroke={color} strokeWidth="2" />
                </>
              ) : (
                <polygon points={`${x1},${y-6} ${x1+6},${y} ${x1},${y+6} ${x1-6},${y}`} fill="white" stroke="#1e293b" strokeWidth="2" />
              )}
              
              {/* ID Above, Name Below to avoid overlap */}
              <text x={x1} y={y - 12} fontSize="12" fill="#0f172a" fontWeight="bold">{task.id}</text>
              <text x={x1} y={y + 18} fontSize="11" fill="#475569">{task.name}</text>
              
              {!isMilestone && (
                <text x={(x1 + x2) / 2} y={y - 8} fontSize="9" fill={color} textAnchor="middle" fontWeight="bold">
                  {task.duration}d
                </text>
              )}
            </g>
          );
        })}
        
        <defs>
          <marker id="arrowhead" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto">
            <polygon points="0 0, 8 4, 0 8" fill="#94a3b8" />
          </marker>
          <marker id="arrowhead-crit" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto">
            <polygon points="0 0, 8 4, 0 8" fill="#ef4444" />
          </marker>
        </defs>
      </svg>
      </div>
    </div>
  );
};

const GanttChart: React.FC<{ tasks: CPMTask[], projectDuration: number, startDate: string, calendar: CPMCalendar }> = ({ tasks, projectDuration, startDate, calendar }) => {
  const sortedTasks = useMemo(() => {
    return [...tasks].sort((a, b) => {
      // Sort by early start first (chronological order)
      const startDiff = (a.earlyStart || 0) - (b.earlyStart || 0);
      if (startDiff !== 0) return startDiff;
      
      // Then by WBS if available
      if (a.wbs && b.wbs) return a.wbs.localeCompare(b.wbs);
      return 0;
    });
  }, [tasks]);
  
  const formatDate = (day: number, isFinish: boolean = false) => {
    const date = addWorkingDays(new Date(startDate), day, calendar, isFinish);
    return date.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' });
  };

  let currentWbs = '';

  return (
    <div className="mt-8 overflow-x-auto bg-[#f0f2f5] p-4 rounded-xl shadow-inner border border-slate-300">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-black text-slate-700 uppercase tracking-tighter flex items-center">
          <div className="w-2 h-4 bg-indigo-600 mr-2"></div>
          Visualización de Cronograma (Estilo P6)
        </h3>
        <div className="flex gap-4 text-[10px] font-bold uppercase">
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 bg-[#0000ff] border border-blue-800"></div>
            <span>Actividad</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 bg-[#ff0000] border border-red-800"></div>
            <span>Crítica</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 bg-black rotate-45"></div>
            <span>Hito</span>
          </div>
        </div>
      </div>

      <div className="min-w-[1200px] border border-[#808080] bg-white flex flex-col shadow-lg">
        {/* Header - P6 Style */}
        <div className="flex bg-[#e1e1e1] border-b-2 border-[#808080] text-[11px] font-bold text-slate-700 h-10 items-stretch shrink-0">
          <div className="w-[150px] shrink-0 px-2 flex items-center border-r border-[#808080] bg-[#d4d4d4]">ID Actividad</div>
          <div className="w-[350px] shrink-0 px-2 flex items-center border-r border-[#808080]">Nombre de la Actividad</div>
          <div className="w-[60px] shrink-0 px-2 flex items-center justify-center border-r border-[#808080] text-center">Dur. Orig.</div>
          <div className="w-[80px] shrink-0 px-2 flex items-center justify-center border-r border-[#808080] text-center">Inicio</div>
          <div className="w-[80px] shrink-0 px-2 flex items-center justify-center border-r border-[#808080] text-center">Fin</div>
          <div className="w-[60px] shrink-0 px-2 flex items-center justify-center border-r border-[#808080] text-center">Holg. T.</div>
          
          {/* Timeline Header */}
          <div className="flex-1 relative bg-[#d4d4d4]">
            <div className="absolute inset-0 flex">
              {Array.from({ length: 10 }).map((_, i) => {
                const day = Math.round((projectDuration / 10) * i);
                const date = addWorkingDays(new Date(startDate), day, calendar);
                return (
                  <div key={i} className="flex-1 border-r border-[#808080]/30 flex flex-col items-center justify-center text-[8px] text-slate-600 leading-none">
                    <span className="font-bold">{date.toLocaleDateString('es-ES', { month: 'short', year: '2-digit' })}</span>
                    <span>D{day}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        
        {/* Body */}
        <div className="max-h-[500px] overflow-y-auto custom-scrollbar">
          {(() => {
            let lastWbs = '';
            return sortedTasks.map((task, index) => {
              const startPercent = ((task.earlyStart || 0) / (projectDuration || 1)) * 100;
              const widthPercent = Math.max((task.duration / (projectDuration || 1)) * 100, 0.1);
              const isMilestone = task.duration === 0;
              const isEven = index % 2 === 0;
              
              const showWbsHeader = task.wbs && task.wbs !== lastWbs;
              if (showWbsHeader) lastWbs = task.wbs || '';

              return (
                <React.Fragment key={task.id}>
                  {showWbsHeader && (
                    <div className="flex bg-[#d4d4d4] border-b border-[#808080] text-[10px] font-bold text-slate-800 h-6 items-center sticky left-0 z-20 shrink-0">
                      <div className="w-[150px] shrink-0 px-2 border-r border-[#808080] h-full flex items-center bg-[#c0c0c0] truncate" title={task.wbs}>{task.wbs}</div>
                      <div className="w-[350px] shrink-0 px-3 uppercase tracking-wider truncate border-r border-[#808080] h-full flex items-center" title={task.wbsName}>{task.wbsName || 'WBS LEVEL'}</div>
                      <div className="w-[60px] shrink-0 border-r border-[#808080] h-full"></div>
                      <div className="w-[80px] shrink-0 border-r border-[#808080] h-full"></div>
                      <div className="w-[80px] shrink-0 border-r border-[#808080] h-full"></div>
                      <div className="w-[60px] shrink-0 border-r border-[#808080] h-full"></div>
                      <div className="flex-1 h-full bg-[#d4d4d4]"></div>
                    </div>
                  )}
                  <div className={`flex text-[11px] items-stretch h-7 hover:bg-[#ffffcc] transition-colors shrink-0 ${isEven ? 'bg-white' : 'bg-[#f5faff]'}`}>
                    <div className="w-[150px] shrink-0 px-2 flex items-center border-r border-[#d4d4d4] border-b truncate font-mono text-blue-800 font-bold" title={task.id}>{task.id}</div>
                    <div className="w-[350px] shrink-0 px-2 flex items-center border-r border-[#d4d4d4] border-b truncate text-slate-900" title={task.name}>{task.name}</div>
                    <div className="w-[60px] shrink-0 px-2 flex items-center justify-center border-r border-[#d4d4d4] border-b text-center text-slate-700">{task.duration}</div>
                    <div className="w-[80px] shrink-0 px-2 flex items-center justify-center border-r border-[#d4d4d4] border-b text-center text-slate-700">{formatDate(task.earlyStart || 0)}</div>
                    <div className="w-[80px] shrink-0 px-2 flex items-center justify-center border-r border-[#d4d4d4] border-b text-center text-slate-700">{formatDate(task.earlyFinish || 0, true)}</div>
                    <div className={`w-[60px] shrink-0 px-2 flex items-center justify-center border-r border-[#d4d4d4] border-b text-center font-bold ${task.isCritical ? 'text-red-600' : 'text-blue-600'}`}>
                      {task.totalFloat}
                    </div>
                    
                    <div className="flex-1 relative border-b border-[#d4d4d4] bg-white/50">
                      {/* Vertical Grid Lines */}
                      <div className="absolute inset-0 flex">
                        {Array.from({ length: 10 }).map((_, i) => (
                          <div key={i} className="flex-1 border-r border-slate-100"></div>
                        ))}
                      </div>
                      
                      {/* Task Bar / Milestone */}
                      {isMilestone ? (
                        <div 
                          className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-black rotate-45 border border-slate-900 shadow-sm z-10"
                          style={{ left: `calc(${startPercent}% - 6px)` }}
                          title={`Hito: ${task.name} (${formatDate(task.earlyStart || 0)})`}
                        ></div>
                      ) : (
                        <div 
                          className={`absolute top-1.5 bottom-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] border ${task.isCritical ? 'bg-[#ff0000] border-red-900' : 'bg-[#0000ff] border-blue-900'}`}
                          style={{ left: `${startPercent}%`, width: `${widthPercent}%` }}
                          title={`Inicio: ${formatDate(task.earlyStart || 0)}, Fin: ${formatDate(task.earlyFinish || 0)}, Duración: ${task.duration} d`}
                        >
                          {/* P6 Bar Pattern */}
                          <div className="absolute inset-0 opacity-20 bg-[linear-gradient(rgba(255,255,255,0.5)_0%,transparent_50%,rgba(0,0,0,0.2)_100%)]"></div>
                          
                          {/* Constraint Marker */}
                          {task.constraintType && (
                            <div className="absolute -top-1 -left-1 w-2 h-2 bg-yellow-400 border border-yellow-600 rounded-full z-20" title={`Restricción: ${task.constraintType}`}></div>
                          )}
                        </div>
                      )}
                      
                      {/* Float indicator if not critical */}
                      {!task.isCritical && task.totalFloat && task.totalFloat > 0 && !isMilestone ? (
                        <div 
                          className="absolute top-1/2 -translate-y-1/2 h-1 bg-[#00ff00] border border-green-700 opacity-60"
                          style={{ 
                            left: `${((task.earlyFinish || 0) / projectDuration) * 100}%`, 
                            width: `${(task.totalFloat / projectDuration) * 100}%` 
                          }}
                          title={`Holgura Libre: ${task.totalFloat} días`}
                        ></div>
                      ) : null}
                    </div>
                  </div>
                </React.Fragment>
              );
            });
          })()}
        </div>
      </div>
      
      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar { width: 8px; height: 8px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: #f1f1f1; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #888; border-radius: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #555; }
      `}} />
    </div>
  );
};

export const DelayAnalysis: React.FC<{ isDriveConnected?: boolean; userId?: string }> = ({ isDriveConnected = false, userId }) => {
  const [scheduleData, setScheduleData] = useState<string>('');
  const [rawTasks, setRawTasks] = useState<any[]>([]);
  const [tasks, setTasks] = useState<CPMTask[]>([]);
  const [projectStartDate, setProjectStartDate] = useState<string>('2025-01-01');
  const [projectDuration, setProjectDuration] = useState<number | null>(null);
  const [projectEndDate, setProjectEndDate] = useState<string | null>(null);
  const [events, setEvents] = useState<DelayEvent[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<AACE_Method>('TIA');
  const [analysisResult, setAnalysisResult] = useState<{ originalDuration: number, newDuration: number, delay: number, method?: AACE_Method, impactedTasks?: CPMTask[] } | null>(null);

  // As-Built State
  const [asBuiltRawTasks, setAsBuiltRawTasks] = useState<any[]>([]);
  const [asBuiltTasks, setAsBuiltTasks] = useState<CPMTask[]>([]);
  const [asBuiltDuration, setAsBuiltDuration] = useState<number | null>(null);
  const [isProcessingAsBuilt, setIsProcessingAsBuilt] = useState(false);

  const [newEventName, setNewEventName] = useState('');
  const [newEventDuration, setNewEventDuration] = useState('');
  const [newEventActivity, setNewEventActivity] = useState('');
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [inferredCalendarId, setInferredCalendarId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'gantt' | 'gpm'>('gantt');
  const [calendars, setCalendars] = useState<CPMCalendar[]>([
    { id: 'std', name: 'Estándar (L-V)', workingDays: [1, 2, 3, 4, 5], holidays: [] },
    { id: '7day', name: '7 Días (L-D)', workingDays: [0, 1, 2, 3, 4, 5, 6], holidays: [] }
  ]);
  const [selectedCalendarId, setSelectedCalendarId] = useState('std');

  const inferCalendarFromTasks = (parsedTasks: any[]) => {
    let sevenDayScore = 0;
    let fiveDayScore = 0;
    
    parsedTasks.forEach(t => {
      if (t.startDate && t.endDate && t.duration > 0) {
        const start = new Date(t.startDate);
        const finish = new Date(t.endDate);
        if (!isNaN(start.getTime()) && !isNaN(finish.getTime())) {
          const diffDays = Math.round((finish.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)) + 1;
          
          if (diffDays === t.duration) {
            sevenDayScore += 1;
          } else if (diffDays > t.duration) {
            fiveDayScore += 1;
          }
        }
      }
    });

    // Also check overall project dates if available
    let minStart: Date | null = null;
    let maxEnd: Date | null = null;
    parsedTasks.forEach(t => {
      if (t.startDate) {
        const d = new Date(t.startDate);
        if (!isNaN(d.getTime()) && (!minStart || d < minStart)) minStart = d;
      }
      if (t.endDate) {
        const d = new Date(t.endDate);
        if (!isNaN(d.getTime()) && (!maxEnd || d > maxEnd)) maxEnd = d;
      }
    });

    if (minStart && maxEnd) {
      const totalDiffDays = Math.round((maxEnd.getTime() - minStart.getTime()) / (24 * 60 * 60 * 1000)) + 1;
      // Find the critical path duration roughly
      const maxDuration = Math.max(...parsedTasks.map(t => t.duration));
      if (totalDiffDays === maxDuration) {
        sevenDayScore += 5; // Strong signal
      } else if (totalDiffDays > maxDuration) {
        fiveDayScore += 5; // Strong signal
      }
    }

    return sevenDayScore > fiveDayScore ? '7day' : 'std';
  };

  useEffect(() => {
    if (rawTasks.length === 0) return;

    const startDate = new Date(projectStartDate);
    const tasksWithDayConstraints: CPMTask[] = rawTasks.map(t => {
      let constraintDate: number | undefined = undefined;
      
      // Handle absolute constraint dates
      if (t.constraintDate && typeof t.constraintDate === 'string') {
        const cDate = new Date(t.constraintDate);
        if (!isNaN(cDate.getTime())) {
          constraintDate = Math.floor((cDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000));
        }
      } else if (typeof t.constraintDate === 'number') {
        constraintDate = t.constraintDate;
      }

      return {
        ...t,
        constraintDate,
        originalStart: t.startDate,
        originalFinish: t.endDate,
        calendarId: t.calendarId || selectedCalendarId
      };
    });

    const { tasks: calculatedTasks, projectDuration: maxDur, hasCycle } = calculateCPM(tasksWithDayConstraints, calendars);
    
    if (hasCycle) {
      console.warn("Ciclo detectado en las dependencias.");
    }
    
    setTasks(calculatedTasks);
    setProjectDuration(maxDur);
    
    const currentCalendar = calendars.find(c => c.id === selectedCalendarId) || calendars[0];
    const endDate = addWorkingDays(new Date(projectStartDate), maxDur, currentCalendar, true);
    setProjectEndDate(endDate.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' }));
  }, [rawTasks, projectStartDate, selectedCalendarId, calendars]);

  useEffect(() => {
    if (asBuiltRawTasks.length === 0) return;

    const startDate = new Date(projectStartDate);
    const tasksWithDayConstraints: CPMTask[] = asBuiltRawTasks.map(t => {
      let constraintDate: number | undefined = undefined;
      
      if (t.constraintDate && typeof t.constraintDate === 'string') {
        const cDate = new Date(t.constraintDate);
        if (!isNaN(cDate.getTime())) {
          constraintDate = Math.floor((cDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000));
        }
      } else if (typeof t.constraintDate === 'number') {
        constraintDate = t.constraintDate;
      }

      return {
        ...t,
        constraintDate,
        originalStart: t.startDate,
        originalFinish: t.endDate,
        calendarId: t.calendarId || selectedCalendarId
      };
    });

    const { tasks: calculatedTasks, projectDuration: maxDur, hasCycle } = calculateCPM(tasksWithDayConstraints, calendars);
    
    if (hasCycle) {
      console.warn("Ciclo detectado en las dependencias del As-Built.");
    }
    
    setAsBuiltTasks(calculatedTasks);
    setAsBuiltDuration(maxDur);
  }, [asBuiltRawTasks, projectStartDate, selectedCalendarId, calendars]);

  const handleAsBuiltUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setIsProcessingAsBuilt(true);
    try {
      const { text, parsedTasks } = await parseFileContent(file);
      if (parsedTasks && parsedTasks.length > 0) {
        setAsBuiltRawTasks(parsedTasks);
        alert('Cronograma As-Built cargado con éxito.');
      } else {
        const tasks = await parseScheduleWithGemini(text, isDriveConnected, userId);
        if (tasks && tasks.length > 0) {
          setAsBuiltRawTasks(tasks);
          alert('Cronograma As-Built cargado con éxito.');
        } else {
          alert('No se pudieron extraer tareas del archivo As-Built.');
        }
      }
    } catch (err) {
      console.error(err);
      alert('Error procesando As-Built');
    } finally {
      setIsProcessingAsBuilt(false);
    }
  };

  const parseFileContent = async (file: File): Promise<{ text: string, parsedTasks?: any[], isMSProject?: boolean }> => {
    if (file.name.endsWith('.pdf')) {
      const reader = new FileReader();
      const base64Data = await new Promise<string>((resolve) => {
        reader.onload = () => {
          const result = reader.result as string;
          resolve(result.split(',')[1]);
        };
        reader.readAsDataURL(file);
      });
      
      const text = await extractTextFromPDF(base64Data, file.name);
      return { text };
    } else if (file.name.endsWith('.xml')) {
      const reader = new FileReader();
      const text = await new Promise<string>((resolve) => {
        reader.onload = () => resolve(reader.result as string);
        reader.readAsText(file);
      });
      
      try {
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(text, "text/xml");
        
        const isMSProject = xmlDoc.getElementsByTagName("Project").length > 0 && xmlDoc.getElementsByTagName("Tasks").length > 0;
        const isPrimavera = xmlDoc.getElementsByTagName("APEX_PROJECT").length > 0 || xmlDoc.getElementsByTagName("Activity").length > 0 || xmlDoc.getElementsByTagName("Project").length > 0;

        if (isMSProject || isPrimavera) {
          const parsedTasks: any[] = [];
          
          if (isMSProject) {
            const tasksNodes = xmlDoc.getElementsByTagName("Task");
            for (let i = 0; i < tasksNodes.length; i++) {
              const node = tasksNodes[i];
              const id = node.getElementsByTagName("UID")[0]?.textContent || "";
              const name = node.getElementsByTagName("Name")[0]?.textContent || "";
              const wbs = node.getElementsByTagName("WBS")[0]?.textContent || "";
              
              let durationStr = node.getElementsByTagName("Duration")[0]?.textContent || "PT0H0M0S";
              let duration = 0;
              const match = durationStr.match(/PT(\d+)H/);
              if (match) {
                duration = Math.ceil(parseInt(match[1]) / 8);
              } else {
                const minMatch = durationStr.match(/PT(\d+)M/);
                if (minMatch) duration = Math.ceil(parseInt(minMatch[1]) / 480);
              }

              const startDate = node.getElementsByTagName("Start")[0]?.textContent?.split('T')[0];
              const endDate = node.getElementsByTagName("Finish")[0]?.textContent?.split('T')[0];
              
              const predecessors: any[] = [];
              const predNodes = node.getElementsByTagName("PredecessorLink");
              for (let j = 0; j < predNodes.length; j++) {
                const predNode = predNodes[j];
                const predId = predNode.getElementsByTagName("PredecessorUID")[0]?.textContent;
                const typeNum = predNode.getElementsByTagName("Type")[0]?.textContent;
                const lag = parseInt(predNode.getElementsByTagName("LinkLag")[0]?.textContent || "0") / 4800;
                
                let type: 'FS' | 'SS' | 'FF' | 'SF' = 'FS';
                if (typeNum === "0") type = 'FF';
                if (typeNum === "1") type = 'FS';
                if (typeNum === "2") type = 'SS';
                if (typeNum === "3") type = 'SF';

                if (predId) predecessors.push({ id: predId, type, lag: Math.round(lag) });
              }

              // Filter out summary tasks (MS Project uses <Summary>1</Summary>)
              const isSummary = node.getElementsByTagName("Summary")[0]?.textContent === "1";

              if (id && name && !isSummary) {
                parsedTasks.push({ id, name, duration, predecessors, startDate, endDate, wbs, wbsName: wbs });
              }
            }
          } else if (isPrimavera) {
            const wbsMap: Record<string, { code: string, name: string }> = {};
            const wbsNodes = xmlDoc.getElementsByTagName("WBS");
            for (let i = 0; i < wbsNodes.length; i++) {
              const node = wbsNodes[i];
              const wbsId = node.getElementsByTagName("ObjectId")[0]?.textContent || node.getElementsByTagName("Id")[0]?.textContent || "";
              const wbsCode = node.getElementsByTagName("Code")[0]?.textContent || "";
              const wbsName = node.getElementsByTagName("Name")[0]?.textContent || "";
              if (wbsId) wbsMap[wbsId] = { code: wbsCode, name: wbsName };
            }

            const activities = xmlDoc.getElementsByTagName("Activity");
            for (let i = 0; i < activities.length; i++) {
              const node = activities[i];
              const id = node.getElementsByTagName("Id")[0]?.textContent || node.getElementsByTagName("ObjectId")[0]?.textContent || "";
              const name = node.getElementsByTagName("Name")[0]?.textContent || "";
              
              // Primavera can have PlannedDuration, AtCompletionDuration, or Duration
              let duration = parseInt(node.getElementsByTagName("PlannedDuration")[0]?.textContent || node.getElementsByTagName("Duration")[0]?.textContent || "0");
              
              // Primavera duration is often in hours
              if (duration > 0 && duration % 8 === 0) duration = duration / 8;

              const startDate = node.getElementsByTagName("StartDate")[0]?.textContent?.split('T')[0] || node.getElementsByTagName("PlannedStartDate")[0]?.textContent?.split('T')[0];
              const endDate = node.getElementsByTagName("EndDate")[0]?.textContent?.split('T')[0] || node.getElementsByTagName("PlannedEndDate")[0]?.textContent?.split('T')[0];
              const wbsId = node.getElementsByTagName("WBSObjectId")[0]?.textContent || "";
              
              const wbsInfo = wbsMap[wbsId];
              
              // Filter out WBS summary activities if they are marked as such
              const type = node.getElementsByTagName("Type")[0]?.textContent;
              if (type === "WBS Summary") continue;

              parsedTasks.push({ 
                id, 
                name, 
                duration, 
                predecessors: [], 
                startDate, 
                endDate, 
                wbs: wbsInfo?.code || "", 
                wbsName: wbsInfo?.name || "" 
              });
            }
            
            const relationships = xmlDoc.getElementsByTagName("Relationship");
            for (let i = 0; i < relationships.length; i++) {
              const rel = relationships[i];
              const predId = rel.getElementsByTagName("PredecessorActivityId")[0]?.textContent || rel.getElementsByTagName("PredecessorObjectId")[0]?.textContent;
              const succId = rel.getElementsByTagName("SuccessorActivityId")[0]?.textContent || rel.getElementsByTagName("SuccessorObjectId")[0]?.textContent;
              const type = (rel.getElementsByTagName("Type")[0]?.textContent || "FS") as any;
              let lag = parseInt(rel.getElementsByTagName("Lag")[0]?.textContent || "0");
              
              const task = parsedTasks.find(t => t.id === succId);
              if (task && predId) {
                task.predecessors.push({ id: predId, type, lag });
              }
            }
          }

          if (parsedTasks.length > 0) {
            return { text, parsedTasks, isMSProject };
          }
        }
      } catch (e) {
        console.error("XML parsing failed, falling back to text", e);
      }
      return { text };
    } else if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.name.endsWith('.csv')) {
      const reader = new FileReader();
      const data = await new Promise<ArrayBuffer>((resolve) => {
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.readAsArrayBuffer(file);
      });
      
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet) as any[];
      
      if (jsonData.length > 0) {
        const keys = Object.keys(jsonData[0]);
        console.log("Excel keys found:", keys);
        
        // Try to map columns
        const idKey = keys.find(k => /id|actividad|activity|código|code/i.test(k));
        const nameKey = keys.find(k => /nombre|name|descripción|description/i.test(k));
        const durationKey = keys.find(k => /duración|duration|días|days/i.test(k));
        const predKey = keys.find(k => /predecesoras|predecessors|relaciones|relationships/i.test(k));
        const wbsKey = keys.find(k => /wbs|edt/i.test(k));
        const startKey = keys.find(k => /inicio|start/i.test(k));
        const endKey = keys.find(k => /fin|finish|end/i.test(k));

        if (idKey && (nameKey || durationKey)) {
          const parsedTasks = jsonData.map(row => {
            const predecessors: any[] = [];
            const predVal = row[predKey || ''] || '';
            if (predVal) {
              const preds = String(predVal).split(/[,;]/);
              preds.forEach(p => {
                const cleanP = p.trim();
                if (!cleanP) return;
                const match = cleanP.match(/^([A-Za-z0-9.-]+)(FS|SS|FF|SF)?([+-]\d+)?/i);
                if (match) {
                  predecessors.push({
                    id: match[1],
                    type: (match[2] || 'FS').toUpperCase(),
                    lag: parseInt(match[3] || '0')
                  });
                } else {
                  predecessors.push({ id: cleanP, type: 'FS', lag: 0 });
                }
              });
            }

            return {
              id: String(row[idKey] || ''),
              name: String(row[nameKey || ''] || row[idKey] || ''),
              duration: parseInt(row[durationKey || ''] || '0'),
              predecessors,
              wbs: String(row[wbsKey || ''] || ''),
              wbsName: String(row[wbsKey || ''] || ''),
              startDate: row[startKey || ''],
              endDate: row[endKey || '']
            };
          }).filter(t => t.id && t.name);

          if (parsedTasks.length > 0) {
            return { text: XLSX.utils.sheet_to_csv(worksheet), parsedTasks };
          }
        }
      }
      
      return { text: XLSX.utils.sheet_to_csv(worksheet) };
    }
    return { text: '' };
  };

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (!file) return;

    setIsProcessingFile(true);
    try {
      const { text, parsedTasks, isMSProject } = await parseFileContent(file);
      
      if (parsedTasks && parsedTasks.length > 0) {
        console.log(`✅ [DelayAnalysis] Successfully parsed ${parsedTasks.length} tasks from ${file.name}`);
        // Run inference logic for XML/Excel
        const inferredCal = inferCalendarFromTasks(parsedTasks);
        setInferredCalendarId(inferredCal);
        setSelectedCalendarId(inferredCal);

        let earliestDate: Date | null = null;
        parsedTasks.forEach(t => {
          if (t.startDate) {
            const d = new Date(t.startDate);
            if (!isNaN(d.getTime())) {
              if (!earliestDate || d < earliestDate) {
                earliestDate = d;
              }
            }
          }
        });

        if (earliestDate) {
          const dateStr = (earliestDate as Date).toISOString().split('T')[0];
          setProjectStartDate(dateStr);
        }

        setRawTasks(parsedTasks);
        setScheduleData(text || `Parsed: ${parsedTasks.length} tasks found.`);
        alert(`Archivo ${isMSProject ? 'MS Project' : (file.name.endsWith('.xml') ? 'Primavera' : 'Excel')} cargado y procesado con éxito.`);
      } else {
        console.log("ℹ️ [DelayAnalysis] No structured tasks found, setting raw text for manual parsing.");
        setScheduleData(text);
        // If it's a PDF, we might want to alert that they need to click "Calcular CPM"
        if (file.name.endsWith('.pdf')) {
          alert("Texto extraído del PDF. Haz clic en 'Calcular CPM' para que la IA identifique las actividades.");
        }
      }
    } catch (error) {
      console.error("Error processing file:", error);
      alert("Hubo un error al procesar el archivo.");
    } finally {
      setIsProcessingFile(false);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
      'application/vnd.ms-excel': ['.xls'],
      'text/csv': ['.csv'],
      'text/xml': ['.xml'],
      'application/xml': ['.xml']
    },
    multiple: false
  } as any);

  const downloadTemplate = () => {
    const data = [
      { ID: '1', Nombre: 'Inicio de Obra', Duracion: 0, Predecesores: '', WBS: '1' },
      { ID: '2', Nombre: 'Excavación', Duracion: 10, Predecesores: '1', WBS: '1.1' },
      { ID: '3', Nombre: 'Cimentación', Duracion: 15, Predecesores: '2', WBS: '1.2' },
      { ID: '4', Nombre: 'Estructura Nivel 1', Duracion: 20, Predecesores: '3', WBS: '2.1' },
      { ID: '5', Nombre: 'Estructura Nivel 2', Duracion: 20, Predecesores: '4', WBS: '2.2' },
      { ID: '6', Nombre: 'Instalaciones', Duracion: 15, Predecesores: '5', WBS: '3' },
      { ID: '7', Nombre: 'Acabados', Duracion: 25, Predecesores: '6', WBS: '4' },
      { ID: '8', Nombre: 'Fin de Obra', Duracion: 0, Predecesores: '7', WBS: '5' },
    ];
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Cronograma");
    XLSX.writeFile(wb, "Plantilla_Cronograma.xlsx");
  };

  const handleParseSchedule = async () => {
    if (!scheduleData.trim()) return;
    
    setIsProcessingFile(true);
    try {
      let parsedTasks: any[] = [];
      
      parsedTasks = await parseScheduleWithGemini(scheduleData, isDriveConnected, userId);
      
      if (parsedTasks.length === 0) {
        alert("No se pudieron extraer actividades del texto. Por favor, revisa el formato.");
        setIsProcessingFile(false);
        return;
      }

      // Infer Calendar
      const inferredCal = inferCalendarFromTasks(parsedTasks);
      setInferredCalendarId(inferredCal);
      setSelectedCalendarId(inferredCal);

      // Infer Project Start Date
      let earliestDate: Date | null = null;
      parsedTasks.forEach(t => {
        if (t.startDate) {
          const d = new Date(t.startDate);
          if (!isNaN(d.getTime())) {
            if (!earliestDate || d < earliestDate) {
              earliestDate = d;
            }
          }
        }
      });

      if (earliestDate) {
        const dateStr = (earliestDate as Date).toISOString().split('T')[0];
        setProjectStartDate(dateStr);
      }

      setRawTasks(parsedTasks);
      alert("Cronograma procesado con éxito. Se han identificado " + parsedTasks.length + " actividades.");
    } catch (error) {
      console.error("Error parsing schedule:", error);
      alert("Hubo un error al procesar el cronograma.");
    } finally {
      setIsProcessingFile(false);
    }
  };

  const handleClear = () => {
    setScheduleData('');
    setRawTasks([]);
    setTasks([]);
    setProjectDuration(null);
    setProjectEndDate(null);
    setEvents([]);
    setAnalysisResult(null);
    setInferredCalendarId(null);
  };

  const handleAddEvent = () => {
    if (!newEventName || !newEventDuration || !newEventActivity) return;
    
    setEvents([...events, {
      id: Math.random().toString(36).substr(2, 9),
      name: newEventName,
      duration: parseFloat(newEventDuration),
      assignedActivityId: newEventActivity
    }]);
    
    setNewEventName('');
    setNewEventDuration('');
    setNewEventActivity('');
  };

  const handleRemoveEvent = (id: string) => {
    setEvents(events.filter(e => e.id !== id));
  };

  const handleRunAnalysis = () => {
    if (!projectDuration || tasks.length === 0 || events.length === 0) return;
    
    let impactedTasks: CPMTask[] = JSON.parse(JSON.stringify(tasks));
    let calculatedDelay = 0;
    let originalDur = projectDuration;
    let newDur = projectDuration;
    
    let finalImpactedTasks: CPMTask[] = [];

    if (selectedMethod === 'IAP') {
      // Impacted As-Planned: Insert delays into Baseline
      events.forEach((event, index) => {
        const targetTask = impactedTasks.find(t => t.id === event.assignedActivityId);
        if (targetTask) {
          const delayId = `DLY-${index}`;
          impactedTasks.push({
            id: delayId,
            name: `Retraso: ${event.name}`,
            duration: event.duration,
            predecessors: [...targetTask.predecessors]
          });
          targetTask.predecessors = [{ id: delayId, type: 'FS', lag: 0 }];
        }
      });
      const { tasks: calcTasks, projectDuration: calcDur } = calculateCPM(impactedTasks, calendars);
      finalImpactedTasks = calcTasks;
      newDur = calcDur;
      calculatedDelay = newDur - originalDur;
    } 
    else if (selectedMethod === 'TIA') {
      // Time Impact Analysis: Chronological insertion
      const sortedEvents = [...events].sort((a, b) => {
        const taskA = tasks.find(t => t.id === a.assignedActivityId);
        const taskB = tasks.find(t => t.id === b.assignedActivityId);
        return (taskA?.earlyStart || 0) - (taskB?.earlyStart || 0);
      });
      
      let currentTasks = JSON.parse(JSON.stringify(tasks));
      sortedEvents.forEach((event, index) => {
        const targetTask = currentTasks.find((t: CPMTask) => t.id === event.assignedActivityId);
        if (targetTask) {
          const delayId = `TIA-${index}`;
          currentTasks.push({
            id: delayId,
            name: `Impacto: ${event.name}`,
            duration: event.duration,
            constraintType: 'SNET',
            constraintDate: targetTask.earlyStart,
            predecessors: []
          });
          targetTask.predecessors.push({ id: delayId, type: 'FS', lag: 0 });
          const calc = calculateCPM(currentTasks, calendars);
          currentTasks = calc.tasks;
          newDur = calc.projectDuration;
        }
      });
      finalImpactedTasks = currentTasks;
      calculatedDelay = newDur - originalDur;
    }
    else if (selectedMethod === 'CAB') {
      // Collapsed As-Built: Remove delays from As-Built
      if (asBuiltTasks.length === 0) {
        alert('Debe cargar el cronograma As-Built para usar la metodología CAB.');
        return;
      }
      let impactedAsBuilt: CPMTask[] = JSON.parse(JSON.stringify(asBuiltTasks));
      events.forEach(event => {
        const targetTask = impactedAsBuilt.find(t => t.id === event.assignedActivityId);
        if (targetTask) {
          targetTask.duration = Math.max(0, targetTask.duration - event.duration);
        }
      });
      const { tasks: collapsedTasks, projectDuration: collapsedDur } = calculateCPM(impactedAsBuilt, calendars);
      finalImpactedTasks = collapsedTasks;
      originalDur = asBuiltDuration || 0; // The actual as-built duration
      newDur = collapsedDur;   // What it would have been without delays
      calculatedDelay = originalDur - newDur;
    }
    else if (selectedMethod === 'APAB') {
      // As-Planned vs As-Built: Global comparison
      if (asBuiltTasks.length === 0) {
        alert('Debe cargar el cronograma As-Built para usar la metodología APAB.');
        return;
      }
      finalImpactedTasks = asBuiltTasks;
      originalDur = projectDuration;
      newDur = asBuiltDuration || 0;
      calculatedDelay = newDur - originalDur;
    }
    
    setAnalysisResult({
      originalDuration: originalDur,
      newDuration: newDur,
      delay: calculatedDelay,
      method: selectedMethod,
      impactedTasks: finalImpactedTasks
    });
  };

  return (
    <div className="space-y-6">
      {/* Configuration Section */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <h2 className="text-xl font-bold text-slate-800 mb-4 flex items-center">
          <Settings className="w-5 h-5 mr-2 text-indigo-600" />
          Configuración del Proyecto
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2 flex items-center">
              <Calendar className="w-4 h-4 mr-2 text-slate-400" />
              Calendario Base
            </label>
            <select 
              value={selectedCalendarId}
              onChange={(e) => setSelectedCalendarId(e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-lg bg-slate-50 focus:ring-2 focus:ring-indigo-500 transition-all"
            >
              {calendars.map(cal => (
                <option key={cal.id} value={cal.id}>{cal.name} ({cal.workingDays.length} días/sem)</option>
              ))}
            </select>
            {inferredCalendarId && (
              <div className="mt-1 text-[10px] text-indigo-600 font-bold flex items-center">
                <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full mr-1 animate-pulse"></div>
                Calendario inferido automáticamente de las fechas del archivo
              </div>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2 flex items-center">
              <Clock className="w-4 h-4 mr-2 text-slate-400" />
              Fecha de Inicio
            </label>
            <input 
              type="date"
              value={projectStartDate}
              onChange={(e) => setProjectStartDate(e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-lg bg-slate-50 focus:ring-2 focus:ring-indigo-500 transition-all"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-2 flex items-center">
              <Calendar className="w-4 h-4 mr-2 text-slate-400" />
              Festivos / Feriados (Formato: YYYY-MM-DD, uno por línea)
            </label>
            <textarea 
              placeholder="Ejemplo: 2024-12-25"
              className="w-full p-2.5 border border-slate-300 rounded-lg bg-slate-50 focus:ring-2 focus:ring-indigo-500 transition-all font-mono text-sm h-24"
              value={calendars.find(c => c.id === selectedCalendarId)?.holidays.join('\n') || ''}
              onChange={(e) => {
                const newHolidays = e.target.value.split('\n').filter(h => h.trim() !== '');
                setCalendars(prev => prev.map(c => c.id === selectedCalendarId ? { ...c, holidays: newHolidays } : c));
              }}
            />
          </div>
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <h2 className="text-xl font-bold text-slate-800 mb-4 flex items-center">
          <Upload className="w-5 h-5 mr-2 text-indigo-600" />
          1. Cargar Cronograma (Baseline)
        </h2>
        <p className="text-sm text-slate-600 mb-4">
          Sube tu cronograma en formato PDF, Excel, CSV o XML (MS Project / Primavera P6), o pega el contenido directamente para calcular la Ruta Crítica (CPM).
        </p>
        
        <div 
          {...getRootProps()} 
          className={`mb-4 border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
            isDragActive ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'
          } ${isProcessingFile ? 'opacity-50 pointer-events-none' : ''}`}
        >
          <input {...getInputProps()} />
          {isProcessingFile ? (
            <div className="flex flex-col items-center">
              <Loader2 className="w-10 h-10 text-indigo-500 animate-spin mb-3" />
              <p className="text-slate-600 font-medium">Procesando archivo...</p>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <FileSpreadsheet className="w-10 h-10 text-slate-400 mb-3" />
              <p className="text-slate-700 font-medium mb-1">
                Arrastra y suelta tu archivo PDF o Excel aquí
              </p>
              <p className="text-slate-500 text-sm">
                o haz clic para seleccionar un archivo
              </p>
            </div>
          )}
        </div>

        <div className="relative">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center mb-4">
            <span className="px-3 bg-white text-sm text-slate-500 font-medium">O pega el texto manualmente</span>
          </div>
        </div>

        <textarea
          className="w-full h-40 p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm font-mono"
          placeholder="Pega aquí los datos del cronograma (ID, Nombre, Duración, Predecesoras)..."
          value={scheduleData}
          onChange={(e) => setScheduleData(e.target.value)}
        />
        <div className="mt-4 flex justify-between items-center">
          <button
            onClick={handleClear}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-red-600 transition-colors flex items-center"
          >
            <AlertTriangle className="w-4 h-4 mr-2" />
            Limpiar Todo
          </button>
          <button
            onClick={downloadTemplate}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-indigo-600 transition-colors flex items-center border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-4 h-4 mr-2" />
            Plantilla Excel
          </button>
          <button
            onClick={() => setScheduleData(SAMPLE_DATA)}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-indigo-600 transition-colors flex items-center border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <Database className="w-4 h-4 mr-2" />
            Datos Prueba
          </button>
          <button
            onClick={handleParseSchedule}
            disabled={isProcessingFile || !scheduleData.trim()}
            className={`px-6 py-2.5 rounded-xl font-bold flex items-center transition-all shadow-lg transform hover:-translate-y-0.5 active:translate-y-0 ${
              !isProcessingFile && scheduleData.trim() 
                ? 'bg-indigo-600 text-white hover:bg-indigo-700' 
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            <Play className={`w-5 h-5 mr-2 ${isProcessingFile ? 'animate-spin' : ''}`} />
            {isProcessingFile ? 'Procesando...' : 'Calcular CPM'}
          </button>
          <button
            onClick={() => {
              const gpmSample = `ID, Nombre, Duración, WBS, WBS Name, Predecesoras
1, Storm Drainage, 15, 1, GPM Sample, 
2, Mob; Start Fill, 5, 1, GPM Sample, 
3, Complete Fill & Sub Grade Prep, 30, 1, GPM Sample, 2FS
4, Revised Berm Grading, 20, 1, GPM Sample, 3FS
5, Stabilization Base & Curb, 45, 1, GPM Sample, 3FS
6, Rough Grade, 10, 1, GPM Sample, 4FS
7, Rough In - Elect & Irr, 25, 1, GPM Sample, 6FS
8, Install Rough Landscape, 22, 1, GPM Sample, 5FS
9, Asphalt Binder Course, 10, 1, GPM Sample, 5FS
10, Finish Grade, 10, 1, GPM Sample, 9FS
11, Finish Landscape & Fixtures, 10, 1, GPM Sample, 10FS
12, Install Hardscape, 20, 1, GPM Sample, 10FS
13, Deliver Paver Brick & Trellises, 18, 1, GPM Sample, 8FS
14, Punch List Site Work, 10, 1, GPM Sample, 11FS;12FS;13FS`;
              setScheduleData(gpmSample);
            }}
            className="px-4 py-2 bg-amber-100 text-amber-700 rounded-lg font-medium hover:bg-amber-200 transition-colors text-sm"
          >
            Cargar Datos de Prueba
          </button>
          <button
            onClick={() => {
              if (tasks.length === 0) {
                alert("Primero carga el cronograma base.");
                return;
              }
              const exampleEvents: DelayEvent[] = [
                { id: 'E1', name: 'Cambio en Diseño de Bermas (Revised Berm Grading)', duration: 10, assignedActivityId: '4' },
                { id: 'E2', name: 'Retraso en Entrega de Adoquines (Deliver Paver Brick)', duration: 15, assignedActivityId: '13' }
              ];
              setEvents(exampleEvents);
              alert("Eventos de retraso cargados desde el documento de ejemplo.");
            }}
            className="px-4 py-2 bg-blue-100 text-blue-700 rounded-lg font-medium hover:bg-blue-200 transition-colors text-sm"
          >
            Cargar Eventos Ejemplo
          </button>
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <h2 className="text-xl font-bold text-slate-800 mb-4 flex items-center">
          <Upload className="w-5 h-5 mr-2 text-emerald-600" />
          2. Cargar Cronograma As-Built (Opcional)
        </h2>
        <p className="text-sm text-slate-600 mb-4">
          Sube tu cronograma As-Built si vas a realizar un análisis Collapsed As-Built (CAB) o As-Planned vs As-Built (APAB).
        </p>
        
        <div className="relative">
          <input
            type="file"
            accept=".pdf,.xml,.xlsx,.xls,.csv"
            onChange={handleAsBuiltUpload}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
            disabled={isProcessingAsBuilt}
          />
          <div className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
            isProcessingAsBuilt ? 'opacity-50 border-slate-300' : 'border-emerald-300 hover:border-emerald-500 hover:bg-emerald-50'
          }`}>
            {isProcessingAsBuilt ? (
              <div className="flex flex-col items-center">
                <Loader2 className="w-8 h-8 text-emerald-500 animate-spin mb-2" />
                <p className="text-slate-600 font-medium">Procesando As-Built...</p>
              </div>
            ) : asBuiltTasks.length > 0 ? (
              <div className="flex flex-col items-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mb-2" />
                <p className="text-emerald-700 font-medium">As-Built cargado ({asBuiltTasks.length} tareas)</p>
                <p className="text-emerald-600 text-sm">Duración: {asBuiltDuration} días</p>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <FileSpreadsheet className="w-8 h-8 text-emerald-400 mb-2" />
                <p className="text-slate-700 font-medium">
                  Haz clic o arrastra aquí tu archivo As-Built
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {projectDuration !== null && (
        <div className="bg-emerald-50 p-6 rounded-xl border border-emerald-200">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold text-emerald-800 flex items-center">
              <CheckCircle2 className="w-5 h-5 mr-2" />
              Resultado del CPM (As-Planned)
            </h3>
            <div className="flex bg-white rounded-lg border border-emerald-200 p-1">
              <button 
                onClick={() => setViewMode('gantt')}
                className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${viewMode === 'gantt' ? 'bg-emerald-100 text-emerald-800' : 'text-slate-500 hover:bg-slate-50'}`}
              >
                Gantt (P6)
              </button>
              <button 
                onClick={() => setViewMode('gpm')}
                className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${viewMode === 'gpm' ? 'bg-emerald-100 text-emerald-800' : 'text-slate-500 hover:bg-slate-50'}`}
              >
                GPM (LDM)
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
            <div className="bg-white p-4 rounded-lg shadow-sm">
              <p className="text-sm text-slate-500">Total Actividades</p>
              <p className="text-2xl font-bold text-slate-800">{tasks.length}</p>
            </div>
            <div className="bg-white p-4 rounded-lg shadow-sm">
              <p className="text-sm text-slate-500">Duración del Proyecto</p>
              <p className="text-2xl font-bold text-slate-800">{projectDuration} días</p>
            </div>
            <div className="bg-white p-4 rounded-lg shadow-sm">
              <p className="text-sm text-slate-500">Fecha de Finalización Estimada</p>
              <p className="text-xl font-bold text-indigo-600">{projectEndDate}</p>
            </div>
          </div>
          
          {viewMode === 'gantt' ? (
            <GanttChart 
              tasks={tasks} 
              projectDuration={projectDuration} 
              startDate={projectStartDate} 
              calendar={calendars.find(c => c.id === selectedCalendarId) || calendars[0]} 
            />
          ) : (
            <GPMChart 
              tasks={tasks} 
              projectDuration={projectDuration} 
            />
          )}
          
          <div className="mt-6 bg-white p-4 rounded-lg border border-emerald-100">
            <h4 className="text-sm font-bold text-emerald-900 mb-3 flex items-center">
              <ChevronRight className="w-4 h-4 mr-1" />
              Actividades en la Ruta Crítica (TF = 0)
            </h4>
            <div className="flex flex-wrap gap-2">
              {tasks.filter(t => t.isCritical).map(t => (
                <span key={t.id} className="px-2 py-1 bg-red-50 text-red-700 border border-red-100 rounded text-xs font-mono">
                  {t.id}: {t.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {tasks.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Events Input */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
            <h2 className="text-xl font-bold text-slate-800 mb-4 flex items-center">
              <AlertTriangle className="w-5 h-5 mr-2 text-amber-500" />
              3. Ingresar Eventos de Retraso
            </h2>
            
            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nombre del Evento</label>
                <input
                  type="text"
                  className="w-full p-2 border border-slate-300 rounded-lg"
                  placeholder="Ej. Huelga comunitaria"
                  value={newEventName}
                  onChange={(e) => setNewEventName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Duración (días)</label>
                  <input
                    type="number"
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    placeholder="Ej. 15"
                    value={newEventDuration}
                    onChange={(e) => setNewEventDuration(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Actividad Afectada</label>
                  <select
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    value={newEventActivity}
                    onChange={(e) => setNewEventActivity(e.target.value)}
                  >
                    <option value="">Seleccionar...</option>
                    {tasks.map(t => (
                      <option key={t.id} value={t.id}>{t.id} - {t.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                onClick={handleAddEvent}
                className="w-full py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors font-medium"
              >
                + Agregar Evento
              </button>
            </div>

            {events.length > 0 && (
              <div className="mt-6">
                <h3 className="text-sm font-bold text-slate-700 mb-2">Eventos Registrados:</h3>
                <ul className="space-y-2">
                  {events.map(e => (
                    <li key={e.id} className="flex justify-between items-center p-3 bg-slate-50 rounded-lg border border-slate-100">
                      <div>
                        <p className="font-medium text-slate-800">{e.name}</p>
                        <p className="text-xs text-slate-500">Afecta: Actividad {e.assignedActivityId} | {e.duration} días</p>
                      </div>
                      <button onClick={() => handleRemoveEvent(e.id)} className="text-red-500 hover:text-red-700 text-sm">
                        Eliminar
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Analysis Method & Results */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
            <h2 className="text-xl font-bold text-slate-800 mb-4 flex items-center">
              <Settings className="w-5 h-5 mr-2 text-blue-600" />
              4. Análisis AACE 29R-03
            </h2>
            
            <div className="mb-6">
              <label className="block text-sm font-medium text-slate-700 mb-2">Método de Análisis de Retrasos</label>
              <div className="space-y-2">
                <label className="flex items-start p-3 border rounded-lg cursor-pointer hover:bg-slate-50">
                  <input type="radio" name="method" value="TIA" checked={selectedMethod === 'TIA'} onChange={() => setSelectedMethod('TIA')} className="mt-1 mr-3" />
                  <div>
                    <p className="font-medium text-slate-800">Time Impact Analysis (TIA)</p>
                    <p className="text-xs text-slate-500">Modelado prospectivo. Inserta eventos en el cronograma actualizado más cercano.</p>
                  </div>
                </label>
                <label className="flex items-start p-3 border rounded-lg cursor-pointer hover:bg-slate-50">
                  <input type="radio" name="method" value="IAP" checked={selectedMethod === 'IAP'} onChange={() => setSelectedMethod('IAP')} className="mt-1 mr-3" />
                  <div>
                    <p className="font-medium text-slate-800">Impacted As-Planned (IAP)</p>
                    <p className="text-xs text-slate-500">Inserta eventos directamente en el cronograma base (Baseline).</p>
                  </div>
                </label>
                <label className="flex items-start p-3 border rounded-lg cursor-pointer hover:bg-slate-50">
                  <input type="radio" name="method" value="CAB" checked={selectedMethod === 'CAB'} onChange={() => setSelectedMethod('CAB')} className="mt-1 mr-3" />
                  <div>
                    <p className="font-medium text-slate-800">Collapsed As-Built (CAB)</p>
                    <p className="text-xs text-slate-500">Modelado retrospectivo. Sustrae los eventos del cronograma As-Built.</p>
                  </div>
                </label>
                <label className="flex items-start p-3 border rounded-lg cursor-pointer hover:bg-slate-50">
                  <input type="radio" name="method" value="APAB" checked={selectedMethod === 'APAB'} onChange={() => setSelectedMethod('APAB')} className="mt-1 mr-3" />
                  <div>
                    <p className="font-medium text-slate-800">As-Planned vs As-Built</p>
                    <p className="text-xs text-slate-500">Comparación observacional global. No usa modelado de red.</p>
                  </div>
                </label>
              </div>
            </div>

            <button
              onClick={handleRunAnalysis}
              disabled={(selectedMethod !== 'APAB' && events.length === 0) || (selectedMethod === 'APAB' && !asBuiltDuration)}
              className={`w-full py-3 rounded-lg font-bold flex items-center justify-center transition-colors ${
                ((selectedMethod !== 'APAB' && events.length > 0) || (selectedMethod === 'APAB' && asBuiltDuration)) ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              <FileText className="w-5 h-5 mr-2" />
              Ejecutar Análisis Forense
            </button>

            {analysisResult && (
              <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <h3 className="font-bold text-blue-800 mb-3">Resultados del Análisis ({analysisResult.method})</h3>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">Duración Original:</span>
                    <span className="font-medium">{analysisResult.originalDuration} días</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">Fin Original:</span>
                    <span className="font-medium">{addWorkingDays(new Date(projectStartDate), analysisResult.originalDuration, calendars.find(c => c.id === selectedCalendarId) || calendars[0], true).toLocaleDateString('es-ES')}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">Fin Impactado:</span>
                    <span className="font-medium text-red-700">{addWorkingDays(new Date(projectStartDate), analysisResult.newDuration, calendars.find(c => c.id === selectedCalendarId) || calendars[0], true).toLocaleDateString('es-ES')}</span>
                  </div>
                  <div className="pt-2 border-t border-blue-200 flex justify-between">
                    <span className="font-bold text-slate-800">Retraso Atribuible:</span>
                    <span className="font-bold text-red-600">{analysisResult.delay.toFixed(1)} días</span>
                  </div>
                </div>
                {analysisResult.impactedTasks && analysisResult.impactedTasks.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-blue-200">
                    <h4 className="text-sm font-bold text-blue-800 mb-2">Nueva Ruta Crítica</h4>
                    <div className="max-h-40 overflow-y-auto custom-scrollbar pr-2">
                      <ul className="space-y-1">
                        {analysisResult.impactedTasks.filter(t => t.isCritical).map(t => (
                          <li key={`impacted-${t.id}`} className="text-xs flex items-center p-1.5 bg-white rounded border border-blue-100 shadow-sm">
                            <span className="font-mono font-bold text-red-600 w-16 shrink-0">{t.id}</span>
                            <span className="truncate flex-1 text-slate-700">{t.name}</span>
                            <span className="font-medium text-slate-500 ml-2">{t.duration}d</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
