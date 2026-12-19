// Who is in, from the December leave workbook.
// Teams come from the sheet: a column of names, or a department.
// The chosen team is featured. Everyone else who is working sits underneath.

const FALLBACK_GIDS = {
  staff: "0",
  department: "776195942",
  team: "918300121",
};

const DEPT_LABELS = {
  "Actuarial Associates & Managers": "Associates",
  "Actuarial Analysts": "Analysts",
  "Actuarial Data Analysts": "Actuarial data",
  "Finance, HR, Payroll & Admin": "Finance & admin",
  "Relationship Managers (On Standby)": "Relationship managers",
  "AI Technology": "AI",
  "IPLC Team": "IPLC",
  Operations: "Operations",
  Other: "Other",
  Everyone: "Everyone",
};

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

const PARTICLES = new Set(["van", "de", "da", "du", "der", "den", "le"]);

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const src = String(text).replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += c;
      }
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") {
      cell += c;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((value) => value.trim() !== ""));
}

export function parseSheetDate(text) {
  const match = String(text).trim().match(/(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/);
  if (!match) return null;
  const month = MONTHS[match[2].slice(0, 3).toLowerCase()];
  if (month == null) return null;
  const day = Number(match[1]);
  const year = Number(match[3]);
  if (day < 1 || day > 31) return null;
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function classifyStatus(raw) {
  const value = String(raw || "").trim().toLowerCase();
  if (!value) return "blank";
  if (value === "working") return "in";
  if (value === "public holiday") return "holiday";
  if (value.startsWith("leave")) return "out";
  return "other";
}

export function tidyNumber(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return "";
  if (/^n\/a$/i.test(value)) return "N/A";
  const cleaned = value.replace(/,/g, "").replace(/\s/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return value;
  return cleaned.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

const COUNT_ROWS = {
  "staff working": "working",
  "staff away from home": "away",
  "staff at home": "home",
};

function emptyCounts() {
  return { working: {}, away: {}, home: {} };
}

function findColumn(header, test) {
  return header.findIndex((cell) => test(String(cell).trim().toLowerCase()));
}

export function normName(name) {
  return String(name)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\(.*?\)/g, " ")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseSheetId(input) {
  const text = String(input || "").trim();
  const match = text.match(/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(text)) return text;
  return "";
}

export function officeToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Johannesburg",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(iso, amount) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function mastParts(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const fmt = (options) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(date);
  return {
    weekday: fmt({ weekday: "long" }),
    weekdayShort: fmt({ weekday: "short" }),
    day: String(day),
    month: fmt({ month: "long" }),
    monthShort: fmt({ month: "short" }),
    year: String(year),
  };
}

function dateColumns(header) {
  const columns = [];
  header.forEach((cell, index) => {
    const iso = parseSheetDate(cell);
    if (iso) columns.push({ index, iso });
  });
  return columns;
}

function readByDate(row, columns) {
  const byDate = {};
  for (const column of columns) {
    byDate[column.iso] = classifyStatus(row[column.index] || "");
  }
  return byDate;
}

function hasAttendance(byDate) {
  return Object.values(byDate).some((status) => status === "in" || status === "out" || status === "holiday");
}

function isSkippableName(name) {
  const value = name.trim().toLowerCase();
  return value.startsWith("staff ") || value.startsWith("leave") || value.includes("??");
}

export function parseDepartmentRows(rows) {
  const columns = dateColumns(rows[0] || []);
  const people = [];
  let department = "Other";
  for (const row of rows.slice(1)) {
    const name = (row[0] || "").trim();
    if (!name || isSkippableName(name)) continue;
    const byDate = readByDate(row, columns);
    if (!hasAttendance(byDate)) {
      department = name;
      continue;
    }
    people.push({ name, department, byDate });
  }
  return { dates: columns.map((column) => column.iso), people };
}

export function parseAttendanceRows(rows) {
  const header = rows[0] || [];
  const columns = dateColumns(header);
  const balanceAt = findColumn(header, (cell) => cell === "current leave balance");
  const requestedAt = findColumn(header, (cell) => cell === "leave days requested");
  const remainingAt = findColumn(header, (cell) => cell.startsWith("balance (dec less days taken)"));
  const people = [];
  const counts = emptyCounts();
  for (const row of rows.slice(1)) {
    const name = (row[0] || "").trim();
    if (!name) continue;
    const countKey = COUNT_ROWS[name.toLowerCase()];
    if (countKey) {
      for (const column of columns) counts[countKey][column.iso] = tidyNumber(row[column.index] || "");
      continue;
    }
    if (isSkippableName(name)) continue;
    const balance = balanceAt >= 0 ? tidyNumber(row[balanceAt] || "") : "";
    const requested = requestedAt >= 0 ? tidyNumber(row[requestedAt] || "") : "";
    const remaining = remainingAt >= 0 ? tidyNumber(row[remainingAt] || "") : "";
    const byDate = readByDate(row, columns);
    if (!hasAttendance(byDate) && !balance && !requested && !remaining) continue;
    people.push({ name, byDate, balance, requested, remaining });
  }
  return { dates: columns.map((column) => column.iso), people, counts };
}

function isTeamStop(value) {
  return /^(total|average|number of days|average per day)\b/i.test(value);
}

function columnNames(rows, startRow, col) {
  const names = [];
  for (let i = startRow + 1; i < rows.length; i++) {
    const value = (rows[i][col] || "").trim();
    if (!value) continue;
    if (isTeamStop(value)) break;
    if (/^\d/.test(value)) continue;
    names.push(value);
  }
  return names;
}

export function parseTeams(rows) {
  let best = [];
  for (let r = 0; r < rows.length; r++) {
    const found = [];
    rows[r].forEach((cell, col) => {
      const name = String(cell || "").trim();
      if (!name || isTeamStop(name) || /^\d/.test(name)) return;
      const names = columnNames(rows, r, col);
      if (names.length >= 2) found.push({ name, names });
    });
    if (found.length >= 2 && found.length > best.length) best = found;
  }
  return best.map((team) => ({
    id: `team:${normName(team.name)}`,
    name: team.name,
    source: "sheet",
    names: team.names,
  }));
}

function departmentTeams(people) {
  const order = [];
  const grouped = new Map();
  for (const person of people) {
    if (!person.department || person.department === "Other" || person.department === "Everyone") continue;
    if (!grouped.has(person.department)) {
      grouped.set(person.department, []);
      order.push(person.department);
    }
    grouped.get(person.department).push(person.name);
  }
  return order.map((department) => ({
    id: `dept:${normName(department)}`,
    name: deptLabel(department),
    source: "department",
    names: grouped.get(department),
  }));
}

export function buildModel({ departmentRows, staffRows, teamRows }) {
  const department = departmentRows ? parseDepartmentRows(departmentRows) : { dates: [], people: [] };
  const staff = staffRows ? parseAttendanceRows(staffRows) : { dates: [], people: [], counts: emptyCounts() };
  if (!department.people.length && !staff.people.length) {
    throw new Error("No people on the sheet");
  }
  const people = mergePeople(department.people, staff.people);
  const labels = labelPeople(people);
  const labelByNorm = new Map(people.map((person) => [normName(person.name), labels.get(person.name)]));
  const leave = (staff.people || [])
    .filter((person) => person.balance || person.requested || person.remaining)
    .map((person) => ({
      name: person.name,
      label: labelByNorm.get(normName(person.name)) || person.name,
      balance: person.balance || "",
      requested: person.requested || "",
      remaining: person.remaining || "",
    }));
  return {
    people,
    dates: [...new Set([...department.dates, ...staff.dates])].sort(),
    teams: [
      ...(teamRows ? parseTeams(teamRows) : []),
      ...departmentTeams(people),
    ],
    counts: staff.counts || emptyCounts(),
    leave,
  };
}

function mergePeople(departmentPeople, staffPeople) {
  const byName = new Map();
  for (const person of departmentPeople) {
    byName.set(normName(person.name), {
      name: person.name,
      department: person.department,
      byDate: { ...person.byDate },
      balance: "",
      requested: "",
      remaining: "",
    });
  }
  for (const person of staffPeople) {
    const key = normName(person.name);
    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, {
        name: person.name,
        department: "Other",
        byDate: { ...person.byDate },
        balance: person.balance || "",
        requested: person.requested || "",
        remaining: person.remaining || "",
      });
      continue;
    }
    for (const [iso, status] of Object.entries(person.byDate)) {
      if (status && status !== "blank") existing.byDate[iso] = status;
    }
    if (person.balance) existing.balance = person.balance;
    if (person.requested) existing.requested = person.requested;
    if (person.remaining) existing.remaining = person.remaining;
  }
  return [...byName.values()];
}

export function matchRosterName(people, short, used = new Set()) {
  const tokens = normName(short).split(" ").filter(Boolean);
  if (!tokens.length) return null;
  const last = tokens[tokens.length - 1];
  const initial = last.length === 1 ? last : "";
  const words = initial ? tokens.slice(0, -1) : tokens;
  if (!words.length) return null;
  let candidates = people.filter((person) => {
    if (used.has(person.name)) return false;
    const nameWords = new Set(normName(person.name).split(" "));
    return words.every((word) => nameWords.has(word));
  });
  if (initial) {
    const narrowed = candidates.filter((person) => surnameInitial(person.name).toLowerCase() === initial);
    if (narrowed.length) candidates = narrowed;
  }
  return candidates.length === 1 ? candidates[0] : null;
}

export function teamMembers(model, teamId) {
  const team = (model.teams || []).find((item) => item.id === teamId);
  if (!team) return [];
  const used = new Set();
  const members = [];
  for (const short of team.names) {
    const person = matchRosterName(model.people, short, used);
    if (!person) continue;
    used.add(person.name);
    members.push(person);
  }
  return members;
}

function givenName(name) {
  return name.replace(/\(.*?\)/g, " ").trim().split(/\s+/)[0];
}

function surnameInitial(name) {
  const parts = name.replace(/\(.*?\)/g, " ").trim().split(/\s+/);
  for (let i = parts.length - 1; i >= 1; i--) {
    if (!PARTICLES.has(parts[i].toLowerCase())) return parts[i][0].toUpperCase();
  }
  return "";
}

function baseLabel(name) {
  const normalised = normName(name);
  if (normalised.includes("siyabonga") && normalised.includes("nono")) return "Siya";
  return givenName(name);
}

export function labelPeople(people) {
  const labels = new Map(people.map((person) => [person.name, baseLabel(person.name)]));
  const counts = new Map();
  for (const label of labels.values()) counts.set(label, (counts.get(label) || 0) + 1);
  for (const person of people) {
    const label = labels.get(person.name);
    if (counts.get(label) > 1) {
      const initial = surnameInitial(person.name);
      labels.set(person.name, initial ? `${baseLabel(person.name)} ${initial}` : label);
    }
  }
  return labels;
}

export function deptLabel(name) {
  return DEPT_LABELS[name] || name.replace(/\s*\(.*?\)\s*/g, " ").trim();
}

export function boardFor(model, iso, teamId) {
  const onSheet = model.dates.includes(iso);
  const statusOf = (person) => (onSheet ? person.byDate[iso] || "blank" : "blank");
  const chosen = (model.teams || []).find((item) => item.id === teamId) || null;
  const members = teamMembers(model, teamId);
  const featured = members.filter((person) => statusOf(person) === "in");
  const teamNames = new Set(members.map((person) => person.name));
  const rest = [];
  for (const person of model.people) {
    if (teamNames.has(person.name) || statusOf(person) !== "in") continue;
    const label = deptLabel(person.department);
    let group = rest[rest.length - 1];
    if (!group || group.department !== person.department) {
      group = { department: person.department, label, people: [] };
      rest.push(group);
    }
    group.people.push(person);
  }
  const labels = labelPeople(model.people);
  const present = (person) => ({ name: person.name, label: labels.get(person.name) || person.name });
  const readCount = (key) => {
    if (!onSheet) return "";
    const value = model.counts?.[key]?.[iso];
    return value == null ? "" : value;
  };
  return {
    onSheet,
    holiday: onSheet && model.people.some((person) => statusOf(person) === "holiday"),
    team: chosen ? { id: chosen.id, name: chosen.name } : null,
    featured: featured.map(present),
    rest: rest.map((group) => ({ label: group.label, people: group.people.map(present) })),
    counts: {
      working: readCount("working"),
      away: readCount("away"),
      home: readCount("home"),
    },
  };
}

async function fetchCsv(sheetId, gid, fetchImpl, { requireDates }) {
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`;
  const response = await fetchImpl(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Sheet ${gid} returned ${response.status}`);
  const text = await response.text();
  if (/^\s*</.test(text) || text.includes("accounts.google.com")) {
    throw new Error("The leave sheet is not readable");
  }
  const rows = parseCsv(text);
  if (!rows.length) throw new Error("The leave sheet was empty");
  if (requireDates && !rows[0].some((cell) => parseSheetDate(cell))) {
    throw new Error("The leave sheet had no dates");
  }
  return rows;
}

