// METRORAIL NEXT TRAIN - WESTERN CAPE DATA SYNC (V6.0 - Region Split)
// Targets: /schedules/westerncape.json only. Do not write the legacy schedules.json node.
// Surgical adds only: `${sheetKey}_columnOrder` and coordinate count logs.

const FIREBASE_URL = "https://metrorail-next-train-default-rtdb.firebaseio.com/"; 
const FIREBASE_SECRET = "ReVFetiSjWyEPDCSsCY8ugtAXsObIXUBEXOYbdbL"; 

const SHEET_NAMES = [
  // Central Line
  "CT-to-HANI_Weekday", "HANI-to-CT_Weekday",
  "CT-to-HANI_Sat", "HANI-to-CT_Sat",
  "CT-to-KAP_Weekday", "KAP-to-CT_Weekday",
  "CT-to-KAP_Sat", "KAP-to-CT_Sat",
  "CT-to-NOLU_Weekday", "NOLU-to-CT_Weekday",
  "CT-to-NOLU_Sat", "NOLU-to-CT_Sat",
  "MUTUL-to-BELLV_Weekday", "BELLV-to-MUTUL_Weekday",
  "MUTUL-to-BELLV_Sat", "BELLV-to-MUTUL_Sat",

  // Southern Line
  "CT-to-SIMON_Weekday", "SIMON-to-CT_Weekday",
  "CT-to-SIMON_Sat", "SIMON-to-CT_Sat",

  // Cape Flats
  "CT-to-RTRET_Weekday", "RTRET-to-CT_Weekday",
  "CT-to-RTRET_Sat", "RTRET-to-CT_Sat",

  // Northern Line
  "CT-to-BELLV_Weekday", "BELLV-to-CT_Weekday",
  "CT-to-BELLV_Sat", "BELLV-to-CT_Sat",
  "CT-to-KRAAI_Weekday", "KRAAI-to-CT_Weekday",
  "CT-to-KRAAI_Sat", "KRAAI-to-CT_Sat",
  "CT-to-EERST_Weekday", "EERST-to-CT_Weekday",
  "CT-to-EERST_Sat", "EERST-to-CT_Sat",
  "CT-to-STRND_Weekday", "STRND-to-CT_Weekday",
  "CT-to-STRND_Sat", "STRND-to-CT_Sat",
  "EERST-to-DTOIT_Weekday", "DTOIT-to-EERST_Weekday",
  "EERST-to-DTOIT_Sat", "DTOIT-to-EERST_Sat",
  "CT-to-WELL_Weekday", "WELL-to-CT_Weekday",
  "CT-to-WELL_Sat", "WELL-to-CT_Sat",

  // Regional / Malmesbury
  "CT-to-MALM_Weekday", "MALM-to-CT_Weekday",
  "CT-to-MALM_Sat", "MALM-to-CT_Sat"
];

