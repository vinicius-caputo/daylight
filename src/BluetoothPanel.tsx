import { useEffect, useRef, useState } from "react";
import {
  Bluetooth,
  Check,
  Settings2,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { Dialog } from "./Dialog";
import { invoke } from "./bridge";

type Device = {
  id: string;
  name: string;
  paired: boolean;
  connected: boolean;
  canPair: boolean;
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
  const monitoring = useRef(false);
  const alive = useRef(true),
    running = useRef(false),
    polling = useRef(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState<string | null>("scan"),
    [error, setError] = useState(""),
    [status, setStatus] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const selected = snapshot?.devices.find((device) => device.id === selectedId);
  async function run(
    action: string,
    args: Record<string, unknown> = {},
    success = "",
  ) {
    if (running.current) return;
    running.current = true;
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
      invoke<Snapshot>("bluetooth_snapshot", { session })
        .then((next) => {
          if (alive.current && !running.current) setSnapshot(next);
        })
        .catch((err) => {
          if (alive.current && !running.current) setError(message(err));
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
  return (
    <Dialog title="Bluetooth" close={close} className="bluetooth-dialog">
      <div className="bluetooth-power">
        <span>
          <Bluetooth size={23} />
          Bluetooth
        </span>
        <button
          role="switch"
          aria-label="Bluetooth power"
          aria-checked={snapshot?.enabled ?? false}
          disabled={!snapshot?.available || Boolean(busy)}
          onClick={() =>
            void run("bluetooth_set_enabled", { enabled: !snapshot?.enabled })
          }
        >
          {snapshot?.enabled ? "On" : "Off"}
        </button>
      </div>
      <p className="bluetooth-help">
        Put your device in pairing mode. Windows will ask you to confirm pairing
        or a PIN.
      </p>
      <div className="bluetooth-scan-heading">
        <span role="status">
          {busy === "bluetooth_pair"
            ? "Complete pairing in Windows…"
            : busy
              ? "Please wait…"
              : snapshot?.scanning
                ? "Searching for devices…"
                : "Devices"}
        </span>
        <button
          className="secondary"
          disabled={Boolean(busy) || !snapshot?.enabled}
          onClick={() => void run("bluetooth_start")}
          aria-label="Scan for Bluetooth devices"
        >
          {busy === "bluetooth_start" ? (
            <LoaderCircle className="spin" size={18} />
          ) : (
            <RefreshCw size={18} />
          )}
          Scan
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
        {snapshot && !snapshot.available && (
          <p>No Bluetooth adapter found. Check your adapter in Windows.</p>
        )}
        {snapshot?.available && !snapshot.enabled && (
          <p>Bluetooth is off. Turn it on to find devices.</p>
        )}
        {snapshot?.enabled && !snapshot.devices.length && (
          <p>
            {snapshot.scanning
              ? "No devices yet. Keep your device nearby and discoverable."
              : "No devices found. Try scanning again."}
          </p>
        )}
        {snapshot?.enabled &&
          snapshot.devices.map((device) => (
            <div className="bluetooth-device" key={device.id}>
              <Bluetooth size={21} aria-hidden="true" />
              <div className="bluetooth-device-name">
                <strong>{device.name}</strong>
                <span>
                  {device.connected
                    ? "Connected"
                    : device.paired
                      ? "Paired · not connected"
                      : "Available to pair"}
                </span>
              </div>
              {device.connected && <Check size={20} aria-label="Connected" />}
              {device.paired ? (
                <button
                  className="secondary"
                  disabled={Boolean(busy)}
                  aria-label={`Configure ${device.name}`}
                  onClick={() => {
                    setSelectedId(device.id);
                    setConfirmRemove(false);
                  }}
                >
                  <Settings2 size={19} />
                  Settings
                </button>
              ) : (
                <button
                  className="secondary"
                  disabled={Boolean(busy) || !device.canPair}
                  aria-label={`Pair ${device.name}`}
                  onClick={() =>
                    void run(
                      "bluetooth_pair",
                      { id: device.id },
                      "Paired. Windows manages the device connection.",
                    )
                  }
                >
                  Pair
                </button>
              )}
            </div>
          ))}
      </div>
      {selected && (
        <section
          className="bluetooth-device-settings"
          aria-label="Device settings"
        >
          <h3>{selected.name}</h3>
          <p>{selected.connected ? "Connected" : "Paired · not connected"}</p>
          <p>
            Reconnection depends on the device's Bluetooth profile. Keep the
            device powered on and nearby.
          </p>
          {confirmRemove ? (
            <>
              <p>
                Remove {selected.name}? It will disconnect and need pairing
                again before use.
              </p>
              <div className="form-actions">
                <button
                  className="secondary"
                  disabled={Boolean(busy)}
                  onClick={() => setConfirmRemove(false)}
                >
                  Cancel removal
                </button>
                <button
                  className="secondary"
                  disabled={Boolean(busy)}
                  onClick={async () => {
                    await run(
                      "bluetooth_unpair",
                      { id: selected.id, confirmed: true },
                      "Device removed. Scan to pair it again.",
                    );
                    if (alive.current) setConfirmRemove(false);
                  }}
                >
                  Confirm removal
                </button>
              </div>
            </>
          ) : (
            <div className="form-actions">
              <button
                className="secondary"
                disabled={Boolean(busy)}
                onClick={() => setSelectedId(null)}
              >
                Back to devices
              </button>
              <button
                className="secondary"
                disabled={Boolean(busy)}
                onClick={() => setConfirmRemove(true)}
              >
                Remove device
              </button>
            </div>
          )}
        </section>
      )}
      <p className="bluetooth-help">
        Manage power, pairing and device removal here. Windows may show a
        security confirmation when pairing.
      </p>
    </Dialog>
  );
}
