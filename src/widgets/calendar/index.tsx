import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { Dialog } from "../../Dialog";
import { IconButton } from "../../IconButton";
import { openWebLink } from "../../bridge";
import { localDate } from "../../tasks";
import {
  calendarDay,
  eventOnDay,
  shiftDay,
  weekDays,
} from "../../calendar-view";
import { ActivityEditor } from "./ActivityEditor";
import {
  mergeCalendar,
  categorizeCalendar,
  compareCalendar,
  activityICS,
} from "../../calendar-edit";
import { TimeGrid } from "./TimeGrid";
import "./calendar-grid.css";
import { agendaAtTime, nextAgendaBoundary } from "../../agenda";
import {
  expandCalendars,
  readCalendarFiles,
  type CalendarEvent,
  type CalendarResult,
} from "../../calendar";
import calendarWorkerUrl from "../../calendar.worker.ts?worker&url";
import {
  useWidgetHost,
  type WidgetDefinition,
  type WidgetProps,
} from "../host";

const dateLabel = (date: Date) =>
  date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
const timeLabel = (time: number) =>
  new Date(time).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
function CalendarWidget({ expanded }: WidgetProps) {
  const {
    config,
    configReady,
    configError,
    now: hostNow,
    updateConfig,
    expand,
    setNotice,
    allowInteraction,
  } = useWidgetHost();
  const [now, setNow] = useState(hostNow);
  useEffect(() => setNow(new Date()), [hostNow]);
  useEffect(() => {
    const refresh = () => setNow(new Date());
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const [selection, setSelection] = useState(localDate(now)),
    [month, setMonth] = useState(
      () => new Date(now.getFullYear(), now.getMonth(), 1),
    );
  const [mode, setMode] = useState<"day" | "week" | "month">(
      expanded ? "week" : "day",
    ),
    [activityOpen, setActivityOpen] = useState(false),
    [sourcesOpen, setSourcesOpen] = useState(false),
    [importing, setImporting] = useState(false);
  const [result, setResult] = useState<CalendarResult>({
      events: [],
      warnings: [],
    }),
    [loading, setLoading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLElement>(null),
    followsToday = useRef(true);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    if (expanded || !card.current) return;
    const element = card.current;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      setLarge(
        (rect.width >= 480 && rect.height >= 320) ||
          (rect.width >= 650 && rect.height >= 220),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded]);
  const agendaElement = useRef<HTMLDivElement>(null);
  const followElement = useRef<HTMLElement>(null);
  const agendaEnd = useRef<HTMLParagraphElement>(null);
  const lastFollow = useRef<string | null>(null);
  const dayKey = localDate(now);
  useEffect(() => {
    if (followsToday.current) setSelection(dayKey);
  }, [dayKey]);
  const view = expanded ? mode : large ? "days" : "day";
  const dayKeys = useMemo(
    () =>
      view === "week"
        ? weekDays(selection)
        : Array.from({ length: view === "days" ? 3 : 1 }, (_, i) =>
            shiftDay(selection, i),
          ),
    [selection, view],
  );
  const days = useMemo(
    () => dayKeys.map((key) => calendarDay(result.events, key)),
    [dayKeys, result.events],
  );
  const showTimeGrid =
    view === "week" || view === "days" || (expanded && view === "day");
  const chooseDay = (key: string) => {
    followsToday.current = key === dayKey;
    setSelection(key);
    const d = new Date(`${key}T12:00:00`);
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
  };
  const range = useMemo(() => {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    start.setDate(start.getDate() - 7);
    const end = new Date(now.getFullYear() + 1, now.getMonth() + 1, 1);
    end.setDate(end.getDate() + 7);
    return { from: start.getTime(), to: end.getTime() };
  }, [dayKey]);
  useEffect(() => {
    if (!config.calendars.length) {
      setResult(expandCalendars([], config.activities, range.from, range.to));
      setLoading(false);
      return;
    }
    setLoading(true);
    let stopped = false;
    const request = {
      sources: config.calendars,
      activities: config.activities,
      ...range,
    };
    if (typeof Worker === "undefined") {
      setResult(
        expandCalendars(
          request.sources,
          request.activities,
          range.from,
          range.to,
        ),
      );
      setLoading(false);
      return;
    }
    const worker = new Worker(calendarWorkerUrl, { type: "module" });
    const finish = (result: CalendarResult) => {
      if (!stopped) {
        setResult(result);
        setLoading(false);
      }
      worker.terminate();
      clearTimeout(timer);
    };
    const timer = setTimeout(
      () =>
        finish({
          events: expandCalendars([], config.activities, range.from, range.to)
            .events,
          warnings: [
            "Calendar import took too long. Try exporting fewer events.",
          ],
        }),
      4000,
    );
    worker.onmessage = (event: MessageEvent<CalendarResult>) =>
      finish(event.data);
    worker.onerror = () =>
      finish({
        events: expandCalendars([], config.activities, range.from, range.to)
          .events,
        warnings: [
          "Could not read the imported calendar. Your files have been preserved.",
        ],
      });
    worker.postMessage(request);
    return () => {
      stopped = true;
      clearTimeout(timer);
      worker.terminate();
    };
  }, [config.calendars, config.activities, range]);
  useEffect(() => {
    const deadline = nextAgendaBoundary(result.events, now.getTime());
    const timer = setTimeout(
      () => setNow(new Date()),
      Math.max(25, deadline - Date.now() + 25),
    );
    return () => clearTimeout(timer);
  }, [result.events, now]);
  const selected = useMemo(
    () => result.events.filter((event) => eventOnDay(event, selection)),
    [result.events, selection],
  );
  const agenda = useMemo(
    () => agendaAtTime(selected, now.getTime(), 150),
    [selected, now],
  );
  useEffect(() => {
    if (expanded || large || selection !== dayKey || loading || configError) {
      lastFollow.current = null;
      return;
    }
    const list = agendaElement.current;
    const target = agenda.focusId ? followElement.current : agendaEnd.current;
    if (!list || !target) return;
    const key = `${dayKey}:${agenda.focusId || "end"}`;
    if (lastFollow.current === key) return;
    const initial = lastFollow.current === null;
    lastFollow.current = key;
    const top = Math.max(
      0,
      list.scrollTop +
        target.getBoundingClientRect().top -
        list.getBoundingClientRect().top -
        list.clientTop,
    );
    const left = Math.max(
      0,
      list.scrollLeft +
        target.getBoundingClientRect().left -
        list.getBoundingClientRect().left -
        list.clientLeft,
    );
    const reduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (typeof list.scrollTo === "function")
      list.scrollTo({
        top,
        left,
        behavior: initial || reduced ? "instant" : "smooth",
      });
    else list.scrollTop = top;
  }, [expanded, large, selection, loading, configError, dayKey, agenda]);
  const [importCategory, setImportCategory] = useState<"work" | "personal">(
    "work",
  );
  const [pendingImport, setPendingImport] = useState<
    { name: string; content: string }[] | null
  >(null);
  const importFiles = async (files: File[]) => {
    setImporting(true);
    try {
      const entries = await readCalendarFiles(files);
      setPendingImport(entries);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  };
  const eventRow = (event: CalendarEvent) => (
    <article
      className={`calendar-event ${event.sourceId === "local" ? "local-event" : ""} ${event.id === agenda.focusId && !expanded && !large && selection === dayKey ? "current-event" : ""} ${event.end <= now.getTime() ? "past-event" : ""}`}
      key={event.id}
      data-event-id={event.id}
      aria-current={
        event.id === agenda.focusId &&
        !expanded &&
        !large &&
        selection === dayKey
          ? "time"
          : undefined
      }
      ref={event.id === agenda.focusId ? followElement : undefined}
    >
      <div className="calendar-event-time">
        {event.allDay ? "All day" : timeLabel(event.start)}
        {!event.allDay && <small>{timeLabel(event.end)}</small>}
      </div>
      <div className="calendar-event-info">
        <strong>{event.title}</strong>
      </div>
      {event.link && (
        <IconButton
          label={`Open meeting: ${event.title}`}
          onClick={() => {
            if (allowInteraction())
              void openWebLink(event.link!).catch((e) => setNotice(String(e)));
          }}
        >
          <ExternalLink size={18} />
        </IconButton>
      )}
      {expanded && event.sourceId === "local" && (
        <IconButton
          label={`Delete activity: ${event.title}`}
          onClick={() =>
            void updateConfig((c) => ({
              ...c,
              activities: c.activities.filter((a) => a.id !== event.id),
            })).catch((e) => setNotice(String(e)))
          }
        >
          <Trash2 size={18} />
        </IconButton>
      )}
    </article>
  );
  const monthStart = new Date(month.getFullYear(), month.getMonth(), 1),
    gridStart = new Date(monthStart);
  gridStart.setDate(1 - ((monthStart.getDay() + 6) % 7));
  const monthCategories = useMemo(() => {
    const map = new Map<string, string>();
    if (view !== "month") return map;
    for (
      let n = 1;
      n <= new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      n++
    ) {
      const key = localDate(new Date(month.getFullYear(), month.getMonth(), n));
      const entries = calendarDay(result.events, key).events;
      const work = entries.some((e) => (e.category || "work") === "work"),
        personal = entries.some((e) => e.category === "personal");
      map.set(
        key,
        work && personal
          ? "category-mixed"
          : work
            ? "category-work"
            : personal
              ? "category-personal"
              : "",
      );
    }
    return map;
  }, [month, result.events, view]);
  const moveMonth = (offset: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + offset, 1);
    chooseDay(
      localDate(
        new Date(
          next.getFullYear(),
          next.getMonth(),
          Math.min(
            new Date(`${selection}T12:00:00`).getDate(),
            new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate(),
          ),
        ),
      ),
    );
  };
  const minMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1),
    maxMonth = new Date(now.getFullYear() + 1, now.getMonth(), 1);
  const monthWeeks = Math.ceil(
    (((monthStart.getDay() + 6) % 7) +
      new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) /
      7,
  );
  return (
    <section
      ref={card}
      data-calendar-view={view}
      className={`glass calendar-card ${expanded ? "expanded" : ""}`}
      aria-label="Calendar"
    >
      <div className="card-heading">
        <button
          className="task-section-label widget-title-button"
          aria-label="Open calendar"
          data-widget-title
          title="Hold to change widget"
          onClick={() => expand("calendar")}
        >
          <CalendarDays size={20} />
          <span className="widget-title-text">Calendar</span>
        </button>
        {view !== "month" && (
          <div className="calendar-date-nav">
            <IconButton
              label={view === "week" ? "Previous week" : "Previous day"}
              disabled={
                new Date(
                  `${shiftDay(dayKeys[0], view === "week" ? -7 : -1)}T00:00:00`,
                ).getTime() < range.from
              }
              onClick={() =>
                chooseDay(shiftDay(selection, view === "week" ? -7 : -1))
              }
            >
              <ChevronLeft size={21} />
            </IconButton>
            <button
              className="calendar-date-title"
              aria-label="Go to today"
              title="Go to today"
              onClick={() => chooseDay(dayKey)}
            >
              <strong>
                {dayKeys.length === 1
                  ? `${selection === dayKey ? "Today · " : ""}${dateLabel(new Date(`${selection}T12:00:00`))}`
                  : `${dateLabel(new Date(`${dayKeys[0]}T12:00:00`))} – ${dateLabel(new Date(`${dayKeys[dayKeys.length - 1]}T12:00:00`))}`}
              </strong>
            </button>
            <IconButton
              label={view === "week" ? "Next week" : "Next day"}
              disabled={
                new Date(
                  `${shiftDay(dayKeys[dayKeys.length - 1], view === "week" ? 7 : 1)}T00:00:00`,
                ).getTime() >= range.to
              }
              onClick={() =>
                chooseDay(shiftDay(selection, view === "week" ? 7 : 1))
              }
            >
              <ChevronRight size={21} />
            </IconButton>
          </div>
        )}
        <div className="calendar-actions">
          {expanded && (
            <IconButton
              label="Import calendar"
              disabled={!configReady || importing}
              onClick={() => {
                if (allowInteraction()) file.current?.click();
              }}
            >
              <Upload size={20} />
            </IconButton>
          )}
          {expanded && (
            <IconButton
              label="Calendar sources"
              onClick={() => setSourcesOpen(true)}
            >
              <SettingsIcon />
            </IconButton>
          )}
        </div>
      </div>
      <input
        type="file"
        ref={file}
        hidden
        multiple
        accept=".ics,.zip,text/calendar,application/zip"
        aria-label="Calendar files"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = "";
          if (files.length) void importFiles(files);
        }}
      />
      {expanded && (
        <div className="calendar-toolbar">
          <div className="segmented" aria-label="Calendar view">
            {(["day", "week", "month"] as const).map((value) => (
              <button
                key={value}
                className={mode === value ? "selected" : ""}
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
              >
                {value === "day" ? "Day" : value === "week" ? "Week" : "Month"}
              </button>
            ))}
          </div>
          <button
            className="primary"
            disabled={!configReady}
            onClick={() => {
              if (allowInteraction()) setActivityOpen(true);
            }}
          >
            <Plus size={18} />
            New activity
          </button>
        </div>
      )}
      {showTimeGrid ? (
        <div className="calendar-content calendar-grid-content">
          {configError ? (
            <p className="error" role="alert">
              {configError}
            </p>
          ) : loading ? (
            <p className="quiet-empty">Reading calendar…</p>
          ) : !config.calendars.length && !config.activities.length ? (
            <div className="calendar-empty">
              <CalendarDays size={30} />
              <h3>Your calendar</h3>
              <p>Import a calendar or add an activity to see your schedule.</p>
              <button
                className="text-button"
                disabled={!configReady || importing}
                onClick={() => {
                  if (allowInteraction()) file.current?.click();
                }}
              >
                Import .ics or .zip <Upload size={16} />
              </button>
            </div>
          ) : (
            <TimeGrid
              days={days}
              now={now}
              showFree={result.warnings.length === 0}
              openDay={(key) => {
                chooseDay(key);
                if (expanded) setMode("day");
              }}
            />
          )}
        </div>
      ) : (
        <div className="calendar-content">
          {expanded && view === "month" && (
            <div className="calendar-month">
              <div className="month-heading">
                <IconButton
                  label="Previous month"
                  disabled={month <= minMonth}
                  onClick={() => moveMonth(-1)}
                >
                  <ChevronLeft size={20} />
                </IconButton>
                <strong>
                  {month.toLocaleDateString("en-US", {
                    month: "long",
                    year: "numeric",
                  })}
                </strong>
                <IconButton
                  label="Next month"
                  disabled={month >= maxMonth}
                  onClick={() => moveMonth(1)}
                >
                  <ChevronRight size={20} />
                </IconButton>
              </div>
              <div className="calendar-month-legend">
                <span className="work-key">Work</span>
                <span className="personal-key">Personal</span>
                <span className="mixed-key">Both</span>
              </div>
              <div
                className="month-grid"
                style={{
                  gridTemplateRows: `24px repeat(${monthWeeks},minmax(28px,1fr))`,
                }}
              >
                {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                  <small key={i}>{d}</small>
                ))}
                {Array.from(
                  {
                    length:
                      Math.ceil(
                        (((monthStart.getDay() + 6) % 7) +
                          new Date(
                            month.getFullYear(),
                            month.getMonth() + 1,
                            0,
                          ).getDate()) /
                          7,
                      ) * 7,
                  },
                  (_, i) => {
                    const d = new Date(gridStart);
                    d.setDate(d.getDate() + i);
                    const key = localDate(d);
                    if (d.getMonth() !== month.getMonth())
                      return <span key={key} aria-hidden="true" />;
                    return (
                      <button
                        key={key}
                        aria-label={dateLabel(d)}
                        aria-pressed={selection === key}
                        className={`${selection === key ? "selected" : ""} ${key === dayKey ? "is-today" : ""} ${monthCategories.get(key) || ""}`}
                        onClick={() => chooseDay(key)}
                      >
                        {d.getDate()}
                      </button>
                    );
                  },
                )}
              </div>
            </div>
          )}
          <div
            className="calendar-agenda"
            ref={agendaElement}
            data-follow-target={
              !expanded && !large && selection === dayKey
                ? agenda.focusId || "end"
                : undefined
            }
          >
            {expanded && view === "month" && (
              <h3>{dateLabel(new Date(`${selection}T12:00:00`))}</h3>
            )}
            {configError ? (
              <p className="error" role="alert">
                {configError}
              </p>
            ) : loading ? (
              <p className="quiet-empty">Reading calendar…</p>
            ) : selected.length ? (
              selected.map(eventRow)
            ) : (
              <div className="calendar-empty">
                <CalendarDays size={30} />
                <h3>
                  {!config.calendars.length && !config.activities.length
                    ? "Your day"
                    : "No events for this day"}
                </h3>
                <p>
                  {!config.calendars.length && !config.activities.length
                    ? "Import a Google Calendar or Outlook .ics file."
                    : "Use the arrows to browse another day."}
                </p>
                {!config.calendars.length && !config.activities.length && (
                  <button
                    className="text-button"
                    disabled={!configReady || importing}
                    onClick={() => {
                      if (allowInteraction()) file.current?.click();
                    }}
                  >
                    Import .ics or .zip <Upload size={16} />
                  </button>
                )}
              </div>
            )}
            {!expanded &&
              !large &&
              selection === dayKey &&
              selected.length > 0 &&
              !agenda.focusId && (
                <p className="quiet-empty" ref={agendaEnd}>
                  No more events today
                </p>
              )}
          </div>
        </div>
      )}
      {result.warnings.length > 0 && (
        <details className="calendar-warnings">
          <summary>Calendar notices ({result.warnings.length})</summary>
          {result.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </details>
      )}
      {expanded && (
        <p className="calendar-footer">
          Imported calendars are local copies. Reimport to update. Preview:{" "}
          {dateLabel(new Date(range.from))} –{" "}
          {dateLabel(new Date(range.to - 1))}.
        </p>
      )}
      {pendingImport && (
        <Dialog title="Import calendars" close={() => setPendingImport(null)}>
          <p className="help-text">
            Choose how to handle events in calendars with the same name. Compare
            skips matches with the same title, start/end time, time zone and
            recurrence.
          </p>
          <div
            className="segmented"
            role="group"
            aria-label="Imported calendar category"
          >
            {(["work", "personal"] as const).map((value) => (
              <button
                key={value}
                aria-pressed={importCategory === value}
                className={importCategory === value ? "selected" : ""}
                onClick={() => setImportCategory(value)}
              >
                {value === "work" ? "Work" : "Personal"}
              </button>
            ))}
          </div>
          {(["add", "replace", "compare"] as const).map((action) => (
            <button
              className="primary full"
              style={{ marginBottom: 10 }}
              key={action}
              onClick={() =>
                void updateConfig((c) => {
                  const calendars = [...c.calendars];
                  for (const raw of pendingImport) {
                    const original = {
                      ...raw,
                      content: categorizeCalendar(raw.content, importCategory),
                    };
                    const entry =
                      action === "compare"
                        ? {
                            ...original,
                            content: compareCalendar(original.content, [
                              ...calendars.map((s) => s.content),
                              ...c.activities.map(activityICS),
                            ]),
                          }
                        : original;
                    const index = calendars.findIndex(
                      (s) => s.name === entry.name,
                    );
                    if (index < 0)
                      calendars.push({
                        ...entry,
                        category: importCategory,
                        id: crypto.randomUUID(),
                        importedAt: Date.now(),
                      });
                    else
                      calendars[index] = {
                        ...calendars[index],
                        category:
                          action === "replace"
                            ? importCategory
                            : calendars[index].category,
                        content:
                          action === "replace"
                            ? entry.content
                            : mergeCalendar(
                                calendars[index].content,
                                entry.content,
                                action === "compare",
                              ),
                        importedAt: Date.now(),
                      };
                  }
                  return { ...c, calendars };
                })
                  .then(() => {
                    setPendingImport(null);
                    setNotice("Calendar import completed.");
                  })
                  .catch((e) => setNotice(String(e)))
              }
            >
              {action === "add"
                ? "Add events"
                : action === "replace"
                  ? "Replace events"
                  : "Compare and skip duplicates"}
            </button>
          ))}
        </Dialog>
      )}
      {activityOpen && (
        <ActivityEditor day={selection} close={() => setActivityOpen(false)} />
      )}
      {sourcesOpen && (
        <Dialog title="Calendar sources" close={() => setSourcesOpen(false)}>
          <p className="help-text">
            Import an .ics file or the .zip exported by Google Calendar.
            Reimporting the same calendar name replaces its copy. Sync with
            Google or Microsoft accounts is not connected yet.
          </p>
          <div className="source-list">
            {config.calendars.map((source) => (
              <div className="source-row" key={source.id}>
                <span>
                  <strong>{source.name}</strong>
                  <small>
                    Imported{" "}
                    {new Date(source.importedAt).toLocaleDateString("en-US")}
                  </small>
                </span>
                <IconButton
                  label={`Remove calendar: ${source.name}`}
                  onClick={() =>
                    void updateConfig((c) => ({
                      ...c,
                      calendars: c.calendars.filter((s) => s.id !== source.id),
                    })).catch((e) => setNotice(String(e)))
                  }
                >
                  <Trash2 size={19} />
                </IconButton>
              </div>
            ))}
          </div>
          <button
            className="primary full"
            disabled={!configReady || importing}
            onClick={() => file.current?.click()}
          >
            <Upload size={18} />
            Import calendar
          </button>
        </Dialog>
      )}
    </section>
  );
}
function SettingsIcon() {
  return <CalendarDays size={20} />;
}
export default {
  id: "calendar",
  name: "Calendar",
  description: "Meetings, imported calendars and local activities",
  icon: CalendarDays,
  Component: CalendarWidget,
  expansion: "local",
} satisfies WidgetDefinition;
