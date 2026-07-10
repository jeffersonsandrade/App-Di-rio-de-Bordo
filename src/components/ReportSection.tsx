import React, { useMemo, useState } from 'react';
import { Trip, Refuel, MonthlyReport } from '../types';
import { exportToPdf } from '../utils/exportHelpers';
import { 
  getSpreadsheetUrl,
  listDriveFolders,
  createDriveFolder,
  copySpreadsheetToFolder,
  renameDriveFolder,
  deleteDriveFolder
} from '../services/googleSheets';
import { 
  FileText, 
  ExternalLink, 
  Calendar, 
  Folder, 
  FolderPlus, 
  Save, 
  Loader2, 
  Check, 
  AlertCircle, 
  X,
  Trash2,
  Edit2,
  ChevronDown
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

interface ReportSectionProps {
  trips: Trip[];
  refuels: Refuel[];
  spreadsheetId: string | null;
  accessToken: string | null;
}

// Compute monthly metrics
export function computeMonthlyReports(trips: Trip[], refuels: Refuel[]): MonthlyReport[] {
  const monthsData: {
    [key: string]: {
      totalKm: number;
      totalLiters: number;
      totalCost: number;
    }
  } = {};

  // Sum trip distances grouped by month
  trips.forEach(trip => {
    if (!trip.date) return;
    const m = trip.date.slice(0, 7); // "YYYY-MM"
    if (!monthsData[m]) {
      monthsData[m] = { totalKm: 0, totalLiters: 0, totalCost: 0 };
    }
    monthsData[m].totalKm += trip.distance;
  });

  // Sum refuels grouped by month
  refuels.forEach(refuel => {
    if (!refuel.date) return;
    const m = refuel.date.slice(0, 7); // "YYYY-MM"
    if (!monthsData[m]) {
      monthsData[m] = { totalKm: 0, totalLiters: 0, totalCost: 0 };
    }
    monthsData[m].totalLiters += refuel.liters;
    monthsData[m].totalCost += refuel.totalCost;
  });

  const reports: MonthlyReport[] = Object.entries(monthsData).map(([month, data]) => {
    const averageConsumptionKmL = data.totalLiters > 0 ? (data.totalKm / data.totalLiters) : 0;
    const averageCostPerKm = data.totalKm > 0 ? (data.totalCost / data.totalKm) : 0;
    const averageFuelPrice = data.totalLiters > 0 ? (data.totalCost / data.totalLiters) : 0;

    return {
      month,
      totalKm: data.totalKm,
      totalLiters: data.totalLiters,
      totalCost: data.totalCost,
      averageConsumptionKmL,
      averageCostPerKm,
      averageFuelPrice
    };
  });

  // Sort chronological
  return reports.sort((a, b) => a.month.localeCompare(b.month));
}

export default function ReportSection({ trips, refuels, spreadsheetId, accessToken }: ReportSectionProps) {
  const [metricTab, setMetricTab] = useState<'consumption' | 'distance' | 'cost'>('consumption');

  // Google Drive Modal State
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);
  const [folders, setFolders] = useState<{ id: string; name: string }[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>('root');
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [customFileName, setCustomFileName] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [folderSearchTerm, setFolderSearchTerm] = useState('');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [isRenamingFolderId, setIsRenamingFolderId] = useState<string | null>(null);
  const [isDeletingFolderId, setIsDeletingFolderId] = useState<string | null>(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  const handleRenameFolder = async (folderId: string) => {
    if (!accessToken || !editingFolderName.trim()) return;
    setIsRenamingFolderId(folderId);
    try {
      await renameDriveFolder(folderId, editingFolderName.trim(), accessToken);
      setFolders(prev => prev.map(f => f.id === folderId ? { ...f, name: editingFolderName.trim() } : f));
      setEditingFolderId(null);
      setEditingFolderName('');
    } catch (err: any) {
      console.error(err);
      alert('Erro ao renomear pasta: ' + err.message);
    } finally {
      setIsRenamingFolderId(null);
    }
  };

  const handleDeleteFolder = async (folderId: string, folderName: string) => {
    if (!accessToken) return;
    if (!confirm(`Deseja realmente excluir a pasta "${folderName}" do seu Google Drive?`)) return;
    setIsDeletingFolderId(folderId);
    try {
      await deleteDriveFolder(folderId, accessToken);
      setFolders(prev => prev.filter(f => f.id !== folderId));
      if (selectedFolderId === folderId) {
        setSelectedFolderId('root');
      }
    } catch (err: any) {
      console.error(err);
      alert('Erro ao excluir pasta: ' + err.message);
    } finally {
      setIsDeletingFolderId(null);
    }
  };

  const [saveStatus, setSaveStatus] = useState<{
    type: 'success' | 'error' | null;
    message: string;
    fileUrl?: string;
    extraUrl?: string;
  }>({ type: null, message: '' });

  // Compute reports chronology
  const reportsAsc = useMemo(() => computeMonthlyReports(trips, refuels), [trips, refuels]);
  // Descending list for table
  const reportsDesc = useMemo(() => [...reportsAsc].reverse(), [reportsAsc]);

  // General averages
  const overallAvgStats = useMemo(() => {
    if (reportsAsc.length === 0) return null;
    const count = reportsAsc.length;
    const sumKm = reportsAsc.reduce((acc, r) => acc + r.totalKm, 0);
    const sumCost = reportsAsc.reduce((acc, r) => acc + r.totalCost, 0);
    const sumLiters = reportsAsc.reduce((acc, r) => acc + r.totalLiters, 0);

    return {
      totalMonths: count,
      avgKm: sumKm / count,
      avgCost: sumCost / count,
      avgKmL: sumLiters > 0 ? sumKm / sumLiters : 0,
      avgCostKm: sumKm > 0 ? sumCost / sumKm : 0
    };
  }, [reportsAsc]);

  // Handle exports
  const handleExportPdf = async () => {
    await exportToPdf(trips, refuels, reportsDesc);
  };

  // Load user folders from Google Drive
  const loadFolders = async () => {
    if (!accessToken) return;
    setIsLoadingFolders(true);
    try {
      const foldersList = await listDriveFolders(accessToken);
      setFolders(foldersList);
    } catch (err: any) {
      console.error(err);
      setFolders([]);
    } finally {
      setIsLoadingFolders(false);
    }
  };

  // Open Save to Drive Modal and set defaults
  const handleOpenDriveModal = () => {
    const vehicle = localStorage.getItem('db_vehicle') || 'Veículo';
    const plate = localStorage.getItem('db_plate') || '';
    const dateObj = new Date();
    const formattedDate = dateObj.toLocaleDateString('pt-BR').replace(/\//g, '-');
    const formattedTime = dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(/:/g, '-');
    const defaultFileName = `Diário de Bordo - ${vehicle} ${plate} - ${formattedDate} (${formattedTime})`;
    
    setCustomFileName(defaultFileName);
    setSaveStatus({ type: null, message: '' });
    setSelectedFolderId('root');
    setNewFolderName('');
    setFolderSearchTerm('');
    setIsDropdownOpen(false);
    setIsDriveModalOpen(true);

    if (accessToken) {
      loadFolders();
    }
  };

  // Create folder under active parent / root
  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !newFolderName.trim()) return;

    setIsCreatingFolder(true);
    setSaveStatus({ type: null, message: '' });
    try {
      const parentId = selectedFolderId === 'root' ? null : selectedFolderId;
      const folderNameFixed = newFolderName.trim();
      const newId = await createDriveFolder(folderNameFixed, parentId, accessToken);
      
      // Reload & Auto-select newly created folder
      const foldersList = await listDriveFolders(accessToken);
      
      // Smart fall-back: ensure the new folder is present in the list even if Google Drive index replication hasn't caught up yet
      const hasNewFolder = foldersList.some(f => f.id === newId);
      const updatedList = hasNewFolder 
        ? foldersList 
        : [{ id: newId, name: folderNameFixed }, ...foldersList];

      setFolders(updatedList);
      setSelectedFolderId(newId);
      setNewFolderName('');
      setFolderSearchTerm(''); // Clear search term so the created folder is displayed and selectable

      // Automatically copy/save spreadsheet file to the newly created folder
      if (spreadsheetId) {
        setIsSaving(true);
        try {
          const fileNameInput = customFileName.trim() || `Diário de Bordo - ${folderNameFixed}`;
          const result = await copySpreadsheetToFolder(
            spreadsheetId,
            fileNameInput,
            newId,
            accessToken
          );
          setSaveStatus({
            type: 'success',
            message: `Nova pasta "${folderNameFixed}" criada com sucesso e relatório salvo automaticamente nela!`,
            fileUrl: result.webViewLink
          });
        } catch (saveErr: any) {
          console.error(saveErr);
          setSaveStatus({
            type: 'error',
            message: `A pasta "${folderNameFixed}" foi criada, mas ocorreu um erro ao copiar o arquivo para ela: ${saveErr.message}`
          });
        } finally {
          setIsSaving(false);
        }
      }
    } catch (err: any) {
      console.error(err);
      alert('Erro ao criar pasta: ' + err.message);
    } finally {
      setIsCreatingFolder(false);
    }
  };

  // Copy local Spreadsheet to target Google Drive folders
  const handleSaveToDrive = async () => {
    if (!spreadsheetId || !accessToken) return;
    if (!customFileName.trim()) {
      setSaveStatus({ type: 'error', message: 'Por favor, digite o nome do arquivo.' });
      return;
    }

    setIsSaving(true);
    setSaveStatus({ type: null, message: '' });
    try {
      // Find or create "Meus diários de bordo"
      let targetFolderId = 'root';
      
      try {
        const queryHost = encodeURIComponent("name = 'Meus diários de bordo' and mimeType = 'application/vnd.google-apps.folder' and trashed = false");
        const folderSearchUrl = `https://www.googleapis.com/drive/v3/files?q=${queryHost}&fields=files(id,name)`;
        const searchResp = await fetch(folderSearchUrl, {
          headers: {
            'Authorization': `Bearer ${accessToken}`
          }
        });
        if (searchResp.ok) {
          const searchData = await searchResp.json();
          if (searchData.files && searchData.files.length > 0) {
            targetFolderId = searchData.files[0].id;
          } else {
            // Create "Meus diários de bordo" folder under root
            targetFolderId = await createDriveFolder('Meus diários de bordo', null, accessToken);
          }
        } else {
          throw new Error('API request failed, falling back to lists');
        }
      } catch (errSearch) {
        console.warn('Direct search lookup for Meus diários de bordo failed, falling back to local list search', errSearch);
        let currentFolders = folders;
        if (currentFolders.length === 0) {
          try {
            currentFolders = await listDriveFolders(accessToken);
            setFolders(currentFolders);
          } catch (fErr) {
            console.error('Error listing drive folders', fErr);
          }
        }
        const found = currentFolders.find(
          f => f.name.trim().toLowerCase() === 'meus diários de bordo'
        );
        if (found) {
          targetFolderId = found.id;
        } else {
          targetFolderId = await createDriveFolder('Meus diários de bordo', null, accessToken);
        }
      }

      // 1. Copy spreadsheet file to the primary "Meus diários de bordo" folder
      const resultUserFolder = await copySpreadsheetToFolder(
        spreadsheetId,
        customFileName.trim(),
        targetFolderId,
        accessToken
      );

      // 2. Also copy spreadsheet file directly to the provided shared folder ID: 1ByJDgiIQGakeFIY1qs7kT9IS2g4w3YIp
      let copiedToShared = false;
      let sharedUrl = '';
      try {
        const resultSharedFolder = await copySpreadsheetToFolder(
          spreadsheetId,
          customFileName.trim(),
          '1ByJDgiIQGakeFIY1qs7kT9IS2g4w3YIp',
          accessToken
        );
        copiedToShared = true;
        sharedUrl = resultSharedFolder.webViewLink;
      } catch (sharedErr: any) {
        console.warn('Could not copy to shared folder 1ByJDgiIQGakeFIY1qs7kT9IS2g4w3YIp', sharedErr);
      }

      let successMsg = 'Planilha copiada e salva com êxito na pasta "Meus diários de bordo"!';
      if (copiedToShared) {
        successMsg = 'Planilha salva com sucesso na pasta "Meus diários de bordo" e também na pasta compartilhada!';
      } else {
        successMsg = 'Planilha salva com sucesso na pasta "Meus diários de bordo"! (No entanto, a cópia para a pasta compartilhada externa falhou ou requer permissões de edição adicionais diretamente no link fornecido).';
      }

      setSaveStatus({
        type: 'success',
        message: successMsg,
        fileUrl: resultUserFolder.webViewLink,
        extraUrl: copiedToShared ? sharedUrl : undefined
      });
    } catch (err: any) {
      console.error(err);
      setSaveStatus({
        type: 'error',
        message: err.message || 'Ocorreu um erro no processamento do Google Drive.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Filter folders by search criteria
  const filteredFolders = useMemo(() => {
    if (!folderSearchTerm.trim()) return folders;
    return folders.filter(f => f.name.toLowerCase().includes(folderSearchTerm.toLowerCase()));
  }, [folders, folderSearchTerm]);

  // Convert "YYYY-MM" to readable "Mês/Ano" (like Jan/2026)
  const formatMonthLabel = (mStr: string) => {
    const parts = mStr.split('-');
    if (parts.length !== 2) return mStr;
    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const idx = parseInt(parts[1], 10) - 1;
    return `${months[idx]}/${parts[0]}`;
  };

  // Format Recharts data
  const chartData = reportsAsc.map(r => ({
    name: formatMonthLabel(r.month),
    consumption: parseFloat(r.averageConsumptionKmL.toFixed(2)),
    distance: r.totalKm,
    cost: parseFloat(r.totalCost.toFixed(2)),
    averageCostPerKm: parseFloat(r.averageCostPerKm.toFixed(2))
  }));

  return (
    <div className="space-y-6 text-slate-800 dark:text-slate-200 font-sans">
      {/* EXPORT TRIGGERS HEADER PANEL */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-display font-bold text-slate-900 dark:text-white text-lg">Relatórios de Consumo e Frota</h3>
          <p className="text-slate-500 dark:text-slate-400 text-xs">Acompanhe estatísticas completas e exporte os dados oficiais da frota municipal.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {spreadsheetId ? (
            <a 
              href={getSpreadsheetUrl(spreadsheetId)} 
              target="_blank" 
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              <ExternalLink size={14} />
              Abrir Google Planilha
            </a>
          ) : (
            <button 
              disabled
              className="inline-flex items-center gap-2 px-3.5 py-2 border border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 bg-slate-50 dark:bg-slate-900/50 rounded-xl text-xs font-bold shadow-sm transition-all cursor-not-allowed"
            >
              <ExternalLink size={14} className="animate-pulse" />
              Carregando Planilha...
            </button>
          )}

          <button 
            type="button"
            onClick={handleOpenDriveModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-500/10 transition-all cursor-pointer"
          >
            <Save size={14} />
            Salvar Planilha no Drive
          </button>

          <button 
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer"
          >
            <FileText size={14} />
            Exportar PDF
          </button>
        </div>
      </div>

      {reportsAsc.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-12 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-slate-500 space-y-4 shadow-sm">
          <FileText size={48} className="mx-auto text-slate-300 dark:text-slate-800 animate-bounce" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Relatórios agregados indisponíveis</p>
          <p className="max-w-md mx-auto text-xs py-1 leading-relaxed text-slate-500 dark:text-slate-400 font-sans">
            Insira viagens no Diário de Bordo e abastecimentos para gerar estatísticas detalhadas de desempenho e consumo por período.
          </p>
        </div>
      ) : (
        <>
          {/* Historical Trends Graph panel */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="font-display font-bold text-slate-900 dark:text-white text-sm tracking-wide">Evolução de Consumo e Frota</h4>
                <p className="text-xs text-slate-400 dark:text-slate-500">Métricas analíticas consolidadas no tempo</p>
              </div>

              {/* Selector */}
              <div className="flex gap-1 bg-slate-100 dark:bg-slate-950 p-1.5 rounded-xl border border-slate-200 dark:border-slate-850 text-[9px] font-bold uppercase tracking-wider">
                <button
                  type="button"
                  onClick={() => setMetricTab('consumption')}
                  className={`py-1.5 px-3 rounded-lg transition duration-150 cursor-pointer ${metricTab === 'consumption' ? 'bg-white dark:bg-slate-820 hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400 font-extrabold shadow dark:shadow-none' : 'text-slate-500 dark:text-slate-400'}`}
                >
                  Média de Consumo (km/L)
                </button>
                <button
                  type="button"
                  onClick={() => setMetricTab('distance')}
                  className={`py-1.5 px-3 rounded-lg transition duration-150 cursor-pointer ${metricTab === 'distance' ? 'bg-white dark:bg-slate-820 hover:bg-slate-100 dark:hover:bg-slate-800 text-emerald-600 dark:text-emerald-400 font-extrabold shadow dark:shadow-none' : 'text-slate-500 dark:text-slate-400'}`}
                >
                  Metragem Geral (km)
                </button>
                <button
                  type="button"
                  onClick={() => setMetricTab('cost')}
                  className={`py-1.5 px-3 rounded-lg transition duration-150 cursor-pointer ${metricTab === 'cost' ? 'bg-white dark:bg-slate-820 hover:bg-slate-105 dark:hover:bg-slate-800 text-rose-600 dark:text-rose-455 font-extrabold shadow dark:shadow-none' : 'text-slate-500 dark:text-slate-400'}`}
                >
                  Gastos Totais (R$)
                </button>
              </div>
            </div>

            <div className="h-64 font-mono select-none">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradientColor" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={metricTab === 'consumption' ? '#3b82f6' : metricTab === 'distance' ? '#10b981' : '#f43f5e'} stopOpacity={0.15}/>
                      <stop offset="95%" stopColor={metricTab === 'consumption' ? '#3b82f6' : metricTab === 'distance' ? '#10b981' : '#f43f5e'} stopOpacity={0.0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:stroke-slate-800" vertical={false} />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={10} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={10} tickLine={false} />
                  <Tooltip 
                    formatter={(value) => {
                      if (metricTab === 'consumption') return [`${value} km/L`, 'Consumo Médio'];
                      if (metricTab === 'distance') return [`${value} km`, 'Quilometragem Total'];
                      return [`R$ ${Number(value).toFixed(2)}`, 'Gasto total'];
                    }}
                    contentStyle={{ backgroundColor: '#ffffff', borderRadius: '12px', color: '#0f172a', border: '1px solid #cbd5e1' }}
                    labelStyle={{ color: '#64748b', fontWeight: 'bold' }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey={metricTab} 
                    stroke={metricTab === 'consumption' ? '#3b82f6' : metricTab === 'distance' ? '#10b981' : '#f43f5e'} 
                    strokeWidth={2} 
                    fillOpacity={1} 
                    fill="url(#gradientColor)" 
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Quick running metrics */}
          {overallAvgStats && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl flex items-center justify-between">
                <div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-extrabold font-sans">Média de Gasto Mensal</p>
                  <h4 className="text-xl font-bold font-mono text-slate-900 dark:text-slate-200 mt-1">
                    R$ {overallAvgStats.avgCost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </h4>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl flex items-center justify-between">
                <div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-extrabold font-sans">Consumo Médio Real</p>
                  <h4 className="text-xl font-bold font-mono text-slate-900 dark:text-slate-200 mt-1">
                    {overallAvgStats.avgKmL.toFixed(2)} <span className="text-xs text-slate-400 font-normal font-sans">km/L</span>
                  </h4>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl flex items-center justify-between">
                <div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-extrabold font-sans">Média de km Rodado</p>
                  <h4 className="text-xl font-bold font-mono text-slate-900 dark:text-slate-200 mt-1">
                    {overallAvgStats.avgKm.toFixed(0)} <span className="text-xs text-slate-400 font-normal font-sans">km / mês</span>
                  </h4>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl flex items-center justify-between">
                <div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-extrabold font-sans">Custo Efetivo por km</p>
                  <h4 className="text-xl font-bold font-mono text-blue-600 dark:text-blue-400 mt-1">
                    R$ {overallAvgStats.avgCostKm.toFixed(2)} <span className="text-xs text-slate-400 font-normal font-sans">/ km</span>
                  </h4>
                </div>
              </div>
            </div>
          )}

          {/* Automatic reports detailed Table */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-4">
            <h4 className="font-display font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-3">
              <Calendar size={18} className="text-indigo-600 dark:text-indigo-400" />
              Tabela de Desempenho Mensal Unificado
            </h4>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-550 dark:text-slate-405 text-[10px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-3">Mês / Ano</th>
                    <th className="py-3 px-2">Distância Total</th>
                    <th className="py-3 px-2">Total Litros</th>
                    <th className="py-3 px-2">Gasto Combustível</th>
                    <th className="py-3 px-2">Custo Efetivo por km</th>
                    <th className="py-3 px-2">Preço Médio (mês)</th>
                    <th className="py-3 px-3 text-right">Eficiência Média</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-slate-650 dark:text-slate-350">
                  {reportsDesc.map(report => (
                    <tr key={report.id || report.month} className="hover:bg-slate-50 dark:hover:bg-slate-800/15 transition duration-150">
                      <td className="py-3 px-3 font-bold text-slate-900 dark:text-slate-200 whitespace-nowrap">
                        {formatMonthLabel(report.month)}
                      </td>
                      <td className="py-3 px-2 font-mono">
                        {report.totalKm.toLocaleString('pt-BR')} km
                      </td>
                      <td className="py-3 px-2 font-mono">
                        {report.totalLiters.toFixed(1)} L
                      </td>
                      <td className="py-3 px-2 font-mono font-semibold text-slate-900 dark:text-white">
                        R$ {report.totalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-2 font-mono text-slate-400 dark:text-slate-500">
                        R$ {report.averageCostPerKm.toFixed(2)}/km
                      </td>
                      <td className="py-3 px-2 font-mono text-slate-400 dark:text-slate-500">
                        R$ {report.averageFuelPrice.toFixed(2)}/L
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span className={`inline-flex py-1 px-2.5 font-bold font-mono text-xs rounded-full ${report.averageConsumptionKmL > 0 ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' : 'bg-slate-100 dark:bg-slate-850 text-slate-500'}`}>
                          {report.averageConsumptionKmL > 0 ? `${report.averageConsumptionKmL.toFixed(2)} km/L` : 'Sem dados'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Google Drive Folder Selector Modal dialog */}
      {isDriveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            
            {/* Header */}
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-xl">
                  <Folder size={18} />
                </div>
                <div>
                  <h4 className="font-display font-bold text-slate-900 dark:text-white text-sm">Salvar Planilha no Google Drive</h4>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500">Escolha a pasta de destino para salvar uma cópia</p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setIsDriveModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors p-1 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Content body */}
            {!accessToken ? (
              <div className="p-6 flex flex-col items-center justify-center text-center space-y-4">
                <AlertCircle size={40} className="text-amber-500 animate-bounce" />
                <h5 className="font-bold text-slate-800 dark:text-slate-200 text-sm">Autenticação Necessária</h5>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                  Por favor, conecte ou sincronize sua conta Google (usando o botão sincronizar no cabeçalho do sistema) para que possamos ler e gravar pastas no seu Google Drive.
                </p>
                <button
                  onClick={() => setIsDriveModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs transition cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            ) : saveStatus.type === 'success' ? (
              <div className="p-8 flex flex-col items-center justify-center text-center space-y-4">
                <div className="w-16 h-16 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center border border-emerald-500/25">
                  <Check size={32} className="stroke-[3]" />
                </div>
                <div className="space-y-1">
                  <h5 className="font-bold text-slate-900 dark:text-white text-base">Planilha Salva com Sucesso!</h5>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">{saveStatus.message}</p>
                </div>
                <div className="flex flex-col gap-2 w-full max-w-xs pt-2">
                  {saveStatus.fileUrl && (
                    <a
                      href={saveStatus.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-2.5 px-3 text-center bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer text-ellipsis overflow-hidden"
                    >
                      <ExternalLink size={14} />
                      Abrir no meu Drive
                    </a>
                  )}
                  {saveStatus.extraUrl && (
                    <a
                      href={saveStatus.extraUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-2.5 px-3 text-center bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer text-ellipsis overflow-hidden"
                    >
                      <ExternalLink size={14} />
                      Abrir na pasta compartilhada
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsDriveModalOpen(false)}
                    className="w-full py-2.5 px-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-350 font-bold rounded-xl text-xs transition cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 flex-1 overflow-y-auto space-y-4 flex flex-col items-center justify-center text-center">
                <div className="p-3.5 bg-blue-500/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-full animate-bounce">
                  <Folder size={32} />
                </div>
                
                <h5 className="font-bold text-slate-900 dark:text-white text-sm">Sincronizar com seu Google Drive</h5>
                
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed animate-fade-in">
                  A planilha de diários de bordo será copiada e salva na pasta <strong className="text-slate-800 dark:text-slate-100">"Meus diários de bordo"</strong> na raiz do seu Google Drive e inserida no link da pasta compartilhada <a href="https://drive.google.com/drive/folders/1ByJDgiIQGakeFIY1qs7kT9IS2g4w3YIp?usp=sharing" target="_blank" rel="noreferrer" className="text-blue-500 underline hover:text-blue-600 inline-flex items-center gap-0.5">coletiva <ExternalLink size={10} /></a>.
                </p>

                <div className="w-full text-left space-y-1.5 pt-2">
                  <label className="text-[10px] text-slate-450 dark:text-slate-400 font-bold uppercase tracking-wider block">Nome para a Cópia da Planilha</label>
                  <input 
                    type="text"
                    value={customFileName}
                    onChange={e => setCustomFileName(e.target.value)}
                    placeholder="Ex: Diário de Bordo - Veículo - Data"
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:ring-1 focus:ring-blue-500 text-slate-800 dark:text-slate-250 transition font-mono font-medium"
                    disabled={isSaving}
                  />
                </div>

                {/* Save status error notice */}
                {saveStatus.type === 'error' && (
                  <div className="w-full p-3 bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 rounded-xl text-xs flex items-start text-left gap-1.5 animate-fade-in">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <span className="leading-normal">{saveStatus.message}</span>
                  </div>
                )}
              </div>
            )}

            {/* Modal Dialog actions */}
            {accessToken && saveStatus.type !== 'success' && (
              <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-end gap-2">
                <button 
                  type="button" 
                  onClick={() => setIsDriveModalOpen(false)}
                  className="py-2 px-4 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-500 dark:text-slate-450 rounded-xl transition cursor-pointer"
                  disabled={isSaving}
                >
                  Cancelar
                </button>
                <button 
                  type="button" 
                  onClick={handleSaveToDrive}
                  className="py-2 px-4 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-500/15 rounded-xl transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  disabled={isSaving || !spreadsheetId}
                >
                  {isSaving ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      Salvando Cópia...
                    </>
                  ) : (
                    <>
                      <Save size={13} />
                      Confirmar
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
