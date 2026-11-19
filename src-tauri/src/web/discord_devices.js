// Navigate the official account UI. Device selection and permissions remain Discord's own.
(() => {
  const text = (node) =>
    (node?.getAttribute("aria-label") || node?.textContent || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
  const visible = (node) => {
    if (!node || node.closest('[hidden],[aria-hidden="true"]')) return false;
    for (let el = node; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden")
        return false;
    }
    return true;
  };
  const usable = (node) =>
    visible(node) &&
    !node.disabled &&
    node.getAttribute("aria-disabled") !== "true";
  const settings = [
    ...document.querySelectorAll(
      '[data-testid="user-settings"],[class*="standardSidebarView"],[role="dialog"]',
    ),
  ].find(visible);
  const action = window.__daylightDevicesAction;
  delete window.__daylightDevicesAction;
  const requestId = window.__daylightDevicesRequestId;
  delete window.__daylightDevicesRequestId;
  const clicked = window.__daylightDevicesClicked;
  delete window.__daylightDevicesClicked;
  let navigation = window.__daylightDevicesNavigation;
  if (!navigation || (requestId !== undefined && navigation.id !== requestId)) {
    navigation = {
      id: requestId,
      accountClicked: clicked?.account === true,
      voiceClicked: clicked?.voice === true,
      closed: false,
    };
    window.__daylightDevicesNavigation = navigation;
  }
  if (action === "close") {
    navigation.closed = true;
    if (!settings) return { ok: true };
    const accountSettings =
      settings.matches(
        '[data-testid="user-settings"],[class*="standardSidebarView"]',
      ) ||
      [...settings.querySelectorAll('[role="tab"],h1,h2,h3')].some((node) =>
        /^(voice\s*(?:&|and)\s*video|voz\s*(?:e|&)\s*video|input device|dispositivo de entrada)$/.test(
          text(node),
        ),
      );
    if (!accountSettings) return { ok: true };
    const close = [...settings.querySelectorAll('button,[role="button"]')].find(
      (node) =>
        usable(node) && /^(close|fechar)(?:\s*\(.*\))?$/.test(text(node)),
    );
    if (!close)
      return {
        ok: false,
        error: "Close Discord settings to return to its voice controls.",
      };
    close.click();
    return { ok: true };
  }
  if (navigation.closed) return { ok: false, cancelled: true };
  if (settings) {
    const labels = [
      ...settings.querySelectorAll("label,h1,h2,h3,[aria-label]"),
    ].filter(visible);
    const input = labels.find((node) =>
      /^(input device|dispositivo de entrada)$/.test(text(node)),
    );
    const output = labels.find((node) =>
      /^(output device|dispositivo de saida)$/.test(text(node)),
    );
    if (input && output) {
      input.scrollIntoView?.({ block: "nearest" });
      return { ok: true, ready: true };
    }
    const voice = [
      ...settings.querySelectorAll('[role="tab"],button,a,[role="button"]'),
    ].find(
      (node) =>
        usable(node) &&
        /^(voice\s*(?:&|and)\s*video|voz\s*(?:e|&)\s*video)$/.test(text(node)),
    );
    if (voice) {
      if (!navigation.voiceClicked) {
        navigation.voiceClicked = true;
        if (voice.getAttribute("aria-selected") !== "true") voice.click();
      }
      return {
        ok: true,
        ready: false,
        accountClicked: navigation.accountClicked,
        voiceClicked: navigation.voiceClicked,
      };
    }
  }
  const account = [
    ...document.querySelectorAll(
      '[data-testid="user-panel"],[class*="panels_"],[aria-label="User area"],[aria-label="Área do usuário"]',
    ),
  ].find(visible);
  const gear = [
    ...(account?.querySelectorAll('button,[role="button"]') || []),
  ].find(
    (node) =>
      usable(node) &&
      /^(user settings|settings|configuracoes(?: do usuario| de usuario)?)$/.test(
        text(node),
      ),
  );
  if (!settings && gear) {
    if (!navigation.accountClicked && !navigation.voiceClicked) {
      navigation.accountClicked = true;
      gear.click();
    }
    return {
      ok: true,
      ready: false,
      accountClicked: navigation.accountClicked,
      voiceClicked: navigation.voiceClicked,
    };
  }
  return {
    ok: false,
    retry: true,
    error:
      "Sign in to Discord to open Voice & Video settings, then select your input and output devices.",
  };
})();
