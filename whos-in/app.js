import { addDays, boardFor, fetchSheetModel, mastParts, officeToday, parseSheetId } from "./roster.mjs";

const SHEET_KEY = "whos-in-sheet";
const TEAM_KEY = "whos-in-team";

const weekday = document.querySelector("#weekday");
const num = document.querySelector("#num");
const month = document.querySelector("#month");
const year = document.querySelector("#year");
const flag = document.querySelector("#flag");
const dateInput = document.querySelector("#date");
const todayBtn = document.querySelector("#today");
const refreshBtn = document.querySelector("#refresh");
const sync = document.querySelector("#sync");
const rail = document.querySelector("#rail");
const chooser = document.querySelector("#chooser");
const teamGroups = document.querySelector("#team-groups");
const teamBtn = document.querySelector("#team-btn");
const boardEl = document.querySelector("#board");
const teamHeading = document.querySelector("#team-heading");
const featured = document.querySelector("#featured");
const also = document.querySelector("#also");
const rest = document.querySelector("#rest");
const countWorking = document.querySelector("#count-working");
const countAway = document.querySelector("#count-away");
const countHome = document.querySelector("#count-home");
const ledger = document.querySelector("#ledger");
const leaveBody = document.querySelector("#leave");
const gate = document.querySelector("#gate");
const sheetInput = document.querySelector("#sheet");
const gateMsg = document.querySelector("#gate-msg");
const root = document.querySelector("main");

let model = null;
let selected = readHash() || officeToday();
let teamId = storedTeam();
let choosing = !teamId;
let loading = true;
let railBehavior = "auto";

bind();
registerWorker();
offerInstall();
if (storedId()) load();
else showGate("");

const INSTALL_KEY = "whos-in-install-dismissed";

function offerInstall() {
  const card = document.querySelector("#install");
  const copy = document.querySelector("#install-copy");
  const go = document.querySelector("#install-go");
  const later = document.querySelector("#install-later");
  if (!card || installed() || installDismissed()) return;

  let promptEvent = null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone;

  function show(kind) {
    if (installed() || installDismissed()) return;
    card.hidden = false;
    if (kind === "ios") {
      copy.textContent = "Tap Share, then Add to Home Screen.";
      go.hidden = true;
      return;
    }
    copy.textContent = "Add AC Festive Leave to this device.";
    go.hidden = false;
  }

  function hide() {
    card.hidden = true;
    promptEvent = null;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event;
    show("native");
  });
  window.addEventListener("appinstalled", hide);
  go.addEventListener("click", async () => {
    if (!promptEvent) return;
    promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "dismissed") rememberInstallDismissed();
    hide();
  });
  later.addEventListener("click", () => {
    rememberInstallDismissed();
    hide();
  });
  if (ios) show("ios");
}

function installed() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function installDismissed() {
  try {
    return localStorage.getItem(INSTALL_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberInstallDismissed() {
  try {
    localStorage.setItem(INSTALL_KEY, "1");
  } catch {
    // The prompt stays away for this visit either way.
  }
}

function registerWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

function readHash() {
  const match = location.hash.match(/^#(\d{4}-\d{2}-\d{2})$/);
  return match ? match[1] : null;
}

function bind() {
  document.querySelector("#prev").addEventListener("click", () => select(addDays(selected, -1)));
  document.querySelector("#next").addEventListener("click", () => select(addDays(selected, 1)));
  todayBtn.addEventListener("click", () => select(officeToday()));
  refreshBtn.addEventListener("click", () => load());
  document.querySelector("#sheet-btn").addEventListener("click", () => showGate(""));
  teamBtn.addEventListener("click", openChooser);
  document.querySelector("#change-team").addEventListener("click", openChooser);
  teamGroups.addEventListener("click", (event) => {
    const button = event.target.closest("[data-team]");
    if (!button) return;
    teamId = button.dataset.team;
    choosing = false;
    saveTeam(teamId);
    paint();
  });
  document.querySelector("#open-sheet").addEventListener("click", saveSheet);
  sheetInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") saveSheet();
  });
  dateInput.addEventListener("change", () => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput.value)) select(dateInput.value);
  });
  rail.addEventListener("click", (event) => {
    const button = event.target.closest("[data-date]");
    if (button) select(button.dataset.date);
  });
  window.addEventListener("keydown", (event) => {
    if (event.target.closest("input, textarea, select")) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      select(addDays(selected, -1));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      select(addDays(selected, 1));
    }
  });
  window.addEventListener("hashchange", () => {
    const next = readHash();
    if (next && next !== selected) {
      selected = next;
      paint();
    }
  });
}

