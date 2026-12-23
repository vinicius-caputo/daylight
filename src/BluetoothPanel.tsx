import { useEffect, useRef, useState } from "react";
import { Bluetooth, LoaderCircle, RefreshCw } from "lucide-react";
import { Dialog } from "./Dialog";
import { invoke } from "./bridge";

type Device = {
  id: string;
  name: string;
  paired: boolean;
  connected: boolean;
  canPair: boolean;
  canConnect: boolean;
};
type Snapshot = {
  available: boolean;
  enabled: boolean;
  scanning: boolean;
  devices: Device[];
};
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function BluetoothPanel({ close }: { close: () => void }) {
  const session = useRef(crypto.randomUUID()).current;
  const monitoring = useRef(false),
    revision = useRef(0);
  const alive = useRef(true),
    running = useRef(false),
    polling = useRef(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState<string | null>("scan"),
    [error, setError] = useState(""),
    [status, setStatus] = useState("");
  const [pending, setPending] = useState<{
    id: string;
    enabled: boolean;
  } | null>(null);
  async function changeConnection(device: Device) {
    if (running.current) return;
    const enabled = !device.connected;
    setPending({ id: device.id, enabled });
    await run("bluetooth_set_connection", { id: device.id, enabled });
    if (alive.current) setPending(null);
  }
  async function run(
    action: string,
    args: Record<string, unknown> = {},
    success = "",
  ) {
    if (running.current) return;
    running.current = true;
    revision.current++;
    setBusy(action);
    setError("");
    setStatus("");
    if (action === "bluetooth_start") monitoring.current = false;
    try {
      const next = await invoke<Snapshot | null>(action, { ...args, session });
      if (alive.current) {
        if (next) {
          setSnapshot(next);
          monitoring.current = true;
        }
        setStatus(success);
      }
    } catch (err) {
      if (alive.current) setError(message(err));
    } finally {
      running.current = false;
      if (alive.current) setBusy(null);
      else void invoke("bluetooth_stop", { session }).catch(() => {});
    }
  }
  useEffect(() => {
    alive.current = true;
    const kickoff = setTimeout(() => void run("bluetooth_start"), 0);
    // Poll only while the panel is visible; never stack refresh requests.
    const timer = setInterval(() => {
      if (
        !monitoring.current ||
        running.current ||
        polling.current ||
        document.hidden
      )
        return;
      polling.current = true;
      const before = revision.current;
      invoke<Snapshot>("bluetooth_snapshot", { session })
        .then((next) => {
          if (alive.current && !running.current && revision.current === before)
            setSnapshot(next);
        })
        .catch((err) => {
          if (alive.current && !running.current && revision.current === before)
            setError(message(err));
        })
        .finally(() => {
          polling.current = false;
        });
    }, 1500);
    return () => {
      alive.current = false;
      monitoring.current = false;
      clearTimeout(kickoff);
      clearInterval(timer);
      void invoke("bluetooth_stop", { session }).catch(() => {});
    };
  }, [session]);
  const devices = snapshot?.enabled ? snapshot.devices : [];
  const renderDevice = (device: Device) => {
    const changing = pending?.id === device.id;
    return (
      <div
        className={`bluetooth-device ${changing ? "pending" : ""}`}
        key={device.id}
      >
        <span className="bluetooth-device-icon">
          <Bluetooth size={21} aria-hidden="true" />
        </span>
        <div className="bluetooth-device-name">
          <strong>{device.name}</strong>
          <span>
            {changing
              ? pending.enabled
                ? "Connecting…"
                : "Disconnecting…"
              : device.connected
                ? "Connected"
                : device.paired
                  ? "Not connected"
                  : "Ready to pair"}
          </span>
          {device.paired && !device.canConnect && (
            <span className="bluetooth-unsupported">
              Connection control unavailable
            </span>
          )}
        </div>
        {device.paired ? (
          <div className="bluetooth-switch-area">
            {changing && (
              <LoaderCircle className="spin" size={16} aria-hidden="true" />
            )}
            <button
              className={`switch ${device.connected ? "on" : ""}`}
              role="switch"
              aria-label={`Connection for ${device.name}`}
              aria-checked={device.connected}
              aria-busy={changing}
              disabled={Boolean(busy) || !device.canConnect}
              title={
                device.canConnect
                  ? device.connected
                    ? "Disconnect"
                    : "Connect"
                  : "This device does not expose a supported audio connection"
              }
              onClick={() => void changeConnection(device)}
            >
              <span />
            </button>
          </div>
        ) : (
          <button
            className="text-button bluetooth-pair"
            disabled={Boolean(busy) || !device.canPair}
            aria-label={`Pair ${device.name}`}
            onClick={() =>
              void run(
                "bluetooth_pair",
                { id: device.id },
                "Paired. Your device is ready.",
              )
            }
          >
            Pair
          </button>
        )}
      </div>
    );
  };
  return (
    <Dialog title="Bluetooth" close={close} className="bluetooth-dialog">
      <div className="bluetooth-power">
        <div>
          <strong>Bluetooth</strong>
          <span>{snapshot?.enabled ? "On" : "Off"}</span>
        </div>
        <button
          className={`switch ${snapshot?.enabled ? "on" : ""}`}
          role="switch"
          aria-label="Bluetooth power"
          aria-checked={snapshot?.enabled ?? false}
          disabled={!snapshot?.available || Boolean(busy)}
          onClick={() =>
            void run("bluetooth_set_enabled", { enabled: !snapshot?.enabled })
          }
        >
          <span />
        </button>
      </div>
      <div className="bluetooth-scan-heading">
        <span role="status">
          {busy === "bluetooth_pair"
            ? "Confirm pairing…"
            : pending
              ? pending.enabled
                ? "Connecting…"
                : "Disconnecting…"
              : busy
                ? "Please wait…"
                : snapshot?.scanning
                  ? "Searching nearby…"
                  : "Devices"}
        </span>
        <button
          className="icon-button"
          aria-label="Scan for Bluetooth devices"
          title="Scan for devices"
          disabled={Boolean(busy) || !snapshot?.enabled}
          onClick={() => void run("bluetooth_start")}
        >
          {busy === "bluetooth_start" ? (
            <LoaderCircle className="spin" size={19} />
          ) : (
            <RefreshCw size={19} />
          )}
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {status && (
        <p className="bluetooth-status" role="status">
          {status}
        </p>
      )}
      <div
        className="bluetooth-devices"
        aria-label="Bluetooth devices"
        aria-busy={Boolean(busy)}
      >
        {!snapshot && busy && <p>Looking for Bluetooth adapters…</p>}
        {snapshot && !snapshot.available && <p>No Bluetooth adapter found.</p>}
        {snapshot?.available && !snapshot.enabled && (
          <p>Turn on Bluetooth to find your devices.</p>
        )}
        {snapshot?.enabled && !devices.length && (
          <p>
            {snapshot.scanning
              ? "Keep your device nearby and discoverable."
              : "No devices found. Scan again."}
          </p>
        )}
        {devices.some((d) => d.paired) && (
          <section aria-label="Paired devices">
            <h3>My devices</h3>
            {devices.filter((d) => d.paired).map(renderDevice)}
          </section>
        )}
        {devices.some((d) => !d.paired) && (
          <section aria-label="Available devices">
            <h3>Available devices</h3>
            {devices.filter((d) => !d.paired).map(renderDevice)}
          </section>
        )}
      </div>
      <p className="bluetooth-help">
        Put new devices in pairing mode to add them. Connection switches are
        available for compatible audio devices.
      </p>
    </Dialog>
  );
}
