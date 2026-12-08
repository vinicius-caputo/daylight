import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { ExternalLink, Trash2 } from "lucide-react";
import { ActivityEditor } from "./ActivityEditor";
import { changeEvent } from "../../calendar-edit";
import { Dialog } from "../../Dialog";
import { openWebLink } from "../../bridge";
import { localDate } from "../../tasks";
import {
  dayTime,
  durationLabel,
  eventLanes,
  minuteOfDay,
  timeSpan,
  type CalendarDay,
} from "../../calendar-view";
import type { CalendarEvent } from "../../calendar";
import { useWidgetHost } from "../host";

const HOUR = 64,
  HEIGHT = 24 * HOUR;
function slotStyle(
  day: CalendarDay,
  start: number,
  end: number,
): CSSProperties {
  const top = Math.min(HEIGHT - 24, (minuteOfDay(start, day) * HOUR) / 60);
  return {
    top,
    height: Math.min(
      HEIGHT - top,
      Math.max(
        24,
        ((minuteOfDay(end, day) - minuteOfDay(start, day)) * HOUR) / 60,
      ),
    ),
  };
}
export function TimeGrid({
  days,
  now,
  openDay,
  showFree = true,
}: {
  days: CalendarDay[];
  now: Date;
  openDay: (key: string) => void;
  showFree?: boolean;
}) {
  const host = useWidgetHost();
  const board = useRef<HTMLDivElement>(null),
    lastFocus = useRef<string | null>(null),
    manual = useRef(false);
  const [slot, setSlot] = useState<{ day: string; time: string } | null>(null);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [detail, setDetail] = useState<CalendarEvent | null>(null);
  const layouts = useMemo(
    () => days.map((day) => ({ day, rows: eventLanes(day) })),
    [days],
  );
  const timestamp = now.getTime(),
    today = localDate(now);
  useEffect(() => {
    const list = board.current,
      day = days.find((d) => d.key === today);
    if (!list || !day) {
      lastFocus.current = null;
      return;
    }
    const current = day.timed.find(
      (e) => e.busy !== false && e.start <= timestamp && e.end > timestamp,
    );
    const free = showFree
      ? day.free.find((f) => f.start <= timestamp && f.end > timestamp)
      : undefined;
    const key = `${today}:${current?.id || free?.start || "all-day"}`;
    const initial = lastFocus.current === null,
      changed = lastFocus.current !== key;
    if (changed) manual.current = false;
    lastFocus.current = key;
    if (manual.current) return;
    const y = (minuteOfDay(timestamp, day) * HOUR) / 60;
    const head =
      list.querySelector(".calendar-time-head")?.getBoundingClientRect()
        .height || 0;
    if (
      !changed &&
      y >= list.scrollTop + 16 &&
      y <= list.scrollTop + Math.max(48, list.clientHeight - head - 48)
    )
      return;
    const top = Math.max(0, y - HOUR);
    const column = list.querySelector<HTMLElement>(
      `[data-column-day="${today}"]`,
    );
    let left = list.scrollLeft;
    if (column && (changed || initial)) {
      const rect = column.getBoundingClientRect(),
        container = list.getBoundingClientRect();
      if (rect.left < container.left + 42 || rect.right > container.right)
        left = Math.max(0, left + rect.left - container.left - 42);
    }
    const reduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (typeof list.scrollTo === "function")
      list.scrollTo({
        top,
        left,
        behavior: initial || reduced ? "instant" : "smooth",
      });
    else {
      list.scrollTop = top;
      list.scrollLeft = left;
    }
  }, [days, timestamp, today, showFree]);
  const columns = `42px repeat(${days.length},minmax(120px,1fr))`;
  return (
    <>
      <div
        className={`calendar-time-scroll ${days.length === 1 ? "single-day" : ""}`}
        role="region"
        aria-label={
          days.length === 7
            ? "Week timetable"
            : days.length === 1
              ? "Day timetable"
              : "Three-day timetable"
        }
        tabIndex={0}
        ref={board}
        data-visible-days={days.map((d) => d.key).join(",")}
        data-follow-target={
          days.some((d) => d.key === today) ? today : undefined
        }
        onWheel={() => {
          manual.current = true;
        }}
        onPointerDownCapture={() => {
          manual.current = true;
        }}
        onKeyDownCapture={() => {
          manual.current = true;
        }}
      >
        <div
          className="calendar-time-inner"
          style={{ minWidth: 42 + days.length * 120 }}
        >
          <div
            className="calendar-time-head"
            style={{ gridTemplateColumns: columns }}
          >
            <span className="calendar-time-corner" aria-hidden="true" />
            {days.map((day) => (
              <div
                className={`calendar-time-day ${day.key === today ? "is-today" : ""}`}
                data-column-day={day.key}
                key={day.key}
              >
                <button
                  className="calendar-column-date"
                  onClick={() => openDay(day.key)}
                  aria-label={`Show day ${day.key}`}
                >
                  <span>
                    {new Date(`${day.key}T12:00:00`).toLocaleDateString(
                      "en-US",
                      { weekday: "short" },
                    )}
                  </span>
                  <strong>
                    {new Date(`${day.key}T12:00:00`).toLocaleDateString(
                      "en-US",
                      { month: "short", day: "numeric" },
                    )}
                  </strong>
                </button>
                <div className="calendar-all-day">
                  {day.allDay.map((event) => (
                    <button
                      key={event.id}
                      className={`calendar-all-day-event ${event.busy === false ? "available-event" : ""}`}
                      onClick={() => {
                        if (host.allowInteraction()) setDetail(event);
                      }}
                      title={event.title}
                    >
                      {event.title}
                      <small>All day</small>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div
            className="calendar-time-body"
            style={{ gridTemplateColumns: columns, height: HEIGHT }}
          >
            <div className="calendar-hour-axis" aria-hidden="true">
              {Array.from({ length: 24 }, (_, hour) => (
                <span key={hour} style={{ top: hour * HOUR }}>
                  {String(hour).padStart(2, "0")}:00
                </span>
              ))}
            </div>
            {layouts.map(({ day, rows }) => (
              <div
                className="calendar-time-column"
                key={day.key}
                data-day={day.key}
                onClick={(e) => {
                  if (
                    (e.target as Element).closest("button") ||
                    !host.allowInteraction()
                  )
                    return;
                  const minutes = Math.min(
                    1425,
                    Math.max(
                      0,
                      Math.floor(
                        (((e.clientY -
                          e.currentTarget.getBoundingClientRect().top) /
                          HOUR) *
                          60) /
                          15,
                      ) * 15,
                    ),
                  );
                  setSlot({
                    day: day.key,
                    time: `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`,
                  });
                }}
                role="group"
                aria-label={new Date(`${day.key}T12:00:00`).toLocaleDateString(
                  "en-US",
                  { weekday: "long", month: "long", day: "numeric" },
                )}
                style={{ backgroundSize: `100% ${HOUR}px` }}
              >
                {day.allDay.some((e) => e.busy !== false) && (
                  <div
                    className="calendar-all-day-blocked"
                    aria-label="Busy all day"
                  />
                )}
                {showFree &&
                  day.free.map((interval) => {
                    const current =
                      day.key === today &&
                      interval.start <= timestamp &&
                      interval.end > timestamp;
                    const height =
                      ((minuteOfDay(interval.end, day) -
                        minuteOfDay(interval.start, day)) *
                        HOUR) /
                      60;
                    return (
                      <div
                        key={interval.start}
                        className={`calendar-free-slot ${current ? "free-now" : ""} ${interval.end <= timestamp ? "past-slot" : ""}`}
                        style={{
                          top: (minuteOfDay(interval.start, day) * HOUR) / 60,
                          height: Math.max(1, height),
                        }}
                        aria-label={`Free ${timeSpan(interval.start, interval.end, day)}`}
                        title={`Free ${timeSpan(interval.start, interval.end, day)}`}
                      >
                        {height >= 30 && (
                          <span
                            style={{
                              top: current
                                ? Math.max(
                                    0,
                                    Math.min(
                                      height - 58,
                                      ((minuteOfDay(timestamp, day) -
                                        minuteOfDay(interval.start, day)) *
                                        HOUR) /
                                        60 +
                                        8,
                                    ),
                                  )
                                : 0,
                            }}
                          >
                            <strong>{current ? "Free now" : "Free"}</strong>
                            <small>
                              {timeSpan(interval.start, interval.end, day)}
                            </small>
                            {height >= 64 && (
                              <small>
                                {durationLabel(
                                  interval.end -
                                    Math.max(
                                      current ? timestamp : interval.start,
                                      interval.start,
                                    ),
                                )}
                                {current ? " left" : ""}
                              </small>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })}
                {rows.map(({ event, start, end, lane, lanes }) => (
                  <button
                    key={event.id}
                    className={`calendar-time-event category-${event.category || "work"} ${event.end <= timestamp ? "past-slot" : ""} ${event.start <= timestamp && event.end > timestamp ? "in-progress" : ""} ${event.busy === false ? "available-event" : ""}`}
                    data-event-id={event.id}
                    aria-label={`${event.title}, ${timeSpan(start, end, day)}`}
                    title={`${event.title}\n${timeSpan(start, end, day)}`}
                    onClick={() => {
                      if (host.allowInteraction()) setDetail(event);
                    }}
                    style={{
                      ...slotStyle(day, start, end),
                      left: `calc(${(lane * 100) / lanes}% + 2px)`,
                      width: `calc(${100 / lanes}% - 4px)`,
                    }}
                  >
                    <strong>{event.title}</strong>
                    {((minuteOfDay(end, day) - minuteOfDay(start, day)) *
                      HOUR) /
                      60 >=
                      36 && <small>{timeSpan(start, end, day)}</small>}
                  </button>
                ))}
                {day.key === today && (
                  <div
                    className="calendar-now-line"
                    style={{ top: (minuteOfDay(timestamp, day) * HOUR) / 60 }}
                    aria-label={`Current time ${dayTime(timestamp, day)}`}
                  >
                    <span>{dayTime(timestamp, day)}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      {slot && (
        <ActivityEditor
          day={slot.day}
          initialTime={slot.time}
          close={() => setSlot(null)}
        />
      )}
      {editing && (
        <ActivityEditor
          day={localDate(new Date(editing.start))}
          event={editing}
          close={() => setEditing(null)}
        />
      )}
      {detail && (
        <Dialog title={detail.title} close={() => setDetail(null)}>
          <div className="calendar-detail">
            <p>
              {new Date(detail.start).toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </p>
            <strong>
              {detail.allDay
                ? "All day"
                : `${new Date(detail.start).toLocaleString("en-US")} – ${new Date(detail.end).toLocaleString("en-US")}`}
            </strong>
            <small>
              {detail.sourceName}
              {detail.busy === false ? " · Does not block time" : ""}
            </small>
            {detail.location && <p>{detail.location}</p>}
            {detail.description && (
              <p className="calendar-description">{detail.description}</p>
            )}
            <div className="form-actions">
              {detail.link && (
                <button
                  className="primary"
                  onClick={() => {
                    if (host.allowInteraction())
                      void openWebLink(detail.link!).catch((e) =>
                        host.setNotice(String(e)),
                      );
                  }}
                >
                  <ExternalLink size={18} />
                  Open meeting
                </button>
              )}
              <button
                className="text-button"
                onClick={() => {
                  setEditing(detail);
                  setDetail(null);
                }}
              >
                Edit event / series
              </button>
              <button
                className="text-button"
                onClick={() =>
                  void host
                    .updateConfig((c) => changeEvent(c, detail))
                    .then(() => setDetail(null))
                    .catch((e) => host.setNotice(String(e)))
                }
              >
                <Trash2 size={18} />
                Delete event / series
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
