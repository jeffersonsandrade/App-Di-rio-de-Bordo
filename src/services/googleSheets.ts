import { Trip, Refuel } from '../types';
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

const SPREADSHEET_NAME = "Diário de Bordo - Prefeitura de Santo Antônio da Platina";

// Helper to check if a response is successful
async function handleResponse(response: Response, errorMsg: string) {
  if (!response.ok) {
    const text = await response.text();
    console.error(`API Error details: ${text}`);
    throw new Error(`${errorMsg} (Status: ${response.status})`);
  }
  return response.json();
}

/**
 * Lists the spreadsheets created by the app in Google Drive to find our dashboard sheet.
 */
export async function findSpreadsheet(accessToken: string, plate?: string): Promise<string | null> {
  let hasMultipleVehicles = false;
  try {
    const listJson = localStorage.getItem('db_vehicles_list');
    if (listJson) {
      const list = JSON.parse(listJson);
      if (Array.isArray(list) && list.length > 1) {
        hasMultipleVehicles = true;
      }
    }
  } catch (e) {
    console.warn("Error parsing vehicles list in findSpreadsheet", e);
  }

  // 1. Try finding spreadsheet specifically with the plate suffix first
  if (plate) {
    const specificName = `${SPREADSHEET_NAME} - ${plate.trim().toUpperCase()}`;
    const query = encodeURIComponent(`mimeType = 'application/vnd.google-apps.spreadsheet' and name = '${specificName}' and trashed = false`);
    const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`;
    
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });
    const data = await handleResponse(response, "Error looking up plate-specific spreadsheet");
    if (data.files && data.files.length > 0) {
      return data.files[0].id;
    }
  }

  // 2. Only fall back to the legacy spreadsheet (without plate name) if legacy name is requested or there's only 1 vehicle in the system.
  if (!hasMultipleVehicles || !plate) {
    const query = encodeURIComponent(`mimeType = 'application/vnd.google-apps.spreadsheet' and name = '${SPREADSHEET_NAME}' and trashed = false`);
    const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`;
    
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });

    const data = await handleResponse(response, "Error looking up main spreadsheet");
    if (data.files && data.files.length > 0) {
      return data.files[0].id;
    }
  }

  return null;
}

/**
 * Creates a brand new Google Spreadsheet with standard sheets "Viagens" and "Abastecimentos".
 */