function syncToFirebase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const allData = {};
  let totalCoordRows = 0;

  sheetNamesToSync(ss).forEach(sheetName => {
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      console.log(`⚠️ Warning: Sheet '${sheetName}' not found. Skipping.`);
      return;
    }

    const data = sheet.getDataRange().getDisplayValues();
    if (data.length < 3) {
      console.log(`⚠️ Skipped '${sheetName}': Not enough data.`);
      return;
    }

    let manualUpdateDate = data[0][1]; 
    if (!manualUpdateDate) {
       manualUpdateDate = new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    const headers = data[1];

    let zoneCode = null;
    for(let k=0; k < data[0].length; k++) {
        const val = data[0][k].toString().trim();
        if (/^Z\d+$/.test(val)) { zoneCode = val; break; }
    }

    const rows = data.slice(2);
    
    console.log(`ℹ️ Sheet '${sheetName}': Date=${manualUpdateDate}, Headers=${headers.length}`);

    const formattedRows = rows.map(row => {
      let obj = {};
      obj[headers[0] || "STATION"] = row[0];
      for (let i = 1; i < headers.length; i++) {
        let header = headers[i].toString().trim();
        
        // 🛡️ GUARDIAN PATCH: Train ID Zero-Padding 
        // Ensures any purely numeric header is padded to exactly 4 digits
        if (/^\d+$/.test(header)) {
            header = header.padStart(4, '0');
        }

        const value = row[i];
        if (header && value !== "") { obj[header] = value; }
      }
      return obj;
    });

    const coordCount = countCoordinateRows(formattedRows);
    totalCoordRows += coordCount;
    console.log(`🛰️ Sheet '${sheetName}': Coordinates sent=${coordCount}`);

    if (manualUpdateDate) {
        const metadataRow = {};
        metadataRow[headers[0] || "STATION"] = "Last Updated: " + manualUpdateDate; 
        formattedRows.unshift(metadataRow);
        
        const key = sanitizeKey(sheetName);
        allData[key + "_meta"] = manualUpdateDate;
        if (zoneCode) allData[key + "_zone"] = zoneCode; 
    }

    const cleanKey = sanitizeKey(sheetName);
    allData[cleanKey] = formattedRows;
    allData[cleanKey + "_columnOrder"] = trainColumnOrder(headers.map(normalizeSheetHeader).slice(1));
  });

  allData["lastUpdated"] = new Date().toLocaleString();

  if (totalCoordRows === 0) {
    console.log("❌ Coordinate validation FAILED: 0 COORDINATES values in this PUT.");
  } else {
    console.log("✅ Coordinate validation OK: " + totalCoordRows + " rows with COORDINATES will be sent.");
  }
  
  const newUrl = FIREBASE_URL + "schedules/westerncape.json?auth=" + FIREBASE_SECRET;
  
  try {
    // 1. Write to the NEW V6.0 Regional Node (PUT creates the folder/replaces its contents safely)
    const newOptions = { 
      method: "put", 
      contentType: "application/json", 
      payload: JSON.stringify(allData),
      muteHttpExceptions: true
    };
    const resNew = UrlFetchApp.fetch(newUrl, newOptions);
    console.log("✅ V6 Node Sync Status: " + resNew.getResponseCode());
    console.log("✅ Coordinates included in V6 PUT: " + totalCoordRows + " rows");

    SpreadsheetApp.getActiveSpreadsheet().toast("Synced Securely to V6 WC!", "Guardian Bot");
  } catch (e) {
    console.log("❌ Error: " + e.message);
    SpreadsheetApp.getActiveSpreadsheet().toast("Error: Check execution logs.", "Guardian Bot");
  }
}

// Any tab ending in _Sun, _Special, _Scaled, or _Temp is included. Missing tabs are skipped.
function sheetNamesToSync(ss) {
  const names = SHEET_NAMES.slice();
  const seen = {};
  names.forEach(function (name) { seen[name] = true; });
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    const name = sheets[i].getName();
    if (seen[name]) continue;
    if (!/_(Sun|Special|Scaled|Temp)$/.test(name)) continue;
    names.push(name);
    seen[name] = true;
  }
  return names;
}

function normalizeSheetHeader(value, index) {
  const raw = String(value || "").trim();
  if (index === 0) return raw || "STATION";
  const upper = raw.toUpperCase();
  if (upper === "COORDINATES") return "COORDINATES";
  if (upper === "KM_MARK" || upper === "KM MARK") return "KM_MARK";
  if (/^\d+$/.test(raw)) return raw.padStart(4, "0");
  return raw;
}

function trainColumnOrder(headers) {
  return headers.filter(function (header) {
    return /^\d{4}[a-zA-Z]*$/.test(header);
  });
}

function countCoordinateRows(rows) {
  let count = 0;
  rows.forEach(function (row) {
    if (!row || typeof row !== "object") return;
    const keys = Object.keys(row);
    for (let i = 0; i < keys.length; i++) {
      const key = String(keys[i]).toUpperCase().replace(/\s+/g, "");
      if (key === "COORDINATES" && row[keys[i]] !== "") {
        count += 1;
        return;
      }
    }
  });
  return count;
}

function sanitizeKey(name) { return name.toLowerCase().replace(/[^a-z0-9]/g, "_"); }

