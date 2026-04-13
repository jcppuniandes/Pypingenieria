import React, { useState, useMemo } from 'react';
import { Upload, FileSpreadsheet, Calculator, AlertTriangle, BarChart3, Info, Plus, Trash2, Download, CheckCircle2, Clock, Settings, ArrowRight, Target, X, Printer, FileSignature, BookOpen } from 'lucide-react';
import * as XLSX from 'xlsx';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

interface APU {
  id: string;
  codigo: string;
  descripcion: string;
  unidad: string;
  cantidadPlan: number;
  rendimientoPlan: number; // Horas Hombre por Unidad
  costoHH: number;
  cantidadReal: number;
  horasReales: number;
}

interface ImpactFactor {
  id: string;
  causa: string;
  hhPerdidas: number;
  vecesPorJornada: number;
  descripcion: string;
}

interface EstimatorData {
  actividad: string;
  unidad: string;
  cantidad: number;
  normaBase: number;
  tarifaCargada: number;
}

interface AdjustmentFactor {
  id: string;
  categoria: string;
  nombre: string;
  impactoPorcentaje: number;
}

export function ProductivityLoss() {
  const [activeView, setActiveView] = useState<'retrospective' | 'prospective'>('retrospective');

  // ==========================================
  // ESTADO: MAPEO INTELIGENTE DE EXCEL
  // ==========================================
  const [showMappingModal, setShowMappingModal] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [rawExcelData, setRawExcelData] = useState<any[]>([]);
  const [excelHeaders, setExcelHeaders] = useState<string[]>([]);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({
    codigo: '', descripcion: '', unidad: '', cantidadPlan: '', rendimientoPlan: '', costoHH: '', cantidadReal: '', horasReales: ''
  });

  // ==========================================
  // ESTADO: ANÁLISIS RETROSPECTIVO (25R-03)
  // ==========================================
  const [apus, setApus] = useState<APU[]>([
    { id: '1', codigo: '101', descripcion: 'Excavación de zanjas', unidad: 'm3', cantidadPlan: 500, rendimientoPlan: 0.5, costoHH: 20, cantidadReal: 500, horasReales: 350 },
    { id: '2', codigo: '102', descripcion: 'Enfierradura fundaciones', unidad: 'kg', cantidadPlan: 2000, rendimientoPlan: 0.08, costoHH: 22, cantidadReal: 2000, horasReales: 220 },
    { id: '3', codigo: '103', descripcion: 'Moldaje de losas', unidad: 'm2', cantidadPlan: 300, rendimientoPlan: 1.2, costoHH: 25, cantidadReal: 300, horasReales: 510 },
    { id: '4', codigo: '104', descripcion: 'Hormigonado', unidad: 'm3', cantidadPlan: 150, rendimientoPlan: 0.9, costoHH: 20, cantidadReal: 150, horasReales: 200 },
  ]);

  const [shiftConfig, setShiftConfig] = useState({
    diasPorTurno: 14,
    horasDiarias: 12
  });
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'loading' | 'error'>('idle');

  const [impacts, setImpacts] = useState<ImpactFactor[]>([
    { id: '1', causa: 'Día Subida', hhPerdidas: 1.0, vecesPorJornada: 1, descripcion: 'Pérdida por inicio de turno' },
    { id: '2', causa: 'Día Bajada', hhPerdidas: 1.0, vecesPorJornada: 1, descripcion: 'Pérdida por fin de turno' },
    { id: '3', causa: 'Viaje interno a faena', hhPerdidas: 0.5, vecesPorJornada: 14, descripcion: 'Traslado de personal (Ida y vuelta)' },
    { id: '4', causa: 'Viaje interno a casino', hhPerdidas: 0.5, vecesPorJornada: 14, descripcion: 'Viaje a la hora de colación' },
    { id: '5', causa: 'Segregaciones o interferencias', hhPerdidas: 0.8, vecesPorJornada: 14, descripcion: 'Segregaciones peatonales, acceso, etc' },
    { id: '6', causa: 'Reunión Seguridad', hhPerdidas: 1.0, vecesPorJornada: 2, descripcion: 'Charlas semanales' },
    { id: '7', causa: 'HSEC diaria', hhPerdidas: 0.5, vecesPorJornada: 14, descripcion: 'Permisos, charlas de 5 min' },
  ]);

  // Cálculos derivados (Basado en Muestreo del Trabajo - PDF)
  const horasJornada = useMemo(() => shiftConfig.diasPorTurno * shiftConfig.horasDiarias, [shiftConfig]);
  
  const totalHorasPerdidas = useMemo(() => {
    return impacts.reduce((acc, curr) => acc + (curr.hhPerdidas * curr.vecesPorJornada), 0);
  }, [impacts]);

  const horasDisponibles = useMemo(() => Math.max(0, horasJornada - totalHorasPerdidas), [horasJornada, totalHorasPerdidas]);

  const factorProductividadTeorico = useMemo(() => {
    if (horasDisponibles <= 0) return 0;
    return horasJornada / horasDisponibles;
  }, [horasJornada, horasDisponibles]);

  // ==========================================
  // ESTADO: ESTIMADOR PROSPECTIVO (73R-13)
  // ==========================================
  const [estimatorData, setEstimatorData] = useState<EstimatorData>({
    actividad: 'Instalación de Tuberías Acero Carbono',
    unidad: 'ml',
    cantidad: 1500,
    normaBase: 2.5, // HH/ml
    tarifaCargada: 25, // $/HH
  });

  const [adjFactors, setAdjFactors] = useState<AdjustmentFactor[]>([
    { id: '1', categoria: 'Condiciones de Sitio', nombre: 'Congestión e interferencias (Brownfield)', impactoPorcentaje: 15 },
    { id: '2', categoria: 'Clima y Ambiente', nombre: 'Lluvia y barro extremo', impactoPorcentaje: 10 },
    { id: '3', categoria: 'Organización', nombre: 'Curva de aprendizaje (alta rotación)', impactoPorcentaje: 5 },
    { id: '4', categoria: 'Costo y Riesgo', nombre: 'Overtime sostenido (6x10h)', impactoPorcentaje: 12 },
  ]);

  // ==========================================
  // FUNCIONES: RETROSPECTIVO Y EXCEL
  // ==========================================
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const bstr = evt.target?.result;
      const wb = XLSX.read(bstr, { type: 'binary' });
      const wsname = wb.SheetNames[0];
      const ws = wb.Sheets[wsname];
      const data = XLSX.utils.sheet_to_json(ws) as any[];

      if (data.length > 0) {
        // Extraer todos los encabezados únicos
        const headers = Array.from(new Set(data.flatMap(Object.keys)));
        
        // Función para adivinar la columna basada en palabras clave
        const guess = (keywords: string[]) => {
          return headers.find(h => keywords.some(k => h.toLowerCase().includes(k))) || '';
        };
        
        setColumnMap({
          codigo: guess(['cod', 'ítem', 'item', 'id']),
          descripcion: guess(['desc', 'actividad', 'nombre', 'partida', 'detalle']),
          unidad: guess(['und', 'uni', 'u.m']),
          cantidadPlan: guess(['cant', 'metrado', 'volumen', 'plan', 'presupuesto']),
          rendimientoPlan: guess(['rend', 'hh/u', 'norma', 'hh/m']),
          costoHH: guess(['costo', 'tarifa', 'precio', 'hh', 'valor']),
          cantidadReal: guess(['real', 'ejecutado', 'avance']),
          horasReales: guess(['horas reales', 'hh reales', 'gastadas', 'consumidas'])
        });

        setExcelHeaders(headers);
        setRawExcelData(data);
        setShowMappingModal(true);
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = ''; // Reset input
  };

  const confirmImport = () => {
    const newApus: APU[] = rawExcelData.map((row, index) => ({
      id: Date.now().toString() + index,
      codigo: columnMap.codigo ? String(row[columnMap.codigo] || `APU-${index + 1}`) : `APU-${index + 1}`,
      descripcion: columnMap.descripcion ? String(row[columnMap.descripcion] || 'Sin descripción') : 'Sin descripción',
      unidad: columnMap.unidad ? String(row[columnMap.unidad] || 'un') : 'un',
      cantidadPlan: columnMap.cantidadPlan ? Number(row[columnMap.cantidadPlan]) || 0 : 0,
      rendimientoPlan: columnMap.rendimientoPlan ? Number(row[columnMap.rendimientoPlan]) || 0 : 0,
      costoHH: columnMap.costoHH ? Number(row[columnMap.costoHH]) || 20 : 20,
      cantidadReal: columnMap.cantidadReal ? Number(row[columnMap.cantidadReal]) || 0 : 0,
      horasReales: columnMap.horasReales ? Number(row[columnMap.horasReales]) || 0 : 0,
    }));

    setApus(newApus);
    setShowMappingModal(false);
    setRawExcelData([]);
  };

  const downloadTemplate = () => {
    const ws = XLSX.utils.json_to_sheet([
      { Codigo: '101', Descripcion: 'Excavación', Unidad: 'm3', 'Cantidad Plan': 100, 'Rendimiento (HH/Unidad)': 0.5, 'Costo HH': 20, 'Cantidad Real': 100, 'Horas Reales': 65 },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'APUs');
    XLSX.writeFile(wb, 'Plantilla_APUs.xlsx');
  };

  const downloadPDF = async (elementId: string, filename: string) => {
    setPdfStatus('loading');
    try {
      const element = document.getElementById(elementId);
      if (!element) {
        setPdfStatus('error');
        return;
      }

      // Clonar el elemento para no afectar la UI original
      const clone = element.cloneNode(true) as HTMLElement;
      
      // Eliminar botones del clon
      const buttons = clone.querySelectorAll('button');
      buttons.forEach(b => b.remove());
      
      // Ajustar estilos para que se renderice completo (sin scroll)
      clone.style.maxHeight = 'none';
      clone.style.height = 'auto';
      clone.style.overflow = 'visible';
      
      // Buscar contenedores con scroll interno y expandirlos
      const scrollableElements = clone.querySelectorAll('.overflow-y-auto');
      scrollableElements.forEach((el) => {
        (el as HTMLElement).style.overflow = 'visible';
        (el as HTMLElement).style.maxHeight = 'none';
        (el as HTMLElement).style.height = 'auto';
      });

      // Contenedor temporal fuera de la pantalla
      const container = document.createElement('div');
      container.style.position = 'absolute';
      container.style.left = '-9999px';
      container.style.top = '0';
      container.style.width = '1000px'; // Ancho fijo para buena resolución
      container.style.backgroundColor = 'white';
      container.appendChild(clone);
      document.body.appendChild(container);

      const canvas = await html2canvas(clone, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        windowWidth: 1000
      });

      document.body.removeChild(container);

      const imgData = canvas.toDataURL('image/jpeg', 1.0);
      
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      const pageHeight = pdf.internal.pageSize.getHeight();
      
      let heightLeft = pdfHeight;
      let position = 0;

      pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - pdfHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
        heightLeft -= pageHeight;
      }

      pdf.save(filename);
      setPdfStatus('idle');
    } catch (error) {
      console.error("Error al generar PDF:", error);
      setPdfStatus('error');
    }
  };

  const addImpact = () => setImpacts([...impacts, { id: Date.now().toString(), causa: 'Nueva causa', hhPerdidas: 0, vecesPorJornada: shiftConfig.diasPorTurno, descripcion: '' }]);
  const removeImpact = (id: string) => setImpacts(impacts.filter(i => i.id !== id));
  const updateImpact = (id: string, field: keyof ImpactFactor, value: any) => setImpacts(impacts.map(i => i.id === id ? { ...i, [field]: value } : i));
  const updateApu = (id: string, field: keyof APU, value: any) => setApus(apus.map(a => a.id === id ? { ...a, [field]: Number(value) } : a));

  // Los cálculos de horasJornada, totalHorasPerdidas y factorProductividadTeorico 
  // ya se están haciendo con useMemo arriba, así que eliminamos las variables duplicadas aquí.

  const analysisResults = useMemo(() => {
    let totalHorasPlan = 0;
    let totalHorasGanadas = 0;
    let totalHorasGastadas = 0;
    let costoPerdidaTotal = 0;

    const chartData = apus.map(apu => {
      const horasPlan = apu.cantidadPlan * apu.rendimientoPlan;
      const horasGanadas = apu.cantidadReal * apu.rendimientoPlan;
      const horasGastadas = apu.horasReales;
      
      const pf = horasGanadas > 0 ? horasGastadas / horasGanadas : 0;
      const horasPerdidas = Math.max(0, horasGastadas - horasGanadas);
      const costoPerdida = horasPerdidas * apu.costoHH;

      totalHorasPlan += horasPlan;
      totalHorasGanadas += horasGanadas;
      totalHorasGastadas += horasGastadas;
      costoPerdidaTotal += costoPerdida;

      return {
        name: apu.codigo,
        descripcion: apu.descripcion,
        'Horas Ganadas (Earned)': horasGanadas,
        'Horas Gastadas (Actual)': horasGastadas,
        PF: Number(pf.toFixed(2)),
        costoPerdida
      };
    });

    const pfGlobal = totalHorasGanadas > 0 ? totalHorasGastadas / totalHorasGanadas : 0;
    const spi = totalHorasPlan > 0 ? totalHorasGanadas / totalHorasPlan : 0;

    return { totalHorasPlan, totalHorasGanadas, totalHorasGastadas, costoPerdidaTotal, pfGlobal, spi, chartData };
  }, [apus]);

  // ==========================================
  // FUNCIONES: PROSPECTIVO
  // ==========================================
  const addAdjFactor = () => setAdjFactors([...adjFactors, { id: Date.now().toString(), categoria: 'Condiciones de Sitio', nombre: 'Nuevo factor', impactoPorcentaje: 0 }]);
  const removeAdjFactor = (id: string) => setAdjFactors(adjFactors.filter(f => f.id !== id));
  const updateAdjFactor = (id: string, field: keyof AdjustmentFactor, value: any) => setAdjFactors(adjFactors.map(f => f.id === id ? { ...f, [field]: value } : f));
  const updateEstimator = (field: keyof EstimatorData, value: any) => setEstimatorData({ ...estimatorData, [field]: value });

  const totalImpactPercentage = adjFactors.reduce((acc, f) => acc + f.impactoPorcentaje, 0);
  const factorAjusteTotal = 1 + (totalImpactPercentage / 100);
  const normaAjustada = estimatorData.normaBase * factorAjusteTotal;
  
  const totalHhBase = estimatorData.cantidad * estimatorData.normaBase;
  const totalHhAjustadas = estimatorData.cantidad * normaAjustada;
  
  const costoDirectoBase = totalHhBase * estimatorData.tarifaCargada;
  const costoDirectoAjustado = totalHhAjustadas * estimatorData.tarifaCargada;
  const sobrecostoEstimado = costoDirectoAjustado - costoDirectoBase;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-zinc-900">Módulo de Productividad Laboral</h2>
          <p className="text-zinc-500 mt-1">Estimación y control basado en estándares AACE International</p>
        </div>
        
        <div className="flex bg-zinc-100 p-1 rounded-lg border border-zinc-200">
          <button
            onClick={() => setActiveView('retrospective')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${activeView === 'retrospective' ? 'bg-white text-emerald-700 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'}`}
          >
            Control Retrospectivo (25R-03)
          </button>
          <button
            onClick={() => setActiveView('prospective')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${activeView === 'prospective' ? 'bg-white text-blue-700 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'}`}
          >
            Estimador de Normas (73R-13)
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* VISTA: ANÁLISIS RETROSPECTIVO */}
      {/* ========================================================================= */}
      {activeView === 'retrospective' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="flex flex-wrap justify-end gap-3 print:hidden">
            <button 
              onClick={() => setShowManual(true)} 
              className="flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors text-sm font-bold"
            >
              <BookOpen size={16} />
              Manual de Uso
            </button>
            <button 
              onClick={() => setShowReport(true)} 
              className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors text-sm font-bold shadow-md"
            >
              <FileSignature size={16} />
              Generar Informe Pericial
            </button>
            <button onClick={downloadTemplate} className="flex items-center gap-2 px-4 py-2 bg-white border border-zinc-200 text-zinc-700 rounded-lg hover:bg-zinc-50 transition-colors text-sm font-medium">
              <Download size={16} />
              Plantilla APU
            </button>
            <label className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm font-medium cursor-pointer shadow-md">
              <Upload size={16} />
              Cargar APUs del Cliente
              <input type="file" accept=".xlsx, .xls, .csv" className="hidden" onChange={handleFileUpload} />
            </label>
          </div>

          {/* Dashboard de Resultados */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-sm">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
                  <Clock size={20} />
                </div>
                <h3 className="text-sm font-medium text-zinc-500">Horas Ganadas (Earned)</h3>
              </div>
              <p className="text-2xl font-bold text-zinc-900">{analysisResults.totalHorasGanadas.toFixed(0)} HH</p>
              <p className="text-xs text-zinc-500 mt-1">Basado en avance físico real</p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-sm">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-amber-50 text-amber-600 rounded-lg">
                  <Clock size={20} />
                </div>
                <h3 className="text-sm font-medium text-zinc-500">Horas Gastadas (Actual)</h3>
              </div>
              <p className="text-2xl font-bold text-zinc-900">{analysisResults.totalHorasGastadas.toFixed(0)} HH</p>
              <p className="text-xs text-zinc-500 mt-1">Horas reales invertidas</p>
            </div>

            <div className={`p-5 rounded-xl border shadow-sm ${analysisResults.pfGlobal > 1 ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
              <div className="flex items-center gap-3 mb-2">
                <div className={`p-2 rounded-lg ${analysisResults.pfGlobal > 1 ? 'bg-red-100 text-red-600' : 'bg-emerald-100 text-emerald-600'}`}>
                  <BarChart3 size={20} />
                </div>
                <h3 className={`text-sm font-medium ${analysisResults.pfGlobal > 1 ? 'text-red-700' : 'text-emerald-700'}`}>Performance Factor (PF)</h3>
              </div>
              <p className={`text-2xl font-bold ${analysisResults.pfGlobal > 1 ? 'text-red-700' : 'text-emerald-700'}`}>{analysisResults.pfGlobal.toFixed(2)}</p>
              <p className={`text-xs mt-1 ${analysisResults.pfGlobal > 1 ? 'text-red-600' : 'text-emerald-600'}`}>
                {analysisResults.pfGlobal > 1 ? 'Ineficiencia detectada (> 1.0)' : 'Productividad óptima (≤ 1.0)'}
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-sm">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-red-50 text-red-600 rounded-lg">
                  <AlertTriangle size={20} />
                </div>
                <h3 className="text-sm font-medium text-zinc-500">Costo por Pérdida</h3>
              </div>
              <p className="text-2xl font-bold text-red-600">${analysisResults.costoPerdidaTotal.toLocaleString()}</p>
              <p className="text-xs text-zinc-500 mt-1">Impacto económico estimado</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Gráfico de Earned Value */}
            <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-zinc-200 shadow-sm">
              <h3 className="text-base font-bold text-zinc-900 mb-4 flex items-center gap-2">
                <BarChart3 size={18} className="text-emerald-600" />
                Horas Ganadas vs Horas Gastadas por APU
              </h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analysisResults.chartData} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#71717a' }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#71717a' }} />
                    <Tooltip cursor={{ fill: '#f4f4f5' }} contentStyle={{ borderRadius: '8px', border: '1px solid #e4e4e7', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Horas Ganadas (Earned)" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={50} />
                    <Bar dataKey="Horas Gastadas (Actual)" fill="#f43f5e" radius={[4, 4, 0, 0]} maxBarSize={50} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Factores de Impacto (Muestreo del Trabajo) */}
            <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-zinc-900 flex items-center gap-2">
                  <AlertTriangle size={18} className="text-amber-500" />
                  Muestreo del Trabajo
                </h3>
                <button onClick={addImpact} className="text-emerald-600 hover:text-emerald-700">
                  <Plus size={18} />
                </button>
              </div>
              
              <div className="flex gap-4 mb-4 pb-4 border-b border-zinc-100">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Días x Turno</label>
                  <input type="number" value={shiftConfig.diasPorTurno} onChange={e => setShiftConfig({...shiftConfig, diasPorTurno: Number(e.target.value)})} className="w-20 p-1.5 border border-zinc-200 rounded text-sm" />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Hrs x Día</label>
                  <input type="number" value={shiftConfig.horasDiarias} onChange={e => setShiftConfig({...shiftConfig, horasDiarias: Number(e.target.value)})} className="w-20 p-1.5 border border-zinc-200 rounded text-sm" />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar">
                {impacts.map((impact) => (
                  <div key={impact.id} className="bg-zinc-50 p-3 rounded-lg border border-zinc-100 relative group">
                    <button onClick={() => removeImpact(impact.id)} className="absolute top-2 right-2 text-zinc-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Trash2 size={14} />
                    </button>
                    <input 
                      type="text" 
                      value={impact.causa} 
                      onChange={e => updateImpact(impact.id, 'causa', e.target.value)}
                      placeholder="Causa de pérdida"
                      className="w-full bg-transparent font-medium text-sm text-zinc-800 mb-2 focus:outline-none border-b border-transparent focus:border-emerald-500"
                    />
                    <div className="grid grid-cols-2 gap-3 mb-2">
                      <div>
                        <label className="text-[10px] text-zinc-500 uppercase">HH x Turno</label>
                        <input type="number" step="0.1" value={impact.hhPerdidas} onChange={e => updateImpact(impact.id, 'hhPerdidas', Number(e.target.value))} className="w-full p-1 border border-zinc-200 rounded text-sm bg-white" />
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-500 uppercase">Veces x Jornada</label>
                        <input type="number" value={impact.vecesPorJornada} onChange={e => updateImpact(impact.id, 'vecesPorJornada', Number(e.target.value))} className="w-full p-1 border border-zinc-200 rounded text-sm bg-white" />
                      </div>
                    </div>
                    <input 
                      type="text" 
                      value={impact.descripcion}
                      onChange={(e) => updateImpact(impact.id, 'descripcion', e.target.value)}
                      placeholder="Descripción corta"
                      className="w-full text-xs text-zinc-600 bg-transparent border-b border-zinc-200 focus:border-blue-500 focus:outline-none pb-1"
                    />
                  </div>
                ))}
              </div>

              <div className="mt-4 pt-4 border-t border-zinc-200 bg-amber-50 p-3 rounded-lg border border-amber-100">
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs mb-3">
                  <div className="text-amber-800">Horas Jornada:</div>
                  <div className="text-right font-medium text-amber-900">{horasJornada}</div>
                  <div className="text-amber-800">Total HH perdidas:</div>
                  <div className="text-right font-medium text-red-600">{totalHorasPerdidas.toFixed(1)}</div>
                  <div className="text-amber-800">Horas Disponibles:</div>
                  <div className="text-right font-medium text-emerald-600">{horasDisponibles.toFixed(1)}</div>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-amber-200">
                  <span className="text-sm text-amber-800 font-medium">Factor Teórico (PF):</span>
                  <span className="font-bold text-amber-900 text-lg">{factorProductividadTeorico.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Tabla de APUs */}
          <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-zinc-200 bg-zinc-50 flex justify-between items-center">
              <h3 className="text-base font-bold text-zinc-900 flex items-center gap-2">
                <FileSpreadsheet size={18} className="text-emerald-600" />
                Detalle de APUs y Rendimientos
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-zinc-50 text-zinc-500 text-xs uppercase tracking-wider">
                    <th className="p-3 font-medium border-b border-zinc-200">Código</th>
                    <th className="p-3 font-medium border-b border-zinc-200">Descripción</th>
                    <th className="p-3 font-medium border-b border-zinc-200">Unidad</th>
                    <th className="p-3 font-medium border-b border-zinc-200 bg-blue-50/50">Cant. Real</th>
                    <th className="p-3 font-medium border-b border-zinc-200 bg-blue-50/50">Rend. Plan (HH/Un)</th>
                    <th className="p-3 font-medium border-b border-zinc-200 bg-amber-50/50">HH Reales</th>
                    <th className="p-3 font-medium border-b border-zinc-200 text-right">Factor (PF)</th>
                    <th className="p-3 font-medium border-b border-zinc-200 text-right">Pérdida ($)</th>
                  </tr>
                </thead>
                <tbody className="text-sm divide-y divide-zinc-100">
                  {apus.map((apu) => {
                    const horasGanadas = apu.cantidadReal * apu.rendimientoPlan;
                    const pf = horasGanadas > 0 ? apu.horasReales / horasGanadas : 0;
                    const perdida = Math.max(0, apu.horasReales - horasGanadas) * apu.costoHH;

                    return (
                      <tr key={apu.id} className="hover:bg-zinc-50 transition-colors">
                        <td className="p-3 font-medium text-zinc-900">{apu.codigo}</td>
                        <td className="p-3 text-zinc-600">{apu.descripcion}</td>
                        <td className="p-3 text-zinc-500">{apu.unidad}</td>
                        <td className="p-3 bg-blue-50/30">
                          <input type="number" value={apu.cantidadReal} onChange={e => updateApu(apu.id, 'cantidadReal', e.target.value)} className="w-20 p-1 border border-zinc-200 rounded bg-white" />
                        </td>
                        <td className="p-3 bg-blue-50/30">
                          <input type="number" step="0.01" value={apu.rendimientoPlan} onChange={e => updateApu(apu.id, 'rendimientoPlan', e.target.value)} className="w-20 p-1 border border-zinc-200 rounded bg-white" />
                        </td>
                        <td className="p-3 bg-amber-50/30">
                          <input type="number" value={apu.horasReales} onChange={e => updateApu(apu.id, 'horasReales', e.target.value)} className="w-20 p-1 border border-zinc-200 rounded bg-white" />
                        </td>
                        <td className="p-3 text-right">
                          <span className={`inline-flex px-2 py-1 rounded-md font-bold text-xs ${pf > 1 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                            {pf.toFixed(2)}
                          </span>
                        </td>
                        <td className="p-3 text-right font-medium text-red-600">
                          ${perdida.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA: ESTIMADOR PROSPECTIVO (73R-13) */}
      {/* ========================================================================= */}
      {activeView === 'prospective' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Columna Izquierda: Datos Base y Factores */}
            <div className="lg:col-span-2 space-y-6">
              
              {/* Datos Base de la Actividad */}
              <div className="bg-white p-6 rounded-xl border border-zinc-200 shadow-sm">
                <h3 className="text-base font-bold text-zinc-900 mb-4 flex items-center gap-2">
                  <Target size={18} className="text-blue-600" />
                  Paso 1: Definir Norma Base (Condiciones Normales)
                </h3>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div className="md:col-span-2">
                    <label className="text-xs text-zinc-500 block mb-1 font-medium">Actividad / Paquete de Trabajo</label>
                    <input type="text" value={estimatorData.actividad} onChange={e => updateEstimator('actividad', e.target.value)} className="w-full p-2 border border-zinc-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-500 block mb-1 font-medium">Cantidad a Ejecutar</label>
                    <input type="number" value={estimatorData.cantidad} onChange={e => updateEstimator('cantidad', Number(e.target.value))} className="w-full p-2 border border-zinc-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-500 block mb-1 font-medium">Unidad de Medida</label>
                    <input type="text" value={estimatorData.unidad} onChange={e => updateEstimator('unidad', e.target.value)} className="w-full p-2 border border-zinc-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none" />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-blue-50/50 rounded-lg border border-blue-100">
                  <div>
                    <label className="text-xs text-blue-800 block mb-1 font-bold">Norma Base Teórica (HH/{estimatorData.unidad})</label>
                    <input type="number" step="0.01" value={estimatorData.normaBase} onChange={e => updateEstimator('normaBase', Number(e.target.value))} className="w-full p-2 border border-blue-200 rounded-lg text-sm font-bold text-blue-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-xs text-blue-800 block mb-1 font-bold">Tarifa Cargada ($/HH)</label>
                    <input type="number" step="0.1" value={estimatorData.tarifaCargada} onChange={e => updateEstimator('tarifaCargada', Number(e.target.value))} className="w-full p-2 border border-blue-200 rounded-lg text-sm font-bold text-blue-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none" />
                  </div>
                </div>
              </div>

              {/* Factores de Ajuste */}
              <div className="bg-white p-6 rounded-xl border border-zinc-200 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-bold text-zinc-900 flex items-center gap-2">
                    <Settings size={18} className="text-amber-500" />
                    Paso 2: Factores de Ajuste del Proyecto
                  </h3>
                  <button onClick={addAdjFactor} className="flex items-center gap-1 text-xs font-bold text-amber-600 hover:text-amber-700 bg-amber-50 px-3 py-1.5 rounded-lg transition-colors">
                    <Plus size={14} /> Agregar Factor
                  </button>
                </div>
                
                <div className="space-y-3">
                  {adjFactors.map((factor) => (
                    <div key={factor.id} className="flex items-center gap-3 p-3 bg-zinc-50 rounded-lg border border-zinc-200 group">
                      <div className="w-1/4">
                        <select 
                          value={factor.categoria} 
                          onChange={e => updateAdjFactor(factor.id, 'categoria', e.target.value)}
                          className="w-full p-1.5 text-xs border border-zinc-200 rounded bg-white text-zinc-600 outline-none focus:border-amber-500"
                        >
                          <option value="Método y Cuadrilla">Método y Cuadrilla</option>
                          <option value="Condiciones de Sitio">Condiciones de Sitio</option>
                          <option value="Clima y Ambiente">Clima y Ambiente</option>
                          <option value="Organización">Organización e Indirectos</option>
                          <option value="Costo y Riesgo">Costo y Riesgo</option>
                          <option value="Otro">Otro</option>
                        </select>
                      </div>
                      <div className="flex-1">
                        <input 
                          type="text" 
                          value={factor.nombre} 
                          onChange={e => updateAdjFactor(factor.id, 'nombre', e.target.value)}
                          placeholder="Descripción del impacto..."
                          className="w-full p-1.5 text-sm border border-zinc-200 rounded bg-white outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="w-24 flex items-center gap-2">
                        <input 
                          type="number" 
                          value={factor.impactoPorcentaje} 
                          onChange={e => updateAdjFactor(factor.id, 'impactoPorcentaje', Number(e.target.value))}
                          className="w-full p-1.5 text-sm font-bold text-amber-700 border border-amber-200 bg-amber-50 rounded text-right outline-none focus:border-amber-500"
                        />
                        <span className="text-sm font-bold text-zinc-400">%</span>
                      </div>
                      <button onClick={() => removeAdjFactor(factor.id)} className="text-zinc-400 hover:text-red-500 p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

            </div>

            {/* Columna Derecha: Resultados */}
            <div className="space-y-6">
              <div className="bg-slate-900 text-white p-6 rounded-xl shadow-lg relative overflow-hidden">
                <div className="absolute top-0 right-0 -mt-4 -mr-4 text-slate-800 opacity-50">
                  <Calculator size={120} />
                </div>
                <div className="relative z-10">
                  <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
                    <CheckCircle2 size={20} className="text-emerald-400" />
                    Resultados de Estimación
                  </h3>

                  <div className="space-y-6">
                    {/* Factor Total */}
                    <div>
                      <p className="text-slate-400 text-xs uppercase tracking-wider mb-1">Factor de Ajuste Total</p>
                      <div className="flex items-end gap-2">
                        <span className="text-4xl font-black text-amber-400">{factorAjusteTotal.toFixed(2)}</span>
                        <span className="text-sm text-slate-300 mb-1">({totalImpactPercentage > 0 ? '+' : ''}{totalImpactPercentage}%)</span>
                      </div>
                    </div>

                    {/* Norma Ajustada */}
                    <div className="p-4 bg-slate-800/50 rounded-lg border border-slate-700">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-sm text-slate-300">Norma Base:</span>
                        <span className="font-mono">{estimatorData.normaBase.toFixed(2)} HH/{estimatorData.unidad}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-emerald-400">Norma Ajustada:</span>
                        <span className="font-mono font-bold text-emerald-400">{normaAjustada.toFixed(2)} HH/{estimatorData.unidad}</span>
                      </div>
                    </div>

                    {/* Totales HH */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-slate-400">Total HH Base:</span>
                        <span>{totalHhBase.toLocaleString()} HH</span>
                      </div>
                      <div className="flex justify-between items-center text-base font-bold text-white">
                        <span>Total HH Ajustadas:</span>
                        <span>{totalHhAjustadas.toLocaleString()} HH</span>
                      </div>
                    </div>

                    <div className="h-px bg-slate-700 w-full"></div>

                    {/* Impacto Económico */}
                    <div>
                      <p className="text-slate-400 text-xs uppercase tracking-wider mb-2">Costo Directo Mano de Obra</p>
                      <div className="flex justify-between items-center text-sm mb-1">
                        <span className="text-slate-400">Costo Base:</span>
                        <span>${costoDirectoBase.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between items-center text-lg font-bold text-white mb-3">
                        <span>Costo Ajustado:</span>
                        <span>${costoDirectoAjustado.toLocaleString()}</span>
                      </div>
                      
                      <div className="p-3 bg-rose-500/20 border border-rose-500/30 rounded-lg flex justify-between items-center">
                        <span className="text-xs font-bold text-rose-300 uppercase">Sobrecosto por Ajustes:</span>
                        <span className="text-base font-black text-rose-400">+ ${sobrecostoEstimado.toLocaleString()}</span>
                      </div>
                    </div>

                  </div>
                </div>
              </div>

              <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                <h4 className="text-sm font-bold text-blue-900 mb-2 flex items-center gap-2">
                  <Info size={16} />
                  AACE 73R-13 Guidelines
                </h4>
                <p className="text-xs text-blue-800 leading-relaxed">
                  La norma base debe representar el rendimiento bajo <strong>condiciones normales</strong>. Los factores de ajuste no deben duplicar fenómenos (ej. castigar por clima y luego por invierno). El costo directo resulta de multiplicar las HH ajustadas por la tarifa cargada.
                </p>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE MAPEO INTELIGENTE */}
      {/* ========================================================================= */}
      {showMappingModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-zinc-900">Mapeo Inteligente de Columnas</h3>
              <button onClick={() => setShowMappingModal(false)} className="text-zinc-400 hover:text-zinc-600">
                <X size={20} />
              </button>
            </div>
            <p className="text-sm text-zinc-600 mb-4">
              Hemos detectado las columnas de tu archivo Excel. Por favor, confirma a qué dato corresponde cada una para importar los APUs correctamente.
            </p>
            
            <div className="flex-1 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
              {[
                { key: 'codigo', label: 'Código del APU', req: true },
                { key: 'descripcion', label: 'Descripción / Partida', req: true },
                { key: 'unidad', label: 'Unidad de Medida', req: true },
                { key: 'cantidadPlan', label: 'Cantidad Planificada (Metrado)', req: true },
                { key: 'rendimientoPlan', label: 'Rendimiento Base (HH/Unidad)', req: true },
                { key: 'costoHH', label: 'Costo por Hora Hombre ($/HH)', req: false },
                { key: 'cantidadReal', label: 'Cantidad Real Ejecutada', req: false },
                { key: 'horasReales', label: 'Horas Reales Gastadas', req: false },
              ].map(field => (
                <div key={field.key} className="flex items-center justify-between bg-zinc-50 p-3 rounded-lg border border-zinc-200">
                  <div className="w-1/2">
                    <span className="text-sm font-medium text-zinc-800">{field.label}</span>
                    {field.req && <span className="text-red-500 ml-1">*</span>}
                  </div>
                  <div className="w-1/2">
                    <select
                      value={columnMap[field.key as keyof typeof columnMap]}
                      onChange={(e) => setColumnMap({...columnMap, [field.key]: e.target.value})}
                      className="w-full p-2 border border-zinc-300 rounded-md text-sm bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                    >
                      <option value="">-- No mapear / Valor por defecto --</option>
                      {excelHeaders.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
            
            <div className="mt-6 pt-4 border-t border-zinc-200 flex justify-end gap-3">
              <button onClick={() => setShowMappingModal(false)} className="px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 rounded-lg transition-colors">
                Cancelar
              </button>
              <button onClick={confirmImport} className="px-4 py-2 text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 rounded-lg transition-colors flex items-center gap-2">
                <CheckCircle2 size={16} />
                Importar {rawExcelData.length} APUs
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE INFORME PERICIAL (PRINT VIEW) */}
      {/* ========================================================================= */}
      {showReport && (
        <div className="fixed inset-0 bg-zinc-900/90 z-50 overflow-y-auto print:bg-white print:p-0">
          <div className="min-h-screen flex flex-col items-center py-10 print:py-0">
            
            {/* Controles de Impresión (Ocultos al imprimir) */}
            <div className="bg-white p-4 rounded-xl shadow-lg mb-6 flex flex-col gap-3 print:hidden sticky top-4 z-10">
              {pdfStatus === 'error' && (
                <div className="bg-amber-50 text-amber-800 p-3 rounded-lg text-sm border border-amber-200 flex items-start gap-2">
                  <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
                  <p>
                    <strong>¿No se descarga el PDF?</strong> Por restricciones de seguridad del navegador incrustado, las descargas pueden estar bloqueadas. 
                    Por favor, <strong>abre la aplicación en una nueva pestaña</strong> (usando el ícono de la flecha en la esquina superior derecha de la pantalla) y vuelve a intentarlo.
                  </p>
                </div>
              )}
              <div className="flex gap-4 items-center justify-center">
                <button 
                  onClick={() => downloadPDF('informe-pericial', 'Informe_Pericial_Productividad.pdf')} 
                  disabled={pdfStatus === 'loading'}
                  className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-bold shadow-md disabled:opacity-70"
                >
                  <Download size={18} />
                  {pdfStatus === 'loading' ? 'Generando...' : 'Descargar PDF'}
                </button>
                <button 
                  onClick={() => window.print()} 
                  className="flex items-center gap-2 px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 font-bold shadow-md"
                >
                  <Printer size={18} />
                  Imprimir
                </button>
                <button 
                  onClick={() => setShowReport(false)} 
                  className="flex items-center gap-2 px-6 py-2 bg-zinc-100 text-zinc-700 rounded-lg hover:bg-zinc-200 font-bold"
                >
                  <X size={18} />
                  Cerrar
                </button>
              </div>
            </div>

            {/* Documento A4 */}
            <div id="informe-pericial" className="bg-white w-full max-w-[210mm] min-h-[297mm] p-[20mm] shadow-2xl print:shadow-none print:p-0 text-zinc-900 font-sans">
              
              {/* Header del Informe */}
              <div className="border-b-2 border-slate-900 pb-6 mb-8 flex justify-between items-end">
                <div>
                  <h1 className="text-3xl font-black text-slate-900 tracking-tight uppercase">Dictamen Técnico</h1>
                  <h2 className="text-xl font-medium text-slate-600 mt-1">Análisis de Pérdida de Productividad Laboral</h2>
                </div>
                <div className="text-right">
                  <div className="font-bold text-slate-900 text-lg">P&P Ingeniería y Proyectos SAS</div>
                  <div className="text-sm text-slate-500">Consultoría y Análisis Forense</div>
                  <div className="text-sm text-slate-500">Fecha: {new Date().toLocaleDateString()}</div>
                </div>
              </div>

              {/* Sección 1: Metodología */}
              <section className="mb-10">
                <h3 className="text-lg font-bold text-slate-900 border-l-4 border-blue-600 pl-3 mb-4 uppercase tracking-wider">1. Metodología Aplicada</h3>
                <p className="text-sm text-slate-700 leading-relaxed text-justify">
                  El presente análisis ha sido desarrollado utilizando la metodología de <strong>Valor Ganado (Earned Value)</strong>, 
                  siguiendo estrictamente los lineamientos de la Práctica Recomendada <strong>AACE International 25R-03</strong> 
                  (Estimating Lost Labor Productivity in Construction Claims). Se ha comparado el rendimiento base contractual (Norma Base) 
                  contra las horas reales consumidas en terreno para determinar el Factor de Rendimiento (Performance Factor - PF) y el impacto económico asociado a las disrupciones.
                </p>
              </section>

              {/* Sección 2: Resumen Ejecutivo */}
              <section className="mb-10">
                <h3 className="text-lg font-bold text-slate-900 border-l-4 border-blue-600 pl-3 mb-4 uppercase tracking-wider">2. Resumen Ejecutivo (Global)</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                    <div className="text-xs text-slate-500 uppercase tracking-wider mb-1">Horas Ganadas (Earned)</div>
                    <div className="text-2xl font-bold text-slate-900">{analysisResults.totalHorasGanadas.toFixed(0)} HH</div>
                    <div className="text-xs text-slate-500 mt-1">Basado en avance físico real</div>
                  </div>
                  <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                    <div className="text-xs text-slate-500 uppercase tracking-wider mb-1">Horas Gastadas (Actual)</div>
                    <div className="text-2xl font-bold text-slate-900">{analysisResults.totalHorasGastadas.toFixed(0)} HH</div>
                    <div className="text-xs text-slate-500 mt-1">Horas reales invertidas</div>
                  </div>
                  <div className={`p-4 rounded-lg border ${analysisResults.pfGlobal > 1 ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
                    <div className={`text-xs uppercase tracking-wider mb-1 ${analysisResults.pfGlobal > 1 ? 'text-red-700' : 'text-emerald-700'}`}>Performance Factor (PF)</div>
                    <div className={`text-2xl font-bold ${analysisResults.pfGlobal > 1 ? 'text-red-700' : 'text-emerald-700'}`}>{analysisResults.pfGlobal.toFixed(2)}</div>
                    <div className={`text-xs mt-1 ${analysisResults.pfGlobal > 1 ? 'text-red-600' : 'text-emerald-600'}`}>
                      {analysisResults.pfGlobal > 1 ? 'Ineficiencia detectada (> 1.0)' : 'Productividad óptima (≤ 1.0)'}
                    </div>
                  </div>
                  <div className="bg-slate-900 p-4 rounded-lg border border-slate-800 text-white">
                    <div className="text-xs text-slate-400 uppercase tracking-wider mb-1">Impacto Económico Total</div>
                    <div className="text-2xl font-bold text-rose-400">${analysisResults.costoPerdidaTotal.toLocaleString()}</div>
                    <div className="text-xs text-slate-400 mt-1">Pérdida por ineficiencia laboral</div>
                  </div>
                </div>
              </section>

              {/* Sección 3: Factores de Disrupción */}
              <section className="mb-10">
                <h3 className="text-lg font-bold text-slate-900 border-l-4 border-blue-600 pl-3 mb-4 uppercase tracking-wider">3. Análisis de Productividad (Muestreo del Trabajo)</h3>
                <p className="text-sm text-slate-700 mb-4">
                  Detalle de análisis de productividad en mano de obra por condiciones especiales. 
                  Jornada base de {shiftConfig.diasPorTurno} días x {shiftConfig.horasDiarias} horas ({horasJornada} horas totales).
                </p>
                
                <div className="flex gap-8 mb-4 bg-slate-50 p-4 border border-slate-200 rounded-lg">
                  <div>
                    <div className="text-xs text-slate-500 uppercase">Total HH Perdidas</div>
                    <div className="text-lg font-bold text-red-600">{totalHorasPerdidas.toFixed(1)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 uppercase">Horas Disponibles</div>
                    <div className="text-lg font-bold text-emerald-600">{horasDisponibles.toFixed(1)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 uppercase">Factor de Productividad</div>
                    <div className="text-lg font-bold text-slate-900">{factorProductividadTeorico.toFixed(2)}</div>
                  </div>
                </div>

                <table className="w-full text-xs border-collapse border border-slate-200">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-200 p-2 text-left">Causa de Pérdida de HH</th>
                      <th className="border border-slate-200 p-2 text-center">HH x Turno</th>
                      <th className="border border-slate-200 p-2 text-center">Veces x Jornada</th>
                      <th className="border border-slate-200 p-2 text-center">Horas x Jornada</th>
                      <th className="border border-slate-200 p-2 text-left">Descripción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {impacts.map(imp => (
                      <tr key={imp.id}>
                        <td className="border border-slate-200 p-2 font-medium">{imp.causa}</td>
                        <td className="border border-slate-200 p-2 text-center">{imp.hhPerdidas.toFixed(1)}</td>
                        <td className="border border-slate-200 p-2 text-center">{imp.vecesPorJornada}</td>
                        <td className="border border-slate-200 p-2 text-center font-bold">{(imp.hhPerdidas * imp.vecesPorJornada).toFixed(1)}</td>
                        <td className="border border-slate-200 p-2 text-slate-600">{imp.descripcion}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {/* Sección 4: Detalle de Partidas Críticas */}
              <section>
                <h3 className="text-lg font-bold text-slate-900 border-l-4 border-blue-600 pl-3 mb-4 uppercase tracking-wider">4. Partidas con Mayor Impacto (Top 10)</h3>
                <table className="w-full text-xs border-collapse border border-slate-200">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-200 p-2 text-left">Código</th>
                      <th className="border border-slate-200 p-2 text-left">Descripción</th>
                      <th className="border border-slate-200 p-2 text-right">H. Ganadas</th>
                      <th className="border border-slate-200 p-2 text-right">H. Gastadas</th>
                      <th className="border border-slate-200 p-2 text-right">PF</th>
                      <th className="border border-slate-200 p-2 text-right">Pérdida ($)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {apus
                      .map(apu => {
                        const hGanadas = apu.cantidadReal * apu.rendimientoPlan;
                        const pf = hGanadas > 0 ? apu.horasReales / hGanadas : 0;
                        const perdida = Math.max(0, apu.horasReales - hGanadas) * apu.costoHH;
                        return { ...apu, hGanadas, pf, perdida };
                      })
                      .sort((a, b) => b.perdida - a.perdida)
                      .slice(0, 10)
                      .map(apu => (
                        <tr key={apu.id}>
                          <td className="border border-slate-200 p-2 font-medium">{apu.codigo}</td>
                          <td className="border border-slate-200 p-2 truncate max-w-[200px]">{apu.descripcion}</td>
                          <td className="border border-slate-200 p-2 text-right">{apu.hGanadas.toFixed(1)}</td>
                          <td className="border border-slate-200 p-2 text-right">{apu.horasReales.toFixed(1)}</td>
                          <td className="border border-slate-200 p-2 text-right font-bold text-red-600">{apu.pf.toFixed(2)}</td>
                          <td className="border border-slate-200 p-2 text-right font-bold">${apu.perdida.toLocaleString()}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                <p className="text-[10px] text-slate-500 mt-2 italic">
                  * Solo se muestran las 10 partidas con mayor impacto económico. El cálculo global incluye la totalidad de las partidas procesadas.
                </p>
              </section>

              {/* Firmas */}
              <div className="mt-24 pt-8 border-t border-slate-300 flex justify-around">
                <div className="text-center">
                  <div className="w-48 border-b border-slate-900 mb-2 mx-auto"></div>
                  <div className="font-bold text-sm text-slate-900">Preparado por</div>
                  <div className="text-xs text-slate-500">P&P Ingeniería y Proyectos SAS</div>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE MANUAL DE USO */}
      {/* ========================================================================= */}
      {showManual && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:bg-white print:p-0">
          <div id="manual-uso" className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl max-h-[90vh] flex flex-col print:shadow-none print:max-h-none print:h-auto print:max-w-none print:p-8">
            <div className="flex justify-between items-center mb-4 border-b border-zinc-100 pb-4 print:hidden">
              <h3 className="text-xl font-bold text-zinc-900 flex items-center gap-2">
                <BookOpen className="text-blue-600" />
                Manual de Uso: Módulo de Productividad Laboral
              </h3>
              <div className="flex items-center gap-3">
                <button 
                  onClick={() => window.print()}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-emerald-100 text-emerald-800 hover:bg-emerald-200 rounded-lg transition-colors"
                >
                  <Printer size={16} />
                  Imprimir
                </button>
                <button 
                  onClick={() => downloadPDF('manual-uso', 'Manual_Productividad_Laboral.pdf')}
                  disabled={pdfStatus === 'loading'}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-zinc-100 text-zinc-700 hover:bg-zinc-200 rounded-lg transition-colors disabled:opacity-70"
                >
                  <Download size={16} />
                  {pdfStatus === 'loading' ? 'Generando...' : 'Descargar PDF'}
                </button>
                <button onClick={() => setShowManual(false)} className="text-zinc-400 hover:text-zinc-600">
                  <X size={24} />
                </button>
              </div>
            </div>
            
            {pdfStatus === 'error' && (
              <div className="bg-amber-50 text-amber-800 p-3 rounded-lg text-sm border border-amber-200 flex items-start gap-2 mb-4 print:hidden">
                <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
                <p>
                  <strong>¿No se descarga el PDF?</strong> Por restricciones del navegador incrustado, las descargas pueden bloquearse. 
                  Por favor, <strong>abre la aplicación en una nueva pestaña</strong> (ícono arriba a la derecha) o usa el botón de Imprimir.
                </p>
              </div>
            )}
            
            {/* Título solo visible en impresión */}
            <div className="hidden print:block mb-8 border-b-2 border-blue-600 pb-4">
              <h1 className="text-3xl font-black text-slate-900 mb-2">Manual de Usuario</h1>
              <h2 className="text-xl text-slate-600">Módulo de Productividad Laboral y Análisis Forense</h2>
            </div>

            <div className="flex-1 overflow-y-auto pr-4 space-y-8 custom-scrollbar text-sm text-zinc-700 print:overflow-visible print:text-base">
              
              <section>
                <h4 className="font-bold text-xl text-blue-800 mb-3 border-l-4 border-blue-600 pl-3 bg-blue-50 py-1">1. Introducción al Módulo</h4>
                <p className="mb-3 leading-relaxed">
                  Este módulo está diseñado para evaluar, cuantificar y justificar pérdidas de productividad laboral en proyectos de construcción e ingeniería. Utiliza metodologías reconocidas internacionalmente por la <strong>AACE International</strong> (Association for the Advancement of Cost Engineering).
                </p>
                <p className="leading-relaxed">
                  El módulo se divide en dos enfoques principales: el <strong>Control Retrospectivo</strong> (para analizar lo que ya ocurrió o está ocurriendo) y el <strong>Estimador de Normas</strong> (para proyectar impactos futuros o teóricos).
                </p>
              </section>

              <section>
                <h4 className="font-bold text-xl text-blue-800 mb-3 border-l-4 border-blue-600 pl-3 bg-blue-50 py-1">2. Control Retrospectivo (AACE 25R-03)</h4>
                <p className="mb-3 leading-relaxed">
                  <strong>Propósito:</strong> Calcular la pérdida de productividad (ineficiencia) real de la obra, comparando las horas que se <em>debieron</em> gastar según el avance físico (Horas Ganadas / Earned Value) contra las horas que <em>realmente</em> se gastaron (Horas Reales / Actual).
                </p>
                <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 mb-4">
                  <h5 className="font-bold text-slate-800 mb-2">Paso a paso para su uso:</h5>
                  <ol className="list-decimal pl-5 space-y-3">
                    <li>
                      <strong>Preparar el archivo Excel:</strong> El archivo debe contener el listado de APUs (Análisis de Precios Unitarios) de tu cliente. Debe incluir columnas para lo planificado (Norma Base, Cantidad Plan) y columnas para lo ejecutado (Cantidad Real, Horas Reales).
                    </li>
                    <li>
                      <strong>Cargar APUs:</strong> Haz clic en el botón verde "Cargar APUs del Cliente". Sube tu Excel. El sistema leerá los encabezados y te pedirá confirmar qué columna de tu Excel corresponde a qué dato requerido por el sistema (Mapeo de columnas).
                    </li>
                    <li>
                      <strong>Interpretación de Resultados:</strong> Una vez cargado, el sistema calcula automáticamente el <em>Performance Factor (PF)</em> por cada partida y el PF Global.
                      <ul className="list-disc pl-5 mt-2 text-slate-600">
                        <li><strong>PF = 1.0:</strong> Productividad exacta a lo planificado.</li>
                        <li><strong>PF &gt; 1.0:</strong> Pérdida de productividad (se gastaron más horas de las ganadas).</li>
                        <li><strong>PF &lt; 1.0:</strong> Ganancia de productividad.</li>
                      </ul>
                    </li>
                  </ol>
                </div>
              </section>

              <section>
                <h4 className="font-bold text-xl text-blue-800 mb-3 border-l-4 border-blue-600 pl-3 bg-blue-50 py-1">3. Muestreo del Trabajo (Condiciones Especiales)</h4>
                <p className="mb-3 leading-relaxed">
                  <strong>Propósito:</strong> Justificar <em>por qué</em> ocurrió la pérdida de productividad calculada en el paso anterior. Se basa en la técnica de Muestreo del Trabajo para calcular un Factor Teórico de Ineficiencia generado por disrupciones del entorno (viajes, charlas, interferencias).
                </p>
                <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 mb-4">
                  <h5 className="font-bold text-slate-800 mb-2">Paso a paso para su uso:</h5>
                  <ol className="list-decimal pl-5 space-y-3">
                    <li>
                      <strong>Configurar la Jornada Base:</strong> En el panel derecho, ingresa los Días por Turno (ej. 14) y las Horas por Día (ej. 12). Esto define el total de horas teóricas de la jornada.
                    </li>
                    <li>
                      <strong>Agregar Causas de Pérdida:</strong> Añade los eventos disruptivos identificados en campo.
                    </li>
                    <li>
                      <strong>Cuantificar:</strong> Por cada causa, ingresa las <strong>HH perdidas por turno</strong> y las <strong>veces que ocurre por jornada</strong>.
                    </li>
                    <li>
                      <strong>Factor Teórico:</strong> El sistema restará estas pérdidas de las horas totales de la jornada para obtener las "Horas Disponibles". Luego, dividirá las Horas Jornada entre las Horas Disponibles para obtener el <strong>Factor de Productividad Teórico</strong>. Este factor es tu sustento técnico para el reclamo (Claim).
                    </li>
                  </ol>
                </div>
              </section>

              <section>
                <h4 className="font-bold text-xl text-blue-800 mb-3 border-l-4 border-blue-600 pl-3 bg-blue-50 py-1">4. Estimador de Normas (AACE 73R-13)</h4>
                <p className="mb-3 leading-relaxed">
                  <strong>Propósito:</strong> Proyectar el rendimiento y costo de una actividad específica antes de su ejecución, o demostrar teóricamente cómo las condiciones del proyecto afectaron la Norma Base original.
                </p>
                <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 mb-4">
                  <h5 className="font-bold text-slate-800 mb-2">Paso a paso para su uso:</h5>
                  <ol className="list-decimal pl-5 space-y-3">
                    <li>Cambia a la pestaña "Estimador de Normas (73R-13)" en la parte superior del módulo.</li>
                    <li>Ingresa los datos base de la actividad a analizar (Cantidad total, Norma Base en HH/und, y Tarifa Cargada en $/HH).</li>
                    <li>Agrega "Factores de Ajuste" clasificados por categoría (Condiciones de Sitio, Clima, Organización, etc.) y asígnales un porcentaje de impacto (ej. Lluvia extrema +10%).</li>
                    <li>El sistema calculará instantáneamente la <strong>Norma Ajustada</strong> y el <strong>Sobrecosto Estimado</strong> generado por la suma de estos factores.</li>
                  </ol>
                </div>
              </section>

              <section>
                <h4 className="font-bold text-xl text-blue-800 mb-3 border-l-4 border-blue-600 pl-3 bg-blue-50 py-1">5. Generación de Informe Pericial</h4>
                <p className="mb-3 leading-relaxed">
                  <strong>Propósito:</strong> Exportar un documento formal y profesional, listo para ser presentado en negociaciones, arbitrajes o directamente al cliente (Mandante).
                </p>
                <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 mb-4">
                  <h5 className="font-bold text-slate-800 mb-2">Paso a paso para su uso:</h5>
                  <ol className="list-decimal pl-5 space-y-3">
                    <li>Una vez que hayas cargado tus APUs y configurado el Muestreo del Trabajo, haz clic en el botón negro <strong>"Generar Informe Pericial"</strong>.</li>
                    <li>Se abrirá una vista previa del documento formal. Este documento incluye la metodología utilizada, el resumen ejecutivo financiero, el análisis detallado de disrupciones y el Top 10 de partidas con mayor pérdida económica.</li>
                    <li>Haz clic en el botón <strong>"Imprimir / Guardar PDF"</strong> en la esquina superior derecha del informe para exportar el archivo final.</li>
                  </ol>
                </div>
              </section>
            </div>
            
            <div className="mt-6 pt-4 border-t border-zinc-200 flex justify-end print:hidden">
              <button onClick={() => setShowManual(false)} className="px-6 py-2 text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-lg transition-colors">
                Cerrar Manual
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