export async function createSpreadsheet(accessToken: string, plate?: string): Promise<string> {
  const url = "https://sheets.googleapis.com/v4/spreadsheets";
  
  let hasMultipleVehicles = false;
  try {
    const listJson = localStorage.getItem('db_vehicles_list');
    if (listJson) {
      const list = JSON.parse(listJson);
      if (Array.isArray(list) && list.length > 1) {
        hasMultipleVehicles = true;
      }
    }
  } catch (e) {}

  const nameToCreate = (plate && hasMultipleVehicles) 
    ? `${SPREADSHEET_NAME} - ${plate.trim().toUpperCase()}` 
    : (plate ? `${SPREADSHEET_NAME} - ${plate.trim().toUpperCase()}` : SPREADSHEET_NAME);

  const body = {
    properties: {
      title: nameToCreate
    },
    sheets: [
      {
        properties: {
          title: "Viagens"
        }
      },
      {
        properties: {
          title: "Abastecimentos"
        }
      }
    ]
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  const data = await handleResponse(response, "Error creating spreadsheet");
  const spreadsheetId = data.spreadsheetId;

  // Now, initialize headers for both sheets
  await initializeHeaders(spreadsheetId, accessToken);

  return spreadsheetId;
}/**
 * Retrieve Sheet IDs for "Viagens" and "Abastecimentos" dynamically.
 */
export async function getSheetIds(spreadsheetId: string, accessToken: string): Promise<{ viagens: number; abastecimentos: number } | null> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties`;
  const response = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });
  if (!response.ok) return null;
  const data = await response.json();
  const res = { viagens: 0, abastecimentos: 0 };
  if (data.sheets) {
    data.sheets.forEach((s: any) => {
      if (s.properties.title === "Viagens") {
        res.viagens = s.properties.sheetId;
      } else if (s.properties.title === "Abastecimentos") {
        res.abastecimentos = s.properties.sheetId;
      }
    });
  }
  return res;
}

/**
 * Applies the official Santo Antônio da Platina layout, custom styling,
 * merged cells, headers background, and settings metadata.
 */
export async function applyOfficialLayout(spreadsheetId: string, accessToken: string): Promise<void> {
  const ids = await getSheetIds(spreadsheetId, accessToken);
  if (!ids) return;

  const { viagens: viagensSheetId } = ids;

  const sector = localStorage.getItem('db_sector') || 'Gabinete do Prefeito';
  const vehicle = localStorage.getItem('db_vehicle') || 'Renault Sandero Oficial';
  const plate = localStorage.getItem('db_plate') || 'SAP-3B11';
  const assetNumber = localStorage.getItem('db_assetNumber') || 'PM-PL-9025';

  const metadataValues = [
    [`=IMAGE("${getFullLogoUrl()}")`, "PREFEITURA MUNICIPAL DE SANTO ANTÔNIO DA PLATINA - PR", "", "", "", "", "", "", "", "", ""],
    ["", "DEPARTAMENTO MUNICIPAL DE FROTA OFICIAL", "", "", "", "", "", "", "", "", ""],
    ["DIÁRIO DE BORDO", "", "", "", "", "", "", "", "", "", ""],
    ["", "", "", "", "", "", "", "", "", "", ""],
    [`SETOR: ${sector}`, "", "", `VEÍCULO: ${vehicle}`, "", "", `PLACA: ${plate}`, "", `Nº PATRIMONIAL: ${assetNumber}`, "", ""],
    ["SÁIDA", "", "", "MOTIVO", "CHEGADA", "", "", "MOTORISTA", "OBSERVAÇÕES (ocorrências)", "KM RODADOS", "ID DE REGISTRO"],
    ["DATA", "HORÁRIO", "KM INICIAL", "", "DATA", "HORÁRIO", "KM FINAL", "", "", "", ""]
  ];

  // Write headers to Viagens!A1:K7
  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Viagens!A1:K7?valueInputOption=USER_ENTERED`, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      range: "Viagens!A1:K7",
      majorDimension: "ROWS",
      values: metadataValues
    })
  });

  // Apply batchUpdate to format and merge Cells
  const body = {
    requests: [
      {
        unmergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 0,
            endRowIndex: 7,
            startColumnIndex: 0,
            endColumnIndex: 11
          }
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 0,
            endRowIndex: 2,
            startColumnIndex: 0,
            endColumnIndex: 1
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 1,
            endColumnIndex: 11
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 1,
            endRowIndex: 2,
            startColumnIndex: 1,
            endColumnIndex: 11
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 2,
            endRowIndex: 3,
            startColumnIndex: 0,
            endColumnIndex: 11
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 4,
            endRowIndex: 5,
            startColumnIndex: 0,
            endColumnIndex: 3
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 4,
            endRowIndex: 5,
            startColumnIndex: 3,
            endColumnIndex: 6
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 4,
            endRowIndex: 5,
            startColumnIndex: 6,
            endColumnIndex: 8
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 4,
            endRowIndex: 5,
            startColumnIndex: 8,
            endColumnIndex: 11
          },
          mergeType: "MERGE_ALL"
        }
      },
      // MERGE HEADERS
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 5,
            endRowIndex: 6,
            startColumnIndex: 0,
            endColumnIndex: 3
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 5,
            endRowIndex: 6,
            startColumnIndex: 4,
            endColumnIndex: 7
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 5,
            endRowIndex: 7,
            startColumnIndex: 3,
            endColumnIndex: 4
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 5,
            endRowIndex: 7,
            startColumnIndex: 7,
            endColumnIndex: 8
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 5,
            endRowIndex: 7,
            startColumnIndex: 8,
            endColumnIndex: 9
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 5,
            endRowIndex: 7,
            startColumnIndex: 9,
            endColumnIndex: 10
          },
          mergeType: "MERGE_ALL"
        }
      },
      {
        mergeCells: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 5,
            endRowIndex: 7,
            startColumnIndex: 10,
            endColumnIndex: 11
          },
          mergeType: "MERGE_ALL"
        }
      },
      // Row Heights of Title row 1 & 2
      {
        updateDimensionProperties: {
          range: {
            sheetId: viagensSheetId,
            dimension: "ROWS",
            startIndex: 0,
            endIndex: 2
          },
          properties: {
            pixelSize: 35
          },
          fields: "pixelSize"
        }
      },
      // Row Height of spacing row
      {
        updateDimensionProperties: {
          range: {
            sheetId: viagensSheetId,
            dimension: "ROWS",
            startIndex: 3,
            endIndex: 4
          },
          properties: {
            pixelSize: 15
          },
          fields: "pixelSize"
        }
      },
      // Column widths to match standard ratios
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 0, endIndex: 1 },
          properties: { pixelSize: 95 },
          fields: "pixelSize"
        }
      },
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 1, endIndex: 2 },
          properties: { pixelSize: 75 },
          fields: "pixelSize"
        }
      },
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 2, endIndex: 3 },
          properties: { pixelSize: 90 },
          fields: "pixelSize"
        }
      },
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 3, endIndex: 4 },
          properties: { pixelSize: 220 },
          fields: "pixelSize"
        }
      },
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 4, endIndex: 5 },
          properties: { pixelSize: 90 },
          fields: "pixelSize"
        }
      },
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 5, endIndex: 6 },
          properties: { pixelSize: 75 },
          fields: "pixelSize"
        }
      },
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 6, endIndex: 7 },
          properties: { pixelSize: 90 },
          fields: "pixelSize"
        }
      },
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 7, endIndex: 8 },
          properties: { pixelSize: 140 },
          fields: "pixelSize"
        }
      },
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 8, endIndex: 9 },
          properties: { pixelSize: 180 },
          fields: "pixelSize"
        }
      },
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 9, endIndex: 10 },
          properties: { pixelSize: 90 },
          fields: "pixelSize"
        }
      },
      {
        updateDimensionProperties: {
          range: { sheetId: viagensSheetId, dimension: "COLUMNS", startIndex: 10, endIndex: 11 },
          properties: { pixelSize: 80 },
          fields: "pixelSize"
        }
      },
      // Title Block Border: medium border around B1:K2 containing Prefeitura text
      {
        updateBorders: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 0,
            endRowIndex: 2,
            startColumnIndex: 1,
            endColumnIndex: 11
          },
          top: { style: "SOLID_MEDIUM", color: { red: 0, green: 0, blue: 0 } },
          bottom: { style: "SOLID_MEDIUM", color: { red: 0, green: 0, blue: 0 } },
          left: { style: "SOLID_MEDIUM", color: { red: 0, green: 0, blue: 0 } },
          right: { style: "SOLID_MEDIUM", color: { red: 0, green: 0, blue: 0 } }
        }
      },
      // Underline/bottom border for Metadata Row 5 (A5:K5) to match the official letterhead look
      {
        updateBorders: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 4,
            endRowIndex: 5,
            startColumnIndex: 0,
            endColumnIndex: 11
          },
          bottom: { style: "SOLID", color: { red: 0, green: 0, blue: 0 } }
        }
      },
      // Borders for Table Headers (A6:K7, RowIndex 5-6)
      {
        updateBorders: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 5,
            endRowIndex: 7,
            startColumnIndex: 0,
            endColumnIndex: 11
          },
          top: { style: "SOLID", color: { red: 0.5, green: 0.5, blue: 0.5 } },
          bottom: { style: "SOLID", color: { red: 0.5, green: 0.5, blue: 0.5 } },
          left: { style: "SOLID", color: { red: 0.5, green: 0.5, blue: 0.5 } },
          right: { style: "SOLID", color: { red: 0.5, green: 0.5, blue: 0.5 } },
          innerHorizontal: { style: "SOLID", color: { red: 0.5, green: 0.5, blue: 0.5 } },
          innerVertical: { style: "SOLID", color: { red: 0.5, green: 0.5, blue: 0.5 } }
        }
      },
      // Format Row 1 (Prefeitura PR title)
      {
        repeatCell: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 1,
            endColumnIndex: 11
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: "CENTER",
              verticalAlignment: "MIDDLE",
              textFormat: {
                bold: true,
                fontSize: 11,
                fontFamily: "Arial"
              }
            }
          },
          fields: "userEnteredFormat(horizontalAlignment,verticalAlignment,textFormat)"
        }
      },
      // Format Row 2 (Departamento Municipal subtitle)
      {
        repeatCell: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 1,
            endRowIndex: 2,
            startColumnIndex: 1,
            endColumnIndex: 11
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: "CENTER",
              verticalAlignment: "MIDDLE",
              textFormat: {
                bold: true,
                fontSize: 9,
                fontFamily: "Arial"
              }
            }
          },
          fields: "userEnteredFormat(horizontalAlignment,verticalAlignment,textFormat)"
        }
      },
      // DIÁRIO DE BORDO Title font size (Row 3, index 2)
      {
        repeatCell: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 2,
            endRowIndex: 3,
            startColumnIndex: 0,
            endColumnIndex: 11
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: "CENTER",
              verticalAlignment: "MIDDLE",
              textFormat: {
                bold: true,
                fontSize: 14,
                fontFamily: "Arial"
              }
            }
          },
          fields: "userEnteredFormat(horizontalAlignment,verticalAlignment,textFormat)"
        }
      },
      // Metadata (Row 5, index 4) formatting
      {
        repeatCell: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 4,
            endRowIndex: 5,
            startColumnIndex: 0,
            endColumnIndex: 11
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: "LEFT",
              verticalAlignment: "MIDDLE",
              textFormat: {
                bold: true,
                fontSize: 9,
                fontFamily: "Arial"
              }
            }
          },
          fields: "userEnteredFormat(horizontalAlignment,verticalAlignment,textFormat)"
        }
      },
      // Headers Background and styling (Slate-100 equivalent background)
      {
        repeatCell: {
          range: {
            sheetId: viagensSheetId,
            startRowIndex: 5,
            endRowIndex: 7,
            startColumnIndex: 0,
            endColumnIndex: 11
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: {
                red: 0.945,
                green: 0.96,
                blue: 0.976
              },
              horizontalAlignment: "CENTER",
              verticalAlignment: "MIDDLE",
              textFormat: {
                bold: true,
                fontSize: 9,
                fontFamily: "Arial"
              }
            }
          },
          fields: "userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)"
        }
      }
    ]
  };

  const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`;
  await fetch(updateUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
}

/**
 * Writes the top headers to the newborn sheets.
 */
async function initializeHeaders(spreadsheetId: string, accessToken: string): Promise<void> {
  const refuelHeaders = [["id", "date", "currentKm", "liters", "pricePerLiter", "totalCost", "fuelType", "station", "isFullTank"]];

  // Initialize "Abastecimentos" headers
  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Abastecimentos!A1:I1?valueInputOption=USER_ENTERED`, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      range: "Abastecimentos!A1:I1",
      majorDimension: "ROWS",
      values: refuelHeaders
    })
  });

  // Apply beautiful official formatted layout to "Viagens"
  try {
    await applyOfficialLayout(spreadsheetId, accessToken);
  } catch (err) {
    console.error("Failed to apply official sheets layout:", err);
  }
}

