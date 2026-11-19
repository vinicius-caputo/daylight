import { useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import type { ReactNode } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronRight,
  ExternalLink,
  Headphones,
  MonitorSpeaker,
  Settings as SettingsIcon,
  HeadphoneOff,
  Mic,
  Maximize2,
  Minimize2,
  Gamepad2,
  ListTodo,
  LoaderCircle,
  Monitor,
  Music2,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  MicOff,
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
import { VoiceAvatar } from "./VoiceAvatar";
import { SpotifyVolume } from "./SpotifyVolume";
import { MediaProgress } from "./MediaProgress";
import { Dialog } from "./Dialog";
import type { Service, Services, Settings, Task } from "./types";

type View = "dashboard" | "tasks" | Service;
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
function IconButton({
  label,
  children,
  onClick,
  disabled = false,
  pressed,
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      className="icon-button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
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
  const [editor, setEditor] = useState<{
    task: Task | null;
    due: string;
  } | null>(null);
  const [services, setServices] = useState<Services>(emptyServices),
    [notice, setNotice] = useState("");
  const [gameMode, setGameMode] = useState(false);
  const [archive, setArchive] = useState(false),
    [busy, setBusy] = useState(false);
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
  const voice = services.discord.voice;
  const discordAudio = services.discord.audio;
  const micOff =
    discordAudio?.microphoneMuted === true || discordAudio?.deafened === true;
  const audioOff = discordAudio?.deafened === true;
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
  function playerControls(compact = false) {
    return (
      <div
        className={`player-controls ${compact ? "compact" : ""}`}
        aria-label="Spotify controls"
      >
        <button
          className="icon-button spotify-devices-button"
          aria-label="Spotify devices"
          title="Spotify devices"
          disabled={!isDesktop || busy || gameMode}
          onClick={() =>
            void run(async () => {
              await openService("spotify");
              spotifyDevicePicker.current = true;
              await invoke("spotify_devices", { action: "open" });
            })
          }
        >
          <MonitorSpeaker size={22} />
        </button>
        <div className="transport-controls">
          <IconButton
            label="Previous track"
            disabled={!isDesktop || busy || !media?.canPrevious}
            onClick={() => void musicControl("previous")}
          >
            <SkipBack size={23} fill="currentColor" />
          </IconButton>
          <button
            className="play-button"
            aria-label={media?.playing ? "Pause Spotify" : "Play Spotify"}
            disabled={!isDesktop || busy || !media?.canPlayPause}
            onClick={() => void musicControl("toggle")}
          >
            {busy ? (
              <LoaderCircle className="spin" size={24} />
            ) : media?.playing ? (
              <Pause size={25} fill="currentColor" />
            ) : (
              <Play size={25} fill="currentColor" />
            )}
          </button>
          <IconButton
            label="Next track"
            disabled={!isDesktop || busy || !media?.canNext}
            onClick={() => void musicControl("next")}
          >
            <SkipForward size={23} fill="currentColor" />
          </IconButton>
        </div>
        <SpotifyVolume source={media?.source} blocked={gameMode} />
      </div>
    );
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
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!isDesktop || !remote) return;
    void invoke("set_service_visibility", {
      visible: !settingsOpen && !editor,
    }).catch((error) => setNotice(errorText(error)));
  }, [settingsOpen, editor, remote]);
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
  function taskRow(task: Task, expanded = false) {
    return (
      <div
        className={`task-row ${task.completed ? "completed" : ""}`}
        key={task.id}
      >
        <button
          className="task-check"
          aria-label={`${task.completed ? "Reopen" : "Complete"}: ${task.title}`}
          aria-pressed={task.completed}
          onClick={() =>
            void updateTasks((list) =>
              list.map((value) =>
                value.id === task.id
                  ? { ...value, completed: !value.completed }
                  : value,
              ),
            ).catch((error) => setNotice(errorText(error)))
          }
        >
          <span>{task.completed && <Check size={16} strokeWidth={3} />}</span>
        </button>
        <button className="task-title" onClick={() => editTask(task)}>
          {task.title}
          {task.due < today && !task.completed && (
            <small>
              Overdue ·{" "}
              {new Date(`${task.due}T12:00:00`).toLocaleDateString("en-US", {
                day: "numeric",
                month: "short",
              })}
            </small>
          )}
        </button>
        {expanded && (
          <>
            <IconButton
              label={`Edit ${task.title}`}
              onClick={() => editTask(task)}
            >
              <Pencil size={16} />
            </IconButton>
            <IconButton
              label={`Delete ${task.title}`}
              onClick={() =>
                void updateTasks((list) =>
                  list.filter((value) => value.id !== task.id),
                ).catch((error) => setNotice(errorText(error)))
              }
            >
              <Trash2 size={16} />
            </IconButton>
          </>
        )}
      </div>
    );
  }

  return (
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
                <strong>{view === "tasks" ? "Tasks" : "daylight"}</strong>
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
            <button
              className={`game-mode ${gameMode ? "active" : ""}`}
              aria-label="Game mode"
              aria-pressed={gameMode}
              disabled={busy}
              onClick={() => void toggleGameMode()}
              title="Prevents window activation when touching widgets. Turn off to type or open sites."
            >
              <Gamepad2 size={22} />
            </button>
          )}
        </div>
      </header>

      <main
        className={
          view === "dashboard"
            ? "dashboard"
            : remote
              ? "remote-main"
              : "tasks-main"
        }
      >
        {(view === "dashboard" || view === "tasks") && (
          <section
            className={`glass tasks-card ${view === "tasks" ? "expanded" : ""}`}
            aria-label="Tasks"
          >
            <div className="card-heading">
              <span className="task-section-label">
                <ListTodo size={18} />
                Tasks
              </span>
              {view === "dashboard" && (
                <IconButton
                  label="Expand tasks"
                  onClick={() => setView("tasks")}
                >
                  <ArrowUpRight size={20} />
                </IconButton>
              )}
            </div>
            <div className="today-heading">
              <div>
                <div className="title-line">
                  <h1>Today</h1>
                  <span className="date-pill">
                    {now.toLocaleDateString("en-US", {
                      day: "2-digit",
                      month: "2-digit",
                    })}
                  </span>
                </div>
                <p>
                  {groups.today.length
                    ? `${completed} of ${groups.today.length} tasks completed`
                    : "No tasks for today"}
                </p>
              </div>
              <button
                className="primary"
                disabled={!ready}
                onClick={() => add()}
              >
                <Plus size={18} />
                New task
              </button>
            </div>
            {groups.today.length > 0 && (
              <div
                className="progress-track"
                aria-label={`${Math.round((completed / groups.today.length) * 100)}% complete`}
              >
                <span
                  style={{
                    width: `${(completed / groups.today.length) * 100}%`,
                  }}
                />
              </div>
            )}
            {view === "tasks" && (
              <div className="segmented">
                <button
                  className={!archive ? "selected" : ""}
                  onClick={() => setArchive(false)}
                >
                  Today and upcoming
                </button>
                <button
                  className={archive ? "selected" : ""}
                  onClick={() => setArchive(true)}
                >
                  Completed ({groups.completed.length})
                </button>
              </div>
            )}
            <div className="task-scroll">
              {storageError ? (
                <div className="empty-state" role="alert">
                  <h3>Could not open your tasks</h3>
                  <p>{storageError}</p>
                </div>
              ) : !ready ? (
                <div className="empty-state">
                  <LoaderCircle className="spin" size={25} />
                  <p>Loading your tasks…</p>
                </div>
              ) : archive && view === "tasks" ? (
                <>
                  {groups.completed.length ? (
                    groups.completed.map((task) => taskRow(task, true))
                  ) : (
                    <div className="empty-state">
                      <CheckCheck size={29} />
                      <h3>No completed tasks</h3>
                      <p>Your completed tasks appear here.</p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {groups.overdue.length > 0 && (
                    <div className="overdue-group">
                      <span className="list-label">OVERDUE</span>
                      {groups.overdue.map((task) =>
                        taskRow(task, view === "tasks"),
                      )}
                    </div>
                  )}
                  {groups.today.length ? (
                    groups.today.map((task) => taskRow(task, view === "tasks"))
                  ) : (
                    <div className="empty-state today-empty">
                      <div className="empty-orbit">
                        <Check size={31} strokeWidth={1.4} />
                        <i />
                        <i />
                      </div>
                      <h3>No tasks for today</h3>
                      <button className="text-button" onClick={() => add()}>
                        Add your first task <ArrowUpRight size={16} />
                      </button>
                    </div>
                  )}
                  {view === "tasks" && (
                    <>
                      <div className="list-heading">
                        <span className="list-label">TOMORROW</span>
                        <button
                          className="text-button"
                          onClick={() => add(tomorrow)}
                        >
                          <Plus size={15} />
                          Add
                        </button>
                      </div>
                      {groups.tomorrow.length ? (
                        groups.tomorrow.map((task) => taskRow(task, true))
                      ) : (
                        <p className="quiet-empty">No tasks scheduled</p>
                      )}
                      {groups.upcoming.length > 0 && (
                        <>
                          <div className="list-heading">
                            <span className="list-label">LATER</span>
                          </div>
                          {groups.upcoming.map((task) => (
                            <div key={task.id}>
                              <small className="future-date">
                                {new Date(
                                  `${task.due}T12:00:00`,
                                ).toLocaleDateString("en-US")}
                              </small>
                              {taskRow(task, true)}
                            </div>
                          ))}
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
            {view === "dashboard" && (
              <div className="tomorrow-preview">
                <div className="tomorrow-heading">
                  <span className="tomorrow-icon">↳</span>
                  <h2>Tomorrow</h2>
                  <span className="count-pill">
                    {groups.tomorrow.filter((task) => !task.completed).length}
                  </span>
                  <IconButton
                    label="Add a task for tomorrow"
                    disabled={!ready}
                    onClick={() => add(tomorrow)}
                  >
                    <Plus size={18} />
                  </IconButton>
                </div>
                {groups.tomorrow.length ? (
                  groups.tomorrow.slice(0, 2).map((task) => taskRow(task))
                ) : (
                  <p>No tasks scheduled</p>
                )}
                {groups.tomorrow.length > 2 && (
                  <button
                    className="text-button"
                    onClick={() => setView("tasks")}
                  >
                    Show more {groups.tomorrow.length - 2}{" "}
                    <ChevronRight size={14} />
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {view === "dashboard" && (
          <aside className="right-widgets">
            <section
              className="glass service-card spotify-card"
              aria-label="Spotify"
            >
              <button
                className="service-heading service-open"
                aria-label="Open Spotify"
                onClick={() => void run(() => openService("spotify"))}
              >
                <span className="service-icon spotify-icon">
                  <BrandIcon service="spotify" size={29} />
                </span>
                <strong>Spotify</strong>
                <ArrowUpRight size={22} />
              </button>
              <button
                className="spotify-summary service-open"
                aria-label="Expand Spotify"
                onClick={() => void run(() => openService("spotify"))}
              >
                {media?.artwork && !artworkError ? (
                  <img
                    className="album-cover"
                    src={media.artwork}
                    onError={() => setArtworkError(true)}
                    alt={`Cover for ${media.album || media.title}`}
                  />
                ) : (
                  <span className="record-art" aria-label="No track artwork">
                    <Music2 size={35} strokeWidth={1.4} />
                  </span>
                )}
                <div>
                  <h3>{media?.title || "Nothing playing"}</h3>
                  <p>{media?.artist || "Open Spotify and play a track"}</p>
                  {media && (
                    <small className="media-source">
                      {media.source === "system"
                        ? "Spotify on Windows"
                        : "Spotify Web"}
                    </small>
                  )}
                </div>
              </button>
              {settings.progressEnabled && <MediaProgress media={media} />}
              {playerControls()}
            </section>
            <section
              className="glass service-card discord-card"
              aria-label="Discord"
            >
              <div className="discord-heading">
                <button
                  className="service-heading service-open"
                  aria-label="Open Discord"
                  onClick={() => void run(() => openService("discord"))}
                >
                  <span className="service-icon discord-icon">
                    <BrandIcon service="discord" size={29} />
                    {services.discord.notifications?.unreadDirectMessages && (
                      <span
                        className="discord-unread-indicator"
                        role="img"
                        aria-label="Unread direct messages"
                        title="Unread direct messages"
                      />
                    )}
                  </span>
                  <strong>Discord</strong>
                </button>
                <div
                  className="discord-audio-controls"
                  aria-label="Your Discord audio"
                >
                  <IconButton
                    label="Discord audio devices"
                    disabled={!isDesktop || busy || gameMode}
                    onClick={() =>
                      void run(async () => {
                        await openService("discord");
                        discordDeviceSettings.current = true;
                        await invoke("discord_audio_settings");
                      })
                    }
                  >
                    <SettingsIcon size={20} />
                  </IconButton>

                  <IconButton
                    label={
                      discordAudio?.microphoneMuted == null
                        ? "Discord microphone unavailable"
                        : micOff
                          ? "Unmute Discord microphone"
                          : "Mute Discord microphone"
                    }
                    pressed={
                      discordAudio?.microphoneMuted != null ? micOff : undefined
                    }
                    disabled={
                      !isDesktop || busy || !discordAudio?.canToggleMicrophone
                    }
                    onClick={() => void discordControl("toggle_microphone")}
                  >
                    {micOff ? <MicOff size={21} /> : <Mic size={21} />}
                  </IconButton>
                  <IconButton
                    label={
                      discordAudio?.deafened == null
                        ? "Discord audio unavailable"
                        : audioOff
                          ? "Undeafen Discord"
                          : "Deafen Discord"
                    }
                    pressed={discordAudio?.deafened ?? undefined}
                    disabled={
                      !isDesktop || busy || !discordAudio?.canToggleAudio
                    }
                    onClick={() => void discordControl("toggle_audio")}
                  >
                    {audioOff ? (
                      <HeadphoneOff size={21} />
                    ) : (
                      <Headphones size={21} />
                    )}
                  </IconButton>
                </div>
                <IconButton
                  label="Expand Discord window"
                  onClick={() => void run(() => openService("discord"))}
                >
                  <ArrowUpRight size={22} />
                </IconButton>
              </div>
              <button
                className="channel-heading service-open"
                aria-label="Expand Discord"
                onClick={() => void run(() => openService("discord"))}
              >
                <h3>{voice?.channel || "Open your voice channel"}</h3>
                {voice && (
                  <span>
                    {voice.members.length}{" "}
                    {voice.members.length === 1 ? "person" : "people"}
                  </span>
                )}
              </button>
              {voice?.members.length ? (
                <div className="voice-members">
                  {voice.members.map((member) => (
                    <div
                      key={member.id}
                      className={`voice-member ${member.speaking ? "speaking" : ""}`}
                    >
                      <VoiceAvatar avatar={member.avatar} name={member.name} />
                      <span className="voice-name">{member.name}</span>
                      {member.muted && (
                        <span
                          className="member-audio-state"
                          role="img"
                          aria-label={`${member.name}: microphone muted`}
                          title="Microphone muted"
                        >
                          <MicOff size={17} />
                        </span>
                      )}
                      {member.deafened && (
                        <span
                          className="member-audio-state"
                          role="img"
                          aria-label={`${member.name}: deafened`}
                          title="Deafened"
                        >
                          <HeadphoneOff size={17} />
                        </span>
                      )}
                      {member.speaking && (
                        <span
                          className="speaking-indicator"
                          aria-label={`${member.name} is speaking`}
                        >
                          <i />
                          <i />
                          <i />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <button
                  className="voice-empty service-open"
                  onClick={() => void run(() => openService("discord"))}
                >
                  {services.discord.loaded
                    ? "Join a Discord voice channel to see participants"
                    : "Sign in to Discord"}
                  <ChevronRight size={20} />
                </button>
              )}
            </section>
          </aside>
        )}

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
      {notice && (
        <div className="toast glass" role="status">
          <span>{notice}</span>
          <IconButton label="Dismiss message" onClick={() => setNotice("")}>
            <X size={18} />
          </IconButton>
        </div>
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
      {settingsOpen && (
        <Dialog title="Settings" close={() => setSettingsOpen(false)}>
          <div className="setting-row">
            <div>
              <strong>Album artwork background</strong>
              <p>A soft glow when Spotify shares the album artwork.</p>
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
                  changeSetting({ progressEnabled: !settings.progressEnabled }),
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
                Open a widget and sign in on the official website. Sessions are
                saved on this computer. Returning to widgets keeps the pages
                open.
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
        </Dialog>
      )}
    </div>
  );
}
