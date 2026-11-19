import type { Services, Settings, Task } from "./types";
import { isTask } from "./tasks";
declare global {
  interface Window {
    __TAURI__?: {
      core: {
        invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
      };
      event: {
        listen<T>(
          name: string,
          handler: (event: { payload: T }) => void,
        ): Promise<() => void>;
      };
    };
    daylight?: {
      invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
      onServices(callback: (state: Services) => void): () => void;
    };
  }
}
if (!window.daylight && window.__TAURI__) {
  const tauri = window.__TAURI__;
  window.daylight = {
    invoke: (command, args) =>
      tauri.core.invoke("dashboard_command", { command, args: args || {} }),
    onServices(callback) {
      let active = true;
      let stop: (() => void) | undefined;
      // One complete snapshot event, as in 0.3; register before the initial read.
      let revision = 0;
      tauri.event
        .listen<Services>("services-state", (event) => {
          if (active) {
            revision++;
            callback(event.payload);
          }
        })
        .then(async (unlisten) => {
          if (!active) {
            unlisten();
            return;
          }
          stop = unlisten;
          const before = revision;
          const state = await tauri.core.invoke<Services>("dashboard_command", {
            command: "service_state",
            args: {},
          });
          if (active && revision === before) callback(state);
        })
        .catch(() => {});
      return () => {
        active = false;
        stop?.();
      };
    },
  };
}
export const isDesktop = Boolean(window.daylight);
export const defaultSettings: Settings = {
  fullscreen: false,
  ambientArtwork: true,
  progressEnabled: true,
};
const TASKS_KEY = "daylight.tasks.v1",
  SETTINGS_KEY = "daylight.settings.v1";
export function invoke<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (!window.daylight)
    return Promise.reject(
      new Error("Open the desktop app to use the embedded browser."),
    );
  return window.daylight.invoke<T>(command, args);
}
export async function loadTasks(): Promise<Task[]> {
  if (isDesktop) return invoke("load_tasks");
  const value: unknown = JSON.parse(localStorage.getItem(TASKS_KEY) || "[]");
  if (!Array.isArray(value) || !value.every(isTask))
    throw new Error("Saved data could not be read. It has been preserved.");
  return value;
}
export async function storeTasks(tasks: Task[]): Promise<void> {
  if (isDesktop) return invoke("save_tasks", { tasks });
  localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
}
export async function loadSettings(): Promise<Settings> {
  const value = isDesktop
    ? await invoke<Partial<Settings>>("load_settings")
    : JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
  // Keep supported preferences only, dropping the removed 0.8.0 audio fields.
  return {
    fullscreen:
      typeof value?.fullscreen === "boolean"
        ? value.fullscreen
        : defaultSettings.fullscreen,
    ambientArtwork:
      typeof value?.ambientArtwork === "boolean"
        ? value.ambientArtwork
        : defaultSettings.ambientArtwork,
    progressEnabled:
      typeof value?.progressEnabled === "boolean"
        ? value.progressEnabled
        : defaultSettings.progressEnabled,
  };
}
export async function storeSettings(settings: Settings): Promise<void> {
  if (isDesktop) return invoke("save_settings", { settings });
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