function parseDateToISO(dateStr: string): string {
  if (!dateStr) return "";
  const str = dateStr.toString().trim();
  if (str.includes("/")) {
    const parts = str.split("/");
    if (parts.length === 3) {
      // Assuming dd/MM/yyyy
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
  }
  return str;
}

function formatToBRDate(isoDate: string): string {
  if (!isoDate) return "";
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return isoDate;
}

/**
 * Fetches Trips from the Google Spreadsheet (handles both old and official layout rows beautifully).
 */
export async function getTrips(spreadsheetId: string, accessToken: string): Promise<Trip[]> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Viagens!A2:K10000`;
  
  const response = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });

  if (!response.ok) {
    if (response.status === 404) return [];
    throw new Error(`Error loading trips (Status: ${response.status})`);
  }

  const data = await response.json();
  if (!data.values || data.values.length === 0) return [];

  // Filter out any header rows or metadata labels - they do NOT start with 'trip_'
  const tripRows = data.values.filter((row: any[]) => {
    if (!row || row.length === 0) return false;
    // New layout: index 10 (col K) has the ID structure
    if (row[10] && row[10].toString().startsWith('trip_')) return true;
    // Old layout: index 0 (col A) has the ID structure
    if (row[0] && row[0].toString().startsWith('trip_')) return true;
    
    // Detect manual row (no 'trip_' id, but has valid data). 
    // Usually has Date (col 0) with a slash or hyphen, and Numbers in KM fields.
    const isHeaderRow = row.includes("KM INICIAL") || row.includes("DATA") || row.includes("SÁIDA");
    if (isHeaderRow) return false;

    // Check if it's a valid manual entry based on date and Km columns
    const hasDateStr = row[0] && (row[0].toString().includes('/') || row[0].toString().includes('-'));
    const hasKmNumbers = !isNaN(Number(row[2])) && !isNaN(Number(row[6]));

    if (hasDateStr && hasKmNumbers && row.length >= 7) {
      return true; // Adopt manual row
    }

    return false;
  });

  return tripRows.map((row: any[]): Trip => {
    const isNewLayout = row[10] && row[10].toString().startsWith('trip_');
    const isManualNewLayout = !row[10] || !row[10].toString().startsWith('trip_'); // It's manual if no ID in K or A

    if (isNewLayout || (isManualNewLayout && !isNaN(Number(row[2])) && !isNaN(Number(row[6])))) {
      const sk = Number(row[2]) || 0;
      const ek = Number(row[6]) || 0;
      return {
        id: row[10] || `trip_manual_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        date: parseDateToISO(row[0] || ""),
        time: row[1] || "",
        startKm: sk,
        purpose: row[3] || "Viagem",
        arrivalDate: parseDateToISO(row[4] || row[0] || ""),
        arrivalTime: row[5] || row[1] || "",
        endKm: ek,
        distance: Number(row[9]) || (ek - sk),
        driver: row[7] || "Motorista",
        notes: row[8] || ""
      };
    }

    // fallback mapping code for legacy layouts
    const isOldFormat = row.length === 10 && isNaN(Number(row[3]));

    if (isOldFormat) {
      const orig = row[3] || "";
      const dest = row[4] || "";
      const sk = Number(row[5]) || 0;
      const ek = Number(row[6]) || 0;
      const dist = Number(row[7]) || (ek - sk);
      const purp = row[8] || "Viagem";
      const nt = row[9] || "";
      return {
        id: row[0] || "",
        date: parseDateToISO(row[1] || ""),
        time: row[2] || "",
        startKm: sk,
        purpose: purp,
        arrivalDate: parseDateToISO(row[1] || ""),
        arrivalTime: row[2] || "",
        endKm: ek,
        distance: dist,
        driver: "Motorista",
        notes: `De ${orig} para ${dest}${nt ? ' - ' + nt : ''}`
      };
    }

    const sk = Number(row[3]) || 0;
    const ek = Number(row[7]) || 0;
    return {
      id: row[0] || "",
      date: parseDateToISO(row[1] || ""),
      time: row[2] || "",
      startKm: sk,
      purpose: row[4] || "Viagem",
      arrivalDate: parseDateToISO(row[5] || row[1] || ""),
      arrivalTime: row[6] || row[2] || "",
      endKm: ek,
      distance: Number(row[8]) || (ek - sk),
      driver: row[9] || "Motorista",
      notes: row[10] || ""
    };
  });
}

