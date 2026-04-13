import React, { useState, useMemo, useEffect } from 'react';
import { Box, Layers, GitMerge, Calendar, Upload, Settings, Play, ChevronRight, ChevronDown, Database, Activity, Trash2, Ruler, FileSpreadsheet, Users, AlertCircle, X, Calculator } from 'lucide-react';
import { PRODUCTIVITY_REPOSITORY, calculateEffort, ProductivityRate } from '../constants/productivity';
import * as XLSX from 'xlsx';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area, Cell, PieChart, Pie } from 'recharts';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

interface BIMElement {
  id: string;
  name: string;
  category: string;
  level: string;
  zone: string;
  quantity: number;
  unit: string;
  effort: number; // Man-hours
}

interface CWA {
  id: string;
  name: string;
  elements: BIMElement[];
  totalEffort: number;
}

interface CWP {
  id: string;
  name: string;
  cwaId: string;
  discipline: string;
  elements: BIMElement[];
  totalEffort: number;
  ewpStatus: 'Pending' | 'Released';
  pwpStatus: 'Pending' | 'Released';
}

interface IWP {
  id: string;
  name: string;
  cwpId: string;
  elements: BIMElement[];
  totalEffort: number;
  durationDays: number;
  constraints: {
    drawings: boolean;
    materials: boolean;
    equipment: boolean;
    safety: boolean;
    permits: boolean;
  };
}

interface ScheduleActivity {
  id: string;
  name: string;
  duration: number;
  start: number; // relative day
  end: number; // relative day
  dependencies: string[];
  type: 'IWP' | 'EWP' | 'PWP';
  isBlocked: boolean;
}

const QUANTITY_EXTRACTION_MODEL = {
  'Structural Columns': { parameter: 'Volume', unit: 'm3', logic: 'Suma de volúmenes netos de geometría' },
  'Structural Framing': { parameter: 'Volume', unit: 'm3', logic: 'Suma de volúmenes de vigas y correas' },
  'Walls': { parameter: 'Area', unit: 'm2', logic: 'Área de cara lateral descontando vanos' },
  'Floors': { parameter: 'Area', unit: 'm2', logic: 'Área de superficie horizontal' },
  'Pipes': { parameter: 'Length', unit: 'm', logic: 'Longitud de eje central de tubería' },
  'Ducts': { parameter: 'Area', unit: 'm2', logic: 'Área de desarrollo de lámina' },
  'Electrical Fixtures': { parameter: 'Count', unit: 'und', logic: 'Conteo de instancias por tipo' },
  'Generic': { parameter: 'Count', unit: 'und', logic: 'Conteo simple de elementos' }
};

