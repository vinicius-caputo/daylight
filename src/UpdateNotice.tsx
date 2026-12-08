import { useEffect, useRef, useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { Dialog } from "./Dialog";
import { invoke, isDesktop } from "./bridge";

type AvailableUpdate = {
  version: string;
  currentVersion: string;
  notes: string;
  canInstall: boolean;
  releaseUrl: string;
};
type Progress = { phase: string; downloaded: number; total: number | null };
// React StrictMode remounts effects in development. Share the startup request so
// this remains one check per launch, never a background polling loop.
let startupCheck: Promise<AvailableUpdate | null> | undefined;
export function UpdateNotice({
  suspended,
  beforeInstall,
}: {
  suspended: boolean;
  beforeInstall: () => Promise<void>;
}) {
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [phase, setPhase] = useState("available"),
    [error, setError] = useState("");
  const [progress, setProgress] = useState<Progress | null>(null);
  const running = useRef(false);
  const working =
    phase === "preparing" || phase === "downloading" || phase === "installing";
  useEffect(() => {
    if (!isDesktop) return;
    let alive = true;
    startupCheck ??= invoke<AvailableUpdate | null>("check_update").catch(
      () => null,
    );
    void startupCheck.then((result) => {
      if (alive) setUpdate(result);
    });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (phase !== "downloading") return;
    let alive = true,
      timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      try {
        const next = await invoke<Progress>("update_progress");
        if (alive) {
          setProgress(next);
          if (next.phase === "installing") setPhase("installing");
        }
      } catch {
        /* Installation still owns the result/error. */
      }
      if (alive) timer = setTimeout(read, 500);
    };
    void read();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [phase]);
  if (!update || (suspended && !working)) return null;
  const percent = progress?.total
    ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
    : undefined;
  const close = () => {
    if (!running.current) setUpdate(null);
  };
  const install = async () => {
    if (running.current) return;
    running.current = true;
    setError("");
    try {
      if (!update.canInstall) {
        await invoke("open_web_link", { url: update.releaseUrl });
        setUpdate(null);
        return;
      }
      setPhase("preparing");
      await beforeInstall();
      setProgress(null);
      setPhase("downloading");
      await invoke("install_update", { version: update.version });
      setPhase("installing");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase("available");
    } finally {
      running.current = false;
    }
  };
  return (
    <Dialog
      title="Update available"
      close={close}
      className="update-dialog"
      dismissible={!working}
    >
      <div className="update-body">
        <p className="update-version">Daylight {update.version}</p>
        <p className="update-current">
          Installed version: {update.currentVersion}
        </p>
        {update.notes && <div className="update-notes">{update.notes}</div>}
        {!update.canInstall && (
          <p className="update-description">
            You are using the portable app. Download and run the setup file to
            enable automatic updates. Your tasks and settings stay on this
            computer.
          </p>
        )}
        {update.canInstall && (
          <p className="update-description">
            Daylight will close to install the signed update and reopen when it
            is finished. Your tasks and settings are kept.
          </p>
        )}
        {working && (
          <div className="update-progress" role="status" aria-live="polite">
            <p>
              {phase === "preparing"
                ? "Finishing pending saves…"
                : phase === "installing"
                  ? "Verifying and installing…"
                  : `Downloading update${percent === undefined ? "…" : ` · ${percent}%`}`}
            </p>
            <progress aria-label="Update download" max={100} value={percent} />
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="update-actions">
        <button className="text-button" onClick={close} disabled={working}>
          Later
        </button>
        <button
          className="primary"
          onClick={() => void install()}
          disabled={working}
        >
          {working ? (
            <LoaderCircle size={18} className="spin" />
          ) : (
            <Download size={18} />
          )}
          {working
            ? "Updating…"
            : update.canInstall
              ? "Update now"
              : "Download installer"}
        </button>
      </div>
    </Dialog>
  );
}
