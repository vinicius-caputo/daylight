import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { invoke, isDesktop } from "./bridge";

export function Dialog({
  title,
  close,
  children,
  className = "",
  dismissible = true,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  className?: string;
  dismissible?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const focusInput = () => {
      const input = dialog.querySelector<HTMLInputElement>("[data-autofocus]");
      input?.focus({ preventScroll: true });
      input?.select();
    };
    focusInput();
    if (isDesktop && dialog.querySelector("[data-autofocus]"))
      void invoke("focus_editor")
        .then(() => {
          if (dialog.open) focusInput();
        })
        .catch(() => {});
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog glass ${className}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) close();
      }}
      onClick={(event) => {
        if (dismissible && event.target === event.currentTarget) close();
      }}
    >
      <div className="dialog-heading">
        <h2 id={titleId}>{title}</h2>
        <button
          className="icon-button"
          disabled={!dismissible}
          aria-label="Close"
          title="Close"
          onClick={close}
        >
          <X size={21} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
