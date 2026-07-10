import { motion } from 'motion/react';
import { Trip, Refuel } from '../types';
import { Navigation, Compass, Fuel, TrendingUp, Calendar, AlertCircle, Gauge } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

import { formatDateBR } from '../utils/dateHelpers';

interface DashboardStatsProps {
  trips: Trip[];
  refuels: Refuel[];
  onNavigate: (tab: 'dashboard' | 'trips' | 'refuels' | 'reports') => void;
}

export default function DashboardStats({ trips, refuels, onNavigate }: DashboardStatsProps) {
  // Current KM: maximum odometer reading found
  const maxTripKm = trips.length > 0 ? Math.max(...trips.map(t => t.endKm)) : 0;
  const maxRefuelKm = refuels.length > 0 ? Math.max(...refuels.map(r => r.currentKm)) : 0;
  const currentOdometer = Math.max(maxTripKm, maxRefuelKm);

  // Total mileage driven
  const totalDistance = trips.reduce((acc, t) => acc + t.distance, 0);

  // Total fuel expense
  const totalSpent = refuels.reduce((acc, r) => acc + r.totalCost, 0);

  // Total liters refueled
  const totalLiters = refuels.reduce((acc, r) => acc + r.liters, 0);

  // Overall average consumption (km/L)
  const averageConsumption = totalLiters > 0 ? (totalDistance / totalLiters).toFixed(2) : '0.00';

  // Target of 14 km/L for 100% progress ring matching
  const targetKmPerLiter = 14;
  const numConsumption = parseFloat(averageConsumption) || 0;
  const efficiencyPercentage = numConsumption > 0 
    ? Math.min(Math.round((numConsumption / targetKmPerLiter) * 100), 100) 
    : 0;

  // Last 3 trips (sorted newest to oldest)
  const recentTrips = [...trips]
    .sort((a, b) => new Date(b.date + 'T' + b.time).getTime() - new Date(a.date + 'T' + a.time).getTime())
    .slice(0, 3);

  // Last 3 refuelings
  const recentRefuels = [...refuels]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 3);

  // Calculate quick metrics for the chart (spent per fuel type)
  const fuelTypeData: { [key: string]: number } = {};
  refuels.forEach(r => {
    fuelTypeData[r.fuelType] = (fuelTypeData[r.fuelType] || 0) + r.totalCost;
  });

  const chartData = Object.entries(fuelTypeData).map(([name, value]) => ({
    name,
    gasto: parseFloat(value.toFixed(2))
  }));

  // Empty states warning
  const isDatabaseEmpty = trips.length === 0 && refuels.length === 0;

  return (
    <div className="space-y-6 text-slate-800 dark:text-slate-200">
      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Viagens Ativas */}
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.05 }}
          className="bg-white dark:bg-[#0c0e1a] p-5 rounded-2xl border border-slate-200 dark:border-slate-850 shadow-xl flex items-center justify-between hover:border-slate-300 dark:hover:border-slate-750 transition-all cursor-pointer group"
          onClick={() => onNavigate('trips')}
        >
          <div className="flex items-center space-x-4">
            <div className="p-3 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 rounded-xl group-hover:scale-105 transition-transform duration-200">
              <Navigation size={22} className="animate-pulse" />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Viagens Registradas</p>
              <h3 className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-1">
                {trips.length}
              </h3>
              <p className="text-[9px] text-slate-550 dark:text-slate-400 mt-0.5">Distância total: {totalDistance.toLocaleString('pt-BR')} km</p>
            </div>
          </div>
        </motion.div>

        {/* Card 2: Abastecimentos finalizados */}
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
          className="bg-white dark:bg-[#0c0e1a] p-5 rounded-2xl border border-slate-200 dark:border-slate-850 shadow-xl flex items-center justify-between hover:border-slate-300 dark:hover:border-slate-750 transition-all cursor-pointer group"
          onClick={() => onNavigate('refuels')}
        >
          <div className="flex items-center space-x-4">
            <div className="p-3 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-xl group-hover:scale-105 transition-transform duration-200">
              <Fuel size={22} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest font-sans">Abastecimentos</p>
              <h3 className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                {refuels.length}
              </h3>
              <p className="text-[9px] text-slate-550 dark:text-slate-400 mt-0.5">Custo: R$ {totalSpent.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</p>
            </div>
          </div>
        </motion.div>

        {/* Card 3: SLA Compliance / Consumo circular gauge */}
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.15 }}
          className="bg-white dark:bg-[#0c0e1a] p-5 rounded-2xl border border-slate-200 dark:border-slate-850 shadow-xl flex items-center justify-between hover:border-slate-300 dark:hover:border-slate-750 transition-all group"
        >
          <div className="flex items-center space-x-4">
            {/* Custom high-tech circular progress metric */}
            <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
              <svg className="w-full h-full transform -rotate-90">
                <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="3" className="text-slate-100 dark:text-slate-850" fill="transparent" />
                <circle 
                  cx="24" 
                  cy="24" 
                  r="20" 
                  stroke="currentColor" 
                  strokeWidth="3" 
                  strokeDasharray={2 * Math.PI * 20} 
                  strokeDashoffset={2 * Math.PI * 20 * (1 - efficiencyPercentage / 100)} 
                  className="text-violet-500 dark:text-[#818cf8] transition-all duration-750 ease-out" 
                  fill="transparent" 
                />
              </svg>
              <div className="absolute flex items-center justify-center bg-violet-500/5 dark:bg-[#818cf8]/5 w-8 h-8 rounded-full group-hover:scale-110 transition-transform duration-200">
                <Gauge size={16} className="text-violet-600 dark:text-[#818cf8]" />
              </div>
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest font-sans">Média de Consumo</p>
              <h3 className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                {averageConsumption} <span className="text-xs font-sans text-slate-400 font-normal">km/L</span>
              </h3>
              <p className="text-[9px] text-slate-550 dark:text-slate-450">Eficiência de consumo: {efficiencyPercentage}% (Metas)</p>
            </div>
          </div>
        </motion.div>

        {/* Card 4: Connection status lights block */}
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.2 }}
          className="bg-[#fafbfe] dark:bg-[#070914]/80 p-5 rounded-2xl border border-slate-200 dark:border-[#21233d] shadow-xl flex flex-col justify-center space-y-2.5 transition-all"
        >
          <p className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Status Infraestrutura</p>
          <div className="space-y-1.5 w-full">
            <div className="flex items-center justify-between text-[11px] font-sans font-bold text-slate-600 dark:text-[#818cf8]">
              <span className="flex items-center gap-1.5 uppercase tracking-wider text-[10px]">● Banco Planilhas</span>
              <span className="text-emerald-500/90 font-mono text-[9px] font-bold">ONLINE</span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-sans font-bold text-slate-600 dark:text-[#818cf8]">
              <span className="flex items-center gap-1.5 uppercase tracking-wider text-[10px]">● Sincronismo API</span>
              <span className="text-emerald-500/90 font-mono text-[9px] font-bold">ATIVO</span>
            </div>
          </div>
        </motion.div>
      </div>

      {isDatabaseEmpty && (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="bg-blue-500/5 rounded-2xl p-6 border border-blue-500/20 flex items-start gap-4 relative overflow-hidden shadow-xl"
        >
          <AlertCircle className="text-blue-500 dark:text-blue-400 shrink-0 mt-0.5" size={22} />
          <div className="space-y-1 relative z-10 font-sans">
            <h4 className="font-semibold text-slate-900 dark:text-white text-sm">Diário de bordo operacional!</h4>
            <p className="text-slate-500 dark:text-slate-400 text-xs max-w-2xl leading-relaxed">
              Sua planilha oficial no Google Sheets foi inicializada. Insira os registros do diário ou abastecimentos para ver estatísticas do consumo.
            </p>
            <div className="pt-3 flex gap-3 flex-wrap">
              <button 
                onClick={() => onNavigate('trips')} 
                className="bg-blue-600 hover:bg-blue-750 text-white text-xs font-bold py-2 px-4 rounded-xl transition shadow-lg shadow-blue-500/15 cursor-pointer"
              >
                + Lançar Diário de Bordo
              </button>
              <button 
                onClick={() => onNavigate('refuels')} 
                className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-205 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold py-2 px-4 rounded-xl border border-slate-200 dark:border-slate-700 transition cursor-pointer"
              >
                + Registrar Abastecimento
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* Main Grid Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent logs */}
        <div className="lg:col-span-2 space-y-6">
          {/* Recent Trips Card */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800/80 pb-3">
              <h3 className="font-display font-bold text-slate-900 dark:text-white text-sm tracking-wide flex items-center gap-2">
                <Navigation size={18} className="text-blue-550 dark:text-blue-400" />
                Viagens Recentes (Diário de Bordo)
              </h3>
              <button 
                onClick={() => onNavigate('trips')} 
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-bold transition-colors cursor-pointer"
              >
                Visualizar todas
              </button>
            </div>

            {recentTrips.length === 0 ? (
              <p className="text-slate-400 text-xs py-8 text-center bg-slate-50 dark:bg-slate-950/40 rounded-xl border border-slate-150 dark:border-slate-850">Nenhuma viagem registrada ainda.</p>
            ) : (
              <div className="space-y-1 divide-y divide-slate-100 dark:divide-slate-850">
                {recentTrips.map(trip => (
                  <div key={trip.id} className="py-3 flex justify-between items-center hover:bg-slate-50 dark:hover:bg-slate-800/20 rounded-xl px-2 transition">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 uppercase">
                        {trip.driver}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-bold text-[10px] uppercase bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-750">
                          {trip.purpose}
                        </span>
                        <span>{formatDateBR(trip.date)}</span>
                        <span>•</span>
                        <span>Km {trip.startKm} → {trip.endKm}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="inline-block py-1 px-2.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 font-bold font-mono text-xs rounded-full">
                        +{trip.distance} km
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Refuels Card */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800/80 pb-3">
              <h3 className="font-display font-bold text-slate-900 dark:text-white text-sm tracking-wide flex items-center gap-2">
                <Fuel size={18} className="text-rose-500 dark:text-rose-450" />
                Abastecimentos Recentes
              </h3>
              <button 
                onClick={() => onNavigate('refuels')} 
                className="text-xs text-rose-600 dark:text-rose-400 hover:underline font-bold transition-colors cursor-pointer"
              >
                Visualizar todos
              </button>
            </div>

            {recentRefuels.length === 0 ? (
              <p className="text-slate-400 text-xs py-8 text-center bg-slate-50 dark:bg-slate-950/40 rounded-xl border border-slate-150 dark:border-slate-850">Nenhum abastecimento registrado ainda.</p>
            ) : (
              <div className="space-y-1 divide-y divide-slate-100 dark:divide-slate-850">
                {recentRefuels.map(refuel => (
                  <div key={refuel.id} className="py-3 flex justify-between items-center hover:bg-slate-50 dark:hover:bg-slate-800/20 rounded-xl px-2 transition">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {refuel.station || 'Posto de Combustível'} 
                        <span className="ml-2.5 text-[9px] font-bold uppercase py-0.5 px-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-750 rounded">
                          {refuel.fuelType}
                        </span>
                      </p>
                      <div className="flex gap-2 text-xs text-slate-500">
                        <span>{formatDateBR(refuel.date)}</span>
                        <span>•</span>
                        <span>{refuel.liters.toFixed(1)} L</span>
                        <span>•</span>
                        {refuel.isFullTank && <span className="text-emerald-600 dark:text-emerald-450 font-bold">Tanque Cheio</span>}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="block font-bold font-mono text-sm text-slate-900 dark:text-slate-200">
                        R$ {refuel.totalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        R$ {refuel.pricePerLiter.toFixed(2)}/L
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Distribution / Cost Chart */}
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl h-full flex flex-col justify-between">
            <div className="space-y-1 pb-4">
              <h3 className="font-display font-bold text-slate-900 dark:text-white text-sm tracking-wide">Divisão de Custos</h3>
              <p className="text-xs text-slate-400">Distribuição financeira por tipo de combustível</p>
            </div>

            {chartData.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-10 bg-slate-50 dark:bg-slate-950/40 rounded-xl border border-slate-150 dark:border-slate-850">
                <Fuel size={36} className="text-slate-300 dark:text-slate-800 mb-2" />
                <p className="text-slate-400 text-xs text-center px-4">Sem dados para desenhar o gráfico.</p>
              </div>
            ) : (
              <div className="h-64 flex-1">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" className="dark:stroke-slate-800" />
                    <XAxis dataKey="name" fontSize={10} stroke="#64748b" tickLine={false} />
                    <YAxis fontSize={10} stroke="#64748b" tickLine={false} />
                    <Tooltip 
                      formatter={(value) => [`R$ ${Number(value).toFixed(2)}`, 'Gasto']}
                      contentStyle={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #cbd5e1', color: '#0f172a' }}
                      labelStyle={{ color: '#64748b', fontWeight: 'bold' }}
                    />
                    <Bar dataKey="gasto" fill="#3b82f6" radius={[6, 6, 0, 0]} barSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="border-t border-slate-100 dark:border-slate-800 pt-4 mt-4">
              <button 
                onClick={() => onNavigate('reports')}
                className="w-full text-center text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 font-bold py-1 transition-colors cursor-pointer"
              >
                Gerar Relatórios Mensais Detalhados
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