function select(iso) {
  selected = iso;
  const nextHash = `#${iso}`;
  if (location.hash !== nextHash) history.replaceState(null, "", nextHash);
  railBehavior = "smooth";
  paint();
}

function storedId() {
  try {
    return localStorage.getItem(SHEET_KEY) || "";
  } catch {
    return "";
  }
}

function storedTeam() {
  try {
    const saved = JSON.parse(localStorage.getItem(TEAM_KEY) || "null");
    if (!saved || saved.sheetId !== storedId()) return "";
    return saved.teamId || "";
  } catch {
    return "";
  }
}

function saveTeam(id) {
  try {
    localStorage.setItem(TEAM_KEY, JSON.stringify({ sheetId: storedId(), teamId: id }));
  } catch {
    // The choice still applies for this visit.
  }
}

function showGate(message) {
  gate.hidden = false;
  root.classList.toggle("is-gate", !model);
  const id = storedId();
  sheetInput.value = id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : "";
  gateMsg.textContent = message || "";
  paint();
}

function hideGate() {
  gate.hidden = true;
  root.classList.remove("is-gate");
}

async function saveSheet() {
  const id = parseSheetId(sheetInput.value);
  if (!id) {
    gateMsg.textContent = "Paste the sheet link";
    return;
  }
  try {
    localStorage.setItem(SHEET_KEY, id);
  } catch {
    gateMsg.textContent = "Couldn't keep the link on this device";
    return;
  }
  hideGate();
  await load();
}

async function load() {
  const id = storedId();
  if (!id) {
    showGate("");
    return;
  }
  loading = true;
  refreshBtn.classList.add("is-busy");
  refreshBtn.disabled = true;
  sync.textContent = "";
  paint();
  try {
    model = await fetchSheetModel(id);
    if (!model.teams.some((team) => team.id === teamId)) {
      teamId = "";
      choosing = true;
    }
    sync.textContent = stamp();
    hideGate();
  } catch {
    if (model) sync.textContent = "Couldn't refresh";
    else showGate("Couldn't reach the sheet");
  } finally {
    loading = false;
    refreshBtn.classList.remove("is-busy");
    refreshBtn.disabled = false;
    paint();
  }
}

function stamp() {
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Johannesburg",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
  return `Updated ${time}`;
}

function paint() {
  const parts = mastParts(selected);
  weekday.textContent = parts.weekday;
  num.textContent = parts.day;
  month.textContent = parts.month;
  year.textContent = parts.year;
  dateInput.value = selected;
  const isToday = selected === officeToday();
  todayBtn.disabled = isToday;
  document.title = `${parts.weekdayShort} ${parts.day} · AC Festive Leave 2026`;

  const active = model?.teams.find((team) => team.id === teamId) || null;
  if (model && !active) teamId = "";
  const board = model && teamId ? boardFor(model, selected, teamId) : null;
  paintFlag(board);
  paintRail();
  paintTeams();
  if (!model) {
    chooser.hidden = true;
    boardEl.hidden = true;
    also.hidden = true;
    paintCounts(null);
    ledger.hidden = true;
    teamBtn.textContent = "Team";
    return;
  }
  teamBtn.textContent = "Team";
  const showChooser = choosing || !active;
  chooser.hidden = !showChooser;
  boardEl.hidden = !active;
  if (!active) {
    also.hidden = true;
    paintCounts(boardFor(model, selected, "").counts);
    paintLeave();
    revealDay();
    return;
  }
  teamHeading.textContent = active.name;
  fillNames(featured, board.featured);
  paintRest(board.rest);
  paintCounts(board.counts);
  paintLeave();
  revealDay();
}

function openChooser() {
  choosing = true;
  paint();
  const current = chooser.querySelector('[aria-pressed="true"]') || chooser;
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  current.scrollIntoView({ block: "center", behavior });
}

function paintTeams() {
  teamGroups.replaceChildren();
  if (!model) return;
  const groups = [
    ["Teams", model.teams.filter((team) => team.source === "sheet")],
    ["Departments", model.teams.filter((team) => team.source === "department")],
  ].filter(([, teams]) => teams.length);
  const titled = groups.length > 1;
  for (const [label, teams] of groups) {
    const block = document.createElement("div");
    block.className = "team-group";
    if (titled) {
      const title = document.createElement("h3");
      title.textContent = label;
      block.append(title);
    }
    const picks = document.createElement("div");
    picks.className = "team-picks";
    for (const team of teams) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "team-pick";
      button.dataset.team = team.id;
      button.textContent = team.name;
      button.setAttribute("aria-pressed", team.id === teamId ? "true" : "false");
      picks.append(button);
    }
    block.append(picks);
    teamGroups.append(block);
  }
}

