import { useEffect, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { parseTagConfig } from "./dashboard";
import { useWidgetHost } from "./widgets/host";
export function TagSettings() {
  const { config, configReady, updateConfig } = useWidgetHost();
  const [draft, setDraft] = useState(() =>
    JSON.stringify(config.tags, null, 2),
  );
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const dirty = useRef(false);
  useEffect(() => {
    if (!dirty.current) setDraft(JSON.stringify(config.tags, null, 2));
  }, [config.tags]);
  const apply = async () => {
    setBusy(true);
    setMessage("");
    try {
      const tags = parseTagConfig(JSON.parse(draft));
      await updateConfig((c) => ({ ...c, tags }));
      dirty.current = false;
      setDraft(JSON.stringify(tags, null, 2));
      setMessage("Tag icons saved.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="tag-settings">
      <summary>Task tag icons · JSON</summary>
      <p className="help-text">
        Use aliases such as [pags]. Matching ignores case. Images accept HTTPS
        URLs or absolute local PNG, JPG, GIF and WebP paths. Windows paths use
        double backslashes in JSON, or forward slashes.
      </p>
      <textarea
        aria-label="Task icons JSON"
        spellCheck={false}
        rows={9}
        value={draft}
        onChange={(e) => {
          dirty.current = true;
          setDraft(e.target.value);
        }}
      />
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async (e) => {
          const selected = e.target.files?.[0];
          e.target.value = "";
          if (!selected) return;
          try {
            if (selected.size > 256 * 1024)
              throw Error("JSON file exceeds 256 KB.");
            const text = await selected.text();
            parseTagConfig(JSON.parse(text));
            dirty.current = true;
            setDraft(text);
            setMessage("JSON loaded. Save to apply it.");
          } catch (err) {
            setMessage(String(err));
          }
        }}
      />
      <div className="form-actions">
        <button className="text-button" onClick={() => file.current?.click()}>
          <Upload size={17} />
          Import JSON
        </button>
        <button
          className="text-button"
          onClick={() => {
            try {
              const tags = parseTagConfig(JSON.parse(draft));
              const a = document.createElement("a"),
                url = URL.createObjectURL(
                  new Blob([JSON.stringify(tags, null, 2)], {
                    type: "application/json",
                  }),
                );
              a.href = url;
              a.download = "daylight-task-icons.json";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            } catch (e) {
              setMessage(String(e));
            }
          }}
        >
          <Download size={17} />
          Export
        </button>
        <button
          className="primary"
          disabled={!configReady || busy}
          onClick={() => void apply()}
        >
          Save icons
        </button>
      </div>
      {message && (
        <p role="status" className="help-text">
          {message}
        </p>
      )}
    </details>
  );
}
