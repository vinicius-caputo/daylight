import type { Task } from "./types.ts";

export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function nextDate(date = new Date()): string {
  const next = new Date(date);
  next.setDate(next.getDate() + 1);
  return localDate(next);
}

export function taskGroups(tasks: Task[], today: string, tomorrow: string) {
  const sort = (a: Task, b: Task) =>
    Number(a.completed) - Number(b.completed) || a.createdAt - b.createdAt;
  return {
    overdue: tasks.filter((t) => t.due < today && !t.completed).sort(sort),
    today: tasks.filter((t) => t.due === today).sort(sort),
    tomorrow: tasks.filter((t) => t.due === tomorrow).sort(sort),
    upcoming: tasks
      .filter((t) => t.due > tomorrow)
      .sort((a, b) => a.due.localeCompare(b.due) || sort(a, b)),
    completed: tasks
      .filter((t) => t.completed)
      .sort((a, b) => b.createdAt - a.createdAt),
  };
}

export function isTask(value: unknown): value is Task {
  if (!value || typeof value !== "object") return false;
  const t = value as Task;
  return (
    typeof t.id === "string" &&
    typeof t.title === "string" &&
    t.title.trim().length > 0 &&
    t.title.length <= 240 &&
    typeof t.due === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(t.due) &&
    localDate(new Date(`${t.due}T12:00:00`)) === t.due &&
    typeof t.completed === "boolean" &&
    Number.isFinite(t.createdAt)
  );
}
