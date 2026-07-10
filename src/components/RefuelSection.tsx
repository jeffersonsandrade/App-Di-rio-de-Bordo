import { useState, useEffect, FormEvent } from 'react';
import { motion } from 'motion/react';
import { Refuel } from '../types';
import { Fuel, Search, Trash2, Calendar, Compass, AlertCircle, Droplet } from 'lucide-react';
import { formatDateBR } from '../utils/dateHelpers';

interface RefuelSectionProps {
  refuels: Refuel[];
  onAddRefuel: (refuel: Omit<Refuel, 'id' | 'totalCost'>) => Promise<void>;
  onDeleteRefuel: (id: string) => Promise<void>;
}

export default function RefuelSection({ refuels, onAddRefuel, onDeleteRefuel }: RefuelSectionProps) {
  // Form State
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [currentKm, setCurrentKm] = useState<number | ''>('');
  const [liters, setLiters] = useState<number | ''>('');
  const [pricePerLiter, setPricePerLiter] = useState<number | ''>('');
  const [totalCost, setTotalCost] = useState<number | ''>('');
  const [fuelType, setFuelType] = useState<Refuel['fuelType']>('Gasolina');
  const [station, setStation] = useState('');
  const [isFullTank, setIsFullTank] = useState(true);

  // Calculation mode
  const [calcMode, setCalcMode] = useState<'liters' | 'cost'>('cost'); // cost means price & liters calculate cost

  // UI State
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [search, setSearch] = useState('');

  // Fuel options
  const fuelTypes: Refuel['fuelType'][] = ['Gasolina', 'Etanol', 'Diesel', 'GNV', 'Outro'];

  // Recalculations depending on inputs
  useEffect(() => {
    if (pricePerLiter !== '') {
      if (calcMode === 'cost' && liters !== '') {
        const calculatedCost = Number(pricePerLiter) * Number(liters);
        setTotalCost(parseFloat(calculatedCost.toFixed(2)));
      } else if (calcMode === 'liters' && totalCost !== '') {
        const calculatedLiters = Number(totalCost) / Number(pricePerLiter);
        setLiters(parseFloat(calculatedLiters.toFixed(2)));
      }
    }
  }, [liters, pricePerLiter, totalCost, calcMode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (currentKm === '' || liters === '' || pricePerLiter === '') {
      setError('Por favor, informe a quilometragem, os litros e o preço por litro.');
      return;
    }

    const kmVal = Number(currentKm);
    const litVal = Number(liters);
    const priceVal = Number(pricePerLiter);

    if (kmVal < 0 || litVal <= 0 || priceVal <= 0) {
      setError('Valores inválidos. Quilometragem deve ser positiva; litros e preço maiores que zero.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onAddRefuel({
        date,
        currentKm: kmVal,
        liters: litVal,
        pricePerLiter: priceVal,
        fuelType,
        station,
        isFullTank
      });

      // Reset
      setCurrentKm('');
      setLiters('');
      setPricePerLiter('');
      setTotalCost('');
      setStation('');
      setIsFullTank(true);
    } catch (err: any) {
      setError(err.message || 'Erro ao registrar abastecimento. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (refuel: Refuel) => {
    const costFormatted = refuel.totalCost.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const message = `Excluir o abastecimento de ${refuel.liters}L (${costFormatted}) realizado em ${formatDateBR(refuel.date)}?`;
    if (window.confirm(message)) {
      await onDeleteRefuel(refuel.id);
    }
  };

  // Sort refuels descending
  const filteredRefuels = refuels.filter(r => 
    r.fuelType.toLowerCase().includes(search.toLowerCase()) ||
    (r.station && r.station.toLowerCase().includes(search.toLowerCase()))
  ).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 font-sans text-slate-800 dark:text-slate-200">
      {/* Refueling Form Section */}
      <div className="lg:col-span-1 space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
          <div className="bg-slate-50 dark:bg-slate-900 px-5 py-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80">
            <h3 className="font-display font-bold text-sm tracking-wide flex items-center gap-2 text-slate-900 dark:text-white">
              <Fuel size={18} className="text-rose-500 dark:text-rose-450" />
              Lançar Abastecimento
            </h3>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
            {error && (
              <div className="bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 p-3 rounded-xl flex items-center gap-2 font-semibold">
                <AlertCircle size={16} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Date */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-slate-550 dark:text-slate-400 font-bold uppercase tracking-widest block">Data</label>
              <div className="relative">
                <Calendar size={14} className="absolute left-3 top-2.5 text-slate-550 dark:text-slate-400" />
                <input 
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500 font-mono"
                />
              </div>
            </div>

            {/* Current vehicle Km */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-slate-550 dark:text-slate-405 font-bold uppercase tracking-widest block">Quilometragem do Veículo (Km Atual)</label>
              <div className="relative">
                <Compass size={14} className="absolute left-3 top-2.5 text-slate-550 dark:text-slate-400" />
                <input 
                  type="number"
                  required
                  placeholder="Ex: 54100"
                  value={currentKm}
                  onChange={(e) => setCurrentKm(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full pl-9 pr-3 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-955 text-slate-800 dark:text-slate-200 rounded-lg placeholder-slate-400 dark:placeholder-slate-705 focus:outline-none focus:ring-1 focus:ring-rose-500 font-mono"
                />
              </div>
            </div>

            {/* Calculation Toggle buttons */}
            <div className="grid grid-cols-2 gap-2 bg-slate-105 dark:bg-slate-950 p-1.5 rounded-xl border border-slate-200 dark:border-slate-850">
              <button
                type="button"
                onClick={() => setCalcMode('cost')}
                className={`py-1.5 px-2 rounded-lg text-center font-bold text-[9px] uppercase tracking-wider transition duration-150 cursor-pointer ${calcMode === 'cost' ? 'bg-white dark:bg-slate-800 shadow text-rose-600 dark:text-rose-400 font-extrabold border border-rose-500/10' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-400'}`}
              >
                Preço & Litros
              </button>
              <button
                type="button"
                onClick={() => setCalcMode('liters')}
                className={`py-1.5 px-2 rounded-lg text-center font-bold text-[9px] uppercase tracking-wider transition duration-150 cursor-pointer ${calcMode === 'liters' ? 'bg-white dark:bg-slate-800 shadow text-rose-600 dark:text-rose-400 font-extrabold border border-rose-500/10' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-400'}`}
              >
                Preço & R$ Total
              </button>
            </div>

            {/* Price Per Liter */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-slate-550 dark:text-slate-405 font-bold uppercase tracking-widest block">Preço por Litro (R$/L)</label>
              <div className="relative">
                <div className="absolute left-3 top-2 text-slate-550 dark:text-slate-450 font-semibold font-mono text-[11px]">R$</div>
                <input 
                  type="number"
                  step="0.001"
                  required
                  placeholder="Ex: 5.69"
                  value={pricePerLiter}
                  onChange={(e) => setPricePerLiter(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full pl-9 pr-3 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-955 text-slate-800 dark:text-slate-200 rounded-lg placeholder-slate-400 dark:placeholder-slate-705 focus:outline-none focus:ring-1 focus:ring-rose-500 font-mono"
                />
              </div>
            </div>

            {/* Liters vs Total Cost based on calcMode */}
            {calcMode === 'cost' ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-550 dark:text-slate-405 font-bold uppercase tracking-widest block">Litros Abastecidos (L)</label>
                  <div className="relative">
                    <Droplet size={14} className="absolute left-3 top-2.5 text-slate-550 dark:text-slate-400" />
                    <input 
                      type="number"
                      step="0.01"
                      required
                      placeholder="Ex: 40.5"
                      value={liters}
                      onChange={(e) => setLiters(e.target.value === '' ? '' : Number(e.target.value))}
                      className="w-full pl-9 pr-3 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-955 text-slate-800 dark:text-slate-200 rounded-lg placeholder-slate-400 dark:placeholder-slate-705 focus:outline-none focus:ring-1 focus:ring-rose-500 font-mono"
                    />
                  </div>
                </div>

                <div className="p-3 bg-rose-500/5 rounded-xl border border-rose-500/10 flex justify-between items-center text-rose-600 dark:text-rose-400 font-semibold">
                  <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-405 font-bold">Custo Total Pago:</span>
                  <span className="font-mono font-bold text-sm text-rose-600 dark:text-rose-400">
                    R$ {totalCost !== '' ? Number(totalCost).toFixed(2) : '0.00'}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-550 dark:text-slate-405 font-bold uppercase tracking-widest block">Valor Total Pago (R$)</label>
                  <div className="relative">
                    <div className="absolute left-3 top-2 text-slate-550 dark:text-slate-450 font-semibold font-mono text-[11px]">R$</div>
                    <input 
                      type="number"
                      step="0.01"
                      required
                      placeholder="Ex: 200.00"
                      value={totalCost}
                      onChange={(e) => setTotalCost(e.target.value === '' ? '' : Number(e.target.value))}
                      className="w-full pl-9 pr-3 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-955 text-slate-800 dark:text-slate-200 rounded-lg placeholder-slate-400 dark:placeholder-slate-705 focus:outline-none focus:ring-1 focus:ring-rose-500 font-mono"
                    />
                  </div>
                </div>

                <div className="p-3 bg-rose-500/5 rounded-xl border border-rose-500/10 flex justify-between items-center text-rose-600 dark:text-rose-450 font-semibold font-mono">
                  <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-405 font-bold font-sans">Volume Abastecido:</span>
                  <span className="font-bold text-sm text-slate-800 dark:text-white">
                    {liters !== '' ? Number(liters).toFixed(2) : '0.00'} L
                  </span>
                </div>
              </>
            )}

            {/* Fuel Type & Fuel Station */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-550 dark:text-slate-405 font-bold uppercase tracking-widest block">Combustível</label>
                <select 
                  value={fuelType}
                  onChange={(e) => setFuelType(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-955 text-slate-705 dark:text-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500 font-medium font-sans"
                >
                  {fuelTypes.map(f => (
                    <option key={f} value={f} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">{f}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 font-sans">
                <label className="text-[10px] text-slate-550 dark:text-slate-405 font-bold uppercase tracking-widest block">Posto (Ex: Ipiranga)</label>
                <input 
                  type="text"
                  placeholder="Posto..."
                  value={station}
                  onChange={(e) => setStation(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-955 text-slate-800 dark:text-slate-200 rounded-lg placeholder-slate-400 dark:placeholder-slate-705 focus:outline-none focus:ring-1 focus:ring-rose-500"
                />
              </div>
            </div>

            {/* Full Tank checkbox */}
            <div className="flex items-start space-x-2.5 pt-1.5 pb-0.5">
              <input 
                type="checkbox"
                id="isFullTank"
                checked={isFullTank}
                onChange={(e) => setIsFullTank(e.target.checked)}
                className="w-4 h-4 text-rose-600 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded focus:ring-rose-500 shrink-0 mt-0.5 accent-rose-500 cursor-pointer"
              />
              <label htmlFor="isFullTank" className="text-[11px] text-slate-650 dark:text-slate-400 font-medium cursor-pointer select-none leading-relaxed">
                Encheu o Tanque? <span className="text-slate-450 dark:text-slate-550 block text-[10px] mt-0.5">Essencial para cálculo de consumo real e relatórios automáticos.</span>
              </label>
            </div>

            <button
               type="submit"
               disabled={isSubmitting}
               className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold py-2.5 px-4 rounded-xl shadow-lg shadow-rose-500/10 cursor-pointer flex items-center justify-center gap-2 hover:translate-y-[-1px] transition-all duration-150 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-450 dark:disabled:text-slate-500 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Salvando na Planilha...' : 'Salvar Abastecimento'}
            </button>
          </form>
        </div>
      </div>

      {/* Refueling List Section */}
      <div className="lg:col-span-2 space-y-4">
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-4 flex flex-col h-full">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-3">
            <div>
              <h3 className="font-display font-bold text-slate-900 dark:text-white text-lg">Histórico de Abastecimentos</h3>
              <p className="text-slate-500 dark:text-slate-400 text-xs mt-0.5 font-sans">Total de {filteredRefuels.length} abastecimentos no sistema</p>
            </div>

            {/* Search */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-550 dark:text-slate-400" />
              <input 
                type="text"
                placeholder="Filtrar por Posto, Combustível..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 pr-3 py-1.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg text-xs placeholder-slate-400 dark:placeholder-slate-600 w-full sm:w-56 focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-x-auto min-h-[400px]">
            {filteredRefuels.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-500 space-y-2 bg-slate-50 dark:bg-slate-955/20 rounded-xl border border-slate-150 dark:border-slate-850">
                <Fuel size={40} className="text-slate-300 dark:text-slate-800 animate-pulse" />
                <p className="text-xs">Nenhum registro de abastecimento encontrado.</p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-405 text-[10px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-2">Data</th>
                    <th className="py-3 px-2">Odômetro</th>
                    <th className="py-3 px-2">Tipo / Posto</th>
                    <th className="py-3 px-2">Quantidade</th>
                    <th className="py-3 px-2">Tanque</th>
                    <th className="py-3 px-2 text-right">Preço Total</th>
                    <th className="py-3 px-2 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-xs text-slate-600 dark:text-slate-350">
                  {filteredRefuels.map((refuel, idx) => (
                    <motion.tr 
                      key={refuel.id}
                      initial={{ opacity: 0, y: 15 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.45) }}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/10 transition duration-150"
                    >
                      <td className="py-3 px-2 font-mono whitespace-nowrap font-bold">
                        {formatDateBR(refuel.date)}
                      </td>
                      <td className="py-3 px-2 font-mono text-slate-850 dark:text-slate-300">
                        {refuel.currentKm.toLocaleString('pt-BR')} <span className="text-slate-400 text-[10px]">km</span>
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap">
                        <span className="inline-block py-0.5 px-2 bg-slate-100 dark:bg-slate-850 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-750 text-[10px] font-bold uppercase tracking-wider rounded">
                          {refuel.fuelType}
                        </span>
                        <p className="text-[10px] text-slate-450 dark:text-slate-500 font-sans mt-0.5">{refuel.station || 'Não informado'}</p>
                      </td>
                      <td className="py-3 px-2 font-mono text-slate-850 dark:text-slate-300 font-medium">
                        {refuel.liters.toFixed(2)} L
                      </td>
                      <td className="py-3 px-2">
                        {refuel.isFullTank ? (
                          <span className="inline-flex py-0.5 px-2.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-bold rounded-full">
                            Cheio
                          </span>
                        ) : (
                          <span className="inline-flex py-0.5 px-2.5 bg-slate-105 dark:bg-slate-850 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-750 text-[10px] font-medium rounded-full">
                            Parcial
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        <p>R$ {refuel.totalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                        <p className="text-[9px] text-slate-450 dark:text-slate-500 font-normal mt-0.5 font-mono">R$ {refuel.pricePerLiter.toFixed(3)}/L</p>
                      </td>
                      <td className="py-3 px-2 text-right">
                        <button
                          onClick={() => handleDelete(refuel)}
                          className="p-1 px-2 text-rose-600 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition cursor-pointer"
                          title="Excluir abastecimento da planilha"
                        >
                          <Trash2 size={13} />
                        </button>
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
