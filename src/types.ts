export interface VehicleInfo {
  id: string;
  sector: string;
  vehicle: string;
  plate: string;
  assetNumber: string;
  isDefault?: boolean;
}

export interface Trip {
  id: string; // unique, e.g. timestamp or uuid
  date: string; // YYYY-MM-DD (Data Saída)
  time: string; // HH:MM (Hora Saída)
  startKm: number; // KM Inicial
  purpose: string; // Motivo (SÁIDA)
  
  arrivalDate: string; // YYYY-MM-DD (Data Chegada)
  arrivalTime: string; // HH:MM (Hora Chegada)
  endKm: number; // KM Final
  distance: number; // endKm - startKm (Km Rodados)
  driver: string; // Motorista (CHEGADA)
  notes?: string; // Observações / ocorrências (CHEGADA)
}

export interface Refuel {
  id: string;
  date: string;
  currentKm: number;
  liters: number;
  pricePerLiter: number;
  totalCost: number; // liters * pricePerLiter
  fuelType: 'Gasolina' | 'Etanol' | 'Diesel' | 'GNV' | 'Outro';
  station?: string;
  isFullTank: boolean; // boolean if they filled up
}

export interface MonthlyReport {
  month: string; // YYYY-MM
  totalKm: number;
  totalLiters: number;
  totalCost: number;
  averageConsumptionKmL: number; // totalKm / totalLiters
  averageCostPerKm: number; // totalCost / totalKm
  averageFuelPrice: number; // totalCost / totalLiters
}
