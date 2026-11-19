// Public DM navigation indicators only. No message bodies, credentials, private stores or gateway.
(() => {
  const now = performance.now();
  const cached = window.__daylightDmIndicator;
  if (cached && now - cached.time < 1000) return cached.value;
  const styles = new WeakMap();
  const rendered = (node) => {
    if (!node || node.hasAttribute("hidden")) return false;
    if (styles.has(node)) return styles.get(node);
    const style = getComputedStyle(node);
    const value =
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      (!node.parentElement || rendered(node.parentElement));
    styles.set(node, value);
    return value;
  };
  const visible = (node) =>
    Boolean(
      node && !node.closest('[aria-hidden="true"],[hidden]') && rendered(node),
    );
  const norm = (value) =>
    (value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const labels = (node) =>
    norm(
      ["aria-label", "title", "data-tooltip-text"]
        .map((key) => node.getAttribute(key) || "")
        .join(" "),
    );
  const negative = (value) =>
    /\b(?:0|no)\s+unread\b|unread\s*[:(]?\s*0\b|\b(?:sem|nenhuma?)\s+(?:mensage(?:m|ns)\s+)?nao lid[ao]s?|\b0\s+(?:mensage(?:m|ns)\s+)?nao lid[ao]s?/.test(
      value,
    );
  const unreadLabel = (value) =>
    !negative(value) && /\bunread\b|\bnao lid[ao]s?\b/.test(value);
  const unread = (row) => {
    if (row.getAttribute("data-unread") === "false" || negative(labels(row)))
      return false;
    const nodes = [
      row,
      ...row.querySelectorAll(
        '[aria-label],[title],[data-tooltip-text],[data-unread],[data-testid],[class*="unread"],[class*="Unread"],[class*="numberBadge"]',
      ),
    ];
    return nodes.some((node) => {
      if (!rendered(node)) return false;
      if (
        unreadLabel(labels(node)) ||
        node.getAttribute("data-unread") === "true"
      )
        return true;
      const marker = node.getAttribute("class") || "";
      if (
        /(?:^|\s)(?:unread(?:_|$)|modeUnread|unreadPill|unreadBadge)/i.test(
          marker,
        )
      )
        return true;
      if (node.getAttribute("data-testid") === "dm-unread-badge") return true;
      if (/numberBadge/i.test(marker))
        return /^[1-9]\d*\+?$/.test((node.textContent || "").trim());
      return false;
    });
  };
  const candidates = [
    ...document.querySelectorAll(
      'nav a[href*="/channels/@me/"],[data-list-id="private-channels"] a[href],[data-testid="dm-list"] a[href],[data-list-item-id^="private-channels-"],[data-list-item-id^="guildsnav___"]',
    ),
  ];
  const seen = new Set();
  let found = false;
  for (const candidate of candidates) {
    const row =
      candidate.closest(
        '[data-list-item-id^="private-channels-"],[role="listitem"],li',
      ) || candidate;
    if (
      !visible(row) ||
      row.closest('[role="log"],[data-list-id="chat-messages"]')
    )
      continue;
    const link = candidate.matches("a")
      ? candidate
      : row.querySelector('a[href*="/channels/@me/"]');
    let id = null;
    if (link) {
      try {
        const url = new URL(link.getAttribute("href"), location.href);
        const match = url.pathname.match(/^\/channels\/@me\/(\d+)\/?$/);
        if (url.origin === location.origin && match) id = match[1];
      } catch {}
    } else {
      id = row
        .getAttribute("data-list-item-id")
        ?.match(/^private-channels-(?:uid_)?(\d+)$/)?.[1];
      const shortcut = candidate
        .getAttribute("data-list-item-id")
        ?.match(/^guildsnav___(\d+)$/)?.[1];
      if (
        shortcut &&
        (row.querySelector(
          'img[src*="/avatars/"],img[src*="/channel-icons/"]',
        ) ||
          /direct message|mensage(?:m|ns) (?:direta|privada)/.test(labels(row)))
      )
        id = `shortcut-${shortcut}`;
    }
    if (!id) continue;
    seen.add(id);
    if (unread(row)) found = true;
  }
  const home = [
    ...document.querySelectorAll(
      'nav a[href="/channels/@me"],[data-list-item-id="guildsnav___home"],nav[aria-label]',
    ),
  ].filter(visible);
  for (const node of home) {
    const label = labels(node);
    if (
      /direct messages|private messages|mensagens (?:diretas|privadas)/.test(
        label,
      ) &&
      unreadLabel(label)
    )
      found = true;
  }
  const dmNavigation = home.some(
    (node) =>
      node.matches(
        'a[href="/channels/@me"],[data-list-item-id="guildsnav___home"]',
      ) ||
      /direct messages|private messages|mensagens (?:diretas|privadas)/.test(
        labels(node),
      ),
  );
  const login = [...document.querySelectorAll('input[type="password"]')].some(
    visible,
  );
  const value = found
    ? { unreadDirectMessages: true }
    : seen.size > 0 || dmNavigation || login
      ? { unreadDirectMessages: false }
      : null;
  window.__daylightDmIndicator = { time: now, value };
  return value;
})();
