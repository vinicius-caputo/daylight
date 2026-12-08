import { useEffect, useRef, useState } from "react";
import { invoke, isDesktop, loadDashboard, storeDashboard } from "./bridge";
import { newDashboard, type DashboardConfig } from "./dashboard";
export function useDashboard() {
  const [config, setConfig] = useState(newDashboard),
    [configReady, setReady] = useState(false),
    [configError, setError] = useState("");
  const [localImages, setLocalImages] = useState<Record<string, string>>({});
  const ref = useRef(config),
    queue = useRef<Promise<void>>(Promise.resolve()),
    alive = useRef(true),
    imageRevision = useRef(0),
    readyRef = useRef(false);
  const refreshImages = async () => {
    const revision = ++imageRevision.current;
    if (!isDesktop) return;
    const images = await invoke<Record<string, string>>("resolve_tag_images");
    if (alive.current && revision === imageRevision.current)
      setLocalImages(images);
  };
  useEffect(() => {
    alive.current = true;
    let active = true;
    void loadDashboard()
      .then((value) => {
        if (active) {
          ref.current = value;
          setConfig(value);
          readyRef.current = true;
          setReady(true);
          void refreshImages().catch(() => {});
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
      alive.current = false;
    };
  }, []);
  const updateConfig = (
    change: (config: DashboardConfig) => DashboardConfig,
  ) => {
    if (!readyRef.current)
      return Promise.reject(
        Error("Dashboard is unavailable. Saved data has been preserved."),
      );
    const write = queue.current.then(async () => {
      const previous = ref.current,
        next = change(previous);
      await storeDashboard(next);
      ref.current = next;
      if (alive.current) setConfig(next);
      if (next.tags !== previous.tags) void refreshImages().catch(() => {});
    });
    queue.current = write.catch(() => {});
    return write;
  };
  return { config, configReady, configError, localImages, updateConfig };
}
