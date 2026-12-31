// Renders the All work screen. All sorting and filtering rules live in work.js.
import {
  VIEWS, daysUntil, filterItems, focusItems, groupByDue, groupSections, loadByOwner, overload, summarise,
} from "./work.js";

const STATUS = {
  todo: { label: "To do", icon: '<circle cx="8" cy="8" r="5.5"/>' },
  in_progress: { label: "In progress", icon: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>' },
  client_review: { label: "With client", icon: '<path d="M4 12l8-8M6 4h6v6"/>' },
  blocked: { label: "Blocked", icon: '<circle cx="8" cy="8" r="5.5"/><path d="M5.5 8h5"/>' },
  done: { label: "Done", icon: '<path d="M3.5 8.5l3 3 6-7"/>' },
};
const SECTIONS = [
  { key: "late", title: "Late", cap: 12 },
  { key: "today", title: "Due today", cap: 8 },
  { key: "stuck", title: "Stuck, not due yet", cap: 8 },
  { key: "week", title: "Next 7 days", note: "Not late, not stuck.", cap: 20, folded: true },
  { key: "later", title: "Later", note: "Due in more than 7 days, or no date set.", cap: 20, folded: true },
  { key: "done", title: "Done", note: "Finished work.", cap: 20, folded: true },
];
const DATA_MODES = { normal: "Normal", empty: "Empty", "5x": "5x" };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LONG_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const FILTERS = ["q", "type", "owner", "client", "view", "focus"];

const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const esc = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let source = { today: "", items: [], clients: [], people: new Map() };
let items = [];
const filters = Object.fromEntries(FILTERS.map((key) => [key, ""]));
let mode = "normal";
const openSections = new Set(); // folded sections the person opened
const fullSections = new Set(); // sections showing every row
const openRows = new Set();
const drafts = new Map(); // edited messages by job ID, so a redraw does not lose them

/* ---------- Formatting ---------- */

function dateParts(iso) {
  if (daysUntil(iso, iso) === null) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  return { weekday: date.getUTCDay(), day: date.getUTCDate(), month: date.getUTCMonth() };
}
function shortDate(iso) {
  const d = dateParts(iso);
  return d ? `${DAYS[d.weekday]} ${d.day} ${MONTHS[d.month]}` : "No date";
}
function longDate(iso) {
  const d = dateParts(iso);
  return d ? `${LONG_DAYS[d.weekday]} ${d.day} ${LONG_MONTHS[d.month]}` : "";
}
const person = (initials) => source.people.get(initials) ?? { name: initials, role: "" };
const firstName = (initials) => person(initials).name.split(" ")[0];
const ownersOf = (item) => item.owners ?? [];

/* ---------- URL state, so a filtered view can be shared ---------- */

function readUrl() {
  const params = new URLSearchParams(location.search);
  for (const key of FILTERS) filters[key] = params.get(key) ?? "";
  mode = Object.hasOwn(DATA_MODES, params.get("data") ?? "") ? params.get("data") : "normal";
}
function writeUrl() {
  const params = new URLSearchParams();
  for (const key of FILTERS) if (filters[key]) params.set(key, filters[key]);
  if (mode !== "normal") params.set("data", mode);
  const query = params.toString();
  history.replaceState(null, "", query ? `?${query}` : location.pathname);
}
// Ignore filter values that do not exist, e.g. from an old or mistyped link.
function dropUnknownFilters() {
  if (!source.items.some((i) => i.type === filters.type)) filters.type = "";
  if (!source.items.some((i) => i.client === filters.client)) filters.client = "";
  if (!source.items.some((i) => ownersOf(i).includes(filters.owner))) filters.owner = "";
  if (!Object.hasOwn(VIEWS, filters.view)) filters.view = "";
  if (filters.view && filters.type && !VIEWS[filters.view].types.includes(filters.type)) filters.type = "";
  if (!["late", "today", "stuck"].includes(filters.focus)) filters.focus = "";
}

/* ---------- Pieces ---------- */

function navLink({ key, attrs, label, active, late = 0 }) {
  return `<button type="button" class="nav-link" data-key="${esc(key)}" ${attrs} aria-pressed="${active}">
    <span>${esc(label)}</span>${late ? `<span class="late-count">${late} late</span>` : ""}</button>`;
}

function renderNav() {
  const clients = source.clients.map((name) =>
    navLink({
      key: `client-${name}`,
      attrs: `data-action="client" data-value="${esc(name)}"`,
      label: name,
      active: filters.client === name,
      late: summarise(items.filter((i) => i.client === name), source.today).late,
    }),
  );
  const views = Object.entries(VIEWS).map(([key, view]) =>
    navLink({ key: `view-${key}`, attrs: `data-action="view" data-value="${key}"`, label: view.label, active: filters.view === key }),
  );
  const modes = Object.entries(DATA_MODES).map(
    ([key, label]) =>
      `<button type="button" data-key="mode-${key}" data-action="mode" data-value="${key}" aria-pressed="${mode === key}">${label}</button>`,
  );
  $("nav").innerHTML = `
    <div class="nav-group"><p class="nav-label">Production</p>
      ${navLink({ key: "all", attrs: 'data-action="reset"', label: "All work", active: !filters.view && !filters.client })}
      ${views.join("")}</div>
    ${clients.length ? `<div class="nav-group"><p class="nav-label">Clients</p>${clients.join("")}</div>` : ""}
    <div class="nav-group"><p class="nav-label">Preview data</p><div class="switch">${modes.join("")}</div></div>`;
}

function renderSelects() {
  const allowed = VIEWS[filters.view]?.types;
  const types = [...new Set(source.items.map((i) => i.type))].filter((t) => !allowed || allowed.includes(t)).sort();
  const owners = [...new Set(source.items.flatMap(ownersOf))].sort((a, b) => person(a).name.localeCompare(person(b).name));
  const option = (value, label, current) => `<option value="${esc(value)}"${value === current ? " selected" : ""}>${esc(label)}</option>`;
  $("type").innerHTML = option("", "All types", filters.type) + types.map((t) => option(t, t, filters.type)).join("");
  $("owner").innerHTML = option("", "Everyone", filters.owner) + owners.map((o) => option(o, person(o).name, filters.owner)).join("");
}

function tile(key, count, label, note) {
  return `<button type="button" class="tile tile-${key}${count ? "" : " is-zero"}" data-key="tile-${key}" data-action="focus" data-value="${key}" aria-pressed="${filters.focus === key}">
    <span class="tile-number">${count}</span>
    <span class="tile-text"><span class="tile-label">${label}</span><span class="tile-note">${note}</span></span></button>`;
}

function renderLoad(visible) {
  const load = loadByOwner(visible, source.today);
  const max = Math.max(0, ...load.map((p) => p.late + p.today));
  const bar = (p) =>
    max <= 8
      ? "<i class='late'></i>".repeat(p.late) + "<i class='today'></i>".repeat(p.today)
      : `<i class="late" style="flex:0 1 ${(p.late / max) * 100}%"></i><i class="today" style="flex:0 1 ${(p.today / max) * 100}%"></i>`;
  const people = load.map(
    (p) => `<button type="button" class="person" data-key="person-${esc(p.owner)}" data-action="owner" data-value="${esc(p.owner)}" aria-pressed="${filters.owner === p.owner}">
      <span class="person-name">${esc(firstName(p.owner))}</span>
      <span class="person-count">${p.late} late, ${p.today} today</span>
      <span class="person-bar" aria-hidden="true">${bar(p)}</span></button>`,
  );
  return `<section class="load" aria-labelledby="load-title">
    <div class="load-head"><h2 id="load-title">Who has it</h2><span>Late and due today</span></div>
    ${people.length ? `<div class="people">${people.join("")}</div>` : '<p class="muted">Nobody has late work or work due today.</p>'}
  </section>`;
}

function renderSummary(visible) {
  const s = summarise(visible, source.today);
  return `<div class="summary">
    <div class="tiles">
      ${tile("late", s.late, "Late", s.late ? `Up to ${plural(s.worst, "day")} late` : "Nothing late")}
      ${tile("today", s.today, "Due today", s.today ? "Still time to save" : "Nothing due today")}
      ${tile("stuck", s.stuck, "Stuck", s.stuck ? `${s.blocked} blocked, ${s.withClient} with client` : "Nothing stuck")}
    </div>
    ${renderLoad(visible)}
  </div>`;
}

function draftMessage(item) {
  const days = daysUntil(item.due, source.today);
  const when =
    days === null ? "It has no due date yet." : days < 0 ? `It was due ${shortDate(item.due)}.` : days === 0 ? "It is due today." : `It is due ${shortDate(item.due)}.`;
  if (item.status === "client_review") {
    return `Hi ${item.client} team, we are waiting for your feedback on "${item.title}" (${item.id}). ${when} Can you send your notes or approval today?`;
  }
  const names = ownersOf(item).map(firstName).join(" and ") || "team";
  return `Hi ${names}, "${item.title}" (${item.id}) for ${item.client} is blocked. ${when} What is stopping it, and who can fix that?`;
}

function renderDetail(item, id) {
  const facts = [
    ["Brand", item.brand],
    ["Type", item.type],
    ["Priority", item.priority],
    ["Due", shortDate(item.due)],
    ["Owners", ownersOf(item).map((o) => [person(o).name, person(o).role].filter(Boolean).join(", ")).join("; ") || "Nobody yet"],
  ];
  const canNudge = item.status === "client_review" || item.status === "blocked";
  return `<div class="detail" id="${id}">
    <dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v || "Not set")}</dd></div>`).join("")}</dl>
    ${canNudge ? `<div class="draft"><label for="${id}-text">${item.status === "blocked" ? "Message to the owners" : "Message to the client"}</label>
      <textarea id="${id}-text" rows="3" data-key="draft-${esc(item.id)}" data-draft="${esc(item.id)}">${esc(drafts.get(item.id) ?? draftMessage(item))}</textarea>
      <button type="button" class="button" data-action="copy" data-target="${id}-text">Copy message</button></div>` : ""}
  </div>`;
}

function renderRow(item) {
  const status = STATUS[item.status] ?? { label: item.status || "No status", icon: STATUS.todo.icon };
  const stuck = item.status === "blocked" || item.status === "client_review";
  const open = openRows.has(item.id);
  const id = `detail-${String(item.id).replace(/[^\w-]/g, "_")}`;
  const attrs = `data-action="row" data-value="${esc(item.id)}" aria-expanded="${open}" aria-controls="${id}"`;
  const loud = item.priority === "urgent" || item.priority === "high";
  return `<li class="row${stuck ? " is-stuck" : ""}">
    <div class="row-main" data-row="${esc(item.id)}">
      <div class="job"><h3>${esc(item.title)}</h3>
        <p>${loud ? `<span class="priority ${item.priority}">${item.priority === "urgent" ? "Urgent" : "High"}</span>` : ""}<span>${esc(item.client)}</span><span>${esc(item.id)}</span></p></div>
      <span class="status"><svg viewBox="0 0 16 16" aria-hidden="true">${status.icon}</svg>${esc(status.label)}</span>
      <span class="owners">${esc(ownersOf(item).map(firstName).join(", ") || "Nobody yet")}</span>
      ${stuck ? `<button type="button" class="button nudge" data-key="nudge-${esc(item.id)}" ${attrs} aria-label="${item.status === "blocked" ? "Unblock" : "Chase"}: ${esc(item.title)}">${item.status === "blocked" ? "Unblock" : "Chase"}</button>` : ""}
      <button type="button" class="chevron" data-key="row-${esc(item.id)}" ${attrs} aria-label="Details: ${esc(item.title)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg></button>
    </div>${open ? renderDetail(item, id) : ""}</li>`;
}

function renderRail(due) {
  const days = daysUntil(due, source.today);
  if (days === null) return { cls: "", html: '<span class="rail-text"><b>No date</b></span>' };
  if (days < 0) {
    const late = -days;
    return {
      cls: `heat-${Math.min(late, 4)}`,
      html: `<span class="rail-number">${late}</span><span class="rail-text"><b>${late === 1 ? "day" : "days"} late</b>${shortDate(due)}</span>`,
    };
  }
  const d = dateParts(due);
  if (days === 0) return { cls: "is-today", html: `<span class="rail-number is-word">Today</span><span class="rail-text"><b>${DAYS[d.weekday]}</b>${d.day} ${MONTHS[d.month]}</span>` };
  return { cls: "", html: `<span class="rail-number">${d.day}</span><span class="rail-text"><b>${DAYS[d.weekday]}</b>${MONTHS[d.month]}</span>` };
}

function renderGroups(rows, neutral) {
  return groupByDue(rows)
    .map(({ due, rows: group }) => {
      const rail = renderRail(due);
      const text = neutral ? `<span class="rail-text"><b>${shortDate(due)}</b></span>` : rail.html;
      return `<div class="group"><div class="rail ${neutral ? "" : rail.cls}">${text}</div><ul>${group.map(renderRow).join("")}</ul></div>`;
    })
    .join("");
}

function renderSection({ key, title, note, cap, folded }, rows) {
  if (!rows.length) return "";
  // A search should never hide its own results inside a folded section.
  const forced = Boolean(filters.q || filters.type);
  const open = !folded || forced || openSections.has(key);
  const shown = fullSections.has(key) ? rows : rows.slice(0, cap);
  const toggle =
    folded && !forced
      ? `<button type="button" class="button" data-key="section-${key}" data-action="section" data-value="${key}" aria-expanded="${open}">${open ? "Hide" : "Show"} ${rows.length}<span class="sr"> ${title}</span></button>`
      : "";
  const more =
    open && rows.length > cap
      ? `<button type="button" class="link" data-key="more-${key}" data-action="more" data-value="${key}">${shown.length < rows.length ? `Show ${rows.length - shown.length} more` : "Show fewer"}<span class="sr"> in ${title}</span></button>`
      : "";
  return `<section class="section${folded ? " is-folded" : ""}" aria-labelledby="title-${key}">
    <div class="section-head"><div><h2 id="title-${key}">${title} <span>${rows.length}</span></h2>${note ? `<p>${note}</p>` : ""}</div>${toggle}</div>
    ${open ? renderGroups(shown, key === "done") : ""}${more}</section>`;
}

function renderChips() {
  const labels = {
    focus: { late: "Late", today: "Due today", stuck: "Stuck" }[filters.focus],
    client: filters.client,
    view: VIEWS[filters.view]?.label,
    owner: filters.owner && person(filters.owner).name,
    type: filters.type,
    q: filters.q && `"${filters.q}"`,
  };
  const chips = Object.entries(labels)
    .filter(([, label]) => label)
    .map(([key, label]) => `<button type="button" class="chip" data-action="clear" data-value="${key}" aria-label="Remove filter: ${esc(label)}">${esc(label)} <span aria-hidden="true">×</span></button>`);
  if (!chips.length) return "";
  return `<div class="chips"><span>Showing only</span>${chips.join("")}<button type="button" class="link" data-action="reset">Clear all</button></div>`;
}

const message = (title, text, action = "") => `<div class="message"><h2>${title}</h2><p>${text}</p>${action}</div>`;

/* ---------- Render ---------- */

function render() {
  const focusKey = document.activeElement?.dataset?.key;
  items = mode === "empty" ? [] : mode === "5x" ? overload(source.items) : source.items;
  writeUrl();
  renderNav();
  renderSelects();
  if ($("search").value !== filters.q) $("search").value = filters.q;
  const isEmpty = items.length === 0;
  for (const id of ["search", "type", "owner"]) $(id).hidden = isEmpty;

  const matching = filterItems(items, filters);
  const s = summarise(matching, source.today);
  $("heading").textContent = filters.client || VIEWS[filters.view]?.label || "All work";
  $("subtitle").textContent = [longDate(source.today), isEmpty ? "No jobs yet" : `${s.open} open, ${s.done} done`].filter(Boolean).join(". ");

  if (isEmpty) {
    $("content").innerHTML = message(
      "No work here yet",
      "When jobs are added, late, due today and stuck work will show up here first.",
      mode === "empty" ? '<button type="button" class="button" data-action="mode" data-value="normal">Show the normal data</button>' : "",
    );
  } else {
    const sections = groupSections(focusItems(matching, filters.focus, source.today), source.today);
    const list = SECTIONS.map((section) => renderSection(section, sections[section.key])).join("");
    const nothing = message("No jobs match", "Nothing fits these filters.", '<button type="button" class="button" data-action="reset">Clear all filters</button>');
    const clear = !filters.focus && !s.late && !s.today && !s.stuck ? '<p class="all-clear">Nothing is late, due today or stuck.</p>' : "";
    $("content").innerHTML = renderSummary(matching) + renderChips() + (list ? clear + list : nothing);
  }
  // Rendering replaces the buttons, so put keyboard focus back where it was.
  if (focusKey) document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
}

function renderTheme() {
  $("theme").textContent = document.documentElement.dataset.theme === "dark" ? "Light theme" : "Dark theme";
}

/* ---------- Actions ---------- */

const toggleIn = (set, value) => (set.has(value) ? set.delete(value) : set.add(value));
const toggleFilter = (key, value) => (filters[key] = filters[key] === value ? "" : value);

function setMenu(open) {
  $("nav").classList.toggle("is-open", open);
  $("menu").setAttribute("aria-expanded", String(open));
}

async function copyDraft(button) {
  const field = $(button.dataset.target);
  try {
    await navigator.clipboard.writeText(field.value);
    button.textContent = "Copied";
  } catch {
    field.focus();
    field.select();
    button.textContent = "Selected, press Ctrl or Cmd + C";
  }
  setTimeout(() => { if (button.isConnected) button.textContent = "Copy message"; }, 2500);
}

const actions = {
  client: (value) => { toggleFilter("client", value); setMenu(false); },
  view: (value) => { toggleFilter("view", value); dropUnknownFilters(); setMenu(false); },
  owner: (value) => toggleFilter("owner", value),
  focus: (value) => toggleFilter("focus", value),
  clear: (value) => { filters[value] = ""; },
  reset: () => { for (const key of FILTERS) filters[key] = ""; setMenu(false); },
  mode: (value) => { mode = value; openRows.clear(); fullSections.clear(); setMenu(false); },
  section: (value) => toggleIn(openSections, value),
  more: (value) => toggleIn(fullSections, value),
  row: (value) => toggleIn(openRows, value),
};

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (button) {
    if (button.dataset.action === "copy") return copyDraft(button);
    actions[button.dataset.action]?.(button.dataset.value);
    return render();
  }
  // The whole row opens its details, unless the person is selecting text.
  const row = event.target.closest("[data-row]");
  if (row && !String(getSelection())) {
    actions.row(row.dataset.row);
    render();
  }
});

document.addEventListener("input", (event) => {
  if (event.target.dataset.draft) drafts.set(event.target.dataset.draft, event.target.value);
});
$("search").addEventListener("input", (e) => { filters.q = e.target.value.trimStart(); render(); });
$("type").addEventListener("change", (e) => { filters.type = e.target.value; render(); });
$("owner").addEventListener("change", (e) => { filters.owner = e.target.value; render(); });
$("menu").addEventListener("click", () => setMenu($("menu").getAttribute("aria-expanded") !== "true"));
$("theme").addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("theme", theme); } catch { /* private mode: the theme still changes, it just is not saved */ }
  renderTheme();
});

/* ---------- Load ---------- */

async function getJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return res.json();
}

async function load() {
  renderTheme();
  try {
    // Names are nice to have: if that file fails, show initials instead.
    const [work, directory] = await Promise.all([
      getJson("data/work-items.json"),
      getJson("data/people-and-clients.json").catch(() => ({})),
    ]);
    const jobs = Array.isArray(work.items) ? work.items : [];
    const clients = (directory.clients ?? []).map((c) => c.name);
    source = {
      today: work.today,
      items: jobs,
      clients: [...new Set([...clients, ...jobs.map((i) => i.client)])].filter(Boolean),
      people: new Map((directory.people ?? []).map((p) => [p.initials, p])),
    };
  } catch (error) {
    console.error(error);
    $("subtitle").textContent = "Could not load";
    for (const id of ["search", "type", "owner"]) $(id).hidden = true;
    $("content").innerHTML = message("The work list did not load", "Check your connection and try again.", '<button type="button" class="button" id="retry">Try again</button>');
    $("retry").addEventListener("click", () => location.reload());
    return;
  }
  readUrl();
  dropUnknownFilters();
  render();
}

load();
