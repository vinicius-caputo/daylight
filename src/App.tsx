import { BluetoothPanel } from "./BluetoothPanel";
import { UpdateNotice } from "./UpdateNotice";
import packageInfo from "../package.json";
import { useDashboard } from "./useDashboard";
import { KeepAwake } from "./KeepAwake";
import { IconButton } from "./IconButton";
import { TagSettings } from "./TagSettings";
import { WidgetContext, type WidgetHost } from "./widgets/host";
import { widgetById } from "./widgets/registry";
import {
  DashboardGrid,
  WidgetBoundary,
  LayoutEditor,
  WidgetPicker,
} from "./widgets/LayoutEditor";
import { useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import {
  Bluetooth,
  PanelsTopLeft,
  ArrowLeft,
  ExternalLink,
  Headphones,
  Maximize2,
  Minimize2,
  Gamepad2,
  LoaderCircle,
  Monitor,
  Music2,
  Plus,
  RefreshCw,
  Settings2,
  X,
} from "lucide-react";
import {
  defaultSettings,
  invoke,
  isDesktop,
  loadSettings,
  loadTasks,
  storeSettings,
  storeTasks,
} from "./bridge";
import { localDate, nextDate, taskGroups } from "./tasks";
import { emptyServices } from "./types";
import { BrandIcon } from "./BrandIcon";
import { Dialog } from "./Dialog";
import type { Service, Services, Settings, Task } from "./types";

type View = string;
const legacyMediaErrors: Record<string, string> = {
  "Não foi possível acessar a mídia do Windows.":
    "Could not access Windows media.",
  "Abra o Spotify no Windows e inicie uma música.":
    "Open Spotify on Windows and play a track.",
  "Controle de mídia desconhecido.": "Unknown media control.",
  "O Spotify não aceitou este controle.":
    "Spotify did not accept this control.",
  "Não foi possível controlar o Spotify.": "Could not control Spotify.",
  "Este controle não está disponível no Spotify agora.":
    "This control is currently unavailable in Spotify.",
  "O controle de mídia do sistema requer Windows.":
    "System media controls require Windows.",
};
const errorText = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  return legacyMediaErrors[message] || message;
};
function TaskEditor({
  task,
  due: initialDue,
  close,
  save,
}: {
  task: Task | null;
  due: string;
  close: () => void;
  save: (title: string, due: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(task?.title || ""),
    [due, setDue] = useState(task?.due || initialDue);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog title={task ? "Edit task" : "New task"} close={close}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!title.trim() || !due || busy) return;
          setBusy(true);
          try {
            await save(title.trim(), due);
            close();
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <label className="field">
          What would you like to do?
          <input
            required
            data-autofocus
            maxLength={240}
            placeholder="Your next task…"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="field">When?</label>
        <div className="date-options">
          <button
            type="button"
            className={due === localDate() ? "selected" : ""}
            onClick={() => setDue(localDate())}
          >
            Today
          </button>
          <button
            type="button"
            className={due === nextDate() ? "selected" : ""}
            onClick={() => setDue(nextDate())}
          >
            Tomorrow
          </button>
          <input
            aria-label="Task date"
            type="date"
            required
            value={due}
            onChange={(event) => setDue(event.target.value)}
          />
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary full" disabled={busy || !title.trim()}>
          {busy ? (
            <LoaderCircle className="spin" size={18} />
          ) : (
            <Plus size={18} />
          )}
          {task ? "Save changes" : "Add task"}
        </button>
      </form>
    </Dialog>
  );
}

export default function App() {
  const { config, configReady, configError, localImages, updateConfig } =
    useDashboard();
  const [layoutEditing, setLayoutEditing] = useState(false),
    [layoutOpen, setLayoutOpen] = useState(false),
    [pickingSlot, setPickingSlot] = useState<string | null>(null);
  const [now, setNow] = useState(new Date());
  const [view, setView] = useState<View>("dashboard");
  const [tasks, setTasks] = useState<Task[]>([]),
    taskRef = useRef<Task[]>([]);
  const [ready, setReady] = useState(false),
    [storageError, setStorageError] = useState("");
  const settingsRef = useRef(defaultSettings),
    settingsQueue = useRef<Promise<void>>(Promise.resolve());
  const [settings, setSettings] = useState<Settings>(defaultSettings),
    [settingsOpen, setSettingsOpen] = useState(false);
  const [bluetoothOpen, setBluetoothOpen] = useState(false);
  const [blurDraft, setBlurDraft] = useState<number | null>(null);
  const blurPending = useRef<number | null>(null),
    blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function previewBlur(value: number) {
    setBlurDraft(value);
    blurPending.current = value;
    clearTimeout(blurTimer.current);
    blurTimer.current = setTimeout(() => {
      void flushBlur().catch((error) => setNotice(errorText(error)));
    }, 250);
  }
  async function flushBlur() {
    clearTimeout(blurTimer.current);
    const value = blurPending.current;
    if (value === null) return;
    blurPending.current = null;
    try {
      await changeSetting({ backgroundBlur: value });
      setBlurDraft((current) => (current === value ? null : current));
    } catch (error) {
      if (blurPending.current === null) blurPending.current = value;
      throw error;
    }
  }
  useEffect(() => () => clearTimeout(blurTimer.current), []);
  const [editor, setEditor] = useState<{
    task: Task | null;
    due: string;
  } | null>(null);
  const [services, setServices] = useState<Services>(emptyServices),
    [notice, setNotice] = useState("");
  const [gameMode, setGameMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve()),
    running = useRef(false),
    remoteArea = useRef<HTMLDivElement>(null),
    discordDeviceSettings = useRef(false),
    spotifyDevicePicker = useRef(false);
  const today = localDate(now),
    tomorrow = nextDate(now),
    groups = useMemo(
      () => taskGroups(tasks, today, tomorrow),
      [tasks, today, tomorrow],
    );
  const completed = groups.today.filter((task) => task.completed).length;
  const remote = view === "spotify" || view === "discord";
  const media = services.spotify.media;
  const [artworkError, setArtworkError] = useState(false);
  useEffect(() => setArtworkError(false), [media?.artwork]);
  const background = settings.ambientArtwork
    ? (!artworkError && media?.artwork) || "/daylight.png"
    : null;
  const backgroundBlur = blurDraft ?? settings.backgroundBlur;
  const artworkBleed = backgroundBlur * 2;
  async function musicControl(action: "toggle" | "next" | "previous") {
    await run(async () => {
      await invoke("spotify_control", { action });
    });
  }
  async function discordControl(action: "toggle_microphone" | "toggle_audio") {
    await run(async () => {
      await invoke("discord_control", { action });
    });
  }
  async function fullscreen() {
    await run(async () => {
      const enabled = isDesktop
        ? await invoke<boolean>("toggle_fullscreen")
        : !document.fullscreenElement;
      if (!isDesktop) {
        if (enabled) await document.documentElement.requestFullscreen();
        else await document.exitFullscreen();
      }
      await changeSetting({ fullscreen: enabled });
    });
  }
  const allowInteraction = () => {
    if (!gameMode) return true;
    setNotice("Turn off game mode to type or open apps.");
    return false;
  };
  async function toggleGameMode() {
    await run(async () => {
      const enabled = !gameMode;
      await invoke("set_game_mode", { enabled });
      setGameMode(enabled);
      setNotice(
        enabled
          ? "Game mode on · Use widget controls without activating the window. Turn it off to type or open apps."
          : "Game mode off · You can type and open apps again.",
      );
    });
  }

  useEffect(() => {
    let alive = true;
    let receivedServiceEvent = false;
    loadTasks()
      .then((value) => {
        if (alive) {
          taskRef.current = value;
          setTasks(value);
          setReady(true);
        }
      })
      .catch((error) => {
        if (alive) setStorageError(errorText(error));
      });
    loadSettings()
      .then((value) => {
        if (alive) {
          settingsRef.current = value;
          setSettings(value);
        }
      })
      .catch((error) => {
        if (alive) setNotice(errorText(error));
      });
    const timer = setInterval(() => setNow(new Date()), 60_000);
    const stop = window.daylight?.onServices((value) => {
      receivedServiceEvent = true;
      if (alive) setServices(value);
    });
    if (isDesktop)
      void invoke<Services>("service_state")
        .then((value) => {
          if (alive && !receivedServiceEvent) setServices(value);
        })
        .catch((error) => {
          if (alive) setNotice(errorText(error));
        });
    return () => {
      alive = false;
      clearInterval(timer);
      stop?.();
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!isDesktop || !remote) return;
    void invoke("set_service_visibility", {
      visible: !settingsOpen && !editor && !bluetoothOpen,
    }).catch((error) => setNotice(errorText(error)));
  }, [settingsOpen, editor, remote, bluetoothOpen]);
  useLayoutEffect(() => {
    if (!isDesktop || !remote || !remoteArea.current) return;
    const area = remoteArea.current;
    let alive = true;
    const resize = () => {
      const rect = area.getBoundingClientRect();
      const { x, y } = rect;
      const width = Math.max(1, Math.min(rect.width, window.innerWidth - x));
      const height = Math.max(1, Math.min(rect.height, window.innerHeight - y));
      void invoke("resize_service", { bounds: { x, y, width, height } }).catch(
        (error) => {
          if (alive) setNotice(errorText(error));
        },
      );
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(area);
    window.addEventListener("resize", resize);
    return () => {
      alive = false;
      observer.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [remote, view]);

  async function run(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      setNotice(errorText(error));
    } finally {
      setBusy(false);
      running.current = false;
    }
  }
  async function updateTasks(change: (previous: Task[]) => Task[]) {
    if (!ready) throw new Error("Tasks are not available yet.");
    const write = queue.current.then(async () => {
      const next = change(taskRef.current);
      await storeTasks(next);
      taskRef.current = next;
      setTasks(next);
    });
    queue.current = write.catch(() => {});
    return write;
  }
  async function openService(service: Service) {
    if (!allowInteraction()) return;
    if (isDesktop) await invoke("open_service", { service });
    setView(service);
  }
  async function back() {
    if (isDesktop && view === "spotify" && spotifyDevicePicker.current) {
      spotifyDevicePicker.current = false;
      await invoke("spotify_devices", { action: "close" }).catch(() => {});
    }
    if (isDesktop && view === "discord" && discordDeviceSettings.current) {
      discordDeviceSettings.current = false;
      await invoke("close_discord_audio_settings").catch(() => {});
    }
    if (isDesktop && remote) await invoke("close_service");
    setView("dashboard");
  }
  async function changeSetting(patch: Partial<Settings>) {
    const write = settingsQueue.current.then(async () => {
      const next = { ...settingsRef.current, ...patch };
      await storeSettings(next);
      settingsRef.current = next;
      setSettings(next);
    });
    settingsQueue.current = write.catch(() => {});
    return write;
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !editor &&
        !settingsOpen &&
        !document.querySelector("dialog[open]") &&
        view !== "dashboard"
      )
        void back().catch((error) => setNotice(errorText(error)));
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });

  const add = (due = today) => {
    if (allowInteraction()) setEditor({ task: null, due });
  };
  const editTask = (task: Task) => {
    if (allowInteraction()) setEditor({ task, due: task.due });
  };
  function expandWidget(id: string) {
    if (!allowInteraction()) return;
    const definition = widgetById.get(id);
    if (
      definition?.expansion === "spotify" ||
      definition?.expansion === "discord"
    )
      void run(() => openService(definition.expansion as Service));
    else if (definition) setView(id === "todo" ? "tasks" : id);
  }
  const host: WidgetHost = {
    now,
    today,
    tomorrow,
    groups,
    completed,
    ready,
    storageError,
    settings,
    services,
    busy,
    gameMode,
    artworkError,
    setArtworkError,
    config,
    configReady,
    configError,
    localImages,
    updateConfig,
    updateTasks,
    add,
    editTask,
    expand: expandWidget,
    setNotice,
    run,
    openService,
    musicControl,
    discordControl,
    allowInteraction,
    openSpotifyDevices: () =>
      void run(async () => {
        await openService("spotify");
        spotifyDevicePicker.current = true;
        await invoke("spotify_devices", { action: "open" });
      }),
    openDiscordDevices: () =>
      void run(async () => {
        await openService("discord");
        discordDeviceSettings.current = true;
        await invoke("discord_audio_settings");
      }),
  };

  return (
    <WidgetContext.Provider value={host}>
      <div
        className={`app-shell ${background ? "has-artwork" : ""} ${remote ? "remote-view" : ""}`}
        onMouseDownCapture={(event) => {
          if (gameMode) event.preventDefault();
        }}
      >
        <div className="ambient" aria-hidden="true">
          <div className="ambient-glow glow-one" />
          <div className="ambient-glow glow-two" />
          {background && (
            <img
              className={`ambient-art ${background === "/daylight.png" ? "ambient-fallback" : ""}`}
              data-testid={
                background === "/daylight.png"
                  ? "daylight-background"
                  : "album-background"
              }
              style={{
                filter: `blur(${backgroundBlur}px) saturate(1.15)`,
                inset: -artworkBleed,
                width: `calc(100% + ${artworkBleed * 2}px)`,
                height: `calc(100% + ${artworkBleed * 2}px)`,
              }}
              src={background}
              onError={() => {
                if (background !== "/daylight.png") setArtworkError(true);
              }}
              alt=""
            />
          )}
          <div className="ambient-shade" />
        </div>
        <header
          className="app-header"
          onMouseDownCapture={(event) => {
            if (gameMode) event.preventDefault();
          }}
        >
          <div className="header-leading">
            {view !== "dashboard" && (
              <button
                className="back-button"
                aria-label="Back to widgets"
                onClick={() =>
                  void back().catch((error) => setNotice(errorText(error)))
                }
              >
                <ArrowLeft size={23} />
                <span>Widgets</span>
              </button>
            )}
            <div className="window-title">
              {remote ? (
                <>
                  <span className={`service-icon ${view}-icon`}>
                    <BrandIcon service={view} size={25} />
                  </span>
                  <strong>{view === "spotify" ? "Spotify" : "Discord"}</strong>
                </>
              ) : (
                <>
                  <img className="daylight-icon" src="/daylight.png" alt="" />
                  <strong>
                    {view === "tasks"
                      ? "Tasks"
                      : view === "dashboard"
                        ? "daylight"
                        : widgetById.get(view)?.name || "daylight"}
                  </strong>
                </>
              )}
            </div>
          </div>
          <div className="header-datetime">
            <span className="header-date">
              {now.toLocaleDateString("en-US", {
                weekday: "short",
                day: "2-digit",
                month: "short",
              })}
            </span>
            <time className="header-clock">
              {now.toLocaleTimeString("en-US", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              })}
            </time>
          </div>
          <div className="header-actions">
            {view === "dashboard" && (
              <IconButton
                label={layoutEditing ? "Finish editing layout" : "Edit layout"}
                disabled={!configReady}
                pressed={layoutEditing}
                onClick={() => {
                  if (allowInteraction()) {
                    setLayoutEditing(!layoutEditing);
                    if (!layoutEditing) setLayoutOpen(true);
                  }
                }}
              >
                <PanelsTopLeft size={21} />
              </IconButton>
            )}
            <IconButton
              label={settings.fullscreen ? "Exit full screen" : "Full screen"}
              disabled={busy}
              onClick={() => void fullscreen()}
            >
              {settings.fullscreen ? (
                <Minimize2 size={20} />
              ) : (
                <Maximize2 size={20} />
              )}
            </IconButton>

            {remote && (
              <>
                <IconButton
                  label="Reload site"
                  disabled={busy || !isDesktop}
                  onClick={() =>
                    void run(async () => {
                      await invoke("reload_service", { service: view });
                    })
                  }
                >
                  <RefreshCw size={20} />
                </IconButton>
                <IconButton
                  label="Open in browser"
                  onClick={() => {
                    if (isDesktop)
                      void run(async () => {
                        await invoke("open_external", {
                          service: view,
                          application: false,
                        });
                      });
                    else
                      window.open(
                        view === "spotify"
                          ? "https://open.spotify.com/"
                          : "https://discord.com/app",
                        "_blank",
                        "noopener,noreferrer",
                      );
                  }}
                >
                  <ExternalLink size={20} />
                </IconButton>
              </>
            )}
            <IconButton
              label="Settings"
              onClick={() => {
                if (allowInteraction()) setSettingsOpen(true);
              }}
            >
              <Settings2 size={21} />
            </IconButton>
            {isDesktop && !remote && (
              <IconButton
                label="Bluetooth"
                disabled={busy || gameMode}
                onClick={() => {
                  if (allowInteraction()) setBluetoothOpen(true);
                }}
              >
                <Bluetooth size={22} />
              </IconButton>
            )}
            {isDesktop && !remote && (
              <KeepAwake
                disabled={busy}
                onError={setNotice}
                onChange={(enabled) =>
                  setNotice(
                    enabled
                      ? "Keep awake on · Keeps the display on and prevents automatic sleep while Daylight is running."
                      : "Keep awake off · Normal Windows power saving is restored.",
                  )
                }
              />
            )}
            {isDesktop && !remote && (
              <button
                className={`game-mode ${gameMode ? "active" : ""}`}
                aria-label="Game mode"
                aria-pressed={gameMode}
                disabled={busy}
                onClick={() => void toggleGameMode()}
              >
                <Gamepad2 size={22} />
              </button>
            )}
          </div>
        </header>

        <main
          className={
            view === "dashboard"
              ? "dashboard dashboard-host"
              : remote
                ? "remote-main"
                : "tasks-main"
          }
        >
          {view === "dashboard" && (
            <>
              {configError && (
                <p className="dashboard-error" role="alert">
                  {configError}
                </p>
              )}
              <DashboardGrid editing={layoutEditing} pick={setPickingSlot} />
              {layoutEditing && (
                <div className="layout-edit-bar glass">
                  <button
                    className="text-button"
                    onClick={() => setLayoutOpen(true)}
                  >
                    <PanelsTopLeft size={18} />
                    Choose layout
                  </button>
                  <span>Tap a space to change or swap its widget</span>
                  <button
                    className="primary"
                    onClick={() => setLayoutEditing(false)}
                  >
                    Done
                  </button>
                </div>
              )}
            </>
          )}
          {view !== "dashboard" &&
            !remote &&
            (() => {
              const definition = widgetById.get(
                view === "tasks" ? "todo" : view,
              );
              return definition ? (
                <WidgetBoundary key={definition.id} name={definition.name}>
                  <definition.Component expanded />
                </WidgetBoundary>
              ) : null;
            })()}

          {remote && (
            <div
              ref={remoteArea}
              className="remote-surface glass"
              aria-label={`Browser ${view}`}
            >
              <div className="remote-placeholder">
                {isDesktop && services[view].loading ? (
                  <LoaderCircle className="spin" size={32} />
                ) : view === "spotify" ? (
                  <Music2 size={35} />
                ) : (
                  <Headphones size={35} />
                )}
                <h2>
                  {services[view].error
                    ? "Try again?"
                    : isDesktop
                      ? `Opening ${view === "spotify" ? "Spotify" : "Discord"}…`
                      : "The official interface, inside your dashboard."}
                </h2>
                <p>
                  {services[view].error ||
                    (isDesktop
                      ? "Sign in directly on the official website."
                      : "The embedded browser is available in the desktop app. This is an interface preview.")}
                </p>
                {services[view].error && (
                  <button
                    className="primary"
                    onClick={() =>
                      void run(async () => {
                        await invoke("reload_service", { service: view });
                      })
                    }
                  >
                    <RefreshCw size={17} />
                    Try again
                  </button>
                )}
                <span className="remote-address">
                  {view === "spotify" ? "open.spotify.com" : "discord.com/app"}
                </span>
              </div>
            </div>
          )}
        </main>
        <UpdateNotice
          suspended={
            !ready ||
            !configReady ||
            Boolean(storageError || configError) ||
            remote ||
            gameMode ||
            busy ||
            Boolean(editor) ||
            settingsOpen ||
            bluetoothOpen ||
            layoutOpen ||
            layoutEditing ||
            Boolean(pickingSlot) ||
            view !== "dashboard"
          }
          beforeInstall={async () => {
            await flushBlur();
            await queue.current;
            await settingsQueue.current;
            await storeTasks(taskRef.current);
            await storeSettings(settingsRef.current);
            await updateConfig((current) => current);
          }}
        />
        {notice && (
          <div className="toast" role="status" aria-atomic="true">
            <span>{notice}</span>
            <IconButton label="Dismiss message" onClick={() => setNotice("")}>
              <X size={18} />
            </IconButton>
          </div>
        )}
        {layoutOpen && <LayoutEditor close={() => setLayoutOpen(false)} />}
        {pickingSlot && (
          <WidgetPicker slot={pickingSlot} close={() => setPickingSlot(null)} />
        )}
        {editor && (
          <TaskEditor
            task={editor.task}
            due={editor.due}
            close={() => setEditor(null)}
            save={(title, due) =>
              updateTasks((list) =>
                editor.task
                  ? list.map((task) =>
                      task.id === editor.task!.id
                        ? { ...task, title, due }
                        : task,
                    )
                  : [
                      ...list,
                      {
                        id: crypto.randomUUID(),
                        title,
                        due,
                        completed: false,
                        createdAt: Date.now(),
                      },
                    ],
              )
            }
          />
        )}
        {bluetoothOpen && (
          <BluetoothPanel close={() => setBluetoothOpen(false)} />
        )}
        {settingsOpen && (
          <Dialog
            title="Settings"
            close={() => {
              void flushBlur()
                .then(() => setSettingsOpen(false))
                .catch((error) => setNotice(errorText(error)));
            }}
          >
            <div className="setting-row">
              <div>
                <strong>Widgets & layouts</strong>
                <p>Choose a layout, then assign widgets to its spaces.</p>
              </div>
              <button
                className="text-button"
                disabled={!configReady}
                onClick={() => {
                  void back()
                    .then(() => {
                      setSettingsOpen(false);
                      setLayoutEditing(true);
                      setLayoutOpen(true);
                    })
                    .catch((e) => setNotice(errorText(e)));
                }}
              >
                Edit layout
              </button>
            </div>
            <div className="setting-row">
              <div>
                <strong>Calendar</strong>
                <p>
                  Import .ics files, Google Calendar .zip exports, or add
                  activities.
                </p>
              </div>
              <button
                className="text-button"
                onClick={() => {
                  void back()
                    .then(() => {
                      setSettingsOpen(false);
                      setView("calendar");
                    })
                    .catch((e) => setNotice(errorText(e)));
                }}
              >
                Open calendar
              </button>
            </div>
            <TagSettings />
            <div className="artwork-card">
              <div className="setting-row">
                <div>
                  <strong>Album artwork background</strong>
                  <p>Use the current album cover as your background.</p>
                </div>
                <button
                  className={`switch ${settings.ambientArtwork ? "on" : ""}`}
                  role="switch"
                  aria-label="Album artwork background"
                  aria-checked={settings.ambientArtwork}
                  onClick={() =>
                    void run(() =>
                      changeSetting({
                        ambientArtwork: !settings.ambientArtwork,
                      }),
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <details className="artwork-settings">
                <summary>Background blur</summary>
                <div className="background-blur-control">
                  <label htmlFor="background-blur">
                    Background blur{" "}
                    <output>{blurDraft ?? settings.backgroundBlur}px</output>
                  </label>
                  <input
                    id="background-blur"
                    type="range"
                    min="0"
                    max="60"
                    step="1"
                    disabled={!settings.ambientArtwork}
                    value={blurDraft ?? settings.backgroundBlur}
                    onChange={(event) =>
                      previewBlur(Number(event.target.value))
                    }
                    onPointerUp={() => {
                      void flushBlur().catch((error) =>
                        setNotice(errorText(error)),
                      );
                    }}
                    onBlur={() => {
                      void flushBlur().catch((error) =>
                        setNotice(errorText(error)),
                      );
                    }}
                  />
                  <div className="blur-range-labels">
                    <span>Sharp</span>
                    <span>Soft</span>
                  </div>
                </div>
              </details>
            </div>
            <div className="setting-row">
              <div>
                <strong>Track progress</strong>
                <p>Show track time when Spotify shares a timeline.</p>
              </div>
              <button
                className={`switch ${settings.progressEnabled ? "on" : ""}`}
                role="switch"
                aria-label="Track progress"
                aria-checked={settings.progressEnabled}
                onClick={() =>
                  void run(() =>
                    changeSetting({
                      progressEnabled: !settings.progressEnabled,
                    }),
                  )
                }
              >
                <span />
              </button>
            </div>
            <div className="settings-note">
              <Monitor size={20} />
              <div>
                <strong>Official apps, inside your dashboard</strong>
                <p>
                  Open a widget and sign in on the official website. Sessions
                  are saved on this computer. Returning to widgets keeps the
                  pages open.
                </p>
              </div>
            </div>
            <div className="settings-note">
              <Music2 size={20} />
              <div>
                <strong>About Spotify</strong>
                <p className="media-diagnostic">
                  {services.spotify.mediaStatus || "Waiting for Windows media…"}
                </p>
                <p>
                  Playback in the embedded browser depends on protected content
                  support. You can also use the official app or your browser.
                </p>
              </div>
            </div>
            <div className="session-settings">
              {(["spotify", "discord"] as const).map((service) => (
                <div className="session-row" key={service}>
                  <span>{service === "spotify" ? "Spotify" : "Discord"}</span>
                  <button
                    className="text-button"
                    disabled={!isDesktop || busy}
                    onClick={() =>
                      void run(async () => {
                        await invoke("open_external", {
                          service,
                          application: true,
                        });
                      })
                    }
                  >
                    Open app <ExternalLink size={14} />
                  </button>
                  <button
                    className="text-button muted"
                    disabled={!isDesktop || busy}
                    onClick={() =>
                      void run(async () => {
                        await invoke("clear_service_session", { service });
                        if (view === service) setView("dashboard");
                        setNotice("Signed out of this dashboard.");
                      })
                    }
                  >
                    Sign out of dashboard
                  </button>
                </div>
              ))}
            </div>
            <p className="settings-version">Daylight {packageInfo.version}</p>
          </Dialog>
        )}
      </div>
    </WidgetContext.Provider>
  );
}
