(() => {
  const text = (element) =>
    (element?.textContent || "").trim().replace(/\s+/g, " ");
  const visibility = new WeakMap();
  // aria-hidden SVGs are decorative to screen readers but their slash is still visible.
  const rendered = (element) => {
    if (!element || element.hasAttribute("hidden")) return false;
    if (visibility.has(element)) return visibility.get(element);
    const style = getComputedStyle(element);
    const result =
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      (!element.parentElement || rendered(element.parentElement));
    visibility.set(element, result);
    return result;
  };
  const visible = (element) =>
    Boolean(
      element &&
        !element.closest('[aria-hidden="true"], [hidden]') &&
        rendered(element),
    );
  const normalize = (value) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const userPanel = [
    ...document.querySelectorAll(
      '[data-testid="user-panel"],[class*="panels_"],[aria-label="User area"],[aria-label="Área do usuário"]',
    ),
  ].find(visible);
  const ownButtons = userPanel
    ? [
        ...userPanel.querySelectorAll(
          'button,[role="button"],[role="switch"],[role="checkbox"]',
        ),
      ].filter(visible)
    : [];
  const descriptions = (button) => {
    const labels = [
      "aria-label",
      "title",
      "data-tooltip-text",
      "data-tooltip-content",
    ].map((attribute) => button.getAttribute(attribute) || "");
    for (const attribute of ["aria-labelledby", "aria-describedby"]) {
      for (const id of (button.getAttribute(attribute) || "")
        .split(/\s+/)
        .filter(Boolean)) {
        labels.push(text(document.getElementById(id)));
      }
    }
    return labels.map(normalize).filter(Boolean);
  };
  // Only inspect the account panel: never another participant's context menu.
  const microphone = ownButtons.find((button) => {
    const labels = descriptions(button);
    return (
      !labels.some((label) =>
        /audio|som|deafen|surdez|headphone|options|opcoes/.test(label),
      ) &&
      labels.some((label) =>
        /^(mute|unmute|silenciar|dessilenciar|mutar|desmutar|ativar microfone|desativar microfone|tirar do mudo|desativar silenciamento|microphone|microfone)(?:\b|$)/.test(
          label,
        ),
      )
    );
  });
  const headphones = ownButtons.find((button) =>
    descriptions(button).some((label) =>
      /^(deafen|undeafen|ensurdecer|desensurdecer|desativar surdez|ativar audio|desativar audio|silenciar audio|reativar audio|ativar som|desativar som)(?:\b|$)/.test(
        label,
      ),
    ),
  );
  const stateOf = (button, active, inactive, dataAttribute, iconPattern) => {
    if (!button) return null;
    // A switch's checked value represents mute, whereas pressed can just be a button style.
    for (const attribute of ["aria-checked", dataAttribute]) {
      const state = button.getAttribute(attribute);
      if (state === "true" || state === "false") return state === "true";
    }
    const labels = descriptions(button);
    if (labels.some((label) => active.test(label))) return true;
    const icons = [
      ...button.querySelectorAll(
        'svg, [data-icon], [data-testid], [class*="strikethrough"]',
      ),
    ];
    if (
      icons.some(
        (icon) =>
          rendered(icon) &&
          iconPattern.test(
            normalize(
              [
                icon.getAttribute("class"),
                icon.getAttribute("data-icon"),
                icon.getAttribute("data-testid"),
                icon.getAttribute("aria-label"),
                icon.querySelector("title")?.textContent,
              ]
                .filter(Boolean)
                .join(" "),
            ),
          ),
      )
    )
      return true;
    const pressed = button.getAttribute("aria-pressed");
    if (pressed === "true" || pressed === "false") return pressed === "true";
    if (labels.some((label) => inactive.test(label))) return false;
    return null;
  };
  const usable = (button) =>
    Boolean(
      button &&
        !button.disabled &&
        button.getAttribute("aria-disabled") !== "true",
    );
  const audio = {
    microphoneMuted: stateOf(
      microphone,
      /^(unmute|dessilenciar|desmutar|ativar microfone|tirar do mudo|desativar silenciamento|microphone muted|microfone (?:silenciado|mudo|desativado))(?:\b|$)/,
      /^(mute|silenciar|mutar|desativar microfone)(?:\b|$)/,
      "data-muted",
      /strikethrough|mic(?:rophone)?[-_ ]?(?:off|slash|muted)|mute(?:d)?[-_ ]?icon/,
    ),
    deafened: stateOf(
      headphones,
      /^(undeafen|desensurdecer|desativar surdez|ativar audio|reativar audio|ativar som)(?:\b|$)/,
      /^(deafen|ensurdecer|desativar audio|silenciar audio|desativar som)(?:\b|$)/,
      "data-deafened",
      /strikethrough|headphones?[-_ ]?(?:off|slash)|deafened/,
    ),
    canToggleMicrophone: usable(microphone),
    canToggleAudio: usable(headphones),
  };
  const action = window.__daylightDiscordAction;
  if (action) {
    delete window.__daylightDiscordAction;
    const target =
      action === "toggle_microphone"
        ? microphone
        : action === "toggle_audio"
          ? headphones
          : null;
    if (!usable(target))
      return {
        ok: false,
        error: "Open Discord in the dashboard and check your account controls.",
      };
    target.click();
    return { ok: true };
  }
  const speaking = (element) =>
    Boolean(
      element.matches(
        '[class*="Speaking"],[class*="speaking"],[data-speaking="true"]',
      ) ||
        element.querySelector(
          '[class*="Speaking"],[class*="speaking"],[data-speaking="true"]',
        ),
    );
  const statusOf = (element) => {
    const nodes = [
      element,
      ...element.querySelectorAll(
        "[aria-label],[title],[data-tooltip-text],[data-icon],[data-testid],svg",
      ),
    ];
    const status = nodes
      .filter((node) => node.tagName !== "IMG")
      .map((node) => {
        const attributes = [
          "aria-label",
          "title",
          "data-tooltip-text",
          "data-icon",
          "data-testid",
        ].map((key) => node.getAttribute(key) || "");
        // Icon classes may carry semantics even when the SVG itself is aria-hidden.
        if (node !== element) attributes.push(node.getAttribute("class") || "");
        if (node.tagName.toLowerCase() === "svg")
          attributes.push(node.querySelector("title")?.textContent || "");
        return normalize(attributes.join(" "));
      })
      .join(" ");
    const deafened =
      /\b(?:deafened|self[-_ ]?deaf(?:ened)?|server[-_ ]?deaf(?:ened)?|ensurdecido|surdo|sem audio|audio (?:disabled|muted|desativado)|headphones?[-_ ]?off)(?=$|[\s_-])/.test(
        status,
      );
    const muted =
      deafened ||
      /\b(?:muted|self[-_ ]?mute(?:d)?|server[-_ ]?mute(?:d)?|silenciado|microfone (?:desativado|mudo)|mic(?:rophone)?[-_ ]?off)(?=$|[\s_-])/.test(
        status,
      );
    return { muted, deafened };
  };
  const ownId =
    userPanel?.getAttribute("data-user-id") ||
    userPanel?.querySelector("[data-user-id]")?.getAttribute("data-user-id") ||
    userPanel
      ?.querySelector('img[src*="/avatars/"]')
      ?.getAttribute("src")
      ?.match(/\/avatars\/(\d+)\//)?.[1];
  const member = (element) => {
    const image =
      element.querySelector(
        'img[src*="/avatars/"],img[class*="avatar"],[class*="avatar"] img',
      ) || element.querySelector("img");
    const name =
      text(
        element.querySelector(
          '[class*="username"],[class*="displayName"],[class*="name"],[data-testid="voice-user-name"]',
        ),
      ) ||
      image?.getAttribute("aria-label") ||
      image?.alt ||
      element.getAttribute("data-user-name") ||
      "";
    if (!name || name.length > 120) return null;
    const avatar = element.querySelector('[class*="avatar"]');
    const background = avatar
      ? getComputedStyle(avatar).backgroundImage.match(
          /url\(["']?(.*?)["']?\)/,
        )?.[1]
      : null;
    const source =
      [
        image?.currentSrc,
        image?.src,
        image?.getAttribute("srcset")?.split(",")[0].trim().split(/\s+/)[0],
        background,
      ]
        .map((value) => {
          try {
            const url = new URL(value, location.href);
            if (
              url.protocol !== "https:" ||
              url.username ||
              url.password ||
              !(
                url.hostname === "cdn.discordapp.com" ||
                url.hostname === "discordapp.net" ||
                url.hostname.endsWith(".discordapp.net")
              )
            )
              return null;
            if (url.hostname === "cdn.discordapp.com") {
              url.searchParams.set("size", "64");
              url.pathname = url.pathname.replace(/\.gif$/, ".png");
            }
            return url.href;
          } catch {
            return null;
          }
        })
        .find(Boolean) || null;
    const id =
      element.getAttribute("data-user-id") ||
      source?.match(/\/avatars\/(\d+)\//)?.[1] ||
      source?.match(/\/users\/(\d+)\/avatars/)?.[1] ||
      name;
    const status = statusOf(element);
    if (ownId && id === ownId) {
      // Account controls cover local mute even if the channel row omits its icon.
      status.deafened ||= audio.deafened === true;
      status.muted ||= audio.microphoneMuted === true || status.deafened;
    }
    return { id, name, avatar: source, speaking: speaking(element), ...status };
  };
  // Public rendered UI only: no tokens, private stores, gateway connections, or account automation.
  const connection = [
    ...document.querySelectorAll(
      '[class*="rtcConnectionStatus"],[data-testid="voice-connection"]',
    ),
  ].find(visible);
  const panel =
    connection?.closest(
      '[class*="connection"],[data-testid="voice-connection"]',
    ) || connection?.parentElement?.parentElement;
  const connectedName = text(
    panel?.querySelector(
      '[class*="channel"],[data-testid="voice-channel-name"]',
    ),
  ).split(" / ")[0];
  const connectedId = panel
    ?.querySelector('a[href*="/channels/"]')
    ?.getAttribute("href")
    ?.split(/[?#]/)[0]
    .split("/")
    .filter(Boolean)
    .pop();
  const rows = [
    ...document.querySelectorAll('[data-list-item-id^="channels___"]'),
  ].filter(visible);
  let channel = null;
  let root = null;
  if (connectedName || connectedId) {
    for (const row of rows) {
      const name = text(
        row.querySelector('[class*="name"],[data-testid="channel-name"]'),
      );
      if (
        (connectedId &&
          row.getAttribute("data-list-item-id") ===
            `channels___${connectedId}`) ||
        (!connectedId &&
          connectedName &&
          (name === connectedName ||
            row.getAttribute("aria-label") === connectedName))
      ) {
        root = row.closest("li") || row.parentElement;
        channel = connectedName || name;
        break;
      }
    }
  }
  // Prefer the actual displayed call if it exposes user tiles, even when the sidebar is collapsed.
  const call = [
    ...document.querySelectorAll(
      '[data-testid="voice-call"],[class*="callContainer"],[class*="videoGrid"]',
    ),
  ].find(
    (element) =>
      visible(element) &&
      element.querySelector(
        '[data-user-id],[class*="voiceUser"],[data-testid="voice-user"],[class*="tile"]',
      ),
  );
  const inCall = Boolean(
    connection ||
      document.querySelector(
        'button[aria-label="Disconnect"],button[aria-label="Desconectar"],button[aria-label="Sair da chamada"]',
      ),
  );
  if (!root && call && inCall) {
    root = call;
    channel =
      connectedName ||
      text(call.querySelector('h1,h2,[data-testid="voice-channel-name"]')) ||
      "Voice channel";
  }
  if (!root) return { voice: null, audio };
  const candidates = [
    ...root.querySelectorAll(
      '[data-testid="voice-user"],[class*="voiceUser"],[data-user-id]',
    ),
  ].filter(visible);
  // A voiceUsers wrapper can match the same substring as voiceUser. Only parse individual rows.
  const individuals = candidates.filter(
    (element) =>
      ![...element.classList].some((name) =>
        /^voiceUsers(?:_|$)|^voiceUserList/.test(name),
      ),
  );
  // Keep the complete row: avatar/name descendants can omit the mute/deafen icons beside them.
  const nodes = individuals.filter(
    (element) =>
      !individuals.some(
        (other) => other !== element && other.contains(element),
      ),
  );
  const tiles = nodes.length
    ? nodes
    : [...root.querySelectorAll('[class*="tile"]')].filter(visible);
  const members = [];
  const ids = new Set();
  for (const element of tiles) {
    const value = member(element);
    if (!value || ids.has(value.id)) continue;
    ids.add(value.id);
    members.push(value);
    if (members.length === 100) break;
  }
  return { voice: { channel, members }, audio };
})();