function paintFlag(board) {
  if (!board) {
    flag.hidden = true;
    return;
  }
  if (!board.onSheet) {
    flag.hidden = false;
    flag.textContent = "Not on the sheet";
    flag.className = "flag missing";
    return;
  }
  if (board.holiday) {
    flag.hidden = false;
    flag.textContent = "Public holiday";
    flag.className = "flag holiday";
    return;
  }
  flag.hidden = true;
}

function paintRail() {
  const dates = model ? model.dates : [];
  rail.replaceChildren();
  let lastMonth = "";
  for (const iso of dates) {
    const parts = mastParts(iso);
    if (parts.monthShort !== lastMonth) {
      const mark = document.createElement("span");
      mark.className = "month-mark";
      mark.textContent = parts.monthShort;
      rail.append(mark);
      lastMonth = parts.monthShort;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day";
    button.dataset.date = iso;
    button.setAttribute("aria-selected", iso === selected ? "true" : "false");
    if (iso === officeToday()) button.setAttribute("aria-current", "date");
    button.setAttribute("aria-label", `${parts.weekday} ${parts.day} ${parts.month}`);
    const small = document.createElement("small");
    small.textContent = parts.weekdayShort;
    const strong = document.createElement("strong");
    strong.textContent = parts.day;
    button.append(small, strong);
    rail.append(button);
  }
}

function revealDay() {
  const selectedDay = rail.querySelector('[aria-selected="true"]');
  if (!selectedDay) return;
  const pad = 8;
  const start = selectedDay.offsetLeft - pad;
  const end = selectedDay.offsetLeft + selectedDay.offsetWidth + pad;
  const viewStart = rail.scrollLeft;
  const viewEnd = viewStart + rail.clientWidth;
  let next = viewStart;
  if (start < viewStart) next = start;
  else if (end > viewEnd) next = end - rail.clientWidth;
  rail.scrollTo({ left: Math.max(0, next), behavior: railBehavior });
  railBehavior = "auto";
}

function fillNames(node, people) {
  node.replaceChildren();
  node.classList.toggle("is-few", !!people && people.length <= 2);
  if (people == null) {
    node.append(skeleton(), skeleton("short"));
    return;
  }
  if (!people.length) {
    const empty = document.createElement("span");
    empty.className = "empty";
    empty.textContent = "—";
    node.append(empty);
    return;
  }
  for (const person of people) {
    const span = document.createElement("span");
    span.className = "name";
    span.textContent = person.label;
    node.append(span);
  }
}

function skeleton(kind) {
  const span = document.createElement("span");
  span.className = kind ? `skel ${kind}` : "skel";
  return span;
}

function paintCounts(counts) {
  const pending = counts == null && loading;
  paintCount(countWorking, pending ? null : counts?.working || "");
  paintCount(countAway, pending ? null : counts?.away || "");
  paintCount(countHome, pending ? null : counts?.home || "");
}

function paintCount(node, value) {
  node.replaceChildren();
  if (value == null) {
    node.append(skeleton("short"));
    return;
  }
  node.textContent = value || "—";
}

function paintLeave() {
  leaveBody.replaceChildren();
  const rows = model?.leave || [];
  ledger.hidden = rows.length === 0;
  for (const person of rows) {
    const tr = document.createElement("tr");
    const name = document.createElement("th");
    name.scope = "row";
    name.textContent = person.label;
    tr.append(name, figureCell(person.balance), figureCell(person.requested), figureCell(person.remaining));
    leaveBody.append(tr);
  }
}

function figureCell(value) {
  const cell = document.createElement("td");
  if (!value) {
    cell.className = "blank";
    cell.textContent = "—";
    return cell;
  }
  cell.textContent = value;
  if (value.startsWith("-")) cell.className = "neg";
  return cell;
}

function paintRest(groups) {
  rest.replaceChildren();
  also.hidden = groups.length === 0;
  for (const group of groups) {
    const block = document.createElement("section");
    block.className = "group";
    const title = document.createElement("h3");
    title.textContent = group.label;
    const names = document.createElement("div");
    names.className = "rest-names";
    for (const person of group.people) {
      const span = document.createElement("span");
      span.className = "rest-name";
      span.textContent = person.label;
      names.append(span);
    }
    block.append(title, names);
    rest.append(block);
  }
}
