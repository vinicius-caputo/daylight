import { useEffect, useLayoutEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Volume2, VolumeX, LoaderCircle } from "lucide-react";
import { invoke, isDesktop } from "./bridge";
import type { Media } from "./types";
type Volume = { percent: number; muted: boolean; source: Media["source"] };
export function SpotifyVolume({
  source,
  blocked,
}: {
  source?: Media["source"];
  blocked: boolean;
}) {
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState(0);
  const [value, setValue] = useState<Volume | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const button = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null),
    id = useId();
  const known = useRef(false);
  const generation = useRef(0),
    operation = useRef<Promise<void>>(Promise.resolve()),
    pending = useRef(false);
  const wanted = useRef(0),
    applied = useRef<number | null>(null),
    queued = useRef<number | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function clearTimer() {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }
  function commit(percent = wanted.current) {
    clearTimer();
    if (!source || !known.current || applied.current === null || blocked)
      return;
    queued.current = percent;
    if (pending.current) return;
    pending.current = true;
    const current = generation.current;
    const write = (async () => {
      try {
        while (queued.current !== null) {
          const next = queued.current;
          queued.current = null;
          if (next === applied.current) continue;
          try {
            await invoke("set_spotify_volume", { source, percent: next });
            applied.current = next;
            if (generation.current === current) {
              setValue({ source, percent: next, muted: next === 0 });
              setError("");
            }
          } catch (err) {
            if (generation.current === current) setError(String(err));
          }
        }
      } finally {
        pending.current = false;
      }
    })();
    operation.current = write;
  }
  function close() {
    commit();
    setOpen(false);
  }
  useLayoutEffect(() => {
    setOpen(false);
    setValue(null);
  }, [source]);
  useEffect(() => {
    if (blocked) setOpen(false);
  }, [blocked]);
  useEffect(() => {
    if (!open || !source) return;
    const current = ++generation.current;
    const locate = () => {
      const rect = button.current!.getBoundingClientRect();
      setPosition({
        left: Math.max(
          8,
          Math.min(rect.left + rect.width / 2 - 40, window.innerWidth - 88),
        ),
        top: Math.max(8, rect.top - 246),
      });
    };
    const outside = (event: PointerEvent) => {
      if (
        !button.current?.contains(event.target as Node) &&
        !panel.current?.contains(event.target as Node)
      )
        close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        button.current?.focus({ preventScroll: true });
      }
    };
    locate();
    setLoading(true);
    setError("");
    setValue(null);
    applied.current = null;
    known.current = false;
    void operation.current
      .then(() => invoke<Volume>("get_spotify_volume", { source }))
      .then((result) => {
        if (generation.current === current) {
          setValue(result);
          setDraft(result.percent);
          wanted.current = result.percent;
          applied.current = result.percent;
          known.current = true;
        }
      })
      .catch((err) => {
        if (generation.current === current) setError(String(err));
      })
      .finally(() => {
        if (generation.current === current) setLoading(false);
      });
    window.addEventListener("resize", locate);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      ++generation.current;
      clearTimer();
      known.current = false;
      window.removeEventListener("resize", locate);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, source]);
  return (
    <>
      <button
        ref={button}
        className="icon-button spotify-volume-button"
        aria-label="Spotify volume"
        title="Spotify volume"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={!isDesktop || !source || blocked}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {value?.muted || value?.percent === 0 ? (
          <VolumeX size={22} />
        ) : (
          <Volume2 size={22} />
        )}
      </button>
      {open &&
        createPortal(
          <div
            id={id}
            ref={panel}
            className="volume-popover glass"
            role="dialog"
            aria-label="Spotify volume"
            style={position}
          >
            {loading ? (
              <LoaderCircle
                className="spin"
                size={20}
                aria-label="Reading volume"
              />
            ) : (
              value && (
                <>
                  <output htmlFor={`${id}-slider`}>{draft}%</output>
                  <input
                    id={`${id}-slider`}
                    aria-label="Spotify volume level"
                    aria-orientation="vertical"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={draft}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      setDraft(next);
                      wanted.current = next;
                      clearTimer();
                      timer.current = setTimeout(() => commit(next), 160);
                    }}
                    onPointerUp={() => commit()}
                    onKeyUp={(event) => {
                      if (
                        [
                          "ArrowLeft",
                          "ArrowRight",
                          "ArrowUp",
                          "ArrowDown",
                          "Home",
                          "End",
                        ].includes(event.key)
                      )
                        commit();
                    }}
                  />
                  {draft === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </>
              )
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
