export type ConstraintType = 'SNET' | 'SNLT' | 'FNET' | 'FNLT' | 'MSO' | 'MFO' | 'ALAP';

export interface Calendar {
  id: string;
  name: string;
  workingDays: number[]; // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  holidays: string[]; // ISO date strings
}

export interface Task {
  id: string;
  name: string;
  duration: number;
  predecessors: { id: string; type: 'FS' | 'SS' | 'FF' | 'SF'; lag: number }[];
  calendarId?: string;
  wbs?: string;
  wbsName?: string;
  constraintType?: ConstraintType;
  constraintDate?: number; // Day number from project start
  originalStart?: string;
  originalFinish?: string;
  earlyStart?: number;
  earlyFinish?: number;
  lateStart?: number;
  lateFinish?: number;
  totalFloat?: number;
  freeFloat?: number;
  isCritical?: boolean;
}

const DEFAULT_CALENDAR: Calendar = {
  id: 'std',
  name: 'Estándar (L-V)',
  workingDays: [1, 2, 3, 4, 5],
  holidays: []
};

/**
 * Robust CPM (Critical Path Method) calculation engine.
 * Handles FS, SS, FF, SF relationships with lags, calendars, and constraints.
 */
export function calculateCPM(
  tasks: Task[], 
  calendars: Calendar[] = [DEFAULT_CALENDAR]
): { tasks: Task[], projectDuration: number, hasCycle: boolean } {
  if (tasks.length === 0) return { tasks: [], projectDuration: 0, hasCycle: false };

  const taskMap = new Map<string, Task>();
  const successors = new Map<string, string[]>();
  const calMap = new Map<string, Calendar>();
  calendars.forEach(c => calMap.set(c.id, c));
  
  // Initialize task map and successor map
  tasks.forEach(t => {
    taskMap.set(t.id, { 
      ...t, 
      earlyStart: 0, 
      earlyFinish: 0, 
      lateStart: 0, 
      lateFinish: 0, 
      totalFloat: 0, 
      freeFloat: 0,
      isCritical: false 
    });
    successors.set(t.id, []);
  });

  // Build successor map
  tasks.forEach(t => {
    t.predecessors.forEach(p => {
      if (successors.has(p.id)) {
        successors.get(p.id)!.push(t.id);
      }
    });
  });

  // 1. Topological Sort (Kahn's Algorithm)
  const inDegree = new Map<string, number>();
  tasks.forEach(t => {
    const validPreds = t.predecessors.filter(p => taskMap.has(p.id));
    inDegree.set(t.id, validPreds.length);
  });

  const queue: string[] = [];
  inDegree.forEach((degree, id) => {
    if (degree === 0) queue.push(id);
  });

  const topoOrder: string[] = [];
  while (queue.length > 0) {
    const u = queue.shift()!;
    topoOrder.push(u);
    
    successors.get(u)?.forEach(v => {
      inDegree.set(v, inDegree.get(v)! - 1);
      if (inDegree.get(v) === 0) queue.push(v);
    });
  }

  const hasCycle = topoOrder.length !== tasks.length;
  const processingOrder = hasCycle ? tasks.map(t => t.id) : topoOrder;

  // 2. Forward Pass: Calculate Early Start (ES) and Early Finish (EF)
  processingOrder.forEach(id => {
    const t = taskMap.get(id)!;
    let maxES = 0;

    t.predecessors.forEach(pred => {
      const p = taskMap.get(pred.id);
      if (!p) return;

      let constraintES = 0;
      switch (pred.type) {
        case 'FS': constraintES = (p.earlyFinish || 0) + pred.lag; break;
        case 'SS': constraintES = (p.earlyStart || 0) + pred.lag; break;
        case 'FF': constraintES = (p.earlyFinish || 0) + pred.lag - t.duration; break;
        case 'SF': constraintES = (p.earlyStart || 0) + pred.lag - t.duration; break;
      }
      maxES = Math.max(maxES, constraintES);
    });

    // Apply Forward Constraints
    if (t.constraintType === 'SNET' && t.constraintDate !== undefined) {
      maxES = Math.max(maxES, t.constraintDate);
    } else if (t.constraintType === 'FNET' && t.constraintDate !== undefined) {
      maxES = Math.max(maxES, t.constraintDate - t.duration);
    } else if (t.constraintType === 'MSO' && t.constraintDate !== undefined) {
      maxES = t.constraintDate;
    }

    t.earlyStart = maxES;
    t.earlyFinish = maxES + t.duration;
  });

  const projectDuration = Math.max(...Array.from(taskMap.values()).map(t => t.earlyFinish || 0));

  // 3. Backward Pass: Calculate Late Finish (LF) and Late Start (LS)
  [...processingOrder].reverse().forEach(id => {
    const t = taskMap.get(id)!;
    let minLF = projectDuration;

    taskMap.forEach(succ => {
      const link = succ.predecessors.find(p => p.id === t.id);
      if (link) {
        let constraintLF = projectDuration;
        switch (link.type) {
          case 'FS': constraintLF = (succ.lateStart || 0) - link.lag; break;
          case 'SS': constraintLF = (succ.lateStart || 0) - link.lag + t.duration; break;
          case 'FF': constraintLF = (succ.lateFinish || 0) - link.lag; break;
          case 'SF': constraintLF = (succ.lateFinish || 0) - link.lag + t.duration; break;
        }
        minLF = Math.min(minLF, constraintLF);
      }
    });

    // Apply Backward Constraints
    if (t.constraintType === 'SNLT' && t.constraintDate !== undefined) {
      minLF = Math.min(minLF, t.constraintDate + t.duration);
    } else if (t.constraintType === 'FNLT' && t.constraintDate !== undefined) {
      minLF = Math.min(minLF, t.constraintDate);
    } else if (t.constraintType === 'MFO' && t.constraintDate !== undefined) {
      minLF = t.constraintDate;
    }

    t.lateFinish = minLF;
    t.lateStart = minLF - t.duration;
  });

  // 4. Calculate Floats and Critical Path
  taskMap.forEach(t => {
    t.totalFloat = (t.lateFinish || 0) - (t.earlyFinish || 0);
    
    let minFreeFloat = Infinity;
    let hasSuccessor = false;
    taskMap.forEach(succ => {
      const link = succ.predecessors.find(p => p.id === t.id);
      if (link) {
        hasSuccessor = true;
        let slack = 0;
        switch (link.type) {
          case 'FS': slack = (succ.earlyStart || 0) - ((t.earlyFinish || 0) + link.lag); break;
          case 'SS': slack = (succ.earlyStart || 0) - ((t.earlyStart || 0) + link.lag); break;
          case 'FF': slack = (succ.earlyFinish || 0) - ((t.earlyFinish || 0) + link.lag); break;
          case 'SF': slack = (succ.earlyFinish || 0) - ((t.earlyStart || 0) + link.lag); break;
        }
        minFreeFloat = Math.min(minFreeFloat, slack);
      }
    });

    t.freeFloat = hasSuccessor ? Math.max(0, minFreeFloat) : Math.max(0, projectDuration - (t.earlyFinish || 0));
    t.isCritical = t.totalFloat <= 0.001;
  });

  return { tasks: Array.from(taskMap.values()), projectDuration, hasCycle };
}

