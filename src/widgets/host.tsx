import { createContext, useContext, type ComponentType } from "react";
import type { DashboardConfig } from "../dashboard";
import type { Service, Services, Settings, Task } from "../types";
import type { taskGroups } from "../tasks";
export interface WidgetHost {
  now: Date;
  today: string;
  tomorrow: string;
  groups: ReturnType<typeof taskGroups>;
  completed: number;
  ready: boolean;
  storageError: string;
  settings: Settings;
  services: Services;
  busy: boolean;
  gameMode: boolean;
  artworkError: boolean;
  setArtworkError: (value: boolean) => void;
  config: DashboardConfig;
  configReady: boolean;
  configError: string;
  localImages: Record<string, string>;
  updateConfig: (
    change: (config: DashboardConfig) => DashboardConfig,
  ) => Promise<void>;
  updateTasks: (change: (tasks: Task[]) => Task[]) => Promise<void>;
  add: (due?: string) => void;
  editTask: (task: Task) => void;
  expand: (id: string) => void;
  setNotice: (message: string) => void;
  run: (work: () => Promise<void>) => Promise<void>;
  openService: (service: Service) => Promise<void>;
  musicControl: (action: "toggle" | "next" | "previous") => Promise<void>;
  discordControl: (
    action: "toggle_microphone" | "toggle_audio",
  ) => Promise<void>;
  openSpotifyDevices: () => void;
  openDiscordDevices: () => void;
  allowInteraction: () => boolean;
}
export interface WidgetProps {
  expanded: boolean;
}
export interface WidgetDefinition {
  id: string;
  name: string;
  description: string;
  icon: ComponentType<{ size?: number }>;
  Component: ComponentType<WidgetProps>;
  expansion?: "local" | Service;
}
export const WidgetContext = createContext<WidgetHost | null>(null);
export function useWidgetHost() {
  const host = useContext(WidgetContext);
  if (!host) throw Error("Missing widget host.");
  return host;
}
// Contributor widgets can persist their own JSON without changing the native host.
export function useWidgetData<T>(
  id: string,
  fallback: T,
  validate: (value: unknown) => value is T,
): [T, (next: T | ((previous: T) => T)) => Promise<void>] {
  const { config, updateConfig } = useWidgetHost();
  const saved = config.widgetData[id],
    value = validate(saved) ? saved : fallback;
  return [
    value,
    async (next: T | ((previous: T) => T)) => {
      await updateConfig((c) => {
        const stored = c.widgetData[id];
        const previous = validate(stored) ? stored : fallback;
        const value =
          typeof next === "function"
            ? (next as (previous: T) => T)(previous)
            : next;
        if (!validate(value)) throw Error("Invalid widget data.");
        return { ...c, widgetData: { ...c.widgetData, [id]: value } };
      });
    },
  ];
}
