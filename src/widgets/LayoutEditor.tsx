import {
  Component,
  useEffect,
  useRef,
  type ErrorInfo,
  type ReactNode,
  type PointerEvent,
} from "react";
import { ArrowUpRight, Minus, Plus, Settings2 } from "lucide-react";
import { Dialog } from "../Dialog";
import { assignWidget, layouts, slotAssignments } from "../dashboard";
import { widgets, widgetById } from "./registry";
import { useWidgetHost } from "./host";
import { useHeaderFit } from "./useHeaderFit";

export class WidgetBoundary extends Component<
  { children: ReactNode; name: string },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Widget error", this.props.name, error, info.componentStack);
  }
  render() {
    return this.state.failed ? (
      <section className="glass empty-state">
        <h3>{this.props.name} is unavailable</h3>
        <button
          className="text-button"
          onClick={() => this.setState({ failed: false })}
        >
          Try again
        </button>
      </section>
    ) : (
      this.props.children
    );
  }
}
export function LayoutPreview({ id }: { id: string }) {
  const p = layouts.find((p) => p.id === id)!;
  return (
    <span
      aria-hidden="true"
      className="layout-preview"
      style={{
        gridTemplateAreas: p.areas.map((row) => `"${row}"`).join(" "),
        gridTemplateColumns: p.columns,
        gridTemplateRows: `repeat(${p.areas.length},1fr)`,
      }}
    >
      {p.slots.map((s) => (
        <i key={s} style={{ gridArea: s }} />
      ))}
    </span>
  );
}
export function LayoutEditor({ close }: { close: () => void }) {
  const { config, configReady, updateConfig, setNotice } = useWidgetHost();
  return (
    <Dialog title="Choose a layout" close={close} className="layout-dialog">
      <div className="layout-catalog-scroll">
        <div className="layout-catalog">
          {layouts.map((p) => (
            <button
              key={p.id}
              className={`layout-choice ${config.layout.preset === p.id ? "selected" : ""}`}
              aria-pressed={config.layout.preset === p.id}
              disabled={!configReady}
              onClick={() =>
                void updateConfig((c) => ({
                  ...c,
                  layout: { ...c.layout, preset: p.id },
                })).catch((e) => setNotice(String(e)))
              }
            >
              <LayoutPreview id={p.id} />
              <span>{p.name}</span>
              <small>{p.slots.length} widgets</small>
            </button>
          ))}
        </div>
      </div>
      <footer className="layout-dialog-footer">
        <p className="help-text">
          Each layout remembers its widgets. Close this window, then tap a space
          to replace or swap a widget.
        </p>
        <button className="primary full" onClick={close}>
          Arrange widgets
        </button>
      </footer>
    </Dialog>
  );
}
function WidgetSlot({
  slot,
  widget,
  pick,
  children,
}: {
  slot: string;
  widget: string;
  pick: (slot: string) => void;
  children: ReactNode;
}) {
  const { configReady, allowInteraction } = useWidgetHost();
  const slotElement = useRef<HTMLDivElement>(null);
  useHeaderFit(slotElement, widget);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const held = useRef(false);
  const releaseGuard = useRef<(() => void) | null>(null);
  // The finger may be released over the modal backdrop after it opens.
  // Consume that click, but allow the next deliberate touch or key immediately.
  const consumeRelease = () => {
    releaseGuard.current?.();
    held.current = true;
    const clear = () => {
      document.removeEventListener("click", click, true);
      document.removeEventListener("pointerdown", clear, true);
      document.removeEventListener("keydown", clear, true);
      held.current = false;
      releaseGuard.current = null;
    };
    const click = (event: MouseEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      clear();
    };
    document.addEventListener("click", click, true);
    document.addEventListener("pointerdown", clear, true);
    document.addEventListener("keydown", clear, true);
    releaseGuard.current = clear;
  };
  const cancel = () => {
    clearTimeout(timer.current);
    pointer.current = null;
  };
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      releaseGuard.current?.();
    },
    [],
  );
  const title = (target: EventTarget) =>
    target instanceof Element && Boolean(target.closest("[data-widget-title]"));
  const start = (event: PointerEvent<HTMLDivElement>) => {
    cancel();
    held.current = false;
    if (
      event.button !== 0 ||
      event.isPrimary === false ||
      !title(event.target) ||
      !configReady
    )
      return;
    pointer.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
    timer.current = setTimeout(() => {
      if (!allowInteraction()) return;
      consumeRelease();
      pick(slot);
    }, 600);
  };
  return (
    <div
      className="widget-slot"
      ref={slotElement}
      data-slot={slot}
      data-widget={widget}
      style={{ gridArea: slot }}
      onPointerDownCapture={start}
      onPointerMoveCapture={(event) => {
        const p = pointer.current;
        if (
          p &&
          (event.pointerId !== p.id ||
            Math.hypot(event.clientX - p.x, event.clientY - p.y) > 10)
        )
          cancel();
      }}
      onPointerUpCapture={cancel}
      onPointerCancelCapture={cancel}
      onPointerLeave={cancel}
      onClickCapture={(event) => {
        if (held.current) {
          event.preventDefault();
          event.stopPropagation();
          held.current = false;
        }
      }}
      onContextMenu={(event) => {
        if (title(event.target)) {
          event.preventDefault();
          cancel();
          if (!held.current && configReady && allowInteraction()) {
            consumeRelease();
            pick(slot);
          }
        }
      }}
      onKeyDownCapture={(event) => {
        held.current = false;
        if (
          (event.key === "ContextMenu" ||
            (event.shiftKey && event.key === "F10")) &&
          (title(event.target) ||
            Boolean((event.target as Element).closest(".service-heading")))
        ) {
          event.preventDefault();
          if (configReady && allowInteraction()) pick(slot);
        }
      }}
    >
      {children}
    </div>
  );
}
export function WidgetPicker({
  slot,
  close,
}: {
  slot: string;
  close: () => void;
}) {
  const { config, configReady, updateConfig, setNotice } = useWidgetHost();
  const current = slotAssignments(config)[slot];
  const pick = (id: string | null) =>
    void updateConfig((c) => assignWidget(c, slot, id))
      .then(close)
      .catch((e) => setNotice(String(e)));
  return (
    <Dialog title="Choose a widget" close={close}>
      <div className="widget-catalog">
        {widgets.map((w) => (
          <button
            key={w.id}
            disabled={!configReady}
            className={`widget-choice ${current === w.id ? "selected" : ""}`}
            onClick={() => pick(w.id)}
          >
            <w.icon size={26} />
            <span>
              <strong>{w.name}</strong>
              <small>{w.description}</small>
            </span>
            {current === w.id && <small>Current</small>}
          </button>
        ))}
        <button
          className="widget-choice"
          disabled={!configReady}
          onClick={() => pick(null)}
        >
          <Minus size={25} />
          <span>Leave this space empty</span>
        </button>
      </div>
      <p className="help-text">
        Choosing a widget already visible swaps the two spaces. Hidden widgets
        keep their saved data.
      </p>
    </Dialog>
  );
}
export function DashboardGrid({
  editing,
  pick,
}: {
  editing: boolean;
  pick: (slot: string) => void;
}) {
  const { config, configReady, expand } = useWidgetHost();
  const p = layouts.find((p) => p.id === config.layout.preset)!,
    slots = slotAssignments(config);
  return (
    <div
      className={`widget-grid ${editing ? "editing" : ""}`}
      style={{
        gridTemplateAreas: p.areas.map((row) => `"${row}"`).join(" "),
        gridTemplateColumns: p.columns,
        gridTemplateRows: `repeat(${p.areas.length},minmax(0,1fr))`,
      }}
    >
      {p.slots.map((s, index) => {
        const w = widgetById.get(slots[s] || "");
        return (
          <WidgetSlot slot={s} widget={w?.id || ""} pick={pick} key={s}>
            {w ? (
              <WidgetBoundary key={w.id} name={w.name}>
                <w.Component expanded={false} />
              </WidgetBoundary>
            ) : (
              <button
                className="glass empty-widget"
                disabled={!configReady}
                onClick={() => pick(s)}
              >
                <Plus size={28} />
                <span>
                  {slots[s]
                    ? "Widget unavailable — choose another"
                    : "Add widget"}
                </span>
              </button>
            )}
            {editing && (
              <button
                className="slot-edit-overlay"
                disabled={!configReady}
                aria-label={`Change widget in space ${index + 1}`}
                onClick={() => pick(s)}
              >
                <Settings2 size={22} />
                <strong>{w?.name || "Empty space"}</strong>
                <span>Tap to change</span>
              </button>
            )}
            {editing && w && (
              <button
                className="slot-expand"
                aria-label={`Expand ${w.name}`}
                onClick={() => expand(w.id)}
              >
                <ArrowUpRight size={22} />
              </button>
            )}
          </WidgetSlot>
        );
      })}
    </div>
  );
}
