import { useState, FormEvent, useEffect } from 'react';
import { motion } from 'motion/react';
import { Trip, Refuel, VehicleInfo } from '../types';
import { Navigation, Search, Trash2, Calendar, User, Compass, AlertCircle, Sparkles, Clock, RefreshCw, Edit2, X } from 'lucide-react';
import { formatDateBR } from '../utils/dateHelpers';

interface TripSectionProps {
  trips: Trip[];
  refuels?: Refuel[];
  savedVehicles: VehicleInfo[];
  activePlate: string;
  onSelectVehicle: (v: VehicleInfo) => void;
  onAddTrip: (trip: Omit<Trip, 'id' | 'distance'>) => Promise<void>;
  onEditTrip?: (id: string, trip: Omit<Trip, 'id' | 'distance'>) => Promise<void>;
  onDeleteTrip: (id: string) => Promise<void>;
  onRefreshTrips?: () => Promise<void>;
  isLoading?: boolean;
}

export default function TripSection({ 
  trips, 
  refuels = [], 
  savedVehicles = [],
  activePlate,
  onSelectVehicle,
  onAddTrip, 
  onEditTrip,
  onDeleteTrip,
  onRefreshTrips,
  isLoading = false
}: TripSectionProps) {
  // Form State
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10)); // Data Saída
  const [time, setTime] = useState(new Date().toTimeString().slice(0, 5)); // Hora Saída
  const [startKm, setStartKm] = useState<number | ''>(''); // KM Inicial
  const [purpose, setPurpose] = useState('Atendimento Geral / Serviços'); // Motivo

  const [arrivalDate, setArrivalDate] = useState(new Date().toISOString().slice(0, 10)); // Data Chegada
  const [arrivalTime, setArrivalTime] = useState(new Date().toTimeString().slice(0, 5)); // Hora Chegada
  const [endKm, setEndKm] = useState<number | ''>(''); // KM Final
  const [driver, setDriver] = useState(() => localStorage.getItem('last_driver') || ''); // Motorista
  const [notes, setNotes] = useState(''); // Observação

  // UI State
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [search, setSearch] = useState('');

  // Default purpose options for Municipality fleet logs
  const purposes = [
    'Atendimento Geral / Serviços',
    'Transporte de Pacientes (Saúde)',
    'Ronda Preventiva',
    'Vistoria de Obras / Vias',
    'Manutenção Preventiva / Testes',
    'Viagem Administrativa',
    'Outros'
  ];

  // Handle addition or edit
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!driver.trim()) {
      setError('Por favor, informe o nome do Motorista.');
      return;
    }

    if (!purpose.trim()) {
      setError('Por favor, informe o Motivo da viagem.');
      return;
    }

    if (startKm === '' || endKm === '') {
      setError('Informe a quilometragem inicial e final.');
      return;
    }

    const startVal = Number(startKm);
    const endVal = Number(endKm);

    if (startVal < 0 || endVal < 0) {
      setError('A quilometragem não deve ser menor que zero.');
      return;
    }

    setIsSubmitting(true);
    try {
      const tripData = {
        date,
        time,
        startKm: startVal,
        purpose,
        arrivalDate,
        arrivalTime,
        endKm: endVal,
        driver,
        notes
      };

      if (editingTripId && onEditTrip) {
        await onEditTrip(editingTripId, tripData);
        setEditingTripId(null);
      } else {
        await onAddTrip(tripData);
      }

      // Save driver name to simplify subsequent entries
      localStorage.setItem('last_driver', driver);

      // Reset form fields
      setEndKm('');
      setNotes('');
      // Suggest the last endKm as the next startKm
      setStartKm(endVal);
      
      // Update default times for next input
      setDate(new Date().toISOString().slice(0, 10));
      setTime(new Date().toTimeString().slice(0, 5));
      setArrivalDate(new Date().toISOString().slice(0, 10));
      setArrivalTime(new Date().toTimeString().slice(0, 5));
    } catch (err: any) {
      setError(err.message || 'Falha ao salvar a viagem. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Helper to obtain the endKm of the latest trip chronologically
  const getLastTripEndKm = (excludeTripId?: string | null): number => {
    let validTrips = trips;
    if (excludeTripId) {
      validTrips = trips.filter(t => t.id !== excludeTripId);
    }
    if (!validTrips || validTrips.length === 0) return 0;
    const sorted = [...validTrips].sort((a, b) => {
      const dateTimeA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
      const dateTimeB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
      return dateTimeA - dateTimeB;
    });
    const lastTrip = sorted[sorted.length - 1];
    return lastTrip ? lastTrip.endKm : 0;
  };

  const handleEditStart = (trip: Trip) => {
    setEditingTripId(trip.id);
    setDate(trip.date);
    setTime(trip.time);
    setStartKm(trip.startKm);
    setPurpose(trip.purpose);
    setArrivalDate(trip.arrivalDate || trip.date);
    setArrivalTime(trip.arrivalTime || trip.time);
    setEndKm(trip.endKm);
    setDriver(trip.driver);
    setNotes(trip.notes || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingTripId(null);
    setEndKm('');
    setNotes('');
    setStartKm(getLastTripEndKm());
    setDate(new Date().toISOString().slice(0, 10));
    setTime(new Date().toTimeString().slice(0, 5));
    setArrivalDate(new Date().toISOString().slice(0, 10));
    setArrivalTime(new Date().toTimeString().slice(0, 5));
    setError('');
  };

  // Safe deletion with confirmation
  const handleDelete = async (trip: Trip) => {
    const message = `Deseja realmente excluir a viagem de Saída ${formatDateBR(trip.date)} (Km ${trip.startKm}) para Chegada Km ${trip.endKm} do Motorista ${trip.driver}?`;
    if (window.confirm(message)) {
      await onDeleteTrip(trip.id);
    }
  };

  // Auto fill previous Km as initial Km
  const handleAutoFillKm = () => {
    let maxKm = 0;
    if (trips.length > 0) {
      const maxTripKm = Math.max(...trips.map(t => t.endKm), ...trips.map(t => t.startKm));
      maxKm = Math.max(maxKm, maxTripKm);
    }
    if (refuels && refuels.length > 0) {
      const maxRefuelKm = Math.max(...refuels.map(r => r.currentKm));
      maxKm = Math.max(maxKm, maxRefuelKm);
    }
    if (maxKm > 0) {
      setStartKm(maxKm);
    }
  };

  // Filters
  const filteredTrips = trips.filter(trip => 
    trip.purpose.toLowerCase().includes(search.toLowerCase()) ||
    trip.driver.toLowerCase().includes(search.toLowerCase()) ||
    (trip.notes && trip.notes.toLowerCase().includes(search.toLowerCase()))
  ).sort((a, b) => new Date(b.date + 'T' + b.time).getTime() - new Date(a.date + 'T' + a.time).getTime());

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 font-sans text-slate-800 dark:text-slate-200">
      {/* Create Trip Form Section */}
      <div className="lg:col-span-1 space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
          <div className="bg-slate-50 dark:bg-slate-900 px-5 py-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80">
            <h3 className="font-display font-bold text-sm tracking-wide flex items-center gap-2 text-slate-900 dark:text-white">
              <Navigation size={18} className="text-blue-500 dark:text-blue-450" />
              {editingTripId ? 'Edição de Viagem' : 'Lançamento Diário de Bordo'}
            </h3>
            {(trips.length > 0 || (refuels && refuels.length > 0)) && !editingTripId && (
              <button 
                type="button"
                onClick={handleAutoFillKm}
                title="Puxar km final da última viagem ou abastecimento"
                className="text-[10px] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-blue-650 dark:text-blue-400 font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition-all cursor-pointer"
              >
                <Sparkles size={10} />
                Puxar KM Atual
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-5 text-xs">
            {error && (
              <div className="bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 p-3 rounded-xl flex items-center gap-2 font-semibold">
                <AlertCircle size={16} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* SELEÇÃO DO VEÍCULO OFICIAL */}
            {savedVehicles && savedVehicles.length > 0 && (
              <div className="p-3 bg-emerald-500/5 dark:bg-emerald-500/5 border border-emerald-500/10 dark:border-emerald-500/20 rounded-xl space-y-2">
                <div className="flex items-center gap-1.5 pb-1 border-b border-emerald-500/15">
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></div>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold uppercase tracking-widest block">Veículo Ativo p/ Lançamento</span>
                </div>
                <div className="relative">
                  <select 
                    value={activePlate}
                    onChange={(e) => {
                      const target = savedVehicles.find(v => v.plate === e.target.value);
                      if (target) {
                        onSelectVehicle(target);
                      }
                    }}
                    className="w-full py-1.5 px-2 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-bold leading-tight focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                  >
                    {savedVehicles.map(v => (
                      <option key={v.id} value={v.plate}>
                        {v.vehicle} [{v.plate}] ({v.sector})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* SEÇÃO SAÍDA */}
            <div className="p-3.5 bg-sky-500/5 dark:bg-slate-950/40 rounded-xl border border-sky-500/10 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between border-b border-sky-500/10 dark:border-slate-800 pb-1.5">
                <span className="text-[10px] text-sky-700 dark:text-sky-400 font-bold uppercase tracking-widest block">1. SAÍDA DE TURNO</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider block">Data Saída</label>
                  <div className="relative">
                    <Calendar size={13} className="absolute left-2.5 top-2.5 text-slate-550 dark:text-slate-400" />
                    <input 
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full pl-8 pr-2 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-[11px]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider block">Hora Saída</label>
                  <div className="relative">
                    <Clock size={13} className="absolute left-2.5 top-2.5 text-slate-555 dark:text-slate-400" />
                    <input 
                      type="time"
                      required
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      className="w-full pl-8 pr-2 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-[11px]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider block">Km Inicial</label>
                    <button
                      type="button"
                      onClick={handleAutoFillKm}
                      className="text-[9px] text-blue-600 dark:text-blue-400 hover:underline hover:text-blue-700 font-bold flex items-center gap-0.5 cursor-pointer"
                      title="Puxar o KM mais recente registrado para este veículo"
                    >
                      <Sparkles size={8} />
                      Puxar KM
                    </button>
                  </div>
                  <div className="relative">
                    <Compass size={13} className="absolute left-2.5 top-2.5 text-slate-555 dark:text-slate-400" />
                    <input 
                      type="number"
                      required
                      placeholder="Km Inicial"
                      value={startKm}
                      onChange={(e) => setStartKm(e.target.value === '' ? '' : Number(e.target.value))}
                      className="w-full pl-8 pr-2 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider block">Finalidade</label>
                  <select 
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    className="w-full py-2 px-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-705 dark:text-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium"
                  >
                    {purposes.map(p => (
                      <option key={p} value={p} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">{p}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* SEÇÃO CHEGADA */}
            <div className="p-3.5 bg-indigo-500/5 dark:bg-slate-950/40 rounded-xl border border-indigo-505/10 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between border-b border-indigo-500/10 dark:border-slate-800 pb-1.5">
                <span className="text-[10px] text-indigo-700 dark:text-indigo-400 font-bold uppercase tracking-widest block">2. RETORNO / CHEGADA</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider block">Data Retorno</label>
                  <div className="relative">
                    <Calendar size={13} className="absolute left-2.5 top-2.5 text-slate-555 dark:text-slate-400" />
                    <input 
                      type="date"
                      required
                      value={arrivalDate}
                      onChange={(e) => setArrivalDate(e.target.value)}
                      className="w-full pl-8 pr-2 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-[11px]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider block">Hora Retorno</label>
                  <div className="relative">
                    <Clock size={13} className="absolute left-2.5 top-2.5 text-slate-555 dark:text-slate-400" />
                    <input 
                      type="time"
                      required
                      value={arrivalTime}
                      onChange={(e) => setArrivalTime(e.target.value)}
                      className="w-full pl-8 pr-2 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-[11px]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider block">Km Final</label>
                  <div className="relative">
                    <Compass size={13} className="absolute left-2.5 top-2.5 text-slate-555 dark:text-slate-400" />
                    <input 
                      type="number"
                      required
                      placeholder="Km Final"
                      value={endKm}
                      onChange={(e) => setEndKm(e.target.value === '' ? '' : Number(e.target.value))}
                      className="w-full pl-8 pr-2 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider block">Motorista</label>
                  <div className="relative">
                    <User size={13} className="absolute left-2.5 top-2.5 text-slate-555 dark:text-slate-400" />
                    <input 
                      type="text"
                      required
                      placeholder="Nome do Condutor"
                      value={driver}
                      onChange={(e) => setDriver(e.target.value)}
                      className="w-full pl-8 pr-2 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Observações / ocorrências */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-widest block">Observações / Ocorrências (Opcional)</label>
              <textarea 
                placeholder="Exemplo: calibrado pneus, ar condicionado inoperante, abastecido, pedágios, etc."
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg placeholder-slate-400 dark:placeholder-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div className="flex gap-2 pt-2">
              {editingTripId && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={isSubmitting}
                  className="flex-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold py-2.5 px-4 rounded-xl shadow-sm cursor-pointer flex items-center justify-center gap-2 hover:translate-y-[-1px] transition-all duration-150 disabled:opacity-50"
                >
                  <X size={16} />
                  Cancelar
                </button>
              )}
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-[2] bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-xl shadow-lg shadow-blue-500/10 cursor-pointer flex items-center justify-center gap-2 hover:translate-y-[-1px] transition-all duration-150 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-450 dark:disabled:text-slate-500 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Gravando na Planilha...' : editingTripId ? 'Salvar Edição' : 'Salvar Diário de Bordo'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Trips list section */}
      <div className="lg:col-span-2 space-y-4">
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-4 flex flex-col h-full">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-3">
            <div className="flex items-center gap-3">
              <div>
                <h3 className="font-display font-bold text-slate-900 dark:text-white text-lg">Histórico (Diário de Bordo)</h3>
                <p className="text-slate-500 dark:text-slate-400 text-xs mt-0.5">Total de {filteredTrips.length} registros correspondentes</p>
              </div>
              {onRefreshTrips && (
                <button
                  onClick={onRefreshTrips}
                  disabled={isLoading}
                  title="Sincronizar dados da planilha"
                  className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors disabled:opacity-50"
                >
                  <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
                </button>
              )}
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-550 dark:text-slate-400" />
              <input 
                type="text"
                placeholder="Filtrar por motorista, motivo..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 pr-3 py-1.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg text-xs placeholder-slate-400 dark:placeholder-slate-600 w-full sm:w-56 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-x-auto min-h-[400px]">
            {filteredTrips.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-500 space-y-2 bg-slate-50 dark:bg-slate-950/20 rounded-xl border border-slate-150 dark:border-slate-850">
                <Navigation size={40} className="text-slate-300 dark:text-slate-800 animate-pulse" />
                <p className="text-xs">Nenhum registro de viagem encontrado para esta busca.</p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-405 text-[9px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-2">Data / Hora Saída</th>
                    <th className="py-3 px-2">Km Inicial / Final</th>
                    <th className="py-3 px-2">Distância</th>
                    <th className="py-3 px-2">Destinação / Motivo</th>
                    <th className="py-3 px-2">Data / Hora Retorno</th>
                    <th className="py-3 px-2">Motorista</th>
                    <th className="py-3 px-2 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-xs text-slate-600 dark:text-slate-300">
                  {filteredTrips.map((trip, idx) => (
                    <motion.tr 
                      key={trip.id}
                      initial={{ opacity: 0, y: 15 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.45) }}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/10 transition duration-155 ${editingTripId === trip.id ? 'bg-blue-50/50 dark:bg-blue-900/10 border-l-2 border-l-blue-500' : ''}`}
                    >
                      <td className="py-3 px-2 whitespace-nowrap">
                        <div className="font-bold text-slate-800 dark:text-slate-200">{formatDateBR(trip.date)}</div>
                        <div className="text-[10px] text-slate-450 mt-0.5">{trip.time}</div>
                      </td>
                      <td className="py-3 px-2 font-mono whitespace-nowrap">
                        <div className="text-[10px] text-slate-450">Ini: {trip.startKm} km</div>
                        <div className="font-bold text-slate-700 dark:text-slate-300 font-mono">Fim: {trip.endKm} km</div>
                      </td>
                      <td className="py-3 px-2">
                        <span className="inline-flex py-1 px-2.5 bg-blue-500/10 text-blue-600 dark:text-blue-405 border border-blue-500/20 font-bold font-mono text-xs rounded-full">
                           {trip.distance} km
                        </span>
                      </td>
                      <td className="py-3 px-2 max-w-[160px]">
                        <span className="block py-0.5 px-1.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-750 text-[9px] font-bold uppercase tracking-wider rounded-md mb-1 pb-0.5 w-max">
                          {trip.purpose}
                        </span>
                        {trip.notes && (
                          <p className="text-[10px] text-slate-450 dark:text-slate-500 truncate" title={trip.notes}>{trip.notes}</p>
                        )}
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap">
                        <div className="font-bold text-slate-800 dark:text-slate-200">
                          {trip.arrivalDate ? formatDateBR(trip.arrivalDate) : formatDateBR(trip.date)}
                        </div>
                        <div className="text-[10px] text-slate-450 mt-0.5">{trip.arrivalTime || trip.time}</div>
                      </td>
                      <td className="py-3 px-2 font-medium text-slate-800 dark:text-slate-250 uppercase whitespace-nowrap">
                        {trip.driver}
                      </td>
                      <td className="py-3 px-2 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {onEditTrip && (
                            <button
                              onClick={() => handleEditStart(trip)}
                              title="Editar viagem"
                              className="p-1.5 text-blue-600 hover:text-blue-500 hover:bg-blue-500/10 rounded-lg transition cursor-pointer"
                            >
                              <Edit2 size={13} />
                            </button>
                          )}
                          <button
                            onClick={() => handleDelete(trip)}
                            title="Excluir da planilha Google"
                            className="p-1.5 text-rose-600 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