async function discoverGids(sheetId, fetchImpl) {
  try {
    const response = await fetchImpl(`https://docs.google.com/spreadsheets/d/${sheetId}/htmlview`, { cache: "no-store" });
    if (!response.ok) return FALLBACK_GIDS;
    const html = await response.text();
    const found = {};
    const pattern = /name: "([^"]+)"[\s\S]{0,500}?gid: "(-?\d+)"/g;
    let match = pattern.exec(html);
    while (match) {
      found[match[1]] = match[2];
      match = pattern.exec(html);
    }
    return {
      staff: found.STAFF || FALLBACK_GIDS.staff,
      department: found.Department || FALLBACK_GIDS.department,
      team: found.Sheet5 || FALLBACK_GIDS.team,
    };
  } catch {
    return FALLBACK_GIDS;
  }
}

export async function fetchSheetModel(sheetId, fetchImpl = globalThis.fetch) {
  const id = String(sheetId || "").trim();
  if (!id) throw new Error("No sheet");
  const gids = await discoverGids(id, fetchImpl);
  const [department, staff, team] = await Promise.allSettled([
    fetchCsv(id, gids.department, fetchImpl, { requireDates: true }),
    fetchCsv(id, gids.staff, fetchImpl, { requireDates: true }),
    fetchCsv(id, gids.team, fetchImpl, { requireDates: false }),
  ]);
  if (department.status === "rejected" && staff.status === "rejected") {
    throw department.reason;
  }
  return buildModel({
    departmentRows: department.status === "fulfilled" ? department.value : null,
    staffRows: staff.status === "fulfilled" ? staff.value : null,
    teamRows: team.status === "fulfilled" ? team.value : null,
  });
}
