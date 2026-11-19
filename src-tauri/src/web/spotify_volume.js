// Use only Spotify's own rendered slider. No audio graph hooks or HTML audio rewiring.
(() => {
  const request = window.__daylightVolumeRequest;
  delete window.__daylightVolumeRequest;
  const visible = (node) => {
    if (!node || node.closest('[hidden], [aria-hidden="true"]')) return false;
    for (let el = node; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden")
        return false;
    }
    return true;
  };
  const root = document.querySelector(
    '[data-testid="now-playing-bar"], .Root__now-playing-bar',
  );
  const slider = [
    ...(root?.querySelectorAll('input[type="range"], [role="slider"]') || []),
  ].find(
    (node) =>
      visible(node) &&
      /volume|loudness/i.test(
        [
          node.getAttribute("aria-label"),
          node.getAttribute("data-testid"),
          node.id,
          node.closest('[data-testid*="volume"]')?.getAttribute("data-testid"),
        ]
          .filter(Boolean)
          .join(" "),
      ),
  );
  if (
    !slider ||
    slider.disabled ||
    slider.getAttribute("aria-disabled") === "true"
  )
    return {
      ok: false,
      error: "Open Spotify Web and start playback to use its volume slider.",
    };
  const range = slider.tagName === "INPUT";
  const min = Number(slider.getAttribute(range ? "min" : "aria-valuemin") ?? 0);
  const max = Number(
    slider.getAttribute(range ? "max" : "aria-valuemax") ?? 100,
  );
  const current = () =>
    Number(range ? slider.value : slider.getAttribute("aria-valuenow"));
  if (![min, max, current()].every(Number.isFinite) || max <= min)
    return { ok: false, error: "Spotify volume is unavailable." };
  if (request?.percent !== undefined) {
    if (
      !Number.isInteger(request.percent) ||
      request.percent < 0 ||
      request.percent > 100
    )
      return { ok: false, error: "Volume must be between 0% and 100%." };
    const target = min + ((max - min) * request.percent) / 100;
    if (range) {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      if (!setter)
        return { ok: false, error: "Spotify volume control is unavailable." };
      setter.call(slider, String(target));
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      slider.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      // Custom sliders must handle normal pointer events; never just change aria-valuenow.
      const rect = slider.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0)
        return { ok: false, error: "Open Spotify Web to adjust this slider." };
      const options = {
        bubbles: true,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        clientX: rect.left + (rect.width * request.percent) / 100,
        clientY: rect.top + rect.height / 2,
      };
      if (typeof PointerEvent !== "undefined")
        slider.dispatchEvent(
          new PointerEvent("pointerdown", { ...options, buttons: 1 }),
        );
      slider.dispatchEvent(
        new MouseEvent("mousedown", { ...options, buttons: 1 }),
      );
      if (typeof PointerEvent !== "undefined")
        slider.dispatchEvent(
          new PointerEvent("pointerup", { ...options, buttons: 0 }),
        );
      slider.dispatchEvent(
        new MouseEvent("mouseup", { ...options, buttons: 0 }),
      );
      slider.dispatchEvent(new MouseEvent("click", { ...options, buttons: 0 }));
    }
    return { ok: true };
  }
  const raw = current();
  if (raw < min || raw > max)
    return { ok: false, error: "Spotify volume is unavailable." };
  return {
    ok: true,
    percent: Math.round((100 * (raw - min)) / (max - min)),
    muted: raw === min,
    source: "web",
  };
})();
