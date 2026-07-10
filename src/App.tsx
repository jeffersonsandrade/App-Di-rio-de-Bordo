import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { motion, AnimatePresence } from 'motion/react';
import { 
  initAuth, 
  googleSignIn, 
  logout 
} from './services/firebaseAuth';
import { 
  findSpreadsheet, 
  createSpreadsheet, 
  getTrips, 
  getRefuels, 
  saveTripsBatch, 
  saveRefuelsBatch,
  getSpreadsheetUrl,
  applyOfficialLayout
} from './services/googleSheets';
import { Trip, Refuel, VehicleInfo } from './types';

// Component imports
import DashboardStats from './components/DashboardStats';
import TripSection from './components/TripSection';
import RefuelSection from './components/RefuelSection';
import ReportSection from './components/ReportSection';

// Icons
import { 
  Compass, 
  Fuel, 
  Navigation, 
  FileText, 
  LogOut, 
  RefreshCw, 
  Car,
  Sun,
  Moon,
  Settings,
  Sliders,
  Check,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle,
  Star,
  X
} from 'lucide-react';

export default function App() {
  // Authentication states
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Sheets sync states
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(null);
  const [isInitializingSheet, setIsInitializingSheet] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Operational states
  const [trips, setTrips] = useState<Trip[]>([]);
  const [refuels, setRefuels] = useState<Refuel[]>([]);
  
  // Navigation tabs: 'dashboard' | 'trips' | 'refuels' | 'reports'
  const [currentTab, setCurrentTab] = useState<'dashboard' | 'trips' | 'refuels' | 'reports'>('dashboard');

  // Dark Mode State
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('theme');
    // Default to dark mode for an immersive visual feel, but let them toggle it
    return saved ? saved === 'dark' : true;
  });

  // Settings states
  const [savedVehicles, setSavedVehicles] = useState<VehicleInfo[]>(() => {
    try {
      const saved = localStorage.getItem('db_vehicles_list');
      if (saved) {
        const list = JSON.parse(saved) as VehicleInfo[];
        if (list.length > 0 && !list.some(v => v.isDefault)) {
          list[0].isDefault = true;
          localStorage.setItem('db_vehicles_list', JSON.stringify(list));
        }
        return list;
      }
    } catch (e) {
      console.warn("Could not load vehicles list:", e);
    }
    return [{
      id: 'default_1',
      sector: localStorage.getItem('db_sector') || 'Gabinete do Prefeito',
      vehicle: localStorage.getItem('db_vehicle') || 'Renault Sandero Oficial',
      plate: localStorage.getItem('db_plate') || 'SAP-3B11',
      assetNumber: localStorage.getItem('db_assetNumber') || 'PM-PL-9025',
      isDefault: true
    }];
  });

  const getInitialValue = (field: 'sector' | 'vehicle' | 'plate' | 'assetNumber', fallback: string) => {
    try {
      const saved = localStorage.getItem('db_vehicles_list');
      if (saved) {
        const list = JSON.parse(saved) as VehicleInfo[];
        const def = list.find(v => v.isDefault);
        if (def) return def[field] || fallback;
      }
    } catch (e) {}
    const oldVal = localStorage.getItem(`db_${field}`);
    return oldVal || fallback;
  };

  const [sector, setSector] = useState(() => getInitialValue('sector', 'Gabinete do Prefeito'));
  const [vehicle, setVehicle] = useState(() => getInitialValue('vehicle', 'Renault Sandero Oficial'));
  const [plate, setPlate] = useState(() => getInitialValue('plate', 'SAP-3B11'));
  const [assetNumber, setAssetNumber] = useState(() => getInitialValue('assetNumber', 'PM-PL-9025'));
  
  // Track the actual active vehicle loaded/synced rather than current typed state in the form
  const [activeSyncPlate, setActiveSyncPlate] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('db_vehicles_list');
      if (saved) {
        const list = JSON.parse(saved) as VehicleInfo[];
        const def = list.find(v => v.isDefault);
        if (def) return def.plate;
      }
    } catch (e) {}
    const oldVal = localStorage.getItem('db_plate');
    return oldVal || 'SAP-3B11';
  });
  
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsStatus, setSettingsStatus] = useState<{ type: 'success' | 'error' | null; message: string }>({ type: null, message: '' });

  // Apply dark mode theme class
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [darkMode]);

  // Sync initial metadata with localStorage
  useEffect(() => {
    if (!localStorage.getItem('db_sector')) localStorage.setItem('db_sector', sector);
    if (!localStorage.getItem('db_vehicle')) localStorage.setItem('db_vehicle', vehicle);
    if (!localStorage.getItem('db_plate')) localStorage.setItem('db_plate', plate);
    if (!localStorage.getItem('db_assetNumber')) localStorage.setItem('db_assetNumber', assetNumber);
  }, []);

  // 1. Listen to Firebase Authentication at boot time
  useEffect(() => {
    const unsubscribe = initAuth(
      (currentUser, accessToken) => {
        setUser(currentUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setSyncError(null);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  // 2. Load Google Sheets when token is acquired or active sync vehicle plate changes
  useEffect(() => {
    if (token && user && activeSyncPlate) {
      bootstrapSpreadsheet(token, activeSyncPlate);
    }
  }, [token, user, activeSyncPlate]);

  // 3. Poll for data changes to sync in real-time
  useEffect(() => {
    if (!token || !spreadsheetId) return;

    const interval = setInterval(() => {
      // Don't poll while saving or if already loading
      if (!isSaving && !isLoadingData) {
        loadDatabase(spreadsheetId, token, true);
      }
    }, 10000); // 10 seconds polling

    return () => clearInterval(interval);
  }, [token, spreadsheetId, isSaving, isLoadingData]);

  // Find or create sheet
  const bootstrapSpreadsheet = async (accessToken: string, vehiclePlate?: string) => {
    setIsInitializingSheet(true);
    setSyncError(null);
    try {
      const activePlate = vehiclePlate || activeSyncPlate || plate;
      if (!activePlate) {
        setIsInitializingSheet(false);
        return;
      }
      let sheetId = await findSpreadsheet(accessToken, activePlate);
      if (!sheetId) {
        sheetId = await createSpreadsheet(accessToken, activePlate);
      }
      setSpreadsheetId(sheetId);
      await loadDatabase(sheetId, accessToken);
    } catch (err: any) {
      console.error("Failed to bootstrap Google Sheet:", err);
      setSyncError("Erro de sincronismo com sua conta Google. Tente fazer login novamente.");
    } finally {
      setIsInitializingSheet(false);
    }
  };

  // Load all records
  const loadDatabase = async (sheetId: string, accessToken: string, silent = false) => {
    if (!silent) setIsLoadingData(true);
    if (!silent) setSyncError(null);
    try {
      const fetchedTrips = await getTrips(sheetId, accessToken);
      const fetchedRefuels = await getRefuels(sheetId, accessToken);
      setTrips(fetchedTrips);
      setRefuels(fetchedRefuels);
    } catch (err: any) {
      console.error("Error fetching Google Sheet records:", err);
      if (!silent) setSyncError("Falha ao carregar registros da Planilha Google.");
    } finally {
      if (!silent) setIsLoadingData(false);
    }
  };

  // Core actions to save or update trips
  const handleAddTrip = async (newTripData: Omit<Trip, 'id' | 'distance'>) => {
    if (!spreadsheetId || !token) {
      throw new Error("Conexão indisponível com o Google Sheets.");
    }

    setIsSaving(true);
    try {
      const distance = newTripData.endKm - newTripData.startKm;
      const newTrip: Trip = {
        ...newTripData,
        id: `trip_${Date.now()}`,
        distance
      };

      const updatedTrips = [...trips, newTrip];
      await saveTripsBatch(spreadsheetId, updatedTrips, token);
      setTrips(updatedTrips);
    } catch (err: any) {
      console.error("Error signing trip:", err);
      throw new Error("Falha ao salvar viagem na planilha Google.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditTrip = async (tripId: string, updatedTripData: Omit<Trip, 'id' | 'distance'>) => {
    if (!spreadsheetId || !token) {
      throw new Error("Conexão indisponível com o Google Sheets.");
    }

    setIsSaving(true);
    try {
      const distance = updatedTripData.endKm - updatedTripData.startKm;
      const updatedTrip: Trip = {
        ...updatedTripData,
        id: tripId,
        distance
      };

      const updatedTrips = trips.map(t => t.id === tripId ? updatedTrip : t);
      await saveTripsBatch(spreadsheetId, updatedTrips, token);
      setTrips(updatedTrips);
    } catch (err: any) {
      console.error("Error editing trip:", err);
      throw new Error("Falha ao atualizar viagem na planilha Google.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTrip = async (tripId: string) => {
    if (!spreadsheetId || !token) return;

    setIsSaving(true);
    try {
      const updatedTrips = trips.filter(t => t.id !== tripId);
      await saveTripsBatch(spreadsheetId, updatedTrips, token);
      setTrips(updatedTrips);
    } catch (err: any) {
      console.error("Error deleting trip:", err);
      setSyncError("Não foi possível apagar a viagem da planilha.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRefreshData = async () => {
    if (!spreadsheetId || !token) return;
    await loadDatabase(spreadsheetId, token);
  };

  // Core actions to save or update refuels
  const handleAddRefuel = async (newRefuelData: Omit<Refuel, 'id' | 'totalCost'>) => {
    if (!spreadsheetId || !token) {
      throw new Error("Conexão indisponível com o Google Sheets.");
    }

    setIsSaving(true);
    try {
      const totalCost = parseFloat((newRefuelData.pricePerLiter * newRefuelData.liters).toFixed(2));
      const newRefuel: Refuel = {
        ...newRefuelData,
        id: `refuel_${Date.now()}`,
        totalCost
      };

      const updatedRefuels = [...refuels, newRefuel];
      await saveRefuelsBatch(spreadsheetId, updatedRefuels, token);
      setRefuels(updatedRefuels);
    } catch (err: any) {
      console.error("Error saving refuel:", err);
      throw new Error("Falha ao registrar abastecimento na planilha Google.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRefuel = async (refuelId: string) => {
    if (!spreadsheetId || !token) return;

    setIsSaving(true);
    try {
      const updatedRefuels = refuels.filter(r => r.id !== refuelId);
      await saveRefuelsBatch(spreadsheetId, updatedRefuels, token);
      setRefuels(updatedRefuels);
    } catch (err: any) {
      console.error("Error deleting refuel log:", err);
      setSyncError("Não foi possível excluir o abastecimento da planilha.");
    } finally {
      setIsSaving(false);
    }
  };

  // Sign In trigger
  const handleLogin = async () => {
    setIsLoggingIn(true);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        setSyncError(null);
      }
    } catch (err: any) {
      console.error("Login failed:", err);
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Sign out trigger
  const handleLogout = async () => {
    if (window.confirm("Deseja realmente sair da sua conta?")) {
      await logout();
      setUser(null);
      setToken(null);
      setSpreadsheetId(null);
      setTrips([]);
      setRefuels([]);
      setNeedsAuth(true);
    }
  };

  // Safe manual reload trigger
  const handleManualRefresh = async () => {
    if (spreadsheetId && token) {
      await loadDatabase(spreadsheetId, token);
    }
  };

  // Save Identification Settings with Regex Validation
  const handleSaveSettings = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    
    // Auto capitalize plate and assetNumber fields
    const capSector = sector.trim();
    const capVehicle = vehicle.trim();
    const capPlate = plate.trim().toUpperCase();
    const capAsset = assetNumber.trim().toUpperCase();
    
    // Regex validations
    const isSecOk = /^[a-zA-Z0-9áàâãéèêíïóôõöúçñÁÀÂÃÉÈÍÏÓÔÕÖÚÇÑ\s\-\/\.\(\)]{3,60}$/.test(capSector);
    const isVehOk = /^[a-zA-Z0-9áàâãéèêíïóôõöúçñÁÀÂÃÉÈÍÏÓÔÕÖÚÇÑ\s\-\.\/]{2,40}$/.test(capVehicle);
    const isPlaOk = /^([a-zA-Z]{3}-?[0-9]{4}|[a-zA-Z]{3}[0-9][a-zA-Z][0-9]{2})$/.test(capPlate);
    const isAssOk = /^[a-zA-Z0-9\-\.\/\s]{3,30}$/.test(capAsset);
    
    if (!isSecOk) {
      setSettingsStatus({ type: 'error', message: 'Setor / Departamento inválido: Mínimo 3 caracteres (letras, números, espaços, hífens, pontos, barras e parênteses).' });
      return;
    }
    if (!isVehOk) {
      setSettingsStatus({ type: 'error', message: 'Veículo Oficial inválido: Mínimo 2 caracteres (letras, números, espaços, hífens, pontos e barras).' });
      return;
    }
    if (!isPlaOk) {
      setSettingsStatus({ type: 'error', message: 'Placa inválida. Ex: ABC-1234, ABC1234 ou ABC1A23.' });
      return;
    }
    if (!isAssOk) {
      setSettingsStatus({ type: 'error', message: 'Nº Patrimonial / Pref. inválido: Mínimo 3 caracteres (letras, números, hífens, pontos, barras e espaços).' });
      return;
    }
    
    // Set capitalized states
    setSector(capSector);
    setVehicle(capVehicle);
    setPlate(capPlate);
    setAssetNumber(capAsset);
    
    localStorage.setItem('db_sector', capSector);
    localStorage.setItem('db_vehicle', capVehicle);
    localStorage.setItem('db_plate', capPlate);
    localStorage.setItem('db_assetNumber', capAsset);
    
    // Update or add vehicle
    const existingIndex = savedVehicles.findIndex(v => v.plate.toUpperCase() === capPlate);
    let updatedVehicles = [...savedVehicles];
    if (existingIndex >= 0) {
      updatedVehicles[existingIndex] = { 
        ...updatedVehicles[existingIndex], 
        sector: capSector, 
        vehicle: capVehicle, 
        plate: capPlate, 
        assetNumber: capAsset 
      };
    } else {
      updatedVehicles.push({
        id: `veh_${Date.now()}`,
        sector: capSector,
        vehicle: capVehicle, 
        plate: capPlate,
        assetNumber: capAsset,
        isDefault: updatedVehicles.length === 0
      });
    }

    // Ensure we keep exactly one default vehicle
    if (updatedVehicles.length > 0 && !updatedVehicles.some(v => v.isDefault)) {
      updatedVehicles[0].isDefault = true;
    }
    
    setSavedVehicles(updatedVehicles);
    localStorage.setItem('db_vehicles_list', JSON.stringify(updatedVehicles));
    
    // Crucially update activeSyncPlate as well on successful save
    setActiveSyncPlate(capPlate);

    setSettingsStatus({ type: 'success', message: 'Dados do veículo salvos com sucesso!' });
    
    // Update sheet layout dynamically if connected
    if (spreadsheetId && token) {
      applyOfficialLayout(spreadsheetId, token).catch(err => {
        console.error("Erro ao aplicar layout na planilha após atualizar dados do veículo:", err);
      });
    }

    // Close the settings panel upon saving successfully
    setIsSettingsOpen(false);

    setTimeout(() => {
      setSettingsStatus({ type: null, message: '' });
    }, 4000);
  };

  const handleSetDefaultVehicle = (id: string) => {
    const updated = savedVehicles.map(v => ({
      ...v,
      isDefault: v.id === id
    }));
    setSavedVehicles(updated);
    localStorage.setItem('db_vehicles_list', JSON.stringify(updated));
    
    // Load it as current active
    const target = updated.find(v => v.id === id);
    if (target) {
      setSector(target.sector);
      setVehicle(target.vehicle);
      setPlate(target.plate);
      setAssetNumber(target.assetNumber);
      localStorage.setItem('db_sector', target.sector);
      localStorage.setItem('db_vehicle', target.vehicle);
      localStorage.setItem('db_plate', target.plate);
      localStorage.setItem('db_assetNumber', target.assetNumber);
      
      setActiveSyncPlate(target.plate);

      setSettingsStatus({ type: 'success', message: `Veículo ${target.plate} definido como Padrão de inicialização!` });
      setTimeout(() => setSettingsStatus({ type: null, message: '' }), 4000);
    }
  };

  const selectVehicle = (v: VehicleInfo) => {
    setSector(v.sector);
    setVehicle(v.vehicle);
    setPlate(v.plate);
    setAssetNumber(v.assetNumber);
    localStorage.setItem('db_sector', v.sector);
    localStorage.setItem('db_vehicle', v.vehicle);
    localStorage.setItem('db_plate', v.plate);
    localStorage.setItem('db_assetNumber', v.assetNumber);
    
    setActiveSyncPlate(v.plate);

    setSettingsStatus({ type: 'success', message: `Veículo ${v.plate} carregado.` });
    setTimeout(() => setSettingsStatus({ type: null, message: '' }), 2005);
  };

  const removeVehicle = (idToRemove: string) => {
    const updated = savedVehicles.filter(v => v.id !== idToRemove);
    if (updated.length === 0) {
      setSavedVehicles([]);
      localStorage.removeItem('db_vehicles_list');
      setSector('');
      setVehicle('');
      setPlate('');
      setAssetNumber('');
      localStorage.removeItem('db_sector');
      localStorage.removeItem('db_vehicle');
      localStorage.removeItem('db_plate');
      localStorage.removeItem('db_assetNumber');
      setActiveSyncPlate('');
    } else {
      // If we removed the default vehicle, mark the first other vehicle as default
      if (!updated.some(v => v.isDefault)) {
        updated[0].isDefault = true;
      }
      setSavedVehicles(updated);
      localStorage.setItem('db_vehicles_list', JSON.stringify(updated));
      // Auto-select first if we removed the active one
      const targetVehicle = savedVehicles.find(v => v.id === idToRemove);
      if (targetVehicle && activeSyncPlate.toUpperCase() === targetVehicle.plate.toUpperCase()) {
        selectVehicle(updated[0]);
      }
    }
  };

  const handleDeleteSelected = () => {
    const active = savedVehicles.find(v => v.plate.toUpperCase() === plate.trim().toUpperCase());
    if (active) {
      if (window.confirm(`Deseja realmente excluir o veículo de placa ${active.plate} do cadastro?`)) {
        removeVehicle(active.id);
        setSettingsStatus({ type: 'success', message: 'Veículo excluído com sucesso!' });
      }
    } else {
      // Just clear current fields
      setSector('');
      setVehicle('');
      setPlate('');
      setAssetNumber('');
      setSettingsStatus({ type: 'success', message: 'Campos do formulário limpos.' });
    }
    setTimeout(() => setSettingsStatus({ type: null, message: '' }), 3000);
  };

  // Render Login UI if unauthenticated
  if (needsAuth) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 relative overflow-hidden transition-colors duration-250">
        
        {/* Dark Mode Toggle */}
        <div className="absolute top-6 right-6 z-50">
          <div className="flex items-center gap-2 select-none border border-slate-205 dark:border-slate-800 rounded-xl py-1.5 px-3 bg-white dark:bg-slate-900 shadow-sm">
            <Sun 
              className={`transition-colors cursor-pointer ${!darkMode ? "text-amber-500 font-bold" : "text-slate-400 dark:text-slate-600"}`} 
              size={14} 
              onClick={() => setDarkMode(false)}
            />
            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              className={`relative inline-flex h-6 w-11 items-center p-1 cursor-pointer rounded-full transition-colors duration-300 ease-in-out focus:outline-none ${
                darkMode ? "bg-violet-600" : "bg-slate-300"
              }`}
              title={darkMode ? "Mudar para Modo Claro" : "Mudar para Modo Escuro"}
              role="switch"
              aria-checked={darkMode}
            >
              <span
                className={`${
                  darkMode ? "translate-x-5" : "translate-x-0"
                } pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition duration-300 ease-in-out`}
              />
            </button>
            <Moon 
              className={`transition-colors cursor-pointer ${darkMode ? "text-indigo-400 font-bold" : "text-slate-400 dark:text-slate-500"}`} 
              size={14} 
              onClick={() => setDarkMode(true)}
            />
          </div>
        </div>

        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-80 h-80 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
        
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-8 text-center space-y-7 relative z-10 group"
        >
          {/* Decorative Logo Icon */}
          <div className="w-16 h-16 bg-blue-600/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 rounded-2xl mx-auto flex items-center justify-center shadow-lg shadow-blue-500/10 group-hover:scale-105 group-hover:-rotate-3 transition-all duration-300">
            <Car size={32} />
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl font-bold font-display text-slate-900 dark:text-white tracking-tight">HelpDesk TI • Frotas</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
              Sistema unificado de gestão de veículos. Conecte-se com segurança à sua conta corporativa para controlar o diário de bordo e abastecimentos.
            </p>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-5" />

          {/* Styled Google Sign In Button */}
          <button 
            onClick={handleLogin}
            disabled={isLoggingIn}
            className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold shadow-lg shadow-blue-500/10 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-3 disabled:bg-slate-205 disabled:text-slate-500 disabled:cursor-not-allowed text-xs hover:shadow-blue-500/30"
          >
            <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-5 h-5 shrink-0 group-hover:scale-110 transition-transform">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
              <path fill="none" d="M0 0h48v48H0z"></path>
            </svg>
            <span className="font-sans font-medium">{isLoggingIn ? 'Conectando...' : 'Entrar com o Google'}</span>
          </button>

          <p className="text-[10px] text-slate-400 dark:text-slate-550 max-w-xs mx-auto leading-relaxed">
            Sua conta Google Sheets é protegida por consentimento oficial. Apenas você terá acesso ao relatório e à planilha em seu Google Drive.
          </p>
        </motion.div>
      </div>
    );
  }

  // Render Loader if Spreadsheet is initializing for the very first time
  if (isInitializingSheet) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 relative overflow-hidden transition-colors">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-80 h-80 bg-blue-600/5 rounded-full blur-3xl pointer-events-none" />
        <div className="max-w-xs text-center space-y-4 relative z-10">
          <RefreshCw size={40} className="text-blue-500 animate-spin mx-auto" />
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Verificando Planilhas do Google...</h2>
          <p className="text-xs text-slate-550 dark:text-slate-400 leading-relaxed">
            Localizando ou criando planilha do Diário de Bordo para gravação em tempo real...
          </p>
        </div>
      </div>
    );
  }

  const getGreeting = () => {
    const hr = new Date().getHours();
    if (hr < 12) return "Bom dia!!";
    if (hr < 18) return "Boa tarde!!";
    return "Boa noite!!";
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 flex font-sans transition-colors duration-200 w-full">
      {/* DESKTOP SIDEBAR RAIL */}
      <aside className="hidden md:flex flex-col items-center justify-between w-20 bg-slate-900 border-r border-slate-800 shrink-0 sticky top-0 h-screen py-6 z-40">
        <div className="flex flex-col items-center gap-8">
          {/* Logo with interactive style */}
          <div 
            onClick={() => setCurrentTab('dashboard')}
            className="w-12 h-12 bg-indigo-650/10 text-indigo-400 border border-indigo-505/20 rounded-2xl flex items-center justify-center shadow-lg relative cursor-pointer group"
          >
            <div className="absolute inset-0 bg-indigo-500/20 rounded-2xl blur-md -z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            <Car size={22} className="text-indigo-400" />
            <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-slate-900 rounded-full" />
          </div>

          {/* Navigation vertical list */}
          <div className="flex flex-col items-center gap-4">
            <button
              onClick={() => setCurrentTab('dashboard')}
              className={`w-12 h-12 rounded-2xl flex items-center justify-center transition cursor-pointer relative group ${
                currentTab === 'dashboard' 
                  ? 'bg-indigo-600/10 text-indigo-400 border border-indigo-500/30 shadow-lg shadow-indigo-500/10' 
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
              title="Painel Geral"
            >
              {currentTab === 'dashboard' && <div className="absolute left-0 w-1 h-6 bg-indigo-500 rounded-r-full" />}
              <Compass size={20} />
            </button>

            <button
              onClick={() => setCurrentTab('trips')}
              className={`w-12 h-12 rounded-2xl flex items-center justify-center transition cursor-pointer relative group ${
                currentTab === 'trips' 
                  ? 'bg-indigo-600/10 text-indigo-400 border border-indigo-500/30' 
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
              title="Diário de Bordo"
            >
              {currentTab === 'trips' && <div className="absolute left-0 w-1 h-6 bg-indigo-500 rounded-r-full" />}
              <Navigation size={20} />
            </button>

            <button
              onClick={() => setCurrentTab('refuels')}
              className={`w-12 h-12 rounded-2xl flex items-center justify-center transition cursor-pointer relative group ${
                currentTab === 'refuels' 
                  ? 'bg-indigo-600/10 text-indigo-400 border border-indigo-500/30' 
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
              title="Abastecimentos"
            >
              {currentTab === 'refuels' && <div className="absolute left-0 w-1 h-6 bg-indigo-500 rounded-r-full" />}
              <Fuel size={20} />
            </button>

            <button
              onClick={() => setCurrentTab('reports')}
              className={`w-12 h-12 rounded-2xl flex items-center justify-center transition cursor-pointer relative group ${
                currentTab === 'reports' 
                  ? 'bg-indigo-600/10 text-indigo-400 border border-indigo-500/30' 
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
              title="Relatórios Mensais"
            >
              {currentTab === 'reports' && <div className="absolute left-0 w-1 h-6 bg-indigo-500 rounded-r-full" />}
              <FileText size={20} />
            </button>
          </div>
        </div>

        {/* Sidebar bottom icons */}
        <div className="flex flex-col items-center gap-4">
          <button 
            onClick={() => setIsSettingsOpen(!isSettingsOpen)}
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
              isSettingsOpen ? 'bg-emerald-500/25 text-emerald-400' : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
            title="Dados do Veículo"
          >
            <Settings size={18} />
          </button>

          <button 
            disabled={isLoadingData || isSaving}
            onClick={handleManualRefresh}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            title="Sincronizar Planilha"
          >
            <RefreshCw size={16} className={isLoadingData ? 'animate-spin' : ''} />
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT PANE */}
      <div className="flex-1 flex flex-col min-h-screen overflow-x-hidden">
        {/* USER DESIGN SYSTEM HEADER BANNER */}
        <header className="bg-white dark:bg-[#090b15] border-b border-slate-205 dark:border-slate-850 sticky top-0 z-30 shadow-md py-5 px-4 md:px-8 transition-all">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
            
            {/* Title / Identity & Subtitle Pill */}
            <div>
              <h1 className="text-2xl md:text-3xl font-bold font-display tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                {getGreeting()}
                <span className="text-slate-300 dark:text-slate-700 font-light select-none">|</span>
                <span className="text-lg md:text-xl font-bold text-[#818cf8]">HelpDesk TI • Frotas</span>
              </h1>
              
              <div className="flex flex-col gap-2 mt-2">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 hidden sm:inline-block font-sans font-medium">
                    Monitorando e otimizando frotas e consumo em tempo real.
                  </span>
                  <span className="hidden sm:inline-block text-slate-300 dark:text-slate-700">•</span>
                  
                  {/* Visual state pill without Administrador suffix */}
                  <span className="inline-flex items-center gap-2 px-3 py-1 bg-violet-500/10 dark:bg-[#1d1e33] border border-violet-500/20 dark:border-[#313860] rounded-full text-xs font-semibold text-violet-700 dark:text-[#818cf8]">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Condutor: {user?.displayName || "Jefferson Andrade Silva"}
                  </span>
                </div>

                {/* Display active/selected vehicle directly below Condutor */}
                {savedVehicles.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-400 font-sans font-medium">Veículo Selecionado:</span>
                    {(() => {
                      const activeVehicle = savedVehicles.find(v => v.plate.toUpperCase() === activeSyncPlate.toUpperCase()) || savedVehicles[0];
                      return (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-500/10 dark:bg-emerald-500/5 border border-emerald-500/25 rounded-lg text-xs font-bold text-emerald-800 dark:text-emerald-400">
                          🚘 {activeVehicle.vehicle} — Placa: {activeVehicle.plate} ({activeVehicle.sector})
                        </span>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>

            {/* Config controls and action buttons on the right side */}
            <div className="flex items-center gap-2 sm:gap-3 text-xs font-sans shrink-0 self-end md:self-center">
              
              {/* Settings button */}
              <button 
                onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                className={`p-2.5 rounded-xl border transition cursor-pointer flex items-center gap-1.5 py-2 px-3.5 font-bold text-xs ${
                  isSettingsOpen 
                    ? 'bg-emerald-500 text-white border-emerald-500 shadow-md shadow-emerald-500/15 hover:bg-emerald-600' 
                    : 'text-slate-650 dark:text-slate-400 bg-transparent border-slate-205 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-850'
                }`}
                title="Dados do Veículo"
              >
                <Settings size={14} className={isSettingsOpen ? 'animate-spin' : ''} />
                <span className="hidden sm:inline">Dados do Veículo</span>
              </button>

              {/* Action + Lançar Button */}
              <button
                onClick={() => {
                  setCurrentTab(currentTab === 'dashboard' ? 'trips' : currentTab);
                  const el = document.getElementById('trip-form-main');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                className="py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-lg shadow-indigo-500/10 font-bold flex items-center gap-1.5 transition-all active:scale-[0.98]"
              >
                <span>+ Novo Registro</span>
              </button>

              {/* Profile banner & Sign out with left bar */}
              <div className="flex items-center gap-3 border-l border-slate-205 dark:border-slate-800 pl-3">
                {/* Dark Mode Slider Toggle exactly matching screenshot */}
                <div className="flex items-center gap-2 select-none border border-slate-205 dark:border-slate-800 rounded-xl py-1.5 px-3 bg-slate-50 dark:bg-slate-900 shadow-sm">
                  <Sun 
                    className={`transition-colors ${!darkMode ? "text-amber-500 font-bold" : "text-slate-400 dark:text-slate-600"}`} 
                    size={14} 
                    onClick={() => setDarkMode(false)}
                  />
                  <button
                    type="button"
                    onClick={() => setDarkMode(!darkMode)}
                    className={`relative inline-flex h-6 w-11 items-center p-1 cursor-pointer rounded-full transition-colors duration-300 ease-in-out focus:outline-none ${
                      darkMode ? "bg-violet-600" : "bg-slate-300"
                    }`}
                    title={darkMode ? "Mudar para Modo Claro" : "Mudar para Modo Escuro"}
                    role="switch"
                    aria-checked={darkMode}
                  >
                    <span
                      className={`${
                        darkMode ? "translate-x-5" : "translate-x-0"
                      } pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition duration-300 ease-in-out`}
                    />
                  </button>
                  <Moon 
                    className={`transition-colors ${darkMode ? "text-indigo-400 font-bold" : "text-slate-400 dark:text-slate-500"}`} 
                    size={14} 
                    onClick={() => setDarkMode(true)}
                  />
                </div>

                <button 
                  onClick={handleLogout}
                  title="Sair da Conta"
                  className="border border-rose-500/20 hover:bg-rose-500/10 text-rose-600 dark:text-rose-450 rounded-xl px-3 py-2 flex items-center gap-1.5 font-bold text-xs transition cursor-pointer h-[38px]"
                >
                  <LogOut size={13} />
                  <span>Sair</span>
                </button>
              </div>
            </div>

          </div>
        </header>

        {/* DROPDOWN COLLAPSIBLE SETTINGS MAP (VEHICLE METADATA) */}
        <AnimatePresence>
          {isSettingsOpen && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="bg-white dark:bg-[#0b0c16] border-b border-slate-205 dark:border-slate-850 transition-all font-sans overflow-hidden"
            >
              <div className="max-w-7xl mx-auto p-5 md:px-8">
                <form onSubmit={handleSaveSettings} className="flex flex-col gap-4 text-xs">
                  
                  {/* Saved Vehicles Horizontal List */}
                  <div className="flex gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 overflow-x-auto scrollbar-none items-center">
                    <span className="text-[10px] uppercase font-bold text-slate-400 shrink-0">Veículos Salvos: </span>
                    {savedVehicles.map(v => {
                      const isActive = v.plate.toUpperCase() === plate.trim().toUpperCase();
                      return (
                        <div 
                          key={v.id} 
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-all shrink-0 ${
                            isActive 
                              ? 'border border-indigo-400 dark:border-indigo-550 bg-indigo-50/50 dark:bg-indigo-950/20 shadow-sm' 
                              : 'border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/40'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => selectVehicle(v)}
                            className={`text-[10px] uppercase font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
                              isActive 
                                ? 'text-indigo-700 dark:text-indigo-400 font-bold' 
                                : 'text-slate-500 dark:text-slate-400 hover:text-indigo-600'
                            }`}
                          >
                            <Car size={13} />
                            <span>{v.plate}</span>
                          </button>
                          
                          {/* Default Star Indicator */}
                          {v.isDefault ? (
                            <span 
                              className="text-amber-500 cursor-help" 
                              title="Veículo Padrão (Carrega por padrão ao iniciar o sistema)"
                            >
                              <Star size={12} className="fill-amber-400 text-amber-500" />
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSetDefaultVehicle(v.id)}
                              className="text-slate-300 dark:text-slate-600 hover:text-amber-500 hover:scale-110 p-0.5 rounded transition cursor-pointer"
                              title="Definir como Veículo Padrão (Inicialização)"
                            >
                              <Star size={12} />
                            </button>
                          )}

                          {/* Botão para Excluir este veículo individualmente */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (window.confirm(`Deseja realmente excluir o veículo de placa ${v.plate} do cadastro?`)) {
                                removeVehicle(v.id);
                                setSettingsStatus({ type: 'success', message: `Veículo ${v.plate} excluído com sucesso!` });
                                setTimeout(() => setSettingsStatus({ type: null, message: '' }), 4000);
                              }
                            }}
                            className="text-slate-400 dark:text-slate-500 hover:text-rose-500 hover:scale-110 p-0.5 rounded transition cursor-pointer ml-0.5"
                            title="Excluir este veículo"
                          >
                            <X size={11} />
                          </button>
                        </div>
                      );
                    })}
                    
                    <button 
                      type="button"
                      onClick={() => {
                        setSector('');
                        setVehicle('');
                        setPlate('');
                        setAssetNumber('');
                        setSettingsStatus({ type: 'success', message: 'Campos limpos. Digite os dados do novo veículo para cadastrar.' });
                        setTimeout(() => setSettingsStatus({ type: null, message: '' }), 4000);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-indigo-600 hover:border-indigo-500 text-[10px] font-bold uppercase flex items-center gap-1 transition shrink-0 ml-1 cursor-pointer"
                    >
                      <Plus size={13} />
                      Adicionar Novo
                    </button>
                  </div>

                  {/* Status Banner */}
                  {settingsStatus.message && (
                    <div className={`p-3 rounded-xl border text-[11px] font-medium flex items-center gap-2 ${
                      settingsStatus.type === 'success' 
                        ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-550/20 text-emerald-800 dark:text-emerald-400' 
                        : 'bg-[#fef2f2] dark:bg-[#1c1212] border-rose-500/20 text-rose-800 dark:text-rose-400'
                    }`}>
                      {settingsStatus.type === 'success' ? <CheckCircle size={14} className="text-emerald-500" /> : <AlertTriangle size={14} className="text-rose-500" />}
                      <span>{settingsStatus.message}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                    <div className="space-y-1.5 col-span-1 md:col-span-2">
                      <div className="flex items-center gap-2">
                        <h4 className="font-semibold text-slate-905 dark:text-white text-[12px] flex items-center gap-1.5">
                          <Sliders size={14} className="text-indigo-500" />
                          Dados do Veículo Oficial
                        </h4>
                        
                        {/* Mode indicator badge */}
                        {savedVehicles.some(v => v.plate.toUpperCase() === plate.trim().toUpperCase()) ? (
                          <span className="px-2 py-0.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded-full text-[9px] font-bold uppercase tracking-wider">
                            ✏️ Editando Existente
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-indigo-500/10 text-indigo-600 dark:text-[#818cf8] border border-indigo-500/20 rounded-full text-[9px] font-bold uppercase tracking-wider">
                            ➕ Cadastrando Novo
                          </span>
                        )}

                        {/* Default label indicator inside form header */}
                        {savedVehicles.find(v => v.plate.toUpperCase() === plate.trim().toUpperCase())?.isDefault && (
                          <span className="px-2 py-0.5 bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded-full text-[9px] font-bold uppercase tracking-wider flex items-center gap-0.5">
                            ★ Padrão
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-450 dark:text-slate-500">Estes dados aparecerão no cabeçalho dos relatórios e na sincronização com os Diários de Bordo.</p>
                    </div>
                    
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 col-span-1 md:col-span-4">
                      {/* Setor */}
                      <div className="space-y-1">
                        <div className="flex justify-between items-center">
                          <label className="text-[10px] text-slate-550 dark:text-slate-405 font-bold uppercase tracking-wider">Setor / Departamento</label>
                          {sector.trim() && !/^[a-zA-Z0-9áàâãéèêíïóôõöúçñÁÀÂÃÉÈÍÏÓÔÕÖÚÇÑ\s\-\/\.\(\)]{3,60}$/.test(sector) && (
                            <span className="text-[9px] font-semibold text-rose-500">Formato inválido</span>
                          )}
                        </div>
                        <input 
                          type="text" 
                          required
                          value={sector}
                          onChange={(e) => setSector(e.target.value)}
                          placeholder="Ex: Secretaria de Saúde"
                          className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-1 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 transition-colors ${
                            sector && !/^[a-zA-Z0-9áàâãéèêíïóôõöúçñÁÀÂÃÉÈÍÏÓÔÕÖÚÇÑ\s\-\/\.\(\)]{3,60}$/.test(sector)
                              ? 'border-rose-500/50 dark:border-rose-500/30 ring-1 ring-rose-500/20'
                              : sector.trim().length >= 3 
                              ? 'border-emerald-500/40 dark:border-emerald-500/20'
                              : 'border-slate-205 dark:border-slate-800 focus:ring-indigo-500'
                          }`}
                        />
                        <span className="text-[9px] text-slate-400 block font-normal">Mín. 3 carac. (Ex: Saúde, Administração)</span>
                      </div>

                      {/* Veículo */}
                      <div className="space-y-1">
                        <div className="flex justify-between items-center">
                          <label className="text-[10px] text-slate-550 dark:text-slate-405 font-bold uppercase tracking-wider">Veículo Oficial</label>
                          {vehicle.trim() && !/^[a-zA-Z0-9áàâãéèêíïóôõöúçñÁÀÂÃÉÈÍÏÓÔÕÖÚÇÑ\s\-\.\/]{2,40}$/.test(vehicle) && (
                            <span className="text-[9px] font-semibold text-rose-500">Mínimo 2 caracteres</span>
                          )}
                        </div>
                        <input 
                          type="text" 
                          required
                          value={vehicle}
                          onChange={(e) => setVehicle(e.target.value)}
                          placeholder="Ex: Renault Kwid"
                          className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-1 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 transition-colors ${
                            vehicle && !/^[a-zA-Z0-9áàâãéèêíïóôõöúçñÁÀÂÃÉÈÍÏÓÔÕÖÚÇÑ\s\-\.\/]{2,40}$/.test(vehicle)
                              ? 'border-rose-500/50 dark:border-rose-500/30 ring-1 ring-rose-500/20'
                              : vehicle.trim().length >= 2
                              ? 'border-emerald-500/40 dark:border-emerald-500/20'
                              : 'border-slate-205 dark:border-slate-800 focus:ring-indigo-500'
                          }`}
                        />
                        <span className="text-[9px] text-slate-400 block font-normal">Marca e Modelo do Veículo</span>
                      </div>

                      {/* Placa */}
                      <div className="space-y-1">
                        <div className="flex justify-between items-center">
                          <label className="text-[10px] text-slate-550 dark:text-slate-405 font-bold uppercase tracking-wider">Placa</label>
                          {plate.trim() && !/^([a-zA-Z]{3}-?[0-9]{4}|[a-zA-Z]{3}[0-9][a-zA-Z][0-9]{2})$/.test(plate) && (
                            <span className="text-[9px] font-semibold text-rose-500">Formatos: AAA-1234, AAA1D23</span>
                          )}
                        </div>
                        <input 
                          type="text" 
                          required
                          value={plate}
                          onChange={(e) => setPlate(e.target.value.toUpperCase())}
                          placeholder="Ex: BCG-2E11"
                          className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-1 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 font-mono tracking-wider transition-colors ${
                            plate && !/^([a-zA-Z]{3}-?[0-9]{4}|[a-zA-Z]{3}[0-9][a-zA-Z][0-9]{2})$/.test(plate)
                              ? 'border-rose-500/50 dark:border-rose-500/30 ring-1 ring-rose-500/20'
                              : plate.trim() && /^([a-zA-Z]{3}-?[0-9]{4}|[a-zA-Z]{3}[0-9][a-zA-Z][0-9]{2})$/.test(plate)
                              ? 'border-emerald-500/40 dark:border-emerald-500/20'
                              : 'border-slate-205 dark:border-slate-800 focus:ring-indigo-500'
                          }`}
                        />
                        <span className="text-[9px] text-slate-400 block font-normal">Ex: AAA-1234, AAA1234, AAA1D23</span>
                      </div>

                      {/* Patrimônio */}
                      <div className="space-y-1">
                        <div className="flex justify-between items-center">
                          <label className="text-[10px] text-slate-550 dark:text-slate-405 font-bold uppercase tracking-wider">Nº Patrimonial / Pref.</label>
                          {assetNumber.trim() && !/^[a-zA-Z0-9\-\.\/\s]{3,30}$/.test(assetNumber) && (
                            <span className="text-[9px] font-semibold text-rose-500">Mínimo 3 caracteres</span>
                          )}
                        </div>
                        <input 
                          type="text" 
                          required
                          value={assetNumber}
                          onChange={(e) => setAssetNumber(e.target.value.toUpperCase())}
                          placeholder="Ex: PMS-4015"
                          className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-1 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 font-mono tracking-wider transition-colors ${
                            assetNumber && !/^[a-zA-Z0-9\-\.\/\s]{3,30}$/.test(assetNumber)
                              ? 'border-rose-500/50 dark:border-rose-500/30 ring-1 ring-rose-500/20'
                              : assetNumber.trim().length >= 3
                              ? 'border-emerald-500/40 dark:border-emerald-500/20'
                              : 'border-slate-205 dark:border-slate-800 focus:ring-indigo-500'
                          }`}
                        />
                        <span className="text-[9px] text-slate-400 block font-normal">Identificador (Ex: PMS-4015, PM-PL-9025)</span>
                      </div>
                    </div>
                    
                    {/* Action buttons list */}
                    <div className="col-span-1 md:col-span-4 flex flex-col sm:flex-row justify-end gap-3 pt-3 items-center border-t border-slate-100 dark:border-slate-900">
                      
                      <div className="flex gap-2 w-full sm:w-auto justify-end">
                        <button 
                          type="button" 
                          onClick={() => setIsSettingsOpen(false)}
                          className="py-1.5 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-750 text-slate-650 dark:text-slate-300 font-bold rounded-xl transition text-xs cursor-pointer"
                        >
                          Fechar Painel
                        </button>
                        
                        <button 
                          type="button"
                          onClick={() => handleSaveSettings()}
                          className="py-1.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition flex items-center gap-1.5 text-xs shadow-md shadow-indigo-600/15 cursor-pointer"
                        >
                          <Check size={13} />
                          Salvar Veículo / Atualizar
                        </button>
                      </div>
                    </div>
                  </div>
                </form>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* HORIZONTAL MOBILE NAVIGATION (VISIBLE ONLY ON MOBILE VIEWPORTS) */}
        <nav className="md:hidden bg-white dark:bg-[#0c0d17] border-b border-slate-200 dark:border-slate-850 sticky top-[77px] z-20 shadow-md">
          <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between gap-1 overflow-x-auto scrollbar-none">
            <button
              onClick={() => setCurrentTab('dashboard')}
              className={`flex items-center gap-1.5 py-2 px-3.5 rounded-xl font-bold text-xs transition whitespace-nowrap cursor-pointer ${
                currentTab === 'dashboard' 
                  ? 'bg-indigo-600 text-white shadow' 
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-850'
              }`}
            >
              <Compass size={13} />
              Painel Geral
            </button>
            <button
              onClick={() => setCurrentTab('trips')}
              className={`flex items-center gap-1.5 py-2 px-3.5 rounded-xl font-bold text-xs transition whitespace-nowrap cursor-pointer ${
                currentTab === 'trips' 
                  ? 'bg-indigo-600 text-white shadow' 
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-850'
              }`}
            >
              <Navigation size={13} />
              Viagens
            </button>
            <button
              onClick={() => setCurrentTab('refuels')}
              className={`flex items-center gap-1.5 py-2 px-3.5 rounded-xl font-bold text-xs transition whitespace-nowrap cursor-pointer ${
                currentTab === 'refuels' 
                  ? 'bg-indigo-600 text-white shadow' 
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-850'
              }`}
            >
              <Fuel size={13} />
              Abastecer
            </button>
            <button
              onClick={() => setCurrentTab('reports')}
              className={`flex items-center gap-1.5 py-2 px-3.5 rounded-xl font-bold text-xs transition whitespace-nowrap cursor-pointer ${
                currentTab === 'reports' 
                  ? 'bg-indigo-600 text-white shadow' 
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-850'
              }`}
            >
              <FileText size={13} />
              Relatórios
            </button>
          </div>
        </nav>

      {/* ACTIVE ACTION POPUP BANNER (DURING SAVING OR RETRIEVING) */}
      <AnimatePresence>
        {(isSaving || isLoadingData) && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-24 left-1/2 transform -translate-x-1/2 z-50 pointer-events-none"
          >
            <div className="bg-slate-900 text-white py-2 px-4 rounded-full shadow-2xl flex items-center gap-2.5 text-[10px] font-bold font-mono uppercase tracking-widest border border-slate-755">
              <RefreshCw size={12} className="animate-spin text-blue-400" />
              <span>
                {isSaving ? 'Gravando no Google Sheets...' : 'Sincronizando Banco de Dados...'}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MAIN LAYOUT WRAPPER */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 pb-12">
        {syncError && (
          <div className="mb-6 p-4 bg-amber-500/10 text-amber-700 dark:text-amber-300 rounded-2xl border border-amber-500/20 text-xs flex justify-between items-center shadow-lg">
            <span className="flex items-center gap-2">⚠️ {syncError}</span>
            <button 
              onClick={handleManualRefresh}
              className="font-bold underline cursor-pointer hover:text-amber-800 dark:hover:text-amber-100 font-sans ml-4 transition-colors"
            >
              Recarregar Conexão
            </button>
          </div>
        )}

        <div className="animate-fade-in">
          {currentTab === 'dashboard' && (
            <DashboardStats 
              trips={trips} 
              refuels={refuels} 
              onNavigate={setCurrentTab}
            />
          )}

          {currentTab === 'trips' && (
            <TripSection 
              trips={trips} 
              refuels={refuels}
              savedVehicles={savedVehicles}
              activePlate={activeSyncPlate}
              onSelectVehicle={selectVehicle}
              onAddTrip={handleAddTrip} 
              onEditTrip={handleEditTrip}
              onDeleteTrip={handleDeleteTrip}
              onRefreshTrips={handleRefreshData}
              isLoading={isLoadingData}
            />
          )}

          {currentTab === 'refuels' && (
            <RefuelSection 
              refuels={refuels} 
              onAddRefuel={handleAddRefuel} 
              onDeleteRefuel={handleDeleteRefuel}
            />
          )}

          {currentTab === 'reports' && (
            <ReportSection 
              trips={trips} 
              refuels={refuels} 
              spreadsheetId={spreadsheetId}
              accessToken={token}
            />
          )}
        </div>
      </main>

      {/* FOOTER BAR BRAND */}
      <footer className="bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-900 text-slate-450 dark:text-slate-500 py-6 shrink-0 select-none transition-colors">
        <div className="max-w-7xl mx-auto px-4 md:px-6 flex flex-col md:flex-row justify-between items-center text-[10px] uppercase tracking-widest gap-4">
          <div>Suporte Oficial de Frotas • Santo Antônio da Platina</div>
          <div className="flex items-center gap-4">
            {spreadsheetId && (
              <a 
                href={getSpreadsheetUrl(spreadsheetId)} 
                target="_blank" 
                rel="noreferrer"
                className="text-blue-600 dark:text-blue-400 hover:underline transition-colors lowercase tracking-normal font-sans text-xs font-semibold"
              >
                abrir planilha do google drive ↗
              </a>
            )}
            <span className="text-slate-300 dark:text-slate-800">|</span>
            <div className="flex items-center gap-1.5 text-slate-655 dark:text-slate-500">
              <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse" />
              Sincronização Ativa
            </div>
          </div>
        </div>
      </footer>
      </div>
    </div>
  );
}
