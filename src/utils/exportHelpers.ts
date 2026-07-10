import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Trip, Refuel, MonthlyReport } from '../types';
// @ts-ignore
import logoPmsap from '../logo_pmsap.jpeg';

const getFullLogoUrl = (): string => {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (!logoPmsap) return "https://upload.wikimedia.org/wikipedia/commons/thumb/e/ef/Bras%C3%A3o_de_Santo_Ant%C3%B4nio_da_Platina.svg/300px-Bras%C3%A3o_de_Santo_Ant%C3%B4nio_da_Platina.svg.png";
  if (logoPmsap.startsWith('http')) {
    return logoPmsap;
  }
  return `${origin}${logoPmsap.startsWith('/') ? '' : '/'}${logoPmsap}`;
};

/**
 * Helper to fetch settings from localStorage
 */
function getDbSettings() {
  return {
    sector: localStorage.getItem('db_sector') || 'Não Configurado',
    vehicle: localStorage.getItem('db_vehicle') || 'Não Configurado',
    plate: localStorage.getItem('db_plate') || 'Não Configurado',
    assetNumber: localStorage.getItem('db_assetNumber') || 'Não Configurado'
  };
}

/**
 * Helper to convert image URL to base64 for jsPDF without cross-origin issues
 */
export function loadImageToBase64(url: string): Promise<string> {
  const fallbackUrl = "https://upload.wikimedia.org/wikipedia/commons/thumb/e/ef/Bras%C3%A3o_de_Santo_Ant%C3%B4nio_da_Platina.svg/300px-Bras%C3%A3o_de_Santo_Ant%C3%B4nio_da_Platina.svg.png";
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      // If the image loaded but is empty (0 size), recurse to fallback
      if (img.naturalWidth === 0 || img.naturalHeight === 0) {
        if (url !== fallbackUrl) {
          loadImageToBase64(fallbackUrl).then(resolve);
        } else {
          resolve("");
        }
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        try {
          resolve(canvas.toDataURL('image/png'));
          return;
        } catch (e) {
          console.error("Base64 conversion failed:", e);
        }
      }
      resolve("");
    };
    img.onerror = () => {
      if (url !== fallbackUrl) {
        loadImageToBase64(fallbackUrl).then(resolve);
      } else {
        resolve("");
      }
    };
    img.src = url;
  });
}

/**
 * Exports data to a beautifully structured XLSX file with multiple sheets matching the official layout.
 */