/**
 * Fetches Refuel logs from the Google Spreadsheet.
 */
export async function getRefuels(spreadsheetId: string, accessToken: string): Promise<Refuel[]> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Abastecimentos!A2:I10000`;
  
  const response = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });

  if (!response.ok) {
    if (response.status === 404) return [];
    throw new Error(`Error loading refuels (Status: ${response.status})`);
  }

  const data = await response.json();
  if (!data.values || data.values.length === 0) return [];

  return data.values.map((row: any[]): Refuel => {
    return {
      id: row[0] || `refuel_manual_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      date: parseDateToISO(row[1] || ""),
      currentKm: Number(row[2]) || 0,
      liters: Number(row[3]) || 0,
      pricePerLiter: Number(row[4]) || 0,
      totalCost: Number(row[5]) || 0,
      fuelType: (row[6] as any) || "Gasolina",
      station: row[7] || "",
      isFullTank: row[8] === "TRUE" || row[8] === "true" || row[8] === true
    };
  });
}

/**
 * Saves all Trips back to Google Spreadsheet (overwrites to handle delete/edit/sort easily).
 */
export async function saveTripsBatch(spreadsheetId: string, trips: Trip[], accessToken: string): Promise<void> {
  // Ensure the official headers layout and dynamic meta are applied (updates metadata instantly too!)
  try {
    await applyOfficialLayout(spreadsheetId, accessToken);
  } catch (err) {
    console.warn("Could not style/apply official layout to spreadsheet:", err);
  }

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Viagens!A8:K10000?valueInputOption=USER_ENTERED`;
  
  // First clear current data content (from row 8 downwards)
  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Viagens!A8:K10000:clear`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });

  if (trips.length === 0) return;

  const values = trips.map(t => [
    formatToBRDate(t.date),
    t.time,
    t.startKm.toString(),
    t.purpose,
    formatToBRDate(t.arrivalDate || t.date),
    t.arrivalTime || t.time,
    t.endKm.toString(),
    t.driver,
    t.notes || "",
    t.distance.toString(),
    t.id
  ]);

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      range: "Viagens!A8:K10000",
      majorDimension: "ROWS",
      values: values
    })
  });

  await handleResponse(response, "Error saving trips batch");
}