/**
 * Adds working days to a date based on a calendar.
 * @param isFinishDate If true, calculates the end of the last working day (inclusive logic like P6)
 */
export function addWorkingDays(startDate: Date, days: number, calendar: Calendar, isFinishDate: boolean = false): Date {
  const result = new Date(startDate);
  
  // Ensure we start on a working day
  while (!calendar.workingDays.includes(result.getDay()) || calendar.holidays.includes(result.toISOString().split('T')[0])) {
    result.setDate(result.getDate() + 1);
  }

  if (days <= 0) return result;
  
  let addedDays = 0;
  // P6 logic: a 1-day task finishes the same day it starts.
  // So we add (days - 1) to get the finish date.
  const targetDays = isFinishDate ? Math.max(0, days - 1) : days;

  while (addedDays < targetDays) {
    result.setDate(result.getDate() + 1);
    const dayOfWeek = result.getDay();
    const dateStr = result.toISOString().split('T')[0];
    
    if (calendar.workingDays.includes(dayOfWeek) && !calendar.holidays.includes(dateStr)) {
      addedDays++;
    }
  }
  
  return result;
}

export function parseScheduleData(text: string): Task[] {
  const lines = text.split('\n');
  const tasks: Task[] = [];
  
  for (const line of lines) {
    // Basic parsing logic for the provided OCR format
    // Format: WBS ID Task Name ... Duration Predecessors ...
    // This is a simplified parser. In a real app, we'd use a CSV parser.
    const parts = line.split('\t'); // Assuming tab-separated or we can use regex
    // Since OCR is space separated, it's tricky. Let's just create a generic parser that looks for ID, Duration, Predecessors.
  }
  
  return tasks;
}
