import { useState } from "react";
import { Dialog } from "../../Dialog";
import { localDate } from "../../tasks";
import { shiftDay } from "../../calendar-view";
import { useWidgetHost } from "../host";
import { changeEvent } from "../../calendar-edit";
import type { CalendarEvent } from "../../calendar";
import type { LocalActivity } from "../../dashboard";
export function ActivityEditor({
  day,
  close,
  event,
  initialTime,
}: {
  day: string;
  close: () => void;
  event?: CalendarEvent;
  initialTime?: string;
}) {
  const { config, updateConfig, configReady } = useWidgetHost();
  const original =
    event?.sourceId === "local"
      ? config.activities.find((a) => a.id === event.uid)
      : undefined;
  const initial = original || event;
  const [category, setCategory] = useState<"work" | "personal">(
    original?.category || event?.category || "personal",
  );
  const slotEnd = initialTime
    ? Number(initialTime.slice(0, 2)) * 60 + Number(initialTime.slice(3)) + 30
    : 600;
  const [endDate, setEndDate] = useState(
    initial
      ? shiftDay(localDate(new Date(initial.end)), initial.allDay ? -1 : 0)
      : slotEnd >= 1440
        ? shiftDay(day, 1)
        : day,
  );
  const [recurrence, setRecurrence] = useState<
      LocalActivity["recurrence"] | "preserve"
    >(
      original?.recurrence ||
        (event?.sourceId !== "local" && event ? "preserve" : "none"),
    ),
    [until, setUntil] = useState(original?.until || "");
  const [title, setTitle] = useState(initial?.title || ""),
    [date, setDate] = useState(
      initial ? localDate(new Date(initial.start)) : day,
    ),
    [time, setTime] = useState(
      initial
        ? new Date(initial.start).toTimeString().slice(0, 5)
        : initialTime || "09:00",
    ),
    [end, setEnd] = useState(
      initial
        ? new Date(initial.end).toTimeString().slice(0, 5)
        : `${String(Math.floor((slotEnd % 1440) / 60)).padStart(2, "0")}:${String(slotEnd % 60).padStart(2, "0")}`,
    ),
    [allDay, setAllDay] = useState(initial?.allDay || false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Dialog
      title={event ? "Edit event / series" : "New activity"}
      close={close}
      className="activity-dialog"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setError("");
          setBusy(true);
          try {
            const start = new Date(`${date}T${allDay ? "00:00" : time}:00`),
              finish = new Date(`${endDate}T${allDay ? "00:00" : end}:00`);
            if (allDay) finish.setDate(finish.getDate() + 1);
            if (!Number.isFinite(start.getTime()) || !(finish > start))
              throw Error("End time must be after the start time.");
            if (
              recurrence !== "none" &&
              recurrence !== "preserve" &&
              until &&
              until < date
            )
              throw Error("Repeat end must be on or after the start date.");
            const replacement: LocalActivity = {
              id: event?.uid || crypto.randomUUID(),
              title: title.trim(),
              start: start.toISOString(),
              end: finish.toISOString(),
              allDay,
              category,
              recurrence: recurrence === "preserve" ? undefined : recurrence,
              until,
            };
            if (event)
              await updateConfig((c) => changeEvent(c, event, replacement));
            else
              await updateConfig((c) => ({
                ...c,
                activities: [
                  ...c.activities,
                  {
                    id: crypto.randomUUID(),
                    title: title.trim(),
                    start: start.toISOString(),
                    end: finish.toISOString(),
                    allDay,
                    category,
                    recurrence:
                      recurrence === "preserve" ? undefined : recurrence,
                    until,
                  },
                ],
              }));
            close();
          } catch (err) {
            setError(String(err));
            setBusy(false);
          }
        }}
      >
        <div className="activity-fields">
          <label className="field">
            Activity
            <input
              required
              data-autofocus
              maxLength={240}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="field">
            Date
            <input
              required
              type="date"
              value={date}
              onChange={(e) => {
                if (endDate === date) setEndDate(e.target.value);
                setDate(e.target.value);
              }}
            />
          </label>
          <label className="field">
            End date
            <input
              type="date"
              required
              min={date}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={allDay}
              onChange={(e) => setAllDay(e.target.checked)}
            />
            All day
          </label>
          {!allDay && (
            <div className="activity-times">
              <label className="field">
                Starts
                <input
                  required
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              </label>
              <label className="field">
                Ends
                <input
                  required
                  type="time"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
            </div>
          )}
          <div className="activity-choice">
            <span>Category</span>
            <div className="segmented" role="group" aria-label="Event category">
              {(["work", "personal"] as const).map((value) => (
                <button
                  type="button"
                  key={value}
                  className={category === value ? "selected" : ""}
                  aria-pressed={category === value}
                  onClick={() => setCategory(value)}
                >
                  {value === "work" ? "Work" : "Personal"}
                </button>
              ))}
            </div>
          </div>
          <div className="activity-choice">
            <span>Repeat</span>
            <div
              className="recurrence-options"
              role="group"
              aria-label="Repeat"
            >
              {(event?.sourceId !== "local" && event
                ? ["preserve", "none", "daily", "weekly", "monthly"]
                : ["none", "daily", "weekly", "monthly"]
              ).map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={recurrence === value}
                  className={recurrence === value ? "selected" : ""}
                  onClick={() => setRecurrence(value as typeof recurrence)}
                >
                  {value === "preserve"
                    ? "Keep imported"
                    : value === "none"
                      ? "Never"
                      : value[0].toUpperCase() + value.slice(1)}
                </button>
              ))}
            </div>
          </div>
          {recurrence !== "none" && recurrence !== "preserve" && (
            <label className="field">
              Repeat until (optional)
              <input
                type="date"
                min={date}
                value={until}
                onChange={(e) => {
                  setUntil(e.target.value);
                }}
              />
            </label>
          )}
          {event && (
            <p className="help-text">
              Changes apply to the entire series in this local copy. The online
              calendar is unchanged. Choose Repeat to preserve or change
              recurrence.
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
        <button
          className="primary full activity-save"
          disabled={!configReady || busy || !title.trim()}
        >
          {event ? "Save changes" : "Add activity"}
        </button>
      </form>
    </Dialog>
  );
}