/**
 * Saves all Refuelings back to Google Spreadsheet (overwrites to handle delete/edit/sort easily).
 */
export async function saveRefuelsBatch(spreadsheetId: string, refuels: Refuel[], accessToken: string): Promise<void> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Abastecimentos!A2:I10000?valueInputOption=USER_ENTERED`;

  // First clear current content
  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Abastecimentos!A2:I10000:clear`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });

  if (refuels.length === 0) return;

  const values = refuels.map(r => [
    r.id,
    formatToBRDate(r.date),
    r.currentKm.toString(),
    r.liters.toString(),
    r.pricePerLiter.toString(),
    r.totalCost.toString(),
    r.fuelType,
    r.station || "",
    r.isFullTank ? "TRUE" : "FALSE"
  ]);

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      range: "Abastecimentos!A2:I10000",
      majorDimension: "ROWS",
      values: values
    })
  });

  await handleResponse(response, "Error saving refuels batch");
}

/**
 * Appends a helper function to construct the link to open the Spreadsheet
 */
export function getSpreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

/**
 * Lists the folders in the user's Google Drive.
 */
export async function listDriveFolders(accessToken: string): Promise<{ id: string; name: string }[]> {
  const query = encodeURIComponent("mimeType = 'application/vnd.google-apps.folder' and trashed = false");
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&orderBy=name&pageSize=100`;
  
  const response = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });
  
  if (!response.ok) {
    throw new Error(`Erro ao listar pastas no Drive (Status: ${response.status})`);
  }
  
  const data = await response.json();
  return data.files || [];
}

/**
 * Creates a folder inside Google Drive.
 */
export async function createDriveFolder(name: string, parentId: string | null, accessToken: string): Promise<string> {
  const url = "https://www.googleapis.com/drive/v3/files";
  const body: any = {
    name: name,
    mimeType: "application/vnd.google-apps.folder"
  };
  if (parentId && parentId !== 'root') {
    body.parents = [parentId];
  }
  
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  
  if (!response.ok) {
    throw new Error(`Erro ao criar pasta no Drive (Status: ${response.status})`);
  }
  
  const data = await response.json();
  return data.id;
}

/**
 * Copies a spreadsheet file to a designated folder.
 */
export async function copySpreadsheetToFolder(
  spreadsheetId: string,
  newName: string,
  folderId: string | null,
  accessToken: string
): Promise<{ id: string; webViewLink: string }> {
  const url = `https://www.googleapis.com/drive/v3/files/${spreadsheetId}/copy?fields=id,name,webViewLink`;
  const body: any = {
    name: newName
  };
  if (folderId && folderId !== 'root') {
    body.parents = [folderId];
  }
  
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  
  if (!response.ok) {
    throw new Error(`Erro ao salvar cópia no Drive (Status: ${response.status})`);
  }
  
  return response.json();
}

/**
 * Renames an existing folder in Google Drive.
 */
export async function renameDriveFolder(folderId: string, newName: string, accessToken: string): Promise<void> {
  const url = `https://www.googleapis.com/drive/v3/files/${folderId}`;
  
  const response = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ name: newName })
  });
  
  if (!response.ok) {
    throw new Error(`Erro ao renomear pasta no Drive (Status: ${response.status})`);
  }
}

/**
 * Deletes or trashes a folder in Google Drive.
 */
export async function deleteDriveFolder(folderId: string, accessToken: string): Promise<void> {
  const url = `https://www.googleapis.com/drive/v3/files/${folderId}`;
  
  const response = await fetch(url, {
    method: 'DELETE',
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });
  
  if (!response.ok) {
    throw new Error(`Erro ao excluir pasta no Drive (Status: ${response.status})`);
  }
}