export function exportToExcel(trips: Trip[], refuels: Refuel[], reports: MonthlyReport[]) {
  const wb = XLSX.utils.book_new();
  const settings = getDbSettings();

  const sector = settings.sector;
  const vehicle = settings.vehicle;
  const plate = settings.plate;
  const assetNumber = settings.assetNumber;

  // Assembly of AoA (Array of Arrays) for the visual "Diário de Bordo" layout
  const metadataValues = [
    [`=IMAGE("${getFullLogoUrl()}")`, "PREFEITURA MUNICIPAL DE SANTO ANTÔNIO DA PLATINA - PR", "", "", "", "", "", "", "", "", ""],
    ["", "DEPARTAMENTO MUNICIPAL DE FROTA OFICIAL", "", "", "", "", "", "", "", "", ""],
    ["DIÁRIO DE BORDO", "", "", "", "", "", "", "", "", "", ""],
    ["", "", "", "", "", "", "", "", "", "", ""],
    [`SETOR: ${sector}`, "", "", `VEÍCULO: ${vehicle}`, "", "", `PLACA: ${plate}`, "", `Nº PATRIMONIAL: ${assetNumber}`, "", ""],
    ["SÁIDA", "", "", "MOTIVO", "CHEGADA", "", "", "MOTORISTA", "OBSERVAÇÕES (ocorrências)", "KM RODADOS", "ID DE REGISTRO"],
    ["DATA", "HORÁRIO", "KM INICIAL", "", "DATA", "HORÁRIO", "KM FINAL", "", "", "", ""]
  ];

  const tripsRows = trips.map(t => [
    t.date,
    t.time,
    t.startKm.toString(),
    t.purpose,
    t.arrivalDate || t.date,
    t.arrivalTime || t.time,
    t.endKm.toString(),
    t.driver,
    t.notes || "",
    t.distance.toString(),
    t.id
  ]);

  const aoaData = [...metadataValues, ...tripsRows];
  
  // Empty line and signature row
  aoaData.push([]);
  aoaData.push(["Assinatura do Responsável pelo Setor: __________________________________________________"]);

  const tripsWS = XLSX.utils.aoa_to_sheet(aoaData);

  // Apply visual cell merges
  tripsWS['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } }, // Col A Rows 1-2 merged for logo
    { s: { r: 0, c: 1 }, e: { r: 0, c: 10 } }, // Col B-K Row 1
    { s: { r: 1, c: 1 }, e: { r: 1, c: 10 } }, // Col B-K Row 2
    { s: { r: 2, c: 0 }, e: { r: 2, c: 10 } }, // Col A-K Row 3
    
    // Metadata row merges:
    { s: { r: 4, c: 0 }, e: { r: 4, c: 2 } }, // SETOR
    { s: { r: 4, c: 3 }, e: { r: 4, c: 5 } }, // VEÍCULO
    { s: { r: 4, c: 6 }, e: { r: 4, c: 7 } }, // PLACA
    { s: { r: 4, c: 8 }, e: { r: 4, c: 10 } }, // Nº PATRIMONIAL
    
    // Double headers group merges:
    { s: { r: 5, c: 0 }, e: { r: 5, c: 2 } }, // SÁIDA spans A6:C6
    { s: { r: 5, c: 3 }, e: { r: 6, c: 3 } }, // MOTIVO spans D6:D7
    { s: { r: 5, c: 4 }, e: { r: 5, c: 6 } }, // CHEGADA spans E6:G6
    { s: { r: 5, c: 7 }, e: { r: 6, c: 7 } }, // MOTORISTA spans H6:H7
    { s: { r: 5, c: 8 }, e: { r: 6, c: 8 } }, // OBSERVAÇÃO spans I6:I7
    { s: { r: 5, c: 9 }, e: { r: 6, c: 9 } }, // KM RODADOS spans J6:J7
    { s: { r: 5, c: 10 }, e: { r: 6, c: 10 } } // ID spans K6:K7
  ];

  // Set nice default column widths
  tripsWS['!cols'] = [
    { wch: 11 }, // DATA
    { wch: 9 },  // HORÁRIO
    { wch: 11 }, // KM INICIAL
    { wch: 25 }, // MOTIVO
    { wch: 11 }, // DATA CHEG
    { wch: 9 },  // HORA CHEG
    { wch: 11 }, // KM FINAL
    { wch: 18 }, // MOTORISTA
    { wch: 30 }, // OBSERVAÇÃO
    { wch: 12 }, // KM RODADOS
    { wch: 20 }  // ID DE REGISTRO
  ];

  XLSX.utils.book_append_sheet(wb, tripsWS, "Diário de Bordo");

  // 3. Resumo Mensal Sheet
  const reportsData = reports.map(r => ({
    "Mês": r.month,
    "Quilometragem Rodada (km)": r.totalKm,
    "Combustível Abastecido (L)": r.totalLiters,
    "Valor Total Pago (R$)": parseFloat(r.totalCost.toFixed(2)),
    "Média Consumo (km/L)": parseFloat(r.averageConsumptionKmL.toFixed(2)),
    "Custo por km (R$/km)": parseFloat(r.averageCostPerKm.toFixed(2)),
    "Preço Médio Litro (R$/L)": parseFloat(r.averageFuelPrice.toFixed(2))
  }));
  const reportsWS = XLSX.utils.json_to_sheet(reportsData);
  XLSX.utils.book_append_sheet(wb, reportsWS, "Resumo Mensal");

  // 4. Abastecimentos Sheet
  const refuelsData = refuels.map(r => ({
    "Data": r.date,
    "Km do Veículo": r.currentKm,
    "Combustível": r.fuelType,
    "Litros (L)": r.liters,
    "Preço por Litro (R$/L)": r.pricePerLiter,
    "Valor Pago (R$)": r.totalCost,
    "Posto": r.station || "",
    "Tanque Cheio?": r.isFullTank ? "Sim" : "Não"
  }));
  const refuelsWS = XLSX.utils.json_to_sheet(refuelsData);
  XLSX.utils.book_append_sheet(wb, refuelsWS, "Abastecimentos");

  // Setup column widths for reports and refuels worksheets
  [reportsWS, refuelsWS].forEach(sh => {
    const range = XLSX.utils.decode_range(sh['!ref'] || "A1:A1");
    sh['!cols'] = [];
    for (let colNum = range.s.c; colNum <= range.e.c; colNum++) {
      sh['!cols'].push({ wch: 18 });
    }
  });

  const dateStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Diario_De_Bordo_${dateStr}.xlsx`);
}

/**
 * Generates an elegant PDF report of mileage and fuel consumption in Landscape matching the official Santo Antônio da Platina layout.
 */
export async function exportToPdf(trips: Trip[], refuels: Refuel[], reports: MonthlyReport[]) {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const settings = getDbSettings();
  const primaryColor: [number, number, number] = [15, 23, 42]; // Slate-900
  const accentColor: [number, number, number] = [37, 99, 235]; // Blue-600

  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();

  // Try to load the official logo, convert to Base64, and draw
  const logoUrl = logoPmsap;
  const logoBase64 = await loadImageToBase64(logoUrl);

  if (logoBase64) {
    try {
      doc.addImage(logoBase64, 'PNG', 12, 8, 22, 22);
    } catch (e) {
      console.warn("Could not load image in jsPDF, using standard text branding alignment:", e);
    }
  }

  // Draw Header Border Box (surrounding the Prefeitura text)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(1.0);
  doc.rect(38, 8, 247, 22); // adjusted height to 22mm to match logo height, and symmetric margins

  // Header Title inside the box
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text("PREFEITURA MUNICIPAL DE SANTO ANTÔNIO DA PLATINA - PR", 161.5, 16, { align: 'center' });
  
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text("DEPARTAMENTO MUNICIPAL DE FROTA OFICIAL", 161.5, 23, { align: 'center' });
  
  // Center Diário de Bordo Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("DIÁRIO DE BORDO", 148.5, 36, { align: 'center' });

  // Metadata Row styled cleanly with lines
  doc.setFontSize(8);
  doc.setLineWidth(0.2);
  
  doc.setFont("helvetica", "bold");
  doc.text("SETOR:", 12, 42);
  doc.setFont("helvetica", "normal");
  doc.text(settings.sector, 25, 42);
  doc.line(25, 43, 85, 43);

  doc.setFont("helvetica", "bold");
  doc.text("VEÍCULO:", 90, 42);
  doc.setFont("helvetica", "normal");
  doc.text(settings.vehicle, 106, 42);
  doc.line(106, 43, 166, 43);

  doc.setFont("helvetica", "bold");
  doc.text("PLACA:", 172, 42);
  doc.setFont("helvetica", "normal");
  doc.text(settings.plate, 185, 42);
  doc.line(185, 43, 218, 43);

  doc.setFont("helvetica", "bold");
  doc.text("Nº PATRIMONIAL:", 223, 42);
  doc.setFont("helvetica", "normal");
  doc.text(settings.assetNumber, 252, 42);
  doc.line(252, 43, 285, 43);

  // Trips Table (Diário de Bordo)
  let currentY = 48;

  const tripsBody = trips.map(t => [
    t.date,
    t.time,
    t.startKm.toString(),
    t.purpose,
    t.arrivalDate || t.date,
    t.arrivalTime || t.time,
    t.endKm.toString(),
    t.driver,
    t.notes || "",
    `${t.distance} km`
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [
      [
        { content: 'SÁIDA', colSpan: 3, styles: { halign: 'center', fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: 'bold' } },
        { content: 'MOTIVO (Finalidade)', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' } },
        { content: 'CHEGADA', colSpan: 3, styles: { halign: 'center', fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: 'bold' } },
        { content: 'MOTORISTA', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' } },
        { content: 'OBSERVAÇÕES (ocorrências)', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' } },
        { content: 'KM RODADOS', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' } }
      ],
      [
        { content: 'DATA', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' } },
        { content: 'HORÁRIO', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' } },
        { content: 'KM INICIAL', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' } },
        { content: 'DATA', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' } },
        { content: 'HORÁRIO', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' } },
        { content: 'KM FINAL', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' } }
      ]
    ],
    body: tripsBody.length > 0 ? tripsBody : [["Nenhuma viagem registrada no período.", "", "", "", "", "", "", "", "", ""]],
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 1.8, halign: 'center', font: 'helvetica' },
    columnStyles: {
      3: { halign: 'left' },
      8: { halign: 'left' }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 12;

  // Render Signature Line at the bottom of the first landscape page
  if (currentY > pageHeight - 25) {
    doc.addPage();
    currentY = 20;
  }

  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.text("Assinatura do Responsável pelo Setor: __________________________________________________", 148.5, pageHeight - 16, { align: 'center' });

  // Add details on subsequent pages
  doc.addPage();
  
  // Try to load the official logo, convert to Base64, and draw on page 2
  if (logoBase64) {
    try {
      doc.addImage(logoBase64, 'PNG', 12, 8, 22, 22);
    } catch (e) {
      console.warn("Could not load image in jsPDF on page 2, using standard text branding alignment:", e);
    }
  }

  // Draw Header Border Box (surrounding the Prefeitura text) on page 2
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(1.0);
  doc.rect(38, 8, 247, 22); // adjusted height to 22mm & symmetric margins

  // Header Title inside the box on page 2
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text("PREFEITURA MUNICIPAL DE SANTO ANTÔNIO DA PLATINA - PR", 161.5, 16, { align: 'center' });
  
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text("DEPARTAMENTO MUNICIPAL DE FROTA OFICIAL", 161.5, 23, { align: 'center' });
  
  // Center Relatório de Consumo e Frota Title on page 2
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("ANEXO • RELATÓRIO DO CONSUMO E ABASTECIMENTO MENSAL", 148.5, 36, { align: 'center' });

  // Metadata Row styled cleanly with lines on page 2
  doc.setFontSize(8);
  doc.setLineWidth(0.2);
  
  doc.setFont("helvetica", "bold");
  doc.text("SETOR:", 12, 42);
  doc.setFont("helvetica", "normal");
  doc.text(settings.sector, 25, 42);
  doc.line(25, 43, 85, 43);

  doc.setFont("helvetica", "bold");
  doc.text("VEÍCULO:", 90, 42);
  doc.setFont("helvetica", "normal");
  doc.text(settings.vehicle, 106, 42);
  doc.line(106, 43, 166, 43);

  doc.setFont("helvetica", "bold");
  doc.text("PLACA:", 172, 42);
  doc.setFont("helvetica", "normal");
  doc.text(settings.plate, 185, 42);
  doc.line(185, 43, 218, 43);

  doc.setFont("helvetica", "bold");
  doc.text("Nº PATRIMONIAL:", 223, 42);
  doc.setFont("helvetica", "normal");
  doc.text(settings.assetNumber, 252, 42);
  doc.line(252, 43, 285, 43);

  // Quick statistics summary inside an autoTable
  const totalDistance = trips.reduce((acc, t) => acc + t.distance, 0);
  const totalCost = refuels.reduce((acc, r) => acc + r.totalCost, 0);
  const totalLiters = refuels.reduce((acc, r) => acc + r.liters, 0);
  const avgKmL = totalLiters > 0 ? (totalDistance / totalLiters).toFixed(2) : 'N/A';
  const latestKm = refuels.length > 0 || trips.length > 0 
    ? Math.max(...refuels.map(r => r.currentKm), ...trips.map(t => t.endKm)) 
    : 0;

  autoTable(doc, {
    startY: 48,
    head: [["Hodômetro Atual", "Distância Total Rodada", "Gasto com Combustível", "Média Geral Consumo"]],
    body: [[
      `${latestKm.toLocaleString('pt-BR')} km`,
      `${totalDistance.toLocaleString('pt-BR')} km`,
      `R$ ${totalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      `${avgKmL} km/L`
    ]],
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 3.5, halign: 'center' },
    headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: 'bold' },
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { fontStyle: 'bold' },
      2: { fontStyle: 'bold', textColor: accentColor },
      3: { fontStyle: 'bold' }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 10;

  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text("Evolução de Abastecimentos e Custos", 15, currentY);
  currentY += 4;

  const reportsBody = reports.map(r => [
    r.month,
    `${r.totalKm.toLocaleString('pt-BR')} km`,
    `${r.totalLiters.toFixed(1)} L`,
    `R$ ${r.totalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    `${r.averageConsumptionKmL.toFixed(2)} km/L`,
    `R$ ${r.averageCostPerKm.toFixed(2)}/km`
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [["Mês", "Distância Rodada", "Litros Abastecidos", "Gasto Total", "Média Consumo", "Custo Eficaz/km"]],
    body: reportsBody.length > 0 ? reportsBody : [["Nenhum dado mensal registrado.", "", "", "", "", ""]],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.5, halign: 'center' },
    headStyles: { fillColor: primaryColor, textColor: [255, 255, 255] }
  });

  // Footer page numbering
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184); // Slate-400
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - 15, pageHeight - 8, { align: 'right' });
    doc.text(`Diário de Bordo Digital • Santo Antônio da Platina - PR`, 15, pageHeight - 8);
  }

  // Download PDF
  const dateStr = new Date().toISOString().slice(0, 10);
  doc.save(`Diario_De_Bordo_${dateStr}.pdf`);
}
