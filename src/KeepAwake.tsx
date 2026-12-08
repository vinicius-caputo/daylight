import { useEffect, useRef, useState } from "react";
import { Coffee } from "lucide-react";
import { invoke } from "./bridge";
export function KeepAwake({
  disabled,
  onError,
  onChange,
}: {
  disabled: boolean;
  onError: (error: string) => void;
  onChange: (enabled: boolean) => void;
}) {
  const [enabled, setEnabled] = useState(false),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false);
  const running = useRef(false);
  useEffect(() => {
    let active = true;
    invoke<boolean>("get_keep_awake")
      .then((value) => {
        if (active) {
          setEnabled(value);
          setReady(true);
        }
      })
      .catch((error) => {
        if (active) onError(String(error));
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <button
      className={`game-mode keep-awake ${enabled ? "active" : ""}`}
      aria-label="Keep awake"
      aria-pressed={enabled}
      disabled={disabled || !ready || busy}
      onClick={async () => {
        if (running.current) return;
        running.current = true;
        setBusy(true);
        try {
          const next = await invoke<boolean>("set_keep_awake", {
            enabled: !enabled,
          });
          setEnabled(next);
          onChange(next);
        } catch (error) {
          onError(String(error));
        } finally {
          running.current = false;
          setBusy(false);
        }
      }}
    >
      <Coffee size={22} />
    </button>
  );
}
