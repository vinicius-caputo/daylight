// Open only Spotify's own Connect picker; the user selects the playback device there.
(() => {
  const action = window.__daylightSpotifyDevicesAction;
  delete window.__daylightSpotifyDevicesAction;
  const visible = (node) => {
    if (!node || node.closest('[hidden],[aria-hidden="true"]')) return false;
    for (let el = node; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden")
        return false;
    }
    return true;
  };
  const player = document.querySelector(
    '[data-testid="now-playing-bar"],.Root__now-playing-bar',
  );
  const button = [
    ...(player?.querySelectorAll('button,[role="button"]') || []),
  ].find(
    (node) =>
      visible(node) &&
      !node.disabled &&
      node.getAttribute("aria-disabled") !== "true" &&
      (/^(control-button-connect-device|connect-device|device-picker-button)$/.test(
        node.getAttribute("data-testid") || "",
      ) ||
        /^(connect to (?:a )?device|choose (?:a )?device|select (?:a )?device|conectar (?:a|a um|um) dispositivo|escolher (?:um )?dispositivo|selecionar (?:um )?dispositivo)/i.test(
          (node.getAttribute("aria-label") || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, ""),
        )),
  );
  const controlled = button?.getAttribute("aria-controls");
  const expanded =
    button?.getAttribute("aria-expanded") === "true" ||
    Boolean(controlled && visible(document.getElementById(controlled)));
  if (action === "close") {
    if (expanded) {
      button.click();
      return { ok: true };
    }
    const picker = [
      ...document.querySelectorAll(
        '[data-testid="device-picker"],[data-testid="connect-device-list"],[data-testid="connect-device-picker"]',
      ),
    ].find(visible);
    const close = [...(picker?.querySelectorAll("button") || [])].find((node) =>
      /^(close|fechar)$/i.test(node.getAttribute("aria-label") || ""),
    );
    close?.click();
    return { ok: true };
  }
  if (!button)
    return {
      ok: false,
      retry: true,
      error:
        "Sign in to Spotify Web and open its player to select a playback device.",
    };
  if (!expanded) button.click();
  return { ok: true };
})();
