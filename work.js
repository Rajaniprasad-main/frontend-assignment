// Pure logic for the All work screen: dates, sorting, filtering, grouping.
// No DOM in here, so it can be tested with `npm test`.

const DAY = 86400000;
const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };

// The production links in the sidebar are groups of job types.
export const VIEWS = {
  shoots: { label: "Shoots", types: ["Shoot Prep", "Script", "Storyboard"] },
  post: {
    label: "Post",
    types: ["Offline Cut", "Online Cut", "Colour Grade", "Sound Mix", "Edit Feedback", "Thumbnail", "Caption Copy"],
  },
  deliveries: { label: "Deliveries", types: ["Final Delivery"] },
};

const toTime = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso ?? "")) return NaN;
  return Date.parse(`${iso}T00:00:00Z`);
};

// Days from today: negative is late, 0 is today, null is a missing or bad date.
export function daysUntil(due, today) {
  const diff = (toTime(due) - toTime(today)) / DAY;
  return Number.isNaN(diff) ? null : diff;
}

export function shiftDate(iso, days) {
  const time = toTime(iso);
  return Number.isNaN(time) ? iso : new Date(time + days * DAY).toISOString().slice(0, 10);
}

export const isDone = (item) => item.status === "done";
export const isStuck = (item) => item.status === "blocked" || item.status === "client_review";
export const isLate = (item, today) => !isDone(item) && (daysUntil(item.due, today) ?? 0) < 0;
export const isToday = (item, today) => !isDone(item) && daysUntil(item.due, today) === 0;

// Every item lands in exactly one section, so nothing is lost or shown twice.
export function sectionOf(item, today) {
  if (isDone(item)) return "done";
  const days = daysUntil(item.due, today);
  if (days !== null && days < 0) return "late";
  if (days === 0) return "today";
  if (isStuck(item)) return "stuck";
  return days !== null && days <= 7 ? "week" : "later";
}

// Oldest due date first, then highest priority. Undated items go last.
export function compareItems(a, b) {
  const dateA = a.due || "9999";
  const dateB = b.due || "9999";
  if (dateA !== dateB) return dateA < dateB ? -1 : 1;
  const rank = (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2);
  return rank || String(a.id).localeCompare(String(b.id));
}

export function filterItems(items, { q = "", type = "", owner = "", client = "", view = "" } = {}) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (type && item.type !== type) return false;
    if (owner && !(item.owners ?? []).includes(owner)) return false;
    if (client && item.client !== client) return false;
    if (VIEWS[view] && !VIEWS[view].types.includes(item.type)) return false;
    const text = `${item.id} ${item.title} ${item.client} ${item.brand}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function focusItems(items, focus, today) {
  if (focus === "late") return items.filter((i) => isLate(i, today));
  if (focus === "today") return items.filter((i) => isToday(i, today));
  if (focus === "stuck") return items.filter(isStuck);
  return items;
}

export function groupSections(items, today) {
  const sections = { late: [], today: [], stuck: [], week: [], later: [], done: [] };
  for (const item of [...items].sort(compareItems)) sections[sectionOf(item, today)].push(item);
  return sections;
}

export function groupByDue(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.due || "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups].map(([due, rows]) => ({ due, rows }));
}

export function summarise(items, today) {
  const late = items.filter((i) => isLate(i, today));
  const stuck = items.filter(isStuck);
  return {
    open: items.filter((i) => !isDone(i)).length,
    done: items.filter(isDone).length,
    late: late.length,
    worst: Math.max(0, ...late.map((i) => -daysUntil(i.due, today))),
    today: items.filter((i) => isToday(i, today)).length,
    stuck: stuck.length,
    blocked: stuck.filter((i) => i.status === "blocked").length,
    withClient: stuck.filter((i) => i.status === "client_review").length,
  };
}

// Late and due-today load per person. A shared job counts for each owner.
export function loadByOwner(items, today) {
  const load = new Map();
  for (const item of items) {
    const key = isLate(item, today) ? "late" : isToday(item, today) ? "today" : null;
    if (!key) continue;
    for (const owner of item.owners ?? []) {
      if (!load.has(owner)) load.set(owner, { owner, late: 0, today: 0 });
      load.get(owner)[key] += 1;
    }
  }
  return [...load.values()].sort((a, b) => b.late - a.late || b.today - a.today || a.owner.localeCompare(b.owner));
}

// 5x the real jobs, with new IDs and dates spread so some are much later.
export function overload(items) {
  return [0, -3, 2, -6, 5].flatMap((shift, copy) =>
    items.map((item) => ({
      ...item,
      id: String(item.id).replace(/\d+$/, (n) => Number(n) + copy * items.length),
      due: shiftDate(item.due, shift),
    })),
  );
}