export function BIMToSchedule() {
  const [bimData, setBimData] = useState<BIMElement[]>([]);
  const [targetCwaCount, setTargetCwaCount] = useState(3);
  const [cwas, setCwas] = useState<CWA[]>([]);
  const [cwps, setCwps] = useState<CWP[]>([]);
  const [iwps, setIwps] = useState<IWP[]>([]);
  const [schedule, setSchedule] = useState<ScheduleActivity[]>([]);
  const [maxIwpHours, setMaxIwpHours] = useState(500);
  const [disciplineCrews, setDisciplineCrews] = useState<Record<string, number>>({
    'Structural Columns': 12,
    'Structural Framing': 10,
    'Walls': 8,
    'Floors': 15,
    'Pipes': 6,
    'Ducts': 5,
    'Electrical Fixtures': 4,
    'Generic': 5
  });
  const [workingHoursPerDay, setWorkingHoursPerDay] = useState(8);
  const [projectStartDate, setProjectStartDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [calendarType, setCalendarType] = useState<'Colombia' | 'USA'>('Colombia');
  const [simulationDay, setSimulationDay] = useState(0);
  const [isSimulating, setIsSimulating] = useState(false);

  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());

  const toggleNode = (nodeId: string) => {
    const next = new Set(expandedNodes);
    if (next.has(nodeId)) next.delete(nodeId);
    else next.add(nodeId);
    setExpandedNodes(next);
  };

  const groupedBimData = useMemo(() => {
    const groups: any = {};
    bimData.forEach(el => {
      if (!groups[el.category]) groups[el.category] = { elements: [], levels: {}, totalEffort: 0 };
      groups[el.category].elements.push(el);
      groups[el.category].totalEffort += el.effort;
      
      if (!groups[el.category].levels[el.level]) groups[el.category].levels[el.level] = { elements: [], totalEffort: 0 };
      groups[el.category].levels[el.level].elements.push(el);
      groups[el.category].levels[el.level].totalEffort += el.effort;
    });
    return groups;
  }, [bimData]);
  const [filterLevel, setFilterLevel] = useState<string>('all');
  const [selectedIwpId, setSelectedIwpId] = useState<string | null>(null);

  const filteredBimData = useMemo(() => {
    return bimData.filter(el => {
      const matchCat = filterCategory === 'all' || el.category === filterCategory;
      const matchLevel = filterLevel === 'all' || el.level === filterLevel;
      return matchCat && matchLevel;
    });
  }, [bimData, filterCategory, filterLevel]);

  const categories = useMemo(() => ['all', ...Array.from(new Set(bimData.map(el => el.category)))], [bimData]);
  const levels = useMemo(() => ['all', ...Array.from(new Set(bimData.map(el => el.level)))], [bimData]);
  const [disciplineOrder, setDisciplineOrder] = useState<string[]>(['Structural Columns', 'Structural Framing', 'Walls', 'Floors', 'Pipes', 'Ducts', 'Electrical Fixtures']);

  // Update discipline order when bimData changes to include new categories
  useEffect(() => {
    if (bimData.length > 0) {
      const uniqueCategories = Array.from(new Set(bimData.map(el => el.category)));
      setDisciplineOrder(prev => {
        const missing = uniqueCategories.filter(cat => !prev.includes(cat));
        if (missing.length === 0) return prev;
        return [...prev, ...missing];
      });
    }
  }, [bimData]);

  const constraintSummary = useMemo(() => {
    const total = iwps.length;
    const blocked = iwps.filter(i => Object.values(i.constraints).some(v => !v)).length;
    const ready = total - blocked;
    return { total, blocked, ready, percentReady: total > 0 ? Math.round((ready / total) * 100) : 0 };
  }, [iwps]);

  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4>(1);
  const [productivityRepo, setProductivityRepo] = useState<Record<string, ProductivityRate>>(PRODUCTIVITY_REPOSITORY);

  const localCalculateEffort = (category: string, quantity: number): number => {
    const rateInfo = productivityRepo[category] || productivityRepo['Generic'] || { rate: 1 };
    return Number((quantity / rateInfo.rate).toFixed(2));
  };

  // Simulation timer
  useEffect(() => {
    let timer: any;
    if (isSimulating && schedule.length > 0) {
      const maxDay = Math.max(...schedule.map(a => a.end));
      timer = setInterval(() => {
        setSimulationDay(prev => {
          if (prev >= maxDay) {
            setIsSimulating(false);
            return prev;
          }
          return prev + 1;
        });
      }, 500);
    }
    return () => clearInterval(timer);
  }, [isSimulating, schedule]);

  // 1. Generate Mock BIM Data
  const handleGenerateMockData = () => {
    console.log("🚀 [BIM-AWP] Generating mock BIM data...");
    const levels = ['Level 1', 'Level 2', 'Level 3'];
    const zones = ['North', 'South', 'East', 'West'];
    const categories = ['Structural Columns', 'Structural Framing', 'Walls', 'Pipes', 'Ducts'];
    
    const mockData: BIMElement[] = [];
    for (let i = 0; i < 500; i++) {
      const category = categories[Math.floor(Math.random() * categories.length)] as keyof typeof QUANTITY_EXTRACTION_MODEL;
      const modelInfo = QUANTITY_EXTRACTION_MODEL[category] || QUANTITY_EXTRACTION_MODEL['Generic'];
      const prodInfo = productivityRepo[category] || productivityRepo['Generic'];
      
      // Generate realistic quantities based on category model
      let quantity = 0;
      if (modelInfo.unit === 'm3') quantity = Math.floor(Math.random() * 20) + 5;
      else if (modelInfo.unit === 'm2') quantity = Math.floor(Math.random() * 50) + 10;
      else if (modelInfo.unit === 'm') quantity = Math.floor(Math.random() * 100) + 20;
      else quantity = Math.floor(Math.random() * 10) + 1;

      const effort = localCalculateEffort(category, quantity);

      mockData.push({
        id: `ELEM-${1000 + i}`,
        name: `${category} - ${1000 + i}`,
        category,
        level: levels[Math.floor(Math.random() * levels.length)],
        zone: zones[Math.floor(Math.random() * zones.length)],
        quantity,
        unit: modelInfo.unit,
        effort,
      });
    }
    setBimData(mockData);
    setActiveStep(2);
    console.log("✅ [BIM-AWP] Mock data generated successfully. Moving to Step 2.");
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    console.log(`📂 [BIM-AWP] File selected: ${file.name} (${file.size} bytes)`);
    
    if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.name.endsWith('.csv')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet) as any[];
        
        const importedData: BIMElement[] = jsonData.map((row, i) => {
          const category = row.category || row.Category || row.CATEGORIA || 'Generic';
          
          // BIM-aware quantity extraction: look for specific parameters if 'quantity' is missing
          let quantity = parseFloat(row.quantity || row.Quantity || row.CANTIDAD || 0);
          if (quantity === 0) {
            quantity = parseFloat(row.Volume || row.Volumen || row.Area || row.Length || row.Longitud || row.Count || 0);
          }

          const unit = row.unit || row.Unit || row.UNIDAD || 'und';
          const level = row.level || row.Level || row.NIVEL || 'N/A';
          const zone = row.zone || row.Zone || row.ZONA || 'N/A';
          const effort = localCalculateEffort(category, quantity);
          
          return {
            id: row.id || row.Id || row.ID || `ELEM-${1000 + i}`,
            name: row.name || row.Name || row.NOMBRE || `${category} - ${1000 + i}`,
            category,
            level,
            zone,
            quantity,
            unit,
            effort
          };
        });
        
        setBimData(importedData);
        setActiveStep(2);
        console.log(`✅ [BIM-AWP] ${importedData.length} elements imported from file.`);
      };
      reader.readAsArrayBuffer(file);
    } else if (file.name.endsWith('.ifc')) {
      // Basic IFC handling simulation for now, as full IFC parsing in browser is complex
      // We will use the mock data generator but acknowledge the IFC file
      console.log("📂 [BIM-AWP] IFC file detected. Processing geometry and metadata...");
      setTimeout(() => {
        handleGenerateMockData();
        console.log("✅ [BIM-AWP] IFC processing simulated.");
      }, 2000);
    } else {
      // Simulate a delay for "parsing" other formats (RVT)
      console.log("📂 [BIM-AWP] Simulating BIM data extraction for non-Excel format...");
      setTimeout(() => {
        handleGenerateMockData();
      }, 1500);
    }
  };

  const handleProductivityUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const data = new Uint8Array(event.target?.result as ArrayBuffer);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      
      // Convert sheet to JSON array of objects
      const jsonData = XLSX.utils.sheet_to_json(worksheet) as any[];
      const newRepo: Record<string, ProductivityRate> = { ...productivityRepo };

      jsonData.forEach((row) => {
        // Try to find columns by name (case-insensitive)
        const category = row.category || row.Category || row.CATEGORIA || row.Categoria;
        const unit = row.unit || row.Unit || row.UNIDAD || row.Unidad;
        const rate = row.rate || row.Rate || row.RENDIMIENTO || row.Rendimiento;
        const description = row.description || row.Description || row.DESCRIPCION || row.Descripcion || '';

        if (category && unit && rate) {
          newRepo[category.toString().trim()] = {
            category: category.toString().trim(),
            unit: unit.toString().trim(),
            rate: parseFloat(rate.toString()),
            description: description.toString().trim()
          };
        }
      });

      setProductivityRepo(newRepo);
      console.log("✅ [BIM-AWP] Productivity repository updated from Excel/CSV.");
    };
    reader.readAsArrayBuffer(file);
  };

  const handleReset = () => {
    console.log("🔄 [BIM-AWP] Resetting all data...");
    setBimData([]);
    setCwas([]);
    setCwps([]);
    setIwps([]);
    setSchedule([]);
    setActiveStep(1);
    setSimulationDay(0);
    setIsSimulating(false);
  };

  // 2. Generate CWAs (Areas of similar effort)
  const handleGenerateCWAs = () => {
    console.log("🏗️ [BIM-AWP] Generating CWAs...");
    if (bimData.length === 0) {
      console.warn("⚠️ [BIM-AWP] No BIM data available to generate CWAs");
      return;
    }

    // Group by Level + Zone first to keep spatial coherence
    const spatialGroups = new Map<string, BIMElement[]>();
    bimData.forEach(el => {
      const key = `${el.level} - ${el.zone}`;
      if (!spatialGroups.has(key)) spatialGroups.set(key, []);
      spatialGroups.get(key)!.push(el);
    });

    const groups = Array.from(spatialGroups.entries()).map(([name, elements]) => ({
      name,
      elements,
      effort: elements.reduce((sum, el) => sum + el.effort, 0)
    }));

    // Sort groups by effort descending
    groups.sort((a, b) => b.effort - a.effort);

    // Simple greedy algorithm to distribute into N CWAs
    const newCwas: CWA[] = Array.from({ length: targetCwaCount }, (_, i) => ({
      id: `CWA-${i + 1}`,
      name: `Área de Trabajo ${i + 1}`,
      elements: [],
      totalEffort: 0
    }));

    groups.forEach(group => {
      // Find CWA with minimum effort
      let minCwa = newCwas[0];
      for (let i = 1; i < newCwas.length; i++) {
        if (newCwas[i].totalEffort < minCwa.totalEffort) {
          minCwa = newCwas[i];
        }
      }
      minCwa.elements.push(...group.elements);
      minCwa.totalEffort += group.effort;
    });

    setCwas(newCwas);
    setActiveStep(3);
    console.log(`✅ [BIM-AWP] Generated ${newCwas.length} CWAs. Moving to Step 3.`);
  };

  // 3. Generate CWPs and IWPs based on Strategy
  const handleGeneratePackages = () => {
    console.log("📦 [BIM-AWP] Generating Packages (CWPs/IWPs)...");
    const newCwps: CWP[] = [];
    const newIwps: IWP[] = [];

    cwas.forEach(cwa => {
      // Group elements by category (discipline) within CWA
      const disciplineGroups = new Map<string, BIMElement[]>();
      cwa.elements.forEach(el => {
        if (!disciplineGroups.has(el.category)) disciplineGroups.set(el.category, []);
        disciplineGroups.get(el.category)!.push(el);
      });

      disciplineGroups.forEach((elements, discipline) => {
        const cwpId = `CWP-${cwa.id}-${discipline.replace(/\s+/g, '-').toUpperCase()}-${Math.random().toString(36).substr(2, 4)}`;
        const cwpEffort = elements.reduce((sum, el) => sum + el.effort, 0);
        
        newCwps.push({
          id: cwpId,
          name: `CWP ${discipline} (${cwa.name})`,
          cwaId: cwa.id,
          discipline,
          elements,
          totalEffort: cwpEffort,
          ewpStatus: Math.random() > 0.4 ? 'Released' : 'Pending',
          pwpStatus: Math.random() > 0.5 ? 'Released' : 'Pending'
        });

        const currentCwp = newCwps[newCwps.length - 1];

        // Break down into IWPs
        let currentIwpElements: BIMElement[] = [];
        let currentIwpEffort = 0;
        let iwpCounter = 1;

        elements.forEach(el => {
          const disciplineCrew = disciplineCrews[discipline] || disciplineCrews['Generic'] || 5;
          if (currentIwpEffort + el.effort > maxIwpHours && currentIwpElements.length > 0) {
            // Save current IWP
            newIwps.push({
              id: `${cwpId}-IWP-${iwpCounter}`,
              name: `IWP ${iwpCounter} - ${discipline}`,
              cwpId: cwpId,
              elements: currentIwpElements,
              totalEffort: currentIwpEffort,
              durationDays: Math.ceil(currentIwpEffort / (disciplineCrew * workingHoursPerDay)),
              constraints: {
                drawings: currentCwp.ewpStatus === 'Released',
                materials: currentCwp.pwpStatus === 'Released',
                equipment: true,
                safety: true,
                permits: Math.random() > 0.2
              }
            });
            iwpCounter++;
            currentIwpElements = [];
            currentIwpEffort = 0;
          }
          currentIwpElements.push(el);
          currentIwpEffort += el.effort;
        });

        // Add remaining
        if (currentIwpElements.length > 0) {
          const disciplineCrew = disciplineCrews[discipline] || disciplineCrews['Generic'] || 5;
          newIwps.push({
            id: `${cwpId}-IWP-${iwpCounter}`,
            name: `IWP ${iwpCounter} - ${discipline}`,
            cwpId: cwpId,
            elements: currentIwpElements,
            totalEffort: currentIwpEffort,
            durationDays: Math.ceil(currentIwpEffort / (disciplineCrew * workingHoursPerDay)),
            constraints: {
              drawings: currentCwp.ewpStatus === 'Released',
              materials: currentCwp.pwpStatus === 'Released',
              equipment: true,
              safety: true,
              permits: Math.random() > 0.2
            }
          });
        }
      });
    });

    setCwps(newCwps);
    setIwps(newIwps);
    setActiveStep(4);
    console.log(`✅ [BIM-AWP] Generated ${newCwps.length} CWPs and ${newIwps.length} IWPs. Moving to Step 4.`);
  };

  // 4. Generate Schedule
  const handleGenerateSchedule = () => {
    console.log("📅 [BIM-AWP] Generating 4D Schedule...");
    const newSchedule: ScheduleActivity[] = [];
    let currentDay = 0;

    // Sort CWAs to ensure a logical spatial sequence (e.g., by level)
    const sortedCwas = [...cwas].sort((a, b) => {
      const levelA = a.elements[0]?.level || '';
      const levelB = b.elements[0]?.level || '';
      return levelA.localeCompare(levelB);
    });

    sortedCwas.forEach((cwa, cwaIdx) => {
      // Allow CWAs to start in parallel with a slight offset (e.g., 5 days)
      // This makes the schedule more realistic and "organized"
      let cwaStartDay = cwaIdx * 5;
      let currentDayInCwa = cwaStartDay;

      disciplineOrder.forEach(disc => {
        const relatedCwps = cwps.filter(c => c.cwaId === cwa.id && c.discipline === disc);
        
        relatedCwps.forEach(cwp => {
          const relatedIwps = iwps.filter(i => i.cwpId === cwp.id);
          const disciplineCrew = disciplineCrews[cwp.discipline] || disciplineCrews['Generic'] || 5;
          
          relatedIwps.forEach((iwp, index) => {
            const deps = [];
            if (index > 0) {
              deps.push(relatedIwps[index - 1].id);
            } else if (newSchedule.length > 0) {
              const prevDiscIwps = newSchedule.filter(s => s.id.includes(cwa.id) && s.id !== iwp.id);
              if (prevDiscIwps.length > 0) {
                deps.push(prevDiscIwps[prevDiscIwps.length - 1].id);
              }
            }

            const isBlocked = Object.values(iwp.constraints).some(v => !v);
            const duration = Math.max(1, Math.ceil(iwp.totalEffort / (disciplineCrew * workingHoursPerDay)));

            const startDay = currentDayInCwa;
            const endDay = currentDayInCwa + duration;

            newSchedule.push({
              id: iwp.id,
              name: `${iwp.name} (${cwa.name})`,
              duration: duration,
              start: startDay,
              end: endDay,
              dependencies: deps,
              type: 'IWP',
              isBlocked
            });
            
            currentDayInCwa += duration;
          });
        });
      });
    });

    if (newSchedule.length === 0) {
      console.warn("⚠️ [BIM-AWP] No activities generated for schedule. Check CWPs/IWPs.");
    }

    setSchedule(newSchedule);
    setSimulationDay(0);
    console.log(`✅ [BIM-AWP] Schedule generated with ${newSchedule.length} activities.`);
  };

  const toggleConstraint = (iwpId: string, constraint: keyof IWP['constraints']) => {
    console.log(`🛠️ [BIM-AWP] Toggling constraint '${constraint}' for IWP ${iwpId}`);
    setIwps(prev => prev.map(i => {
      if (i.id === iwpId) {
        return {
          ...i,
          constraints: {
            ...i.constraints,
            [constraint]: !i.constraints[constraint]
          }
        };
      }
      return i;
    }));
  };

  const totalProjectEffort = useMemo(() => bimData.reduce((sum, el) => sum + el.effort, 0), [bimData]);

  const readyIwps = useMemo(() => iwps.filter(i => Object.values(i.constraints).every(v => v)), [iwps]);
  const blockedIwps = useMemo(() => iwps.filter(i => Object.values(i.constraints).some(v => !v)), [iwps]);

  const activeActivities = useMemo(() => {
    return schedule.filter(a => simulationDay >= a.start && simulationDay < a.end);
  }, [schedule, simulationDay]);

  const completedActivities = useMemo(() => {
    return schedule.filter(a => simulationDay >= a.end);
  }, [schedule, simulationDay]);

  const resourceHistogramData = useMemo(() => {
    if (schedule.length === 0) return [];
    const maxDay = Math.max(...schedule.map(a => a.end));
    const data = [];
    for (let d = 0; d <= maxDay; d++) {
      const dayActivities = schedule.filter(a => d >= a.start && d < a.end);
      const totalHH = dayActivities.reduce((sum, act) => {
        const iwp = iwps.find(i => i.id === act.id);
        return sum + (iwp ? iwp.totalEffort / iwp.durationDays : 0);
      }, 0);
      data.push({ day: `D${d}`, hh: Math.round(totalHH), workers: Math.round(totalHH / 8) });
    }
    return data;
  }, [schedule, iwps]);

  const disciplineDistribution = useMemo(() => {
    const dist: Record<string, number> = {};
    bimData.forEach(el => {
      dist[el.category] = (dist[el.category] || 0) + el.effort;
    });
    return Object.entries(dist).map(([name, value]) => ({ name, value }));
  }, [bimData]);

  const quantitySummary = useMemo(() => {
    const summary: Record<string, { quantity: number, unit: string, effort: number, count: number, rate: number }> = {};
    bimData.forEach(el => {
      if (!summary[el.category]) {
        const rateInfo = productivityRepo[el.category] || productivityRepo['Generic'] || { rate: 1 };
        summary[el.category] = { quantity: 0, unit: el.unit, effort: 0, count: 0, rate: rateInfo.rate };
      }
      summary[el.category].quantity += el.quantity;
      summary[el.category].effort += el.effort;
      summary[el.category].count += 1;
    });
    return Object.entries(summary).map(([category, data]) => {
      const disciplineCrew = disciplineCrews[category] || disciplineCrews['Generic'] || 5;
      return { 
        category, 
        ...data,
        crewSize: disciplineCrew,
        calculatedDuration: Math.ceil(data.effort / (disciplineCrew * workingHoursPerDay))
      };
    });
  }, [bimData, productivityRepo, disciplineCrews, workingHoursPerDay]);

  const getHolidays = (year: number, type: 'Colombia' | 'USA') => {
    // Simplified holiday list for PoC
    if (type === 'USA') {
      return [
        `${year}-01-01`, // New Year
        `${year}-07-04`, // Independence Day
        `${year}-12-25`, // Christmas
      ];
    } else {
      return [
        `${year}-01-01`, // Año Nuevo
        `${year}-05-01`, // Día del Trabajo
        `${year}-07-20`, // Independencia
        `${year}-08-07`, // Batalla de Boyacá
        `${year}-12-25`, // Navidad
      ];
    }
  };

  const addWorkingDays = (startDate: string, days: number) => {
    let date = new Date(startDate);
    let addedDays = 0;
    const holidays = getHolidays(date.getFullYear(), calendarType);

    while (addedDays < days) {
      date.setDate(date.getDate() + 1);
      const dayOfWeek = date.getDay();
      const dateStr = date.toISOString().split('T')[0];
      
      // Skip weekends (0=Sunday, 6=Saturday) and holidays
      if (dayOfWeek !== 0 && dayOfWeek !== 6 && !holidays.includes(dateStr)) {
        addedDays++;
      }
    }
    return date.toISOString().split('T')[0];
  };

  const Schematic3DViewer = ({ data, simulationDay, schedule, iwps }: { data: BIMElement[], simulationDay?: number, schedule?: ScheduleActivity[], iwps?: IWP[] }) => {
    if (data.length === 0) return (
      <div className="relative z-10">
        <div className="w-32 h-32 bg-blue-500/10 rounded-3xl border-2 border-blue-500/30 flex items-center justify-center mx-auto mb-6 animate-pulse">
          <div className="w-20 h-20 border-4 border-blue-400/50 rounded-xl transform rotate-45 flex items-center justify-center">
            <div className="w-10 h-10 bg-blue-400/30 rounded-lg" />
          </div>
        </div>
        <h4 className="text-white font-black uppercase tracking-widest text-sm mb-2">Visor BIM 3D</h4>
        <p className="text-slate-400 text-xs font-medium max-w-[200px] mx-auto">Carga datos para visualizar el modelo esquemático.</p>
      </div>
    );

    const levels = Array.from(new Set(data.map(e => e.level))).sort();
    const zones = Array.from(new Set(data.map(e => e.zone))).sort();

    return (
      <div className="relative z-10 w-full h-full flex flex-col items-center justify-center">
        <div className="w-full h-80 relative">
          <svg viewBox="0 0 400 300" className="w-full h-full drop-shadow-2xl">
            {levels.map((level, lIdx) => (
              <g key={level} transform={`translate(0, ${lIdx * -30})`}>
                {zones.map((zone, zIdx) => {
                  const elements = data.filter(e => e.level === level && e.zone === zone);
                  if (elements.length === 0) return null;
                  
                  // 4D Simulation Logic: Determine color based on progress
                  let color = "#3b82f6"; // Default Pending
                  let opacity = 0.2;
                  
                  if (simulationDay !== undefined && schedule && iwps) {
                    const zoneActivities = schedule.filter(a => {
                      const iwp = iwps.find(i => i.id === a.id);
                      return iwp?.elements.some(el => el.level === level && el.zone === zone);
                    });

                    if (zoneActivities.length > 0) {
                      const allDone = zoneActivities.every(a => simulationDay >= a.end);
                      const someActive = zoneActivities.some(a => simulationDay >= a.start && simulationDay < a.end);
                      
                      if (allDone) {
                        color = "#10b981"; // Completed (Green)
                        opacity = 0.8;
                      } else if (someActive) {
                        color = "#3b82f6"; // Active (Blue)
                        opacity = 0.9;
                      } else {
                        color = "#94a3b8"; // Pending (Grey)
                        opacity = 0.3;
                      }
                    }
                  }
                  
                  const x = 200 + (zIdx % 2 === 0 ? -80 : 80) + (zIdx > 1 ? 40 : -40);
                  const y = 200 + (zIdx < 2 ? -40 : 40);
                  const height = Math.min(40, elements.length / 5 + 5);
                  
                  return (
                    <g key={`${level}-${zone}`} className="transition-all duration-500 cursor-pointer group">
                      <title>{`${level} - ${zone}: ${elements.length} elementos`}</title>
                      <path d={`M ${x} ${y} l 40 -20 l 40 20 l -40 20 z`} fill={color} fillOpacity={opacity} stroke={color} strokeWidth="0.5" />
                      <path d={`M ${x} ${y} l 0 -${height} l 40 -20 l 0 ${height} z`} fill={color} fillOpacity={opacity + 0.2} stroke={color} strokeWidth="0.5" />
                      <path d={`M ${x+40} ${y+20} l 0 -${height} l 40 -20 l 0 ${height} z`} fill={color} fillOpacity={opacity + 0.4} stroke={color} strokeWidth="0.5" />
                      <path d={`M ${x} ${y-height} l 40 -20 l 40 20 l -40 20 z`} fill={color} stroke={color} strokeWidth="0.5" />
                    </g>
                  );
                })}
              </g>
            ))}
          </svg>
        </div>
        <div className="mt-4">
          <h4 className="text-white font-black uppercase tracking-widest text-[10px] mb-1">Visor BIM 4D (Simulación en Tiempo Real)</h4>
          <p className="text-slate-500 text-[10px] font-medium">
            {simulationDay !== undefined ? `Estado al Día ${simulationDay}` : `Visualizando ${data.length} elementos`}
          </p>
          <div className="flex gap-4 mt-2 justify-center">
            <div className="flex items-center gap-1"><div className="w-2 h-2 bg-emerald-500 rounded-full" /><span className="text-[8px] text-slate-400 uppercase font-bold">Completado</span></div>
            <div className="flex items-center gap-1"><div className="w-2 h-2 bg-blue-500 rounded-full" /><span className="text-[8px] text-slate-400 uppercase font-bold">En Curso</span></div>
            <div className="flex items-center gap-1"><div className="w-2 h-2 bg-slate-500 rounded-full" /><span className="text-[8px] text-slate-400 uppercase font-bold">Pendiente</span></div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans">
      <div className="max-w-[1600px] mx-auto flex flex-col lg:flex-row gap-8 p-6 lg:p-10">
        
        {/* Left Sidebar: Navigation & Summary */}
        <aside className="lg:w-80 flex-shrink-0 space-y-6">
          <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200/60">
            <div className="flex items-center gap-3 mb-8">
              <div className="p-2.5 bg-blue-600 rounded-xl shadow-lg shadow-blue-200">
                <Database className="w-6 h-6 text-white" />
              </div>
              <div>
                <h2 className="text-lg font-black tracking-tight text-slate-900">BIM AWP</h2>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Integrator v2.0</p>
              </div>
            </div>

            {/* Stepper Vertical */}
            <nav className="space-y-2">
              {[
                { step: 1, label: 'BIM Data', desc: 'Extracción & Carga', icon: Database },
                { step: 2, label: 'CWA Areas', desc: 'Partición Espacial', icon: Layers },
                { step: 3, label: 'Packaging', desc: 'IWPs & Restricciones', icon: Box },
                { step: 4, label: '4D Path', desc: 'Simulación & Costos', icon: Calendar }
              ].map((s) => {
                const isAccessible = s.step === 1 || 
                                    (s.step === 2 && bimData.length > 0) || 
                                    (s.step === 3 && cwas.length > 0) || 
                                    (s.step === 4 && iwps.length > 0);
                const isActive = activeStep === s.step;
                const isCompleted = activeStep > s.step;

                return (
                  <button 
                    key={s.step} 
                    onClick={() => isAccessible && setActiveStep(s.step as any)}
                    disabled={!isAccessible}
                    className={`w-full flex items-center gap-4 p-3.5 rounded-2xl transition-all duration-300 group ${
                      isActive 
                        ? "bg-blue-50 text-blue-700 shadow-sm border border-blue-100" 
                        : isAccessible
                          ? "hover:bg-slate-50 text-slate-600"
                          : "opacity-40 cursor-not-allowed text-slate-400"
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                      isActive ? "bg-blue-600 text-white" : isCompleted ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-400"
                    }`}>
                      <s.icon size={18} />
                    </div>
                    <div className="text-left">
                      <div className={`text-xs font-black uppercase tracking-tight ${isActive ? "text-blue-700" : "text-slate-700"}`}>
                        {s.label}
                      </div>
                      <div className="text-[10px] font-medium text-slate-400">{s.desc}</div>
                    </div>
                    {isCompleted && <div className="ml-auto w-2 h-2 bg-emerald-500 rounded-full" />}
                  </button>
                );
              })}
            </nav>

            <div className="mt-10 pt-8 border-t border-slate-100 space-y-4">
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Esfuerzo Total</div>
                <div className="text-xl font-black text-slate-800">{totalProjectEffort.toLocaleString()} <span className="text-xs text-slate-400 font-bold">HH</span></div>
              </div>
              
              {/* Quantity Summary in Sidebar */}
              {quantitySummary.length > 0 && (
                <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100 max-h-64 overflow-y-auto custom-scrollbar">
                  <div className="text-[10px] font-black text-blue-500 uppercase tracking-widest mb-2">Resumen de Cantidades</div>
                  <div className="space-y-2">
                    {quantitySummary.map((q) => (
                      <div key={q.category} className="flex justify-between items-center text-[10px]">
                        <span className="font-bold text-slate-600 truncate mr-2">{q.category}</span>
                        <span className="font-black text-blue-700 whitespace-nowrap">{q.quantity.toLocaleString()} {q.unit}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {bimData.length > 0 && (
              <button 
                onClick={handleReset}
                className="w-full mt-6 flex items-center justify-center gap-2 p-3 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all text-[10px] font-black uppercase tracking-widest"
              >
                <Trash2 size={14} />
                Reiniciar Proyecto
              </button>
            )}
          </div>

          {/* Quick Help / Info */}
          <div className="bg-slate-900 rounded-3xl p-6 text-white shadow-xl">
            <div className="flex items-center gap-2 mb-4">
              <Activity size={16} className="text-blue-400" />
              <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400">Estado del Modelo</h4>
            </div>
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Elementos</span>
                <span className="text-xs font-black">{bimData.length}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Áreas CWA</span>
                <span className="text-xs font-black">{cwas.length}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Paquetes IWP</span>
                <span className="text-xs font-black">{iwps.length}</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 space-y-6">
          {/* Top Bar Actions */}
          <div className="flex items-center justify-between bg-white p-4 rounded-2xl shadow-sm border border-slate-200/60">
            <div className="flex items-center gap-2 text-slate-400">
              <span className="text-[10px] font-black uppercase tracking-widest">Paso Actual:</span>
              <span className="text-xs font-bold text-slate-900 bg-slate-100 px-2 py-1 rounded-lg">0{activeStep}</span>
            </div>
            <div className="flex items-center gap-3">
              {activeStep > 1 && (
                <button 
                  onClick={() => setActiveStep(prev => (prev > 1 ? prev - 1 : 1) as any)}
                  className="px-4 py-2 text-slate-500 hover:bg-slate-50 rounded-xl font-bold text-xs transition-all flex items-center gap-2"
                >
                  <ChevronRight size={16} className="rotate-180" />
                  Anterior
                </button>
              )}
              {((activeStep === 1 && bimData.length > 0) || (activeStep === 2 && cwas.length > 0) || (activeStep === 3 && iwps.length > 0)) && (
                <button 
                  onClick={() => setActiveStep(prev => (prev < 4 ? prev + 1 : 4) as any)}
                  className="px-6 py-2 bg-blue-600 text-white rounded-xl font-bold text-xs transition-all shadow-lg shadow-blue-200 hover:bg-blue-700 flex items-center gap-2"
                >
                  Siguiente
                  <ChevronRight size={16} />
                </button>
              )}
            </div>
          </div>

          {/* Step Content */}
          <div className="min-h-[600px]">
            {/* Step 1: Data Input */}
            {activeStep === 1 && (
          <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
            {/* Quantity Extraction Model Info */}
            <div className="bg-blue-600 rounded-3xl p-8 text-white shadow-xl shadow-blue-200 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-8 opacity-10">
                <Ruler size={120} />
              </div>
              <div className="relative z-10">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur-md">
                    <Settings className="text-white" size={20} />
                  </div>
                  <h3 className="text-xl font-black uppercase tracking-tight">Modelo de Extracción de Cantidades</h3>
                </div>
                <p className="text-blue-100 text-sm font-medium max-w-2xl mb-8">
                  Este modelo define cómo se extraen las cantidades geométricas desde el software BIM (Revit/IFC) para alimentar el cálculo de esfuerzo. Cada categoría utiliza parámetros específicos de la API de modelado.
                </p>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {Object.entries(QUANTITY_EXTRACTION_MODEL).map(([cat, info]) => (
                    <div key={cat} className="p-4 bg-white/10 rounded-2xl backdrop-blur-sm border border-white/10">
                      <div className="text-[10px] font-black text-blue-200 uppercase mb-1">{cat}</div>
                      <div className="text-sm font-bold mb-2 flex items-center gap-2">
                        <Ruler size={14} className="text-blue-300" />
                        Parámetro: {info.parameter}
                      </div>
                      <div className="text-[10px] text-blue-100/70 font-medium leading-tight italic">{info.logic}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-6">
                <div className="p-12 border-2 border-dashed border-slate-200 rounded-3xl text-center bg-slate-50/50 hover:bg-slate-50 transition-colors group relative">
                  <input 
                    type="file" 
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" 
                    onChange={handleFileUpload}
                    accept=".rvt,.ifc,.nwc,.csv,.xlsx"
                  />
                  <div className="w-20 h-20 bg-white rounded-2xl shadow-sm border border-slate-200 flex items-center justify-center mx-auto mb-6 group-hover:scale-110 transition-transform">
                    <Upload className="w-10 h-10 text-blue-500" />
                  </div>
                  <h3 className="text-xl font-black text-slate-800 mb-2">Importar Base de Datos BIM</h3>
                  <p className="text-slate-500 mb-8 max-w-md mx-auto font-medium text-sm">Extrae los datos de Revit (ID, Categoría, Cantidades, HH) para iniciar el proceso de empaquetamiento AWP.</p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-4 relative z-20">
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        const ws = XLSX.utils.json_to_sheet([
                          { id: 'ELEM-1001', name: 'Columna C1', category: 'Structural Columns', level: 'Level 1', zone: 'North', quantity: 15.5, unit: 'm3' },
                          { id: 'ELEM-1002', name: 'Viga V1', category: 'Structural Framing', level: 'Level 1', zone: 'North', quantity: 8.2, unit: 'm3' },
                          { id: 'ELEM-1003', name: 'Muro M1', category: 'Walls', level: 'Level 1', zone: 'South', quantity: 45, unit: 'm2' }
                        ]);
                        const wb = XLSX.utils.book_new();
                        XLSX.utils.book_append_sheet(wb, ws, "BIM_Data");
                        XLSX.writeFile(wb, "plantilla_bim_data.xlsx");
                      }}
                      className="px-6 py-3 bg-white text-slate-700 border border-slate-200 rounded-2xl hover:border-blue-400 hover:text-blue-600 font-black transition-all shadow-sm text-xs"
                    >
                      DESCARGAR PLANTILLA
                    </button>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        handleGenerateMockData();
                      }}
                      className="px-6 py-3 bg-blue-600 text-white rounded-2xl hover:bg-blue-700 font-black transition-all shadow-lg shadow-blue-200 active:scale-95 text-xs"
                    >
                      GENERAR MOCK DATA
                    </button>
                  </div>
                </div>

                {/* Productivity & Crew Manager */}
                <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="p-2 bg-blue-100 rounded-lg">
                      <Users className="w-5 h-5 text-blue-600" />
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-slate-800 uppercase tracking-tight">Gestión de Cuadrillas y Rendimientos</h4>
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Configura los recursos por disciplina</p>
                    </div>
                  </div>
                  <div className="max-h-[300px] overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-white z-10">
                        <tr className="text-[9px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                          <th className="py-2">Disciplina</th>
                          <th className="py-2 text-right">Rendimiento</th>
                          <th className="py-2 text-right">Cuadrilla</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {Object.entries(productivityRepo).map(([cat, info]) => {
                          const rateInfo = info as ProductivityRate;
                          return (
                            <tr key={cat}>
                              <td className="py-2 text-[10px] font-bold text-slate-700">{cat}</td>
                              <td className="py-2 text-right">
                                <input 
                                  type="number" 
                                  value={rateInfo.rate}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value);
                                    setProductivityRepo(prev => ({
                                      ...prev,
                                      [cat]: { ...prev[cat], rate: val }
                                    }));
                                  }}
                                  className="w-16 bg-slate-50 border border-slate-200 rounded p-1 text-[10px] font-black text-blue-600 text-right"
                                />
                              </td>
                              <td className="py-2 text-right">
                                <input 
                                  type="number" 
                                  value={disciplineCrews[cat] || 5}
                                  onChange={(e) => {
                                    const val = parseInt(e.target.value);
                                    setDisciplineCrews(prev => ({
                                      ...prev,
                                      [cat]: val
                                    }));
                                  }}
                                  className="w-16 bg-slate-50 border border-slate-200 rounded p-1 text-[10px] font-black text-emerald-600 text-right"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="bg-slate-900 rounded-3xl p-8 flex flex-col items-center justify-center text-center relative overflow-hidden min-h-[400px]">
                <div className="absolute inset-0 opacity-10">
                  <div className="grid grid-cols-10 gap-1 h-full w-full">
                    {Array.from({ length: 100 }).map((_, i) => (
                      <div key={i} className="border border-blue-500/20" />
                    ))}
                  </div>
                </div>
                <Schematic3DViewer data={bimData} />
              </div>
            </div>

            {bimData.length > 0 && (
              <div className="space-y-6">
                {/* Quantity Summary Table with Logic */}
                <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
                  <div className="p-6 bg-slate-50 border-b border-slate-200">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-emerald-100 text-emerald-600 rounded-lg flex items-center justify-center">
                        <Calculator size={18} />
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-slate-800 uppercase tracking-tight">Cálculo de Cantidades y Duración</h4>
                        <p className="text-[10px] font-bold text-slate-400 uppercase">Lógica: (Cant / Rend) = HH | (HH / (Cuadrilla * Horas)) = Días</p>
                      </div>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100 bg-slate-50/50">
                          <th className="px-6 py-4">Categoría</th>
                          <th className="px-6 py-4 text-right">Cantidad</th>
                          <th className="px-6 py-4 text-right">Rendimiento</th>
                          <th className="px-6 py-4 text-right">Esfuerzo (HH)</th>
                          <th className="px-6 py-4 text-right bg-blue-50/30">Duración (Días)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {Object.entries(groupedBimData).map(([category, catData]: [string, any]) => (
                          <React.Fragment key={category}>
                            <tr className="bg-slate-100 cursor-pointer hover:bg-slate-200" onClick={() => toggleNode(`sum:${category}`)}>
                              <td className="px-6 py-3 font-bold text-xs text-slate-800 flex items-center gap-2">
                                {expandedNodes.has(`sum:${category}`) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                {category}
                              </td>
                              <td className="px-6 py-3 text-right font-bold text-xs text-slate-600">-</td>
                              <td className="px-6 py-3 text-right font-bold text-xs text-slate-600">-</td>
                              <td className="px-6 py-3 text-right font-black text-xs text-blue-600">
                                {catData.totalEffort.toFixed(2)} HH
                              </td>
                              <td className="px-6 py-3 text-right font-black text-xs text-emerald-600">
                                {(catData.totalEffort / (disciplineCrews[category] || 5) / workingHoursPerDay).toFixed(1)} Días
                              </td>
                            </tr>
                            {expandedNodes.has(`sum:${category}`) && Object.entries(catData.levels).map(([level, levelData]: [string, any]) => (
                              <tr key={`${category}:${level}`} className="bg-slate-50 hover:bg-slate-100">
                                <td className="px-12 py-2 font-bold text-xs text-slate-600">Nivel {level}</td>
                                <td className="px-6 py-2 text-right font-bold text-xs text-slate-600">
                                  {levelData.elements.reduce((acc: number, el: any) => acc + (el.quantity || 0), 0).toFixed(2)}
                                </td>
                                <td className="px-6 py-2 text-right font-bold text-xs text-slate-600">-</td>
                                <td className="px-6 py-2 text-right font-black text-xs text-blue-500">
                                  {levelData.totalEffort.toFixed(2)} HH
                                </td>
                                <td className="px-6 py-2 text-right font-black text-xs text-emerald-500">
                                  {(levelData.totalEffort / (disciplineCrews[category] || 5) / workingHoursPerDay).toFixed(1)} Días
                                </td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Detailed BIM Elements Table */}
                <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
                  <div className="p-6 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-blue-100 text-blue-600 rounded-lg flex items-center justify-center">
                        <Database size={18} />
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-slate-800 uppercase tracking-tight">Detalle de Elementos BIM</h4>
                        <p className="text-[10px] font-bold text-slate-400 uppercase">Listado completo de elementos extraídos</p>
                      </div>
                    </div>
                    <div className="text-[10px] font-black text-slate-400 bg-white px-3 py-1 rounded-full border border-slate-200">
                      {bimData.length} ELEMENTOS
                    </div>
                  </div>
                  <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 z-10">
                        <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100 bg-slate-50">
                          <th className="px-6 py-4">Elemento / Categoría</th>
                          <th className="px-6 py-4 text-right">Detalle</th>
                          <th className="px-6 py-4 text-right">Cantidad</th>
                          <th className="px-6 py-4 text-right">Esfuerzo (HH)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {Object.entries(groupedBimData).map(([category, catData]: [string, any]) => (
                          <React.Fragment key={category}>
                            <tr className="bg-slate-100 cursor-pointer hover:bg-slate-200" onClick={() => toggleNode(`cat:${category}`)}>
                              <td className="px-6 py-2 font-bold text-xs text-slate-800 flex items-center gap-2">
                                {expandedNodes.has(`cat:${category}`) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                {category}
                              </td>
                              <td className="px-6 py-2 text-right font-bold text-xs text-slate-600">
                                {catData.elements.length} Elementos
                              </td>
                              <td className="px-6 py-2 text-right font-black text-xs text-blue-600" colSpan={2}>
                                {catData.totalEffort.toFixed(2)} HH
                              </td>
                            </tr>
                            {expandedNodes.has(`cat:${category}`) && Object.entries(catData.levels).map(([level, levelData]: [string, any]) => (
                              <React.Fragment key={`${category}:${level}`}>
                                <tr className="bg-slate-50 cursor-pointer hover:bg-slate-100" onClick={() => toggleNode(`cat:${category}:lvl:${level}`)}>
                                  <td className="px-12 py-2 font-bold text-xs text-slate-600 flex items-center gap-2">
                                    {expandedNodes.has(`cat:${category}:lvl:${level}`) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    Nivel {level}
                                  </td>
                                  <td className="px-6 py-2 text-right font-bold text-xs text-slate-500">
                                    {levelData.elements.length} Elementos
                                  </td>
                                  <td className="px-6 py-2 text-right font-black text-xs text-blue-500" colSpan={2}>
                                    {levelData.totalEffort.toFixed(2)} HH
                                  </td>
                                </tr>
                                {expandedNodes.has(`cat:${category}:lvl:${level}`) && levelData.elements.map((el: BIMElement) => (
                                  <tr key={el.id} className="hover:bg-slate-50 transition-colors">
                                    <td className="px-20 py-2 font-mono text-[10px] text-slate-400">{el.id} - {el.name}</td>
                                    <td className="px-6 py-2 text-xs font-medium text-slate-500 text-right">{el.zone}</td>
                                    <td className="px-6 py-2 text-right font-bold text-xs text-slate-600">
                                      {el.quantity.toFixed(2)} {el.unit}
                                    </td>
                                    <td className="px-6 py-2 text-right font-black text-xs text-blue-600">
                                      {el.effort.toFixed(2)}
                                    </td>
                                  </tr>
                                ))}
                              </React.Fragment>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
                  <div className="flex items-center gap-2">
                    <Settings size={14} className="text-slate-400" />
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Filtros de Modelo:</span>
                  </div>
                  <select 
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-600 outline-none focus:ring-2 ring-blue-500"
                  >
                    {categories.map(c => <option key={c} value={c}>{c === 'all' ? 'Todas las Categorías' : c}</option>)}
                  </select>
                  <select 
                    value={filterLevel}
                    onChange={(e) => setFilterLevel(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-600 outline-none focus:ring-2 ring-blue-500"
                  >
                    {levels.map(l => <option key={l} value={l}>{l === 'all' ? 'Todos los Niveles' : l}</option>)}
                  </select>
                  <div className="ml-auto text-[10px] font-black text-slate-400 uppercase tracking-widest">
                    Mostrando {filteredBimData.length} de {bimData.length} elementos
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
                  <div className="p-6 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-blue-100 text-blue-600 rounded-lg flex items-center justify-center">
                        <Calculator size={18} />
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-slate-800 uppercase tracking-tight">Calculador de Esfuerzo BIM</h4>
                        <p className="text-[10px] font-bold text-slate-400 uppercase">Basado en Rendimientos Construdata</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <div className="px-3 py-1 bg-blue-600 text-white rounded-full text-[10px] font-black uppercase">{filteredBimData.length} Elementos</div>
                      <div className="px-3 py-1 bg-slate-800 text-white rounded-full text-[10px] font-black uppercase">{filteredBimData.reduce((s, e) => s + e.effort, 0).toLocaleString()} HH Filtrado</div>
                    </div>
                  </div>
                  <div className="overflow-x-auto max-h-[500px]">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-white shadow-sm z-10">
                        <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                          <th className="px-6 py-4">Elemento ID</th>
                          <th className="px-6 py-4">Categoría</th>
                          <th className="px-6 py-4">Nivel</th>
                          <th className="px-6 py-4 text-right">Cantidad</th>
                          <th className="px-6 py-4 text-right">Rendimiento</th>
                          <th className="px-6 py-4 text-right bg-blue-50/50 text-blue-600">Esfuerzo (HH)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {filteredBimData.slice(0, 50).map(el => {
                          const prod = productivityRepo[el.category] || productivityRepo['Generic'];
                          return (
                            <tr key={el.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-6 py-3 font-bold text-xs text-slate-700">{el.id}</td>
                              <td className="px-6 py-3">
                                <span className="text-[10px] font-black bg-slate-100 text-slate-600 px-2 py-1 rounded uppercase">{el.category}</span>
                              </td>
                              <td className="px-6 py-3 text-xs font-medium text-slate-500">{el.level}</td>
                              <td className="px-6 py-3 text-right font-bold text-xs text-slate-600">
                                {el.quantity} <span className="text-[9px] text-slate-400">{el.unit}</span>
                              </td>
                              <td className="px-6 py-3 text-right text-[10px] font-bold text-slate-400">
                                {prod.rate} {prod.unit}/HH
                              </td>
                              <td className="px-6 py-3 text-right font-black text-xs text-blue-600 bg-blue-50/20">
                                {el.effort.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                        {filteredBimData.length > 50 && (
                          <tr>
                            <td colSpan={6} className="px-6 py-4 text-center text-[10px] font-black text-slate-400 uppercase bg-slate-50/50">
                              Y {filteredBimData.length - 50} elementos más...
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* Repository View */}
            <div className="bg-slate-900 rounded-3xl p-8 text-white">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-blue-500 rounded-2xl flex items-center justify-center shadow-lg shadow-blue-500/20">
                    <Database size={24} />
                  </div>
                  <div>
                    <h3 className="text-xl font-black">Repositorio de Rendimientos</h3>
                    <p className="text-slate-400 text-sm font-medium">Estándares de productividad basados en publicaciones técnicas (Construdata/SENA)</p>
                  </div>
                </div>
                
                <div className="flex items-center gap-3 relative group">
                  <button 
                    onClick={() => {
                      const ws = XLSX.utils.json_to_sheet([
                        { category: 'Structural Columns', unit: 'm3', rate: 5.5, description: 'Columnas de concreto reforzado' },
                        { category: 'Walls', unit: 'm2', rate: 12, description: 'Muros de mampostería' },
                        { category: 'Pipes', unit: 'm', rate: 25, description: 'Tubería PVC sanitaria' }
                      ]);
                      const wb = XLSX.utils.book_new();
                      XLSX.utils.book_append_sheet(wb, ws, "Plantilla");
                      XLSX.writeFile(wb, "plantilla_rendimientos.xlsx");
                    }}
                    className="px-4 py-3 bg-slate-800 border border-slate-700 rounded-2xl text-slate-400 font-black text-[10px] uppercase tracking-widest flex items-center gap-2 hover:bg-slate-700 transition-all hover:text-white"
                  >
                    <Upload size={14} />
                    Plantilla
                  </button>
                  <div className="relative">
                    <input 
                      type="file" 
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" 
                      onChange={handleProductivityUpload}
                      accept=".csv,.xlsx,.xls"
                    />
                    <button className="px-6 py-3 bg-blue-600 border border-blue-500 rounded-2xl text-white font-black text-xs uppercase tracking-widest flex items-center gap-2 hover:bg-blue-500 transition-all shadow-lg shadow-blue-900/20">
                      <FileSpreadsheet size={16} className="text-white" />
                      Cargar Rendimientos (Excel/CSV)
                    </button>
                  </div>
                </div>
              </div>
              
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {Object.values(productivityRepo).map((rate: ProductivityRate) => (
                  <div key={rate.category} className="p-4 bg-slate-800 border border-slate-700 rounded-2xl hover:border-blue-500 transition-all group">
                    <div className="flex justify-between items-start mb-3">
                      <div className="text-[10px] font-black text-blue-400 uppercase tracking-widest">{rate.unit}/HH</div>
                      <div className="text-2xl font-black text-white group-hover:text-blue-400 transition-colors">{rate.rate}</div>
                    </div>
                    <div className="font-bold text-sm text-slate-200 mb-1">{rate.category}</div>
                    <div className="text-[10px] text-slate-500 font-medium leading-tight">{rate.description}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step 2: CWA Generation */}
        {activeStep === 2 && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-500">
            <div className="grid md:grid-cols-3 gap-6">
              <div className="md:col-span-1 space-y-6">
                <div className="bg-slate-900 p-6 rounded-2xl text-white shadow-xl">
                  <h4 className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-4">Configuración CWA</h4>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-400 mb-2">NÚMERO DE ÁREAS (CWA)</label>
                      <input 
                        type="range" min="1" max="10" value={targetCwaCount}
                        onChange={(e) => setTargetCwaCount(parseInt(e.target.value))}
                        className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                      />
                      <div className="flex justify-between mt-2 font-black text-xl">{targetCwaCount} <span className="text-xs text-slate-500 self-end mb-1">ÁREAS</span></div>
                    </div>
                    <button 
                      onClick={handleGenerateCWAs}
                      className="w-full py-4 bg-blue-600 text-white rounded-xl font-black hover:bg-blue-500 transition-all shadow-lg shadow-blue-900/50 flex items-center justify-center gap-2"
                    >
                      <GitMerge size={18} />
                      DIVIDIR ESFUERZO
                    </button>
                  </div>
                </div>
                <div className="bg-blue-50 p-6 rounded-2xl border border-blue-100">
                  <h4 className="text-[10px] font-black text-blue-600 uppercase tracking-widest mb-2">Algoritmo de Balanceo</h4>
                  <p className="text-xs text-blue-800 font-medium leading-relaxed">
                    El sistema utiliza un algoritmo de agrupación espacial por Nivel y Zona, distribuyendo los grupos en CWAs para minimizar la varianza de HH entre frentes de trabajo.
                  </p>
                </div>
              </div>

              <div className="md:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                  <h4 className="text-xs font-black text-slate-500 uppercase tracking-widest">Estructura de Desglose (WBS)</h4>
                  <span className="text-[10px] font-bold bg-slate-200 text-slate-600 px-2 py-1 rounded-full">{cwas.length} Áreas</span>
                </div>
                <div className="p-6 grid sm:grid-cols-2 gap-4 max-h-[400px] overflow-y-auto">
                  {cwas.map((cwa, idx) => (
                    <div key={cwa.id} className="p-5 bg-white border border-slate-100 rounded-2xl shadow-sm hover:border-blue-300 transition-all group">
                      <div className="flex justify-between items-start mb-4">
                        <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center font-black text-slate-400 group-hover:bg-blue-600 group-hover:text-white transition-all">
                          0{idx + 1}
                        </div>
                        <div className="text-right">
                          <div className="text-lg font-black text-slate-800">{cwa.totalEffort.toLocaleString()}</div>
                          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Horas Hombre</div>
                        </div>
                      </div>
                      <h5 className="font-black text-slate-700 mb-1 uppercase text-sm">{cwa.name}</h5>
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className="bg-blue-500 h-full transition-all duration-1000" 
                          style={{ width: `${(cwa.totalEffort / totalProjectEffort) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Packaging Generation */}
        {activeStep === 3 && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-500">
            <div className="grid lg:grid-cols-12 gap-6">
              {/* Left: Configuration */}
              <div className="lg:col-span-3 space-y-6">
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Análisis de Restricciones</h4>
                  <div className="flex items-center gap-4 mb-6">
                    <div className="relative w-20 h-20">
                      <svg className="w-full h-full" viewBox="0 0 36 36">
                        <path className="text-slate-100" strokeDasharray="100, 100" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeWidth="3" />
                        <path className="text-blue-500" strokeDasharray={`${constraintSummary.percentReady}, 100`} d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center text-lg font-black text-slate-800">
                        {constraintSummary.percentReady}%
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-black text-slate-800">Ready to Work</div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">{constraintSummary.ready} de {constraintSummary.total} IWPs liberados</div>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-3 bg-rose-50 rounded-xl border border-rose-100">
                      <div className="flex items-center gap-2">
                        <AlertCircle size={14} className="text-rose-500" />
                        <span className="text-[10px] font-bold text-rose-700 uppercase">Bloqueados</span>
                      </div>
                      <span className="text-sm font-black text-rose-700">{constraintSummary.blocked}</span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                      <div className="flex items-center gap-2">
                        <Activity size={14} className="text-emerald-500" />
                        <span className="text-[10px] font-bold text-emerald-700 uppercase">Liberados</span>
                      </div>
                      <span className="text-sm font-black text-emerald-700">{constraintSummary.ready}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6">Parámetros AWP</h4>
                  <div className="space-y-6">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-2">MÁXIMO HH / IWP</label>
                      <input 
                        type="number" value={maxIwpHours}
                        onChange={(e) => setMaxIwpHours(parseInt(e.target.value))}
                        className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:ring-2 ring-blue-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-2">CUADRILLA GENÉRICA (PAX)</label>
                      <input 
                        type="number" value={disciplineCrews['Generic'] || 5}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          setDisciplineCrews(prev => ({ ...prev, Generic: val }));
                        }}
                        className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:ring-2 ring-blue-500 outline-none"
                      />
                    </div>
                    <button 
                      onClick={handleGeneratePackages}
                      className="w-full py-4 bg-slate-900 text-white rounded-xl font-black hover:bg-black transition-all shadow-lg flex items-center justify-center gap-2"
                    >
                      <Box size={18} />
                      GENERAR PAQUETES
                    </button>
                  </div>
                </div>
                
                {cwps.length > 0 && (
                  <div className="space-y-4">
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                      <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Distribución por Disciplina</h4>
                      <div className="h-[200px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={disciplineDistribution}
                              cx="50%"
                              cy="50%"
                              innerRadius={60}
                              outerRadius={80}
                              paddingAngle={5}
                              dataKey="value"
                            >
                              {disciplineDistribution.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip 
                              contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                              formatter={(value: number) => [`${value.toLocaleString()} HH`, 'Esfuerzo']}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="space-y-2 mt-4">
                        {disciplineDistribution.map((d, i) => (
                          <div key={d.name} className="flex items-center justify-between text-[10px] font-bold">
                            <div className="flex items-center gap-2">
                              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                              <span className="text-slate-600 truncate max-w-[120px]">{d.name}</span>
                            </div>
                            <span className="text-slate-900">{Math.round((d.value / totalProjectEffort) * 100)}%</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="bg-emerald-600 p-6 rounded-2xl text-white shadow-xl">
                      <div className="flex justify-between items-center mb-4">
                        <h4 className="text-[10px] font-black text-emerald-200 uppercase tracking-widest">Status de Ingeniería</h4>
                        <Activity size={16} className="text-emerald-200" />
                      </div>
                      <div className="space-y-3">
                        <div className="flex justify-between text-sm font-bold">
                          <span>CWP Released</span>
                          <span>{cwps.filter(c => c.ewpStatus === 'Released').length} / {cwps.length}</span>
                        </div>
                        <div className="w-full bg-emerald-800 h-2 rounded-full overflow-hidden">
                          <div 
                            className="bg-white h-full" 
                            style={{ width: `${(cwps.filter(c => c.ewpStatus === 'Released').length / cwps.length) * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                      <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Workface Planning</h4>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="p-3 bg-blue-50 rounded-xl border border-blue-100">
                          <div className="text-[10px] font-black text-blue-400 uppercase mb-1">Ready (RFC)</div>
                          <div className="text-xl font-black text-blue-700">{readyIwps.length}</div>
                        </div>
                        <div className="p-3 bg-rose-50 rounded-xl border border-rose-100">
                          <div className="text-[10px] font-black text-rose-400 uppercase mb-1">Blocked</div>
                          <div className="text-xl font-black text-rose-700">{blockedIwps.length}</div>
                        </div>
                      </div>
                      <p className="text-[9px] text-slate-400 mt-3 font-medium italic">
                        * RFC: Ready for Construction (Sin restricciones abiertas)
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Package List & Constraints */}
              <div className="lg:col-span-9 space-y-6">
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                  <div className="p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                    <h4 className="text-xs font-black text-slate-500 uppercase tracking-widest">Gestión de Restricciones (Constraint Management)</h4>
                    <div className="flex gap-2">
                      <span className="text-[10px] font-bold bg-blue-100 text-blue-700 px-3 py-1 rounded-full">{cwps.length} CWPs</span>
                      <span className="text-[10px] font-bold bg-emerald-100 text-emerald-700 px-3 py-1 rounded-full">{iwps.length} IWPs</span>
                    </div>
                  </div>
                  <div className="p-0 overflow-x-auto max-h-[600px]">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-white shadow-sm z-10">
                        <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                          <th className="px-6 py-4">ID / Paquete</th>
                          <th className="px-6 py-4">Ingeniería (EWP)</th>
                          <th className="px-6 py-4">Suministros (PWP)</th>
                          <th className="px-6 py-4">Restricciones de Campo (IWP)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {cwps.map((cwp, cwpIdx) => (
                          <React.Fragment key={`${cwp.id}-${cwpIdx}`}>
                            <tr className="bg-slate-50/50">
                              <td className="px-6 py-4">
                                <div className="font-black text-slate-800 text-sm">{cwp.id}</div>
                                <div className="text-[10px] font-bold text-slate-400 uppercase">{cwp.name}</div>
                              </td>
                              <td className="px-6 py-4">
                                <span className={`px-2 py-1 rounded-md text-[10px] font-black uppercase ${
                                  cwp.ewpStatus === 'Released' ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                                }`}>
                                  {cwp.ewpStatus}
                                </span>
                              </td>
                              <td className="px-6 py-4">
                                <span className={`px-2 py-1 rounded-md text-[10px] font-black uppercase ${
                                  cwp.pwpStatus === 'Released' ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                                }`}>
                                  {cwp.pwpStatus}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-xs text-slate-400 italic">
                                {iwps.filter(i => i.cwpId === cwp.id).length} paquetes de instalación
                              </td>
                            </tr>
                            {iwps.filter(i => i.cwpId === cwp.id).map((iwp, iwpIdx) => (
                              <tr 
                                key={`${iwp.id}-${iwpIdx}`} 
                                className={`hover:bg-blue-50/30 transition-colors cursor-pointer ${selectedIwpId === iwp.id ? 'bg-blue-50/50' : ''}`}
                                onClick={() => setSelectedIwpId(iwp.id)}
                              >
                                <td className="px-10 py-3 border-l-4 border-blue-400">
                                  <div className="flex items-center justify-between">
                                    <div>
                                      <div className="font-bold text-slate-700 text-xs">{iwp.name}</div>
                                      <div className="text-[10px] text-slate-400">{iwp.totalEffort} HH | {iwp.durationDays} Días</div>
                                    </div>
                                    <div className="text-[10px] font-black text-blue-600 bg-blue-100 px-2 py-1 rounded-full uppercase tracking-widest">
                                      {iwp.elements.length} Elementos
                                    </div>
                                  </div>
                                </td>
                                <td colSpan={3} className="px-6 py-3">
                                  <div className="flex items-center gap-4">
                                    {[
                                      { key: 'drawings', label: 'Planos' },
                                      { key: 'materials', label: 'Materiales' },
                                      { key: 'equipment', label: 'Equipos' },
                                      { key: 'safety', label: 'Seguridad' },
                                      { key: 'permits', label: 'Permisos' }
                                    ].map(cons => (
                                      <button
                                        key={cons.key}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleConstraint(iwp.id, cons.key as any);
                                        }}
                                        className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border transition-all text-[9px] font-black uppercase tracking-tighter ${
                                          iwp.constraints[cons.key as keyof IWP['constraints']]
                                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                            : "bg-slate-50 border-slate-200 text-slate-400 grayscale opacity-50"
                                        }`}
                                      >
                                        <div className={`w-2 h-2 rounded-full ${
                                          iwp.constraints[cons.key as keyof IWP['constraints']] ? "bg-emerald-500" : "bg-slate-300"
                                        }`} />
                                        {cons.label}
                                      </button>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {selectedIwpId && (
                  <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm animate-in slide-in-from-bottom-4 duration-500">
                    <div className="p-4 bg-blue-600 text-white flex justify-between items-center">
                      <div className="flex items-center gap-3">
                        <Box size={18} />
                        <div>
                          <h4 className="text-xs font-black uppercase tracking-widest">Desglose de Elementos: {iwps.find(i => i.id === selectedIwpId)?.name}</h4>
                          <p className="text-[10px] font-bold text-blue-100 uppercase">Detalle técnico de componentes BIM asignados</p>
                        </div>
                      </div>
                      <button 
                        onClick={() => setSelectedIwpId(null)}
                        className="p-1.5 hover:bg-blue-500 rounded-lg transition-colors"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <div className="p-0 max-h-[400px] overflow-y-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 bg-slate-50 shadow-sm z-10">
                          <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                            <th className="px-6 py-4">ID Elemento</th>
                            <th className="px-6 py-4">Categoría</th>
                            <th className="px-6 py-4">Nivel</th>
                            <th className="px-6 py-4 text-right">Cantidad</th>
                            <th className="px-6 py-4 text-right">Esfuerzo (HH)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {iwps.find(i => i.id === selectedIwpId)?.elements.map(el => (
                            <tr key={el.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-6 py-3 font-bold text-xs text-slate-700">{el.id}</td>
                              <td className="px-6 py-3">
                                <span className="text-[10px] font-black bg-slate-100 text-slate-600 px-2 py-1 rounded uppercase">{el.category}</span>
                              </td>
                              <td className="px-6 py-3 text-xs font-medium text-slate-500">{el.level}</td>
                              <td className="px-6 py-3 text-right font-bold text-xs text-slate-600">
                                {el.quantity} <span className="text-[9px] text-slate-400">{el.unit}</span>
                              </td>
                              <td className="px-6 py-3 text-right font-black text-xs text-blue-600">
                                {el.effort.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Step 4: 4D Path & Schedule */}
        {activeStep === 4 && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-500">
            <div className="grid lg:grid-cols-12 gap-6">
              {/* Left: PoC Strategy */}
              <div className="lg:col-span-4 space-y-6">
                <div className="bg-slate-900 p-6 rounded-2xl text-white shadow-xl">
                  <h4 className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-4">Configuración del Calendario</h4>
                  <div className="space-y-4 mb-8">
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 uppercase mb-2">Fecha de Inicio del Proyecto</label>
                      <input 
                        type="date" 
                        value={projectStartDate}
                        onChange={(e) => setProjectStartDate(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-white font-bold focus:ring-2 ring-blue-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 uppercase mb-2">Tipo de Calendario (Festivos)</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button 
                          onClick={() => setCalendarType('Colombia')}
                          className={`py-2 rounded-xl text-[10px] font-black uppercase transition-all ${calendarType === 'Colombia' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}
                        >
                          Colombia
                        </button>
                        <button 
                          onClick={() => setCalendarType('USA')}
                          className={`py-2 rounded-xl text-[10px] font-black uppercase transition-all ${calendarType === 'USA' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}
                        >
                          EE.UU.
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 uppercase mb-2">Horas Laborales por Día</label>
                      <input 
                        type="number" 
                        value={workingHoursPerDay}
                        onChange={(e) => setWorkingHoursPerDay(parseInt(e.target.value))}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-white font-bold focus:ring-2 ring-blue-500 outline-none"
                      />
                    </div>
                  </div>

                  <h4 className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-4">Path of Construction (PoC)</h4>
                  <p className="text-xs text-slate-400 mb-6 font-medium">Define la secuencia lógica de ejecución por disciplina para todas las áreas.</p>
                  
                  <div className="space-y-2 mb-8">
                    {disciplineOrder.map((disc, index) => (
                      <div key={disc} className="flex items-center justify-between p-3 bg-slate-800 border border-slate-700 rounded-xl group hover:border-blue-500 transition-all">
                        <div className="flex items-center gap-3">
                          <span className="w-6 h-6 bg-slate-700 rounded-lg flex items-center justify-center text-[10px] font-black text-blue-400">{index + 1}</span>
                          <span className="text-sm font-bold text-slate-200">{disc}</span>
                        </div>
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button 
                            disabled={index === 0}
                            onClick={() => {
                              const newOrder = [...disciplineOrder];
                              [newOrder[index - 1], newOrder[index]] = [newOrder[index], newOrder[index - 1]];
                              setDisciplineOrder(newOrder);
                            }}
                            className="p-1.5 bg-slate-700 rounded-lg hover:bg-blue-600 disabled:opacity-30 transition-colors"
                          >
                            ↑
                          </button>
                          <button 
                            disabled={index === disciplineOrder.length - 1}
                            onClick={() => {
                              const newOrder = [...disciplineOrder];
                              [newOrder[index + 1], newOrder[index]] = [newOrder[index], newOrder[index + 1]];
                              setDisciplineOrder(newOrder);
                            }}
                            className="p-1.5 bg-slate-700 rounded-lg hover:bg-blue-600 disabled:opacity-30 transition-colors"
                          >
                            ↓
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button 
                    onClick={handleGenerateSchedule}
                    className="w-full py-4 bg-blue-600 text-white rounded-xl font-black hover:bg-blue-500 transition-all shadow-lg shadow-blue-900/50 flex items-center justify-center gap-2"
                  >
                    <Calendar size={18} />
                    GENERAR CRONOGRAMA 4D
                  </button>
                </div>

                {schedule.length > 0 && (
                  <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Control de Simulación 4D</h4>
                    <div className="space-y-6">
                      <div className="flex items-center justify-between">
                        <div className="text-2xl font-black text-slate-800">Día {simulationDay}</div>
                        <button 
                          onClick={() => setIsSimulating(!isSimulating)}
                          className={`w-12 h-12 rounded-full flex items-center justify-center transition-all shadow-lg ${
                            isSimulating ? "bg-rose-100 text-rose-600" : "bg-blue-600 text-white"
                          }`}
                        >
                          {isSimulating ? <div className="w-4 h-4 bg-rose-600 rounded-sm" /> : <Play size={20} className="ml-1" />}
                        </button>
                      </div>
                      <input 
                        type="range" 
                        min="0" 
                        max={Math.max(...schedule.map(a => a.end), 0)} 
                        value={simulationDay}
                        onChange={(e) => setSimulationDay(parseInt(e.target.value))}
                        className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-blue-600"
                      />
                      <div className="grid grid-cols-2 gap-4">
                        <div className="p-3 bg-blue-50 rounded-xl border border-blue-100">
                          <div className="text-[10px] font-black text-blue-400 uppercase mb-1">Activos</div>
                          <div className="text-xl font-black text-blue-700">{activeActivities.length}</div>
                        </div>
                        <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                          <div className="text-[10px] font-black text-emerald-400 uppercase mb-1">Completados</div>
                          <div className="text-xl font-black text-emerald-700">{completedActivities.length}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Replacement for Cost Analysis: Quantity Table with Scroll */}
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                  <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                    <FileSpreadsheet size={16} className="text-blue-500" />
                    <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Resumen de Cantidades del Proyecto</h4>
                  </div>
                  <div className="max-h-[300px] overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-white shadow-sm z-10">
                        <tr className="text-[9px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                          <th className="px-4 py-3">Categoría / Nivel</th>
                          <th className="px-4 py-3">Descripción</th>
                          <th className="px-4 py-3 text-right">Cantidad</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {Object.entries(groupedBimData).map(([category, catData]: [string, any]) => (
                          <React.Fragment key={category}>
                            <tr className="bg-slate-100 cursor-pointer hover:bg-slate-200" onClick={() => toggleNode(`res:${category}`)}>
                              <td className="px-4 py-2 font-bold text-[10px] text-slate-800 flex items-center gap-2">
                                {expandedNodes.has(`res:${category}`) ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                {category}
                              </td>
                              <td className="px-4 py-2 text-[10px] text-slate-500">-</td>
                              <td className="px-4 py-2 text-right font-black text-[10px] text-blue-600">
                                {catData.elements.length} Elementos
                              </td>
                            </tr>
                            {expandedNodes.has(`res:${category}`) && Object.entries(catData.levels).map(([level, levelData]: [string, any]) => (
                              <React.Fragment key={`${category}:${level}`}>
                                <tr className="bg-slate-50 hover:bg-slate-100 cursor-pointer" onClick={() => toggleNode(`res:${category}:${level}`)}>
                                  <td className="px-8 py-2 font-bold text-[10px] text-slate-600 flex items-center gap-2">
                                    {expandedNodes.has(`res:${category}:${level}`) ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
                                    Nivel {level}
                                  </td>
                                  <td className="px-4 py-2 text-[10px] text-slate-500">-</td>
                                  <td className="px-4 py-2 text-right font-black text-[10px] text-blue-500">
                                    {levelData.elements.reduce((acc: number, el: any) => acc + (el.quantity || 0), 0).toFixed(2)}
                                  </td>
                                </tr>
                                {expandedNodes.has(`res:${category}:${level}`) && levelData.elements.map((el: BIMElement) => (
                                  <tr key={el.id} className="bg-white hover:bg-slate-50">
                                    <td className="px-12 py-2 text-[10px] text-slate-400"></td>
                                    <td className="px-4 py-2 text-[10px] text-slate-700">{el.name}</td>
                                    <td className="px-4 py-2 text-right font-bold text-[10px] text-slate-600">{el.quantity.toFixed(2)}</td>
                                  </tr>
                                ))}
                              </React.Fragment>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="p-3 bg-slate-50 border-t border-slate-100">
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] font-black text-slate-400 uppercase">Total Disciplinas</span>
                      <span className="text-xs font-black text-slate-700">{Object.keys(groupedBimData).length}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Gantt/Schedule View */}
              <div className="lg:col-span-8 space-y-6">
                {/* 4D Simulation Viewer */}
                <div className="bg-slate-900 rounded-3xl p-8 min-h-[400px] relative overflow-hidden shadow-2xl border border-slate-800">
                   <Schematic3DViewer data={bimData} simulationDay={simulationDay} schedule={schedule} iwps={iwps} />
                </div>

                {schedule.length > 0 ? (
                  <div className="space-y-6">
                    {/* Resource Histogram */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                      <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-indigo-100 rounded-lg">
                            <Users className="w-5 h-5 text-indigo-600" />
                          </div>
                          <div>
                            <h4 className="text-xs font-black text-slate-800 uppercase tracking-tight">Histograma de Recursos (HH/Día)</h4>
                            <p className="text-[10px] font-bold text-slate-400 uppercase">Carga de trabajo proyectada</p>
                          </div>
                        </div>
                        <div className="flex gap-4">
                          <div className="flex items-center gap-2">
                            <div className="w-3 h-3 bg-indigo-500 rounded-sm" />
                            <span className="text-[10px] font-bold text-slate-500 uppercase">Horas Hombre</span>
                          </div>
                        </div>
                      </div>
                      <div className="h-[250px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={resourceHistogramData}>
                            <defs>
                              <linearGradient id="colorHH" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3}/>
                                <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                            <XAxis 
                              dataKey="day" 
                              axisLine={false} 
                              tickLine={false} 
                              tick={{ fontSize: 10, fontWeight: 700, fill: '#94a3b8' }}
                              interval={Math.floor(resourceHistogramData.length / 10)}
                            />
                            <YAxis 
                              axisLine={false} 
                              tickLine={false} 
                              tick={{ fontSize: 10, fontWeight: 700, fill: '#94a3b8' }}
                            />
                            <Tooltip 
                              contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                              cursor={{ stroke: '#6366f1', strokeWidth: 2 }}
                            />
                            <Area 
                              type="monotone" 
                              dataKey="hh" 
                              stroke="#6366f1" 
                              strokeWidth={3}
                              fillOpacity={1} 
                              fill="url(#colorHH)" 
                              name="HH Diarias"
                            />
                            {/* Marker for current simulation day */}
                            <Area 
                              type="monotone" 
                              dataKey="hh" 
                              stroke="transparent" 
                              fill="transparent"
                              activeDot={{ r: 6, stroke: '#fff', strokeWidth: 2, fill: '#ef4444' }}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                    <div className="p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                      <h4 className="text-xs font-black text-slate-500 uppercase tracking-widest">Cronograma de Ejecución (IWPs)</h4>
                      <span className="text-[10px] font-bold text-slate-400">Total: {Math.max(...schedule.map(a => a.end))} días</span>
                    </div>
                    <div className="p-0 overflow-x-auto max-h-[700px]">
                      <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 bg-white shadow-sm z-10">
                          <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                            <th className="px-6 py-4">Actividad</th>
                            <th className="px-6 py-4">Periodo</th>
                            <th className="px-6 py-4">Visualización de Tiempo</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {schedule.map(act => {
                            const iwp = iwps.find(i => i.id === act.id);
                            const isActive = simulationDay >= act.start && simulationDay < act.end;
                            const isDone = simulationDay >= act.end;
                            const isBlocked = iwp ? Object.values(iwp.constraints).some(v => !v) && !isDone : false;
                            const totalDays = Math.max(...schedule.map(a => a.end), 1);
                            
                            return (
                              <tr key={act.id} className={`transition-colors ${
                                isActive ? "bg-blue-50/50" : isDone ? "bg-slate-50/30" : isBlocked ? "bg-rose-50/20" : ""
                              }`}>
                                <td className="px-6 py-3">
                                  <div className="flex items-center gap-2">
                                    <div className={`font-bold text-xs ${isActive ? "text-blue-600" : isDone ? "text-slate-400" : isBlocked ? "text-rose-600" : "text-slate-700"}`}>
                                      {act.name}
                                    </div>
                                    {isBlocked && (
                                      <span className="text-[8px] font-black bg-rose-100 text-rose-600 px-1.5 py-0.5 rounded uppercase">Blocked</span>
                                    )}
                                  </div>
                                  <div className="text-[9px] font-black text-slate-400 uppercase">{act.id}</div>
                                </td>
                                <td className="px-6 py-3 whitespace-nowrap">
                                  <div className="text-[10px] font-black text-slate-500">D{act.start} - D{act.end}</div>
                                  <div className="text-[8px] font-bold text-blue-400">{addWorkingDays(projectStartDate, act.start)}</div>
                                </td>
                                <td className="px-6 py-3 min-w-[300px]">
                                  <div className="relative w-full h-4 bg-slate-100 rounded-full overflow-hidden">
                                    <div 
                                      className={`absolute h-full transition-all duration-500 ${
                                        isDone ? "bg-emerald-500" : isActive ? "bg-blue-500 animate-pulse" : isBlocked ? "bg-rose-400" : "bg-slate-300"
                                      }`}
                                      style={{ 
                                        left: `${(act.start / totalDays) * 100}%`,
                                        width: `${(act.duration / totalDays) * 100}%`
                                      }}
                                    />
                                    {/* Simulation Marker */}
                                    <div 
                                      className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-10"
                                      style={{ left: `${(simulationDay / totalDays) * 100}%` }}
                                    />
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                  <div className="h-full flex flex-col items-center justify-center p-12 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 text-center">
                    <Calendar className="w-16 h-16 text-slate-300 mb-4" />
                    <h3 className="text-lg font-black text-slate-400 uppercase tracking-widest">Sin Cronograma Generado</h3>
                    <p className="text-sm text-slate-400 max-w-xs mx-auto mt-2">Define tu estrategia de ejecución y haz clic en "Generar Cronograma 4D" para visualizar la ruta de construcción.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

          </div>
        </main>
      </div>
    </div>
  );
}
