import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronRight,
  ListTodo,
  LoaderCircle,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { Task } from "../../types";
import { IconButton } from "../../IconButton";
import { TaskTitle } from "../../TaskTitle";
import {
  useWidgetHost,
  type WidgetProps,
  type WidgetDefinition,
} from "../host";
function TodoWidget({ expanded }: WidgetProps) {
  const {
    now,
    today,
    tomorrow,
    groups,
    completed,
    ready,
    storageError,
    updateTasks,
    editTask,
    add,
    expand,
    setNotice,
    config,
    localImages,
  } = useWidgetHost();
  const view = expanded ? "tasks" : "dashboard";
  const [archive, setArchive] = useState(false);
  const errorText = (error: unknown) =>
    error instanceof Error ? error.message : String(error);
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
          {
            <TaskTitle
              title={task.title}
              tags={config.tags}
              localImages={localImages}
            />
          }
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
    <section
      className={`glass tasks-card ${view === "tasks" ? "expanded" : ""}`}
      aria-label="Tasks"
    >
      <div className="card-heading">
        <button
          className="task-section-label widget-title-button"
          aria-label="Open tasks"
          data-widget-title
          title="Hold to change widget"
          onClick={() => expand("todo")}
        >
          <ListTodo size={18} />
          <span className="widget-title-text">Tasks</span>
        </button>
      </div>
      <div className="today-heading">
        <div className="today-summary">
          <div className="title-line">
            <h1>Today</h1>
            <span className="date-pill">
              {now.toLocaleDateString("en-US", {
                day: "2-digit",
                month: "2-digit",
              })}
            </span>
          </div>
          <p
            className="today-count"
            aria-label={`${completed} of ${groups.today.length} tasks completed`}
          >
            {completed} of {groups.today.length}
            <span className="task-count-label"> tasks</span>
          </p>
        </div>
        <div className="today-metrics">
          <div
            className="progress-track"
            role="progressbar"
            aria-label="Task completion"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={
              groups.today.length
                ? Math.round((completed / groups.today.length) * 100)
                : 0
            }
          >
            <span
              style={{
                width: `${groups.today.length ? (completed / groups.today.length) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
        <button
          className="primary task-add-button"
          aria-label="New task"
          disabled={!ready}
          onClick={() => add()}
        >
          <Plus size={18} />
          <span>New task</span>
        </button>
      </div>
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
                {groups.overdue.map((task) => taskRow(task, view === "tasks"))}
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
                  <button className="text-button" onClick={() => add(tomorrow)}>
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
                          {new Date(`${task.due}T12:00:00`).toLocaleDateString(
                            "en-US",
                          )}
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
            <button className="text-button" onClick={() => expand("todo")}>
              Show more {groups.tomorrow.length - 2} <ChevronRight size={14} />
            </button>
          )}
        </div>
      )}
    </section>
  );
}
export default {
  id: "todo",
  name: "Today",
  description: "Today, tomorrow and upcoming tasks",
  icon: ListTodo,
  Component: TodoWidget,
  expansion: "local",
} satisfies WidgetDefinition;
