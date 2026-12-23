const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "dist/index.html"), "utf8");
const asset = html.match(/src="([^" ]+\.js)"/)[1];
const bundle = fs.readFileSync(path.join(root, "dist", asset), "utf8");
function app({
  savedTasks,
  savedSettings,
  savedDashboard,
  desktop,
  tauri,
  clock,
  calendarSize,
  onKeepAwake,
  updateService,
} = {}) {
  const dom = new JSDOM(html, {
    url: "http://127.0.0.1:1420",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window,
    errors = [];
  let clockTime = clock;
  if (clock !== undefined) {
    const RealDate = w.Date;
    w.Date = class extends RealDate {
      constructor(...args) {
        super(...(args.length ? args : [clockTime]));
      }
      static now() {
        return clockTime;
      }
    };
  }
  const agendaScrolls = [];
  w.HTMLElement.prototype.scrollTo = function (options) {
    this.scrollTop = options.top;
    agendaScrolls.push({ target: this.dataset.followTarget, top: options.top });
  };
  const originalBounds = w.Element.prototype.getBoundingClientRect;
  w.Element.prototype.getBoundingClientRect = function () {
    if (calendarSize && this.matches("section.calendar-card"))
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        bottom: calendarSize.height,
        right: calendarSize.width,
        ...calendarSize,
      };
    if (this.matches(".calendar-event")) {
      const list = this.closest(".calendar-agenda");
      const top =
        [...list.querySelectorAll(".calendar-event")].indexOf(this) * 70 -
        list.scrollTop;
      return {
        top,
        bottom: top + 70,
        left: 0,
        right: 300,
        width: 300,
        height: 70,
        x: 0,
        y: top,
      };
    }
    return originalBounds.call(this);
  };
  w.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  w.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
    }
    observe() {
      this.callback();
    }
    disconnect() {}
  };
  w.addEventListener("error", (error) => errors.push(error.message));
  if (savedTasks !== undefined)
    w.localStorage.setItem("daylight.tasks.v1", savedTasks);
  if (savedSettings !== undefined)
    w.localStorage.setItem("daylight.settings.v1", savedSettings);
  if (savedDashboard !== undefined)
    w.localStorage.setItem("daylight.dashboard.v1", savedDashboard);
  let awake = false;
  const dashboardInvoke = (delegate) => async (command, args) => {
    if (command === "check_update")
      return (await updateService?.check()) ?? null;
    if (command === "install_update")
      return updateService.install(args.version);
    if (command === "update_progress")
      return (
        updateService?.progress?.() ?? {
          phase: "downloading",
          downloaded: 25,
          total: 100,
        }
      );
    if (command === "get_keep_awake") return awake;
    if (command === "set_keep_awake") {
      await onKeepAwake?.(args.enabled);
      awake = args.enabled;
      return awake;
    }
    if (command === "load_dashboard")
      return JSON.parse(
        w.localStorage.getItem("daylight.dashboard.v1") || "null",
      );
    if (command === "save_dashboard") {
      w.localStorage.setItem(
        "daylight.dashboard.v1",
        JSON.stringify(args.config),
      );
      return;
    }
    if (command === "resolve_tag_images") return {};
    return delegate(command, args);
  };
  if (desktop)
    w.daylight = { ...desktop, invoke: dashboardInvoke(desktop.invoke) };
  if (tauri)
    w.__TAURI__ = {
      ...tauri,
      core: {
        ...tauri.core,
        invoke: async (command, args) => {
          if (command !== "dashboard_command")
            throw Error("Unexpected command");
          return dashboardInvoke((inner, params) =>
            tauri.core.invoke(command, { command: inner, args: params }),
          )(args.command, args.args);
        },
      },
    };
  w.eval(
    bundle.replaceAll(
      "import.meta.url",
      JSON.stringify(new URL(asset, "http://127.0.0.1:1420/").href),
    ),
  );
  const wait = async (check) => {
    for (let i = 0; i < 200; i++) {
      const value = check();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Timed out: ${check}\n${w.document.body.textContent}`);
  };
  const button = (name, parent = w.document) =>
    (name === "Expand calendar" || name === "Expand tasks"
      ? parent.querySelector(
          name === "Expand calendar"
            ? ".calendar-card [data-widget-title]"
            : ".tasks-card [data-widget-title]",
        )
      : undefined) ||
    [...parent.querySelectorAll("button")].find(
      (b) =>
        b.textContent.trim() === name || b.getAttribute("aria-label") === name,
    );
  const input = (element, value) => {
    Object.getOwnPropertyDescriptor(
      w.HTMLInputElement.prototype,
      "value",
    ).set.call(element, value);
    element.dispatchEvent(new w.Event("input", { bubbles: true }));
  };
  const submit = async (dialog, title) => {
    input(dialog.querySelector("input"), title);
    await new Promise((resolve) => setTimeout(resolve, 20));
    dialog
      .querySelector("form")
      .dispatchEvent(
        new w.Event("submit", { bubbles: true, cancelable: true }),
      );
  };
  return {
    w,
    wait,
    button,
    input,
    submit,
    errors,
    agendaScrolls,
    advanceTime: (ms) => {
      clockTime += ms;
      w.dispatchEvent(new w.Event("focus"));
    },
    close: () => w.close(),
  };
}
async function taskFlow() {
  const ui = app(),
    { w, wait, button, submit } = ui;
  try {
    await wait(() => button("New task") && !button("New task").disabled);
    button("New task").click();
    await wait(() =>
      w.document.activeElement?.matches("input[data-autofocus]"),
    );
    await submit(
      await wait(() => w.document.querySelector("dialog")),
      "Minha tarefa",
    );
    await wait(() => button("Complete: Minha tarefa"));
    button("Complete: Minha tarefa").click();
    await wait(() => button("Reopen: Minha tarefa"));
    const saved = w.localStorage.getItem("daylight.tasks.v1");
    assert.equal(JSON.parse(saved)[0].completed, true);
    const reopened = app({ savedTasks: saved });
    try {
      await reopened.wait(() => reopened.button("Reopen: Minha tarefa"));
    } finally {
      reopened.close();
    }
    button("Expand tasks").click();
    await wait(() => button("Edit Minha tarefa"));
    button("Edit Minha tarefa").click();
    await wait(() =>
      w.document.activeElement?.matches("input[data-autofocus]"),
    );
    await submit(
      await wait(() => w.document.querySelector("dialog")),
      "Tarefa revisada",
    );
    await wait(() => button("Delete Tarefa revisada"));
    button("Delete Tarefa revisada").click();
    await wait(
      () =>
        JSON.parse(w.localStorage.getItem("daylight.tasks.v1")).length === 0,
    );
    button("Widgets").click();
    await wait(() => button("Open Spotify"));
    button("Open Spotify").click();
    await wait(() =>
      w.document.body.textContent.includes(
        "The embedded browser is available in the desktop app.",
      ),
    );
    button("Widgets").click();
    await wait(() => button("Open Discord"));
    button("Open Discord").click();
    await wait(() =>
      w.document.querySelector('[aria-label="Browser discord"]'),
    );
    button("Widgets").click();
    await wait(() => button("Settings"));
    button("Settings").click();
    await wait(() => w.document.querySelector("dialog"));
    assert.equal(
      w.document
        .querySelector('[aria-label="Album artwork background"]')
        .getAttribute("aria-checked"),
      "true",
    );
    w.document.querySelector('[aria-label="Album artwork background"]').click();
    await wait(
      () =>
        JSON.parse(w.localStorage.getItem("daylight.settings.v1"))
          ?.ambientArtwork === false,
    );
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: task CRUD, save/restore, expanded tasks, official-browser placeholders, glass background settings.",
  );
}
async function corruptedData() {
  const ui = app({ savedTasks: "{invalid" });
  try {
    await ui.wait(() => ui.w.document.querySelector('[role="alert"]'));
    assert.ok(ui.button("New task").disabled);
    assert.equal(ui.w.localStorage.getItem("daylight.tasks.v1"), "{invalid");
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log("PASS: unreadable task data is preserved.");
}
async function embeddedFlow() {
  const calls = [],
    clone = (value) => JSON.parse(JSON.stringify(value));
  let listener;
  let fullscreen = false;
  const awakeRequests = [];
  let rejectAwake = false;
  const state = {
    active: null,
    spotify: {
      created: false,
      loading: false,
      loaded: false,
      title: "",
      audible: false,
      error: null,
      media: null,
    },
    discord: {
      created: false,
      loading: false,
      loaded: false,
      title: "",
      audible: false,
      error: null,
      media: null,
    },
  };
  const native = {
    onServices(callback) {
      listener = callback;
      return () => {
        listener = null;
      };
    },
    async invoke(command, args) {
      calls.push({ command, args });
      switch (command) {
        case "load_tasks":
          return [];
        case "load_settings":
          return { fullscreen: false, ambientArtwork: true };
        case "get_spotify_progress":
          return null;
        case "service_state":
          return clone(state);
        case "toggle_fullscreen":
          fullscreen = !fullscreen;
          return fullscreen;
        case "discord_control":
          if (args.action === "toggle_microphone")
            state.discord.audio.microphoneMuted =
              !state.discord.audio.microphoneMuted;
          if (args.action === "toggle_audio")
            state.discord.audio.deafened = !state.discord.audio.deafened;
          listener?.(clone(state));
          return;
        case "open_service":
          state.active = args.service;
          state[args.service].created = true;
          state[args.service].loaded = true;
          listener?.(clone(state));
          return clone(state);
        case "close_service":
          state.active = null;
          listener?.(clone(state));
          return;
        case "resize_service":
        case "set_service_visibility":
        case "reload_service":
        case "open_external":
        case "save_settings":
        case "spotify_control":
        case "window_action":
        case "focus_editor":
        case "set_game_mode":
          return;
        case "clear_service_session":
          state.active = null;
          state[args.service].loaded = false;
          listener?.(clone(state));
          return;
        default:
          throw new Error("Unexpected command: " + command);
      }
    },
  };
  const ui = app({
      onKeepAwake: async (enabled) => {
        awakeRequests.push(enabled);
        if (rejectAwake)
          throw new Error("Windows did not accept the keep awake request.");
      },
      tauri: {
        core: {
          invoke: async (command, args) => {
            assert.equal(command, "dashboard_command");
            return native.invoke(args.command, args.args);
          },
        },
        event: {
          listen: async (name, handler) => {
            assert.equal(name, "services-state");
            return native.onServices((payload) => handler({ payload }));
          },
        },
      },
    }),
    { w, wait, button } = ui;
  try {
    await wait(() => button("Open Spotify"));
    assert.equal(w.document.querySelectorAll("header").length, 1);
    assert.equal(w.document.querySelector(".view-toolbar"), null);
    assert.ok(w.document.querySelector(".daylight-icon"));
    assert.ok(w.document.querySelector(".header-date"));
    assert.ok(w.document.querySelector(".header-clock"));
    assert.equal(button("Close aplicativo"), undefined);
    assert.equal(button("Minimizar janela"), undefined);
    await wait(() => button("Full screen") && !button("Full screen").disabled);
    button("Full screen").click();
    await wait(
      () => button("Exit full screen") && !button("Exit full screen").disabled,
    );
    button("Exit full screen").click();
    await wait(() => button("Full screen") && !button("Full screen").disabled);
    assert.ok(button("Bluetooth"));
    assert.equal(
      w.document.querySelector('progress[aria-label="Progresso da música"]'),
      null,
    );
    assert.ok(button("Discord microphone unavailable").disabled);
    assert.ok(button("Discord audio unavailable").disabled);
    await wait(() => button("Game mode") && !button("Game mode").disabled);
    assert.equal(button("Game mode").textContent.trim(), "");
    await wait(() => button("Keep awake") && !button("Keep awake").disabled);
    assert.equal(button("Keep awake").getAttribute("aria-pressed"), "false");
    button("Keep awake").click();
    await wait(
      () => button("Keep awake").getAttribute("aria-pressed") === "true",
    );
    await wait(() => w.document.querySelector('.toast[role="status"]'));
    assert.match(
      w.document.querySelector('.toast[role="status"]').textContent,
      /Keep awake on.*prevents automatic sleep/,
    );
    assert.equal(button("Game mode").getAttribute("aria-pressed"), "false");
    button("Keep awake").click();
    await wait(
      () => button("Keep awake").getAttribute("aria-pressed") === "false",
    );
    assert.equal(w.document.querySelector('[role="tooltip"]'), null);
    assert.match(
      w.document.querySelector(".toast").textContent,
      /Keep awake off/,
    );
    button("Dismiss message").click();
    await wait(() => !w.document.querySelector(".toast"));
    assert.equal(button("Keep awake").hasAttribute("title"), false);
    rejectAwake = true;
    button("Keep awake").click();
    await wait(() =>
      w.document.body.textContent.includes("Windows did not accept"),
    );
    assert.equal(button("Keep awake").getAttribute("aria-pressed"), "false");
    rejectAwake = false;
    await wait(() => !button("Keep awake").disabled);
    button("Keep awake").click();
    await wait(
      () => button("Keep awake").getAttribute("aria-pressed") === "true",
    );
    assert.deepEqual(awakeRequests, [true, false, true, true]);

    button("Game mode").click();
    await wait(
      () => button("Game mode").getAttribute("aria-pressed") === "true",
    );
    assert.match(
      w.document.querySelector(".toast").textContent,
      /Game mode on.*without activating the window/,
    );
    assert.equal(w.document.querySelectorAll(".toast").length, 1);
    assert.equal(button("Game mode").hasAttribute("title"), false);
    button("New task").click();
    await wait(() =>
      w.document.body.textContent.includes("Turn off game mode"),
    );
    assert.equal(w.document.querySelector("dialog"), null);
    const beforeOpen = calls.filter(
      (call) => call.command === "open_service",
    ).length;
    button("Open Spotify").click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await wait(() => !button("Game mode").disabled);
    assert.equal(
      calls.filter((call) => call.command === "open_service").length,
      beforeOpen,
    );
    button("Game mode").click();
    await wait(
      () => button("Game mode").getAttribute("aria-pressed") === "false",
    );
    assert.match(
      w.document.querySelector(".toast").textContent,
      /Game mode off/,
    );
    assert.ok(button("Previous track"));
    assert.ok(button("Next track"));
    assert.ok(button("Play Spotify").disabled);
    assert.doesNotMatch(
      w.document.body.textContent,
      /Seu espaço|No seu dia|no seu ritmo|Menos ruído/i,
    );
    button("Open Spotify").click();
    await wait(() =>
      calls.some(
        (call) =>
          call.command === "open_service" && call.args.service === "spotify",
      ),
    );
    await wait(() => calls.some((call) => call.command === "resize_service"));
    button("Settings").click();
    await wait(() => w.document.querySelector("dialog"));
    await wait(() =>
      calls.some(
        (call) =>
          call.command === "set_service_visibility" && !call.args.visible,
      ),
    );
    button("Close").click();
    await wait(() => !w.document.querySelector("dialog"));
    button("Widgets").click();
    await wait(() => button("Open Discord"));
    await wait(
      () => button("Keep awake")?.getAttribute("aria-pressed") === "true",
    );
    button("Keep awake").click();
    await wait(
      () => button("Keep awake").getAttribute("aria-pressed") === "false",
    );
    assert.equal(
      state.spotify.created,
      true,
      "Returning to widgets does not clear the browser session",
    );
    state.spotify.media = {
      title: "Faixa de teste",
      artist: "Artista",
      album: "Álbum",
      artwork: "https://i.scdn.co/image/test",
      playing: true,
      source: "system",
      canPlayPause: true,
      canNext: true,
      canPrevious: true,
    };
    state.discord.voice = {
      channel: "Sala principal",
      members: [
        {
          id: "alice",
          name: "Alice",
          avatar: null,
          speaking: false,
          muted: false,
        },
        {
          id: "bob",
          name: "Bob",
          avatar: null,
          speaking: true,
          muted: true,
          deafened: true,
        },
      ],
    };
    state.discord.audio = {
      microphoneMuted: false,
      deafened: false,
      canToggleMicrophone: true,
      canToggleAudio: true,
    };
    listener(clone(state));
    await wait(() =>
      w.document.querySelector('[data-testid="album-background"]'),
    );
    assert.match(w.document.body.textContent, /Faixa de teste/);
    assert.match(w.document.body.textContent, /Sala principal/);
    assert.ok(w.document.querySelector('[aria-label="Bob: deafened"]'));
    assert.ok(w.document.querySelector('[aria-label="Bob: microphone muted"]'));
    assert.equal(
      w.document.querySelector('progress[aria-label="Progresso da música"]'),
      null,
    );
    assert.equal(w.document.querySelectorAll(".voice-member").length, 2);
    assert.ok(w.document.querySelector('[aria-label="Bob is speaking"]'));
    assert.equal(
      w.document.querySelectorAll(".voice-member.speaking").length,
      1,
    );
    const openedBeforeAudio = calls.filter(
      (call) => call.command === "open_service",
    ).length;
    button("Mute Discord microphone").click();
    await wait(
      () =>
        button("Unmute Discord microphone") &&
        !button("Unmute Discord microphone").disabled,
    );
    assert.equal(
      button("Unmute Discord microphone").getAttribute("aria-pressed"),
      "true",
    );
    button("Unmute Discord microphone").click();
    await wait(
      () =>
        button("Mute Discord microphone") &&
        !button("Mute Discord microphone").disabled,
    );
    button("Deafen Discord").click();
    await wait(
      () => button("Undeafen Discord") && !button("Undeafen Discord").disabled,
    );
    assert.equal(
      button("Undeafen Discord").getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(
      button("Unmute Discord microphone").getAttribute("aria-pressed"),
      "true",
      "Deafened audio also marks the microphone unavailable",
    );
    button("Undeafen Discord").click();
    await wait(
      () => button("Deafen Discord") && !button("Deafen Discord").disabled,
    );
    assert.equal(
      calls.filter((call) => call.command === "open_service").length,
      openedBeforeAudio,
      "Audio controls do not navigate",
    );
    // A change originating in the official Discord page must update the widget too.
    state.discord.audio.microphoneMuted = true;
    listener(clone(state));
    await wait(
      () =>
        button("Unmute Discord microphone")?.getAttribute("aria-pressed") ===
        "true",
    );
    assert.equal(
      button("Deafen Discord").getAttribute("aria-pressed"),
      "false",
      "Microphone-only mute does not deafen audio",
    );
    state.discord.audio.microphoneMuted = false;
    listener(clone(state));
    await wait(
      () =>
        button("Mute Discord microphone")?.getAttribute("aria-pressed") ===
        "false",
    );
    state.discord.notifications = { unreadDirectMessages: true };
    listener(clone(state));
    await wait(() =>
      w.document.querySelector('[aria-label="Unread direct messages"]'),
    );
    assert.equal(
      w.document.querySelectorAll('[aria-label="Unread direct messages"]')
        .length,
      1,
    );
    assert.ok(w.document.body.textContent.includes("Faixa de teste"));
    state.discord.notifications = { unreadDirectMessages: false };
    listener(clone(state));
    await wait(
      () => !w.document.querySelector('[aria-label="Unread direct messages"]'),
    );
    const updatedVoice = clone(state.discord);
    updatedVoice.voice.members[0].avatar =
      "https://media.discordapp.net/avatars/alice/photo.webp?size=64";
    updatedVoice.voice.members[0].speaking = true;
    updatedVoice.voice.members[1].speaking = false;
    state.discord = updatedVoice;
    listener(clone(state));
    await wait(() =>
      w.document.querySelector('[aria-label="Alice is speaking"]'),
    );
    assert.match(
      w.document.body.textContent,
      /Faixa de teste/,
      "Full Discord snapshots retain Spotify metadata",
    );
    const avatar = w.document.querySelector('img[alt="Avatar for Alice"]');
    assert.ok(avatar);
    avatar.dispatchEvent(new w.Event("error"));
    await wait(() => !w.document.querySelector('img[alt="Avatar for Alice"]'));
    assert.equal(w.document.querySelector(".voice-avatar").textContent, "AL");
    listener(clone(state));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(
      Boolean(w.document.querySelector('img[alt="Avatar for Alice"]')),
      false,
      "Unchanged snapshots preserve the failed-image fallback",
    );
    const replacementUrl =
      "https://media.discordapp.net/avatars/alice/new-photo.webp?size=64";
    state.discord.voice.members[0].avatar = replacementUrl;
    listener(clone(state));
    await wait(
      () =>
        w.document
          .querySelector('img[alt="Avatar for Alice"]')
          ?.getAttribute("src") === replacementUrl,
    );
    const replacement = w.document.querySelector('img[alt="Avatar for Alice"]');
    avatar.dispatchEvent(new w.Event("error"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(
      w.document.querySelector('img[alt="Avatar for Alice"]') === replacement,
      true,
      "An old URL's late error cannot break the replacement avatar",
    );
    replacement.dispatchEvent(new w.Event("error"));
    await wait(() => !w.document.querySelector('img[alt="Avatar for Alice"]'));
    assert.equal(w.document.querySelector(".voice-avatar").textContent, "AL");
    for (const [label, action] of [
      ["Pause Spotify", "toggle"],
      ["Next track", "next"],
      ["Previous track", "previous"],
    ]) {
      await wait(() => !button(label).disabled);
      button(label).click();
      await wait(() =>
        calls.some(
          (call) =>
            call.command === "spotify_control" && call.args.action === action,
        ),
      );
    }
    await wait(() => !button("Pause Spotify").disabled);
    button("Open Spotify").click();
    await wait(() => button("Back to widgets"));
    assert.equal(w.document.querySelectorAll("header").length, 1);
    assert.equal(w.document.querySelector("header .player-controls"), null);
    assert.equal(button("Pause Spotify"), undefined);
    assert.ok(w.document.querySelector("header .header-date"));
    button("Widgets").click();
    await wait(() => button("Open Discord"));
    const backdrop = w.document.querySelector(
      '[data-testid="album-background"]',
    );
    backdrop.dispatchEvent(new w.Event("error"));
    await wait(
      () => !w.document.querySelector('[data-testid="album-background"]'),
    );
    button("Open Discord").click();
    await wait(() =>
      calls.some(
        (call) =>
          call.command === "open_service" && call.args.service === "discord",
      ),
    );
    await wait(() => button("Open in browser"));
    button("Open in browser").click();
    await wait(() =>
      calls.some(
        (call) =>
          call.command === "open_external" && call.args.service === "discord",
      ),
    );
    await wait(() => button("Reload site") && !button("Reload site").disabled);
    button("Reload site").click();
    await wait(() =>
      calls.some(
        (call) =>
          call.command === "reload_service" && call.args.service === "discord",
      ),
    );
    assert.equal(
      calls.some(
        (call) =>
          call.command === "discord_connect" ||
          call.command === "spotify_connect",
      ),
      false,
      "No developer credentials or RPC connection are requested",
    );
    button("Widgets").click();
    await wait(() => button("Open Spotify"));
    state.spotify.media.artist = "Artista atualizado por evento SMTC";
    listener(clone(state));
    await wait(() =>
      w.document.body.textContent.includes(
        "Artista atualizado por evento SMTC",
      ),
    );
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: fullscreen, optional progress, full services-state snapshots, Windows media controls, Discord mute/deafen and saved sessions (mocked Tauri boundary).",
  );
}
async function windowsMediaWithoutWebPlayer() {
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const empty = {
    created: false,
    loading: false,
    loaded: false,
    title: "",
    audible: false,
    error: null,
    media: null,
    voice: null,
    audio: null,
  };
  const services = {
    active: null,
    spotify: {
      ...empty,
      media: {
        title: "Música do Spotify Windows",
        artist: "Artista SMTC",
        album: "Álbum",
        artwork: "data:image/png;base64,AA==",
        playing: true,
        source: "system",
        canPlayPause: true,
        canNext: true,
        canPrevious: true,
      },
    },
    discord: { ...empty },
  };
  const calls = [],
    events = [];
  let emit;
  const ui = app({
    tauri: {
      core: {
        invoke: async (command, args) => {
          assert.equal(command, "dashboard_command");
          calls.push(args);
          if (args.command === "load_tasks") return [];
          if (args.command === "load_settings")
            return { fullscreen: false, ambientArtwork: true };
          if (args.command === "service_state") return clone(services);
          if (args.command === "spotify_control") {
            if (args.args.action === "toggle")
              services.spotify.media.playing = !services.spotify.media.playing;
            if (args.args.action === "next")
              services.spotify.media.title = "Próxima faixa do Windows";
            emit({ payload: clone(services) });
            return;
          }
          throw new Error("Unexpected native command: " + args.command);
        },
      },
      event: {
        listen: async (name, handler) => {
          events.push(name);
          emit = handler;
          return () => {};
        },
      },
    },
  });
  try {
    await ui.wait(() =>
      ui.w.document.body.textContent.includes("Música do Spotify Windows"),
    );
    assert.deepEqual(events, ["services-state"]);
    assert.ok(ui.w.document.querySelector('[data-testid="album-background"]'));
    assert.ok(ui.button("Bluetooth"));
    assert.ok(ui.w.document.querySelector(".media-progress"));
    assert.equal(
      ui.w.document.querySelector(".media-progress progress").value,
      0,
    );
    await ui.wait(() => !ui.button("Pause Spotify").disabled);
    ui.button("Pause Spotify").click();
    await ui.wait(
      () => ui.button("Play Spotify") && !ui.button("Play Spotify").disabled,
    );
    ui.button("Play Spotify").click();
    await ui.wait(
      () => ui.button("Pause Spotify") && !ui.button("Pause Spotify").disabled,
    );
    ui.button("Next track").click();
    await ui.wait(() =>
      ui.w.document.body.textContent.includes("Próxima faixa do Windows"),
    );
    assert.equal(
      calls.some((call) => call.command === "open_service"),
      false,
      "SMTC works independently from the web player",
    );
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: 0.3 Windows media schema displays track/cover and controls playback without opening a web player.",
  );
}
async function isolatedProgressFlow() {
  const calls = [];
  let listener;
  let stalled = false;
  const media = {
    title: "Independent timeline",
    artist: "Artist",
    album: "Album",
    artwork: "data:image/png;base64,AA==",
    playing: true,
    source: "system",
    canPlayPause: true,
    canNext: true,
    canPrevious: true,
  };
  const empty = {
    created: false,
    loading: false,
    loaded: false,
    title: "",
    audible: false,
    error: null,
    media: null,
    voice: null,
    audio: null,
  };
  const state = {
    active: null,
    spotify: { ...empty, media },
    discord: { ...empty },
  };
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const ui = app({
    desktop: {
      onServices(callback) {
        listener = callback;
        return () => {};
      },
      async invoke(command, args) {
        calls.push({ command, args });
        if (command === "load_tasks") return [];
        if (command === "load_settings")
          return { fullscreen: false, ambientArtwork: true };
        if (command === "service_state") return clone(state);
        if (command === "get_spotify_progress") {
          if (stalled) return new Promise(() => {});
          return {
            title: media.title,
            artist: media.artist,
            source: media.source,
            playing: media.playing,
            positionMs: 20000,
            durationMs: 180000,
            capturedAtMs: Date.now(),
            rate: 1,
          };
        }
        if (command === "spotify_control") {
          if (args.action === "toggle") media.playing = !media.playing;
          if (args.action === "next") media.title = "Next independent track";
          listener(clone(state));
          return;
        }
        if (command === "save_settings") return;
        throw Error("Unexpected command: " + command);
      },
    },
  });
  try {
    const { w, wait, button } = ui;
    await wait(
      () =>
        w.document.querySelector('progress[aria-label="Track progress"]')
          ?.value > 0,
    );
    assert.ok(w.document.querySelector('[data-testid="album-background"]'));
    const heading = w.document.querySelector(".discord-heading");
    assert.ok(
      heading.lastElementChild.classList.contains("discord-audio-controls"),
    );
    stalled = true;
    button("Pause Spotify").click();
    await wait(
      () => button("Play Spotify") && !button("Play Spotify").disabled,
    );
    await wait(() =>
      w.document.querySelector('.media-progress[data-unavailable="true"]'),
    );
    button("Next track").click();
    await wait(() =>
      w.document.body.textContent.includes("Next independent track"),
    );
    assert.ok(w.document.querySelector('[data-testid="album-background"]'));
    assert.equal(
      w.document.querySelector(".media-progress progress").value,
      0,
      "A stalled old timeline cannot stay attached to the next track",
    );
    button("Settings").click();
    await wait(() => w.document.querySelector("dialog"));
    assert.equal(w.document.querySelector('[id$="-gain"]'), null);
    assert.doesNotMatch(
      w.document.querySelector("dialog").textContent,
      /audio gain/i,
    );
    const progressSwitch = w.document.querySelector(
      'button[role="switch"][aria-label="Track progress"]',
    );
    progressSwitch.click();
    await wait(() =>
      calls.some(
        (call) =>
          call.command === "save_settings" &&
          call.args.settings.progressEnabled === false,
      ),
    );
    assert.ok(
      calls
        .filter((call) => call.command === "save_settings")
        .every(
          (call) =>
            !("spotifyGain" in call.args.settings) &&
            !("discordGain" in call.args.settings),
        ),
    );
    button("Close").click();
    await wait(() => !w.document.querySelector("dialog"));
    assert.equal(w.document.querySelector(".media-progress"), null);
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: independent timeline, stalled reader preserves metadata/controls, Discord button order, no audio gain and progress toggle.",
  );
}
async function removedGainSettings() {
  const ui = app({
    savedSettings: JSON.stringify({
      fullscreen: false,
      ambientArtwork: false,
      progressEnabled: false,
      spotifyGain: 180,
      discordGain: 150,
    }),
  });
  try {
    const { w, wait, button } = ui;
    await wait(() => button("New task") && !button("New task").disabled);
    button("Settings").click();
    await wait(() => w.document.querySelector("dialog"));
    const progress = w.document.querySelector(
      'button[role="switch"][aria-label="Track progress"]',
    );
    assert.equal(progress.getAttribute("aria-checked"), "false");
    assert.equal(
      w.document
        .querySelector('[aria-label="Album artwork background"]')
        .getAttribute("aria-checked"),
      "false",
    );
    assert.equal(w.document.querySelector(".audio-gain-settings"), null);
    progress.click();
    await wait(
      () =>
        JSON.parse(w.localStorage.getItem("daylight.settings.v1"))
          .progressEnabled === true,
    );
    assert.deepEqual(
      JSON.parse(w.localStorage.getItem("daylight.settings.v1")),
      {
        fullscreen: false,
        ambientArtwork: false,
        progressEnabled: true,
        backgroundBlur: 24,
      },
    );
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: legacy gain settings are ignored and removed on save without resetting progress/artwork preferences.",
  );
}
async function bluetoothPanelFlow() {
  const calls = [];
  let state = {
    available: true,
    enabled: true,
    scanning: true,
    devices: [
      {
        id: "headphones",
        name: "Headphones",
        paired: false,
        connected: false,
        canPair: true,
        canConnect: false,
      },
      {
        id: "keyboard",
        name: "Keyboard",
        paired: true,
        connected: true,
        canPair: false,
        canConnect: false,
      },
      {
        id: "speaker",
        name: "Speaker",
        paired: true,
        connected: false,
        canPair: false,
        canConnect: true,
      },
    ],
  };
  let failScan = false,
    failConnection = false,
    finishConnection,
    finishPair,
    deferSnapshot = false,
    releaseSnapshot;
  const desktop = {
    onServices() {
      return () => {};
    },
    async invoke(command, args) {
      if (command.startsWith("bluetooth_")) {
        calls.push({ command, args });
        if (command === "bluetooth_stop") return null;
        if (command === "bluetooth_snapshot" && deferSnapshot) {
          const previous = JSON.parse(JSON.stringify(state));
          await new Promise((resolve) => {
            releaseSnapshot = resolve;
          });
          return previous;
        }
        assert.notEqual(command, "bluetooth_windows_settings");
        assert.notEqual(
          command,
          "bluetooth_unpair",
          "Disconnect must never remove pairing",
        );
        if (command === "bluetooth_start" && failScan)
          throw Error("Windows denied Bluetooth access.");
        if (command === "bluetooth_set_enabled")
          state = { ...state, enabled: args.enabled };
        if (command === "bluetooth_set_connection") {
          await new Promise((resolve) => {
            finishConnection = resolve;
          });
          if (failConnection)
            throw Error("Windows did not confirm disconnection.");
          state = {
            ...state,
            devices: state.devices.map((d) =>
              d.id === args.id ? { ...d, connected: args.enabled } : d,
            ),
          };
        }
        if (command === "bluetooth_pair") {
          await new Promise((resolve) => {
            finishPair = resolve;
          });
          state = {
            ...state,
            devices: state.devices.map((d) =>
              d.id === args.id ? { ...d, paired: true, canConnect: true } : d,
            ),
          };
        }
        return JSON.parse(JSON.stringify(state));
      }
      if (command === "load_tasks") return [];
      if (command === "load_settings")
        return {
          fullscreen: false,
          ambientArtwork: true,
          progressEnabled: true,
        };
      if (command === "service_state")
        return {
          active: null,
          spotify: { media: null },
          discord: { voice: null, audio: null, notifications: null },
        };
      if (command === "get_spotify_progress") return null;
      if (["save_tasks", "save_settings", "set_game_mode"].includes(command))
        return null;
      throw Error("Unexpected Bluetooth fixture command: " + command);
    },
  };
  const ui = app({ desktop });
  try {
    const { w, wait, button } = ui;
    await wait(() => button("New task") && !button("New task").disabled);
    assert.equal(calls.length, 0);
    button("Bluetooth").click();
    await wait(() => button("Pair Headphones"));
    assert.equal(
      calls.filter((c) => c.command === "bluetooth_start").length,
      1,
    );
    assert.equal(button("Configure Speaker"), undefined);
    assert.equal(
      w.document.querySelector('[aria-label="Device settings"]'),
      null,
    );
    assert.ok(button("Connection for Keyboard").disabled);
    assert.equal(
      button("Connection for Keyboard").getAttribute("aria-checked"),
      "true",
    );
    const speaker = () => button("Connection for Speaker");
    assert.equal(speaker().getAttribute("aria-checked"), "false");
    speaker().click();
    await wait(() => finishConnection);
    await wait(() => speaker().getAttribute("aria-busy") === "true");
    assert.ok(speaker().disabled);
    assert.equal(
      speaker().getAttribute("aria-checked"),
      "false",
      "Wait for actual Windows confirmation",
    );
    speaker().click();
    assert.equal(
      calls.filter((c) => c.command === "bluetooth_set_connection").length,
      1,
    );
    finishConnection();
    await wait(
      () =>
        speaker().getAttribute("aria-checked") === "true" &&
        !speaker().disabled,
    );
    finishConnection = null;
    failConnection = true;
    speaker().click();
    await wait(() => finishConnection);
    assert.equal(speaker().getAttribute("aria-checked"), "true");
    finishConnection();
    await wait(() =>
      w.document
        .querySelector('.bluetooth-dialog [role="alert"]')
        ?.textContent.includes("did not confirm"),
    );
    assert.equal(
      speaker().getAttribute("aria-checked"),
      "true",
      "Failure preserves observed connection state",
    );
    assert.ok(state.devices.find((d) => d.id === "speaker").paired);
    failConnection = false;
    deferSnapshot = true;
    await wait(() => releaseSnapshot);
    finishConnection = null;
    await wait(() => !speaker().disabled);
    speaker().click();
    await wait(() => finishConnection);
    finishConnection();
    await wait(
      () =>
        speaker().getAttribute("aria-checked") === "false" &&
        !speaker().disabled,
    );
    releaseSnapshot();
    deferSnapshot = false;
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(
      speaker().getAttribute("aria-checked"),
      "false",
      "A stale poll must not undo the confirmed disconnection",
    );
    button("Pair Headphones").click();
    await wait(() => finishPair);
    assert.ok(button("Scan for Bluetooth devices").disabled);
    finishPair();
    await wait(() => button("Connection for Headphones"));
    assert.equal(
      button("Connection for Headphones").getAttribute("aria-checked"),
      "false",
    );
    button("Bluetooth power").click();
    await wait(
      () => button("Bluetooth power").getAttribute("aria-checked") === "false",
    );
    assert.equal(speaker(), undefined);
    button("Bluetooth power").click();
    await wait(() => speaker() && !speaker().disabled);
    failScan = true;
    button("Scan for Bluetooth devices").click();
    await wait(() =>
      w.document
        .querySelector('.bluetooth-dialog [role="alert"]')
        ?.textContent.includes("denied"),
    );
    const firstSession = calls.find((c) => c.command === "bluetooth_start").args
      .session;
    button("Close").click();
    await wait(() => !w.document.querySelector(".bluetooth-dialog"));
    assert.ok(
      calls.some(
        (c) =>
          c.command === "bluetooth_stop" && c.args.session === firstSession,
      ),
    );
    const count = calls.length;
    await new Promise((resolve) => setTimeout(resolve, 1600));
    assert.equal(calls.length, count);
    failScan = false;
    button("Bluetooth").click();
    await wait(() => speaker());
    assert.notEqual(
      calls.filter((c) => c.command === "bluetooth_start").at(-1).args.session,
      firstSession,
    );
    finishConnection = null;
    speaker().click();
    await wait(() => finishConnection);
    button("Close").click();
    await wait(() => !w.document.querySelector(".bluetooth-dialog"));
    finishConnection();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(w.document.querySelector(".bluetooth-dialog"), null);
    state = { ...state, available: false, devices: [] };
    button("Bluetooth").click();
    await wait(() =>
      w.document
        .querySelector(".bluetooth-devices")
        ?.textContent.includes("No Bluetooth adapter"),
    );
    assert.ok(button("Bluetooth power").disabled);
    assert.equal(button("Windows Bluetooth settings"), undefined);
    button("Close").click();
    button("Game mode").click();
    await wait(
      () => button("Game mode").getAttribute("aria-pressed") === "true",
    );
    assert.ok(button("Bluetooth").disabled);
    assert.deepEqual(ui.errors, []);
  } finally {
    finishPair?.();
    finishConnection?.();
    releaseSnapshot?.();
    ui.close();
  }
  console.log(
    "PASS: Bluetooth connection switches wait for confirmation, preserve state on failure, never unpair, disable unsupported devices, stop on close and avoid duplicate requests.",
  );
}
async function backgroundBlurPreference() {
  const ui = app();
  try {
    const { w, wait, button, input } = ui;
    await wait(() => button("New task") && !button("New task").disabled);
    button("Settings").click();
    const card = await wait(() =>
      w.document.querySelector(".artwork-settings"),
    );
    assert.equal(card.open, false);
    const artworkCard = w.document.querySelector(".artwork-card");
    const artworkSwitch = button("Album artwork background");
    assert.ok(artworkCard.contains(artworkSwitch));
    assert.equal(
      card.contains(artworkSwitch),
      false,
      "Artwork switch stays outside the blur dropdown",
    );
    assert.equal(card.querySelector("summary").textContent, "Background blur");
    artworkSwitch.click();
    await wait(() => w.document.querySelector("#background-blur").disabled);
    assert.equal(card.open, false);
    artworkSwitch.click();
    await wait(() => !w.document.querySelector("#background-blur").disabled);
    card.querySelector("summary").click();
    await wait(() => card.open);
    const slider = await wait(() =>
      w.document.querySelector("#background-blur"),
    );
    assert.ok(card.contains(slider));
    assert.equal(slider.value, "24");
    input(slider, "8");
    await wait(() =>
      w.document
        .querySelector('[data-testid="daylight-background"]')
        .style.filter.includes("blur(8px)"),
    );
    await wait(
      () =>
        JSON.parse(w.localStorage.getItem("daylight.settings.v1") || "null")
          ?.backgroundBlur === 8,
    );
    input(slider, "0");
    await wait(
      () =>
        w.document.querySelector('[data-testid="daylight-background"]').style
          .width === "calc(100% + 0px)",
    );
    button("Close").click();
    await wait(
      () =>
        JSON.parse(w.localStorage.getItem("daylight.settings.v1"))
          .backgroundBlur === 0,
    );
    button("Settings").click();
    await wait(
      () => w.document.querySelector("#background-blur")?.value === "0",
    );
    const reopened = w.document.querySelector(".artwork-settings");
    assert.equal(reopened.open, false);
    reopened.querySelector("summary").click();
    button("Album artwork background").click();
    await wait(() => w.document.querySelector("#background-blur").disabled);
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: background blur previews, saves on close, retains zero and disables with artwork.",
  );
}
async function widgetAudioControls() {
  let listener,
    percent = 55;
  const calls = [],
    empty = {
      created: false,
      loading: false,
      loaded: false,
      title: "",
      audible: false,
      error: null,
      media: null,
      voice: null,
      audio: null,
    };
  const state = {
    active: null,
    spotify: {
      ...empty,
      media: {
        title: "Volume test",
        artist: "Artist",
        album: "Album",
        artwork: null,
        playing: true,
        source: "system",
        canPlayPause: true,
        canNext: true,
        canPrevious: true,
      },
    },
    discord: { ...empty },
  };
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const ui = app({
    desktop: {
      onServices(callback) {
        listener = callback;
        return () => {};
      },
      async invoke(command, args) {
        calls.push({ command, args });
        if (command === "load_tasks") return [];
        if (command === "load_settings")
          return {
            fullscreen: false,
            ambientArtwork: true,
            progressEnabled: true,
          };
        if (command === "service_state") return clone(state);
        if (command === "get_spotify_progress") return null;
        if (command === "get_spotify_volume")
          return {
            percent: 55,
            muted: false,
            source: state.spotify.media.source,
          };
        if (command === "set_spotify_volume") {
          assert.ok(args.percent >= 0 && args.percent <= 100);
          percent = args.percent;
          return;
        }
        if (command === "open_service") {
          state.active = args.service;
          state[args.service].created = true;
          state[args.service].loaded = true;
          listener(clone(state));
          return clone(state);
        }
        if (
          [
            "spotify_devices",
            "discord_audio_settings",
            "close_discord_audio_settings",
            "close_service",
            "resize_service",
            "set_service_visibility",
            "focus_editor",
          ].includes(command)
        )
          return;
        throw Error("Unexpected command: " + command);
      },
    },
  });
  try {
    const { w, wait, button, input } = ui;
    await wait(
      () => button("Spotify volume") && !button("Spotify volume").disabled,
    );
    assert.equal(
      w.document
        .querySelector('[data-testid="daylight-background"]')
        .getAttribute("src"),
      "/daylight.png",
    );
    assert.ok(w.document.querySelector(".spotify-card .record-art svg"));
    assert.equal(
      w.document.querySelector(".spotify-card .fallback-cover"),
      null,
    );
    const controls = w.document.querySelector(".spotify-card .player-controls");
    assert.equal(
      controls.firstElementChild.getAttribute("aria-label"),
      "Spotify devices",
    );
    assert.equal(
      controls.lastElementChild.getAttribute("aria-label"),
      "Spotify volume",
    );
    assert.deepEqual(
      [...controls.querySelector(".transport-controls").children].map((node) =>
        node.getAttribute("aria-label"),
      ),
      ["Previous track", "Pause Spotify", "Next track"],
    );
    const discordButtons = [
      ...w.document.querySelector(".discord-audio-controls").children,
    ];
    assert.deepEqual(
      discordButtons.map((node) => node.getAttribute("aria-label")),
      [
        "Discord audio devices",
        "Discord microphone unavailable",
        "Discord audio unavailable",
      ],
    );
    button("Spotify volume").click();
    const popup = await wait(() => w.document.querySelector(".volume-popover"));
    await wait(() => popup.querySelector("input")?.value === "55");
    assert.equal(
      popup.querySelector("input").getAttribute("aria-orientation"),
      "vertical",
    );
    assert.equal(popup.querySelector("button"), null);
    assert.doesNotMatch(
      popup.textContent,
      /Windows mixer|Apply volume|Spotify did not apply/i,
    );
    input(popup.querySelector("input"), "80");
    popup
      .querySelector("input")
      .dispatchEvent(new w.Event("pointerup", { bubbles: true }));
    await wait(() =>
      calls.some(
        (call) =>
          call.command === "set_spotify_volume" &&
          call.args.percent === 80 &&
          call.args.source === "system",
      ),
    );
    await wait(() => popup.querySelector("output").textContent === "80%");
    assert.equal(
      calls.filter((call) => call.command === "get_spotify_volume").length,
      1,
      "A stale immediate reread must not replace the selected volume",
    );
    assert.doesNotMatch(popup.textContent, /Spotify did not apply/);

    assert.equal(state.active, null, "Opening volume does not expand Spotify");
    w.document.dispatchEvent(
      new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await wait(() => !w.document.querySelector(".volume-popover"));
    state.spotify.media.source = "web";
    listener(clone(state));
    await wait(
      () =>
        w.document.querySelector(".media-source")?.textContent ===
        "Spotify Web",
    );
    button("Spotify volume").click();
    await wait(() => w.document.querySelector(".volume-popover input"));
    assert.ok(
      calls.some(
        (call) =>
          call.command === "get_spotify_volume" && call.args.source === "web",
      ),
    );
    button("Spotify volume").click();
    button("Discord audio devices").click();
    await wait(() =>
      calls.some((call) => call.command === "discord_audio_settings"),
    );
    await wait(() => button("Back to widgets"));
    assert.equal(state.active, "discord");
    button("Back to widgets").click();
    await wait(() =>
      calls.some((call) => call.command === "close_discord_audio_settings"),
    );
    await wait(() => calls.some((call) => call.command === "close_service"));
    await wait(() => button("Spotify devices"));
    button("Spotify devices").click();
    await wait(() =>
      calls.some(
        (call) =>
          call.command === "spotify_devices" && call.args.action === "open",
      ),
    );
    await wait(() => button("Back to widgets"));
    button("Back to widgets").click();
    await wait(() =>
      calls.some(
        (call) =>
          call.command === "spotify_devices" && call.args.action === "close",
      ),
    );
    assert.equal(
      calls.some((call) => call.command === "discord_control"),
      false,
      "Opening device settings does not toggle mute",
    );
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: Daylight fallback, anchored Spotify volume, Windows/Web source routing and official Discord audio settings icon.",
  );
}
async function layoutCalendarAndTags() {
  const due = new Date(),
    pad = (n) => String(n).padStart(2, "0");
  const today = `${due.getFullYear()}-${pad(due.getMonth() + 1)}-${pad(due.getDate())}`;
  const tasks = JSON.stringify([
    {
      id: "tagged",
      title: "[PAGS] Send invoice [unknown]",
      due: today,
      completed: false,
      createdAt: 1,
    },
  ]);
  const ui = app({ savedTasks: tasks });
  let saved;
  try {
    const { w, button, wait, input } = ui;
    await wait(() => button("Edit layout") && !button("Edit layout").disabled);
    assert.equal(
      w.document.querySelector(".task-tag-icon").getAttribute("src"),
      "/tag-icons/pags.svg",
    );
    assert.ok(w.document.body.textContent.includes("[unknown]"));
    button("Edit layout").click();
    const grid = await wait(() =>
      [...w.document.querySelectorAll(".layout-choice")].find((b) =>
        b.textContent.includes("Four equal"),
      ),
    );
    grid.click();
    await wait(() => w.document.querySelectorAll(".widget-slot").length === 4);
    button("Arrange widgets").click();
    await wait(() => !w.document.querySelector("dialog"));
    button("Change widget in space 1").click();
    const picker = await wait(() => w.document.querySelector("dialog"));
    [...picker.querySelectorAll(".widget-choice")]
      .find((b) => b.querySelector("strong")?.textContent === "Spotify")
      .click();
    await wait(() => !w.document.querySelector("dialog"));
    assert.equal(
      w.document.querySelector('[data-slot="a"]').dataset.widget,
      "spotify",
    );
    assert.equal(
      w.document.querySelector('[data-slot="b"]').dataset.widget,
      "todo",
    );
    button("Done").click();
    button("Expand calendar").click();
    await wait(() => button("New activity"));
    button("Day").click();
    await wait(() => button("Next day"));
    button("Next day").click();
    const calendarFile = w.document.querySelector('input[type="file"]');
    const next = new Date();
    next.setDate(next.getDate() + 1);
    const date = `${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`;
    const content = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:Team\r\nBEGIN:VEVENT\r\nUID:team-demo\r\nDTSTART:${date}T140000Z\r\nDTEND:${date}T150000Z\r\nSUMMARY:Upcoming demo\r\nEND:VEVENT\r\nEND:VCALENDAR`;
    w.TextDecoder = TextDecoder;
    Object.defineProperty(calendarFile, "files", {
      configurable: true,
      value: [
        {
          name: "Team.ics",
          size: content.length,
          arrayBuffer: async () => new TextEncoder().encode(content).buffer,
        },
      ],
    });
    calendarFile.dispatchEvent(new w.Event("change", { bubbles: true }));
    await wait(() => button("Replace events"));
    button("Replace events").click();
    await wait(() => w.document.body.textContent.includes("Upcoming demo"));
    assert.equal(
      JSON.parse(w.localStorage.getItem("daylight.dashboard.v1")).calendars
        .length,
      1,
    );
    calendarFile.dispatchEvent(new w.Event("change", { bubbles: true }));
    await wait(() => button("Replace events"));
    button("Replace events").click();
    await wait(() =>
      w.document.body.textContent.includes("Calendar import completed."),
    );
    assert.equal(
      JSON.parse(w.localStorage.getItem("daylight.dashboard.v1")).calendars
        .length,
      1,
      "Reimport replaces the saved calendar",
    );
    button("Month").click();
    await wait(
      () =>
        w.document.querySelectorAll(".month-grid>button").length >= 28 &&
        w.document.querySelectorAll(".month-grid>button").length <= 31,
    );
    button("New activity").click();
    const dialog = await wait(() => w.document.querySelector("dialog"));
    await ui.submit(dialog, "Prepare slides");
    await wait(() => !w.document.querySelector("dialog"));
    assert.equal(
      JSON.parse(w.localStorage.getItem("daylight.dashboard.v1")).activities[0]
        .title,
      "Prepare slides",
    );
    button("Back to widgets").click();
    await wait(() => button("Complete: [PAGS] Send invoice [unknown]"));
    button("Settings").click();
    await wait(() =>
      w.document.querySelector('textarea[aria-label="Task icons JSON"]'),
    );
    w.document.querySelector(".tag-settings").open = true;
    const textarea = w.document.querySelector("textarea");
    const tags = {
      version: 1,
      icons: [
        {
          aliases: [" PAGS "],
          label: "Company",
          image: "https://example.com/work.png",
        },
      ],
    };
    Object.getOwnPropertyDescriptor(
      w.HTMLTextAreaElement.prototype,
      "value",
    ).set.call(textarea, JSON.stringify(tags));
    textarea.dispatchEvent(new w.Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    button("Save icons").click();
    await wait(() => w.document.body.textContent.includes("Tag icons saved."));
    button("Close").click();
    const image = await wait(() =>
      w.document.querySelector(
        '.task-tag-icon[src="https://example.com/work.png"]',
      ),
    );
    image.dispatchEvent(new w.Event("error"));
    await wait(() => w.document.body.textContent.includes("[PAGS]"));
    assert.equal(
      JSON.parse(w.localStorage.getItem("daylight.tasks.v1") || tasks)[0].title,
      "[PAGS] Send invoice [unknown]",
    );
    saved = w.localStorage.getItem("daylight.dashboard.v1");
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  const restored = app({ savedTasks: tasks, savedDashboard: saved });
  try {
    await restored.wait(() =>
      restored.w.document.querySelector(
        '[data-slot="a"][data-widget="spotify"]',
      ),
    );
    assert.equal(
      restored.w.document.querySelector('[data-slot="b"]').dataset.widget,
      "todo",
    );
    restored.button("Expand calendar").click();
    await restored.wait(() => restored.button("Day"));
    restored.button("Day").click();
    await restored.wait(() => restored.button("Next day"));
    restored.button("Next day").click();
    await restored.wait(() =>
      restored.w.document.body.textContent.includes("Upcoming demo"),
    );
    assert.deepEqual(restored.errors, []);
  } finally {
    restored.close();
  }
  console.log(
    "PASS: four-slot layout, widget swaps, unchanged task titles, JSON tag editor/fallback, ICS reimport, local activity and saved dashboard restore.",
  );
}
async function corruptedDashboard() {
  const broken = '{"version":1,"layout":';
  const ui = app({ savedDashboard: broken });
  try {
    await ui.wait(() => ui.w.document.querySelector(".dashboard-error"));
    assert.equal(ui.w.localStorage.getItem("daylight.dashboard.v1"), broken);
    assert.equal(ui.button("Edit layout").disabled, true);
    await ui.wait(() => !ui.button("New task").disabled);
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: malformed dashboard is preserved while existing tasks remain usable.",
  );
}
async function holdToChangeWidget() {
  const ui = app();
  try {
    const { w, wait, button } = ui;
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const pointer = (node, type, x = 20, y = 20) => {
      const event = new w.MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: x,
        clientY: y,
      });
      Object.defineProperties(event, {
        pointerId: { value: 1 },
        isPrimary: { value: true },
        pointerType: { value: "touch" },
      });
      node.dispatchEvent(event);
    };
    await wait(() => button("Edit layout") && !button("Edit layout").disabled);
    let name = w.document.querySelector(
      '[data-widget="spotify"] [data-widget-title]',
    );
    pointer(name, "pointerdown");
    pointer(name, "pointerup");
    name.click();
    await wait(() => button("Back to widgets"));
    assert.equal(
      w.document.querySelector("dialog"),
      null,
      "A short tap opens Spotify",
    );
    button("Back to widgets").click();
    await wait(() => button("Open Spotify"));
    name = w.document.querySelector(
      '[data-widget="spotify"] [data-widget-title]',
    );
    pointer(name, "pointerdown");
    const picker = await wait(() => w.document.querySelector("dialog"));
    assert.ok(picker.textContent.includes("Choose a widget"));
    // Holding longer must not re-enable the normal app navigation click.
    await pause(1300);
    pointer(name, "pointerup");
    name.click();
    assert.equal(
      button("Back to widgets"),
      undefined,
      "Releasing a held title must not open the app",
    );
    assert.ok(w.document.querySelector("dialog"));
    button("Close").click();
    name = w.document.querySelector(
      '[data-widget="discord"] [data-widget-title]',
    );
    pointer(name, "pointerdown");
    pointer(name, "pointermove", 60, 20);
    pointer(name, "pointerup", 60, 20);
    await pause(650);
    assert.equal(
      w.document.querySelector("dialog"),
      null,
      "Moving cancels the long press",
    );
    pointer(name, "pointerdown");
    pointer(name, "pointercancel");
    await pause(650);
    assert.equal(
      w.document.querySelector("dialog"),
      null,
      "A cancelled touch cannot open the picker",
    );
    pointer(name, "pointerdown");
    await wait(() => w.document.querySelector("dialog"));
    pointer(name, "pointerup");
    w.document
      .querySelector("dialog")
      .dispatchEvent(
        new w.MouseEvent("click", { bubbles: true, cancelable: true }),
      );
    await pause(20);
    assert.ok(
      w.document
        .querySelector("dialog")
        .textContent.includes("Choose a widget"),
    );
    button("Close").click();
    button("Edit layout").click();
    const layoutDialog = await wait(() =>
      w.document.querySelector(".layout-dialog"),
    );
    assert.ok(layoutDialog.querySelector(".layout-dialog-footer .primary"));
    assert.equal(
      layoutDialog.querySelector(
        ".layout-catalog-scroll .layout-dialog-footer",
      ),
      null,
    );
    [...layoutDialog.querySelectorAll(".layout-choice")]
      .find((b) => b.textContent.includes("Classic five"))
      .click();
    await wait(() => w.document.querySelectorAll(".widget-slot").length === 5);
    button("Arrange widgets").click();
    button("Done").click();
    await wait(
      () =>
        !w.document.querySelector("dialog") &&
        !w.document.querySelector(".widget-grid.editing"),
    );
    const calendar = w.document.querySelector(
      '[data-widget="calendar"] [data-widget-title]',
    );
    pointer(calendar, "pointerdown");
    await wait(() => w.document.querySelector("dialog"));
    pointer(calendar, "pointerup");
    calendar.click();
    button("Close").click();
    await wait(() => !w.document.querySelector("dialog"));
    const tasks = w.document.querySelector(
      '[data-widget="todo"] [data-widget-title]',
    );
    pointer(tasks, "pointerdown");
    await wait(() => w.document.querySelector("dialog"));
    pointer(tasks, "pointerup");
    tasks.click();
    const selected = w.document.querySelector("dialog");
    [...selected.querySelectorAll(".widget-choice")]
      .find((b) => b.querySelector("strong")?.textContent === "Calendar")
      .click();
    await wait(() => !w.document.querySelector("dialog"));
    assert.equal(
      w.document.querySelector('[data-slot="a"]').dataset.widget,
      "calendar",
    );
    assert.equal(
      w.document.querySelector('[data-slot="c"]').dataset.widget,
      "todo",
    );
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: title hold on all four widgets, short taps, long release suppression, cancelled/moving touch, fixed CTA structure and five-slot assignment.",
  );
}
async function calendarFollowsTime() {
  const clock = Date.parse("2026-12-03T09:45:00Z");
  const activities = [
    {
      id: "past",
      title: "Earlier meeting",
      start: "2026-12-03T08:00:00Z",
      end: "2026-12-03T09:00:00Z",
      allDay: false,
    },
    {
      id: "current",
      title: "Current meeting",
      start: "2026-12-03T09:30:00Z",
      end: "2026-12-03T10:00:00Z",
      allDay: false,
    },
    {
      id: "next",
      title: "Next meeting",
      start: "2026-12-03T10:00:00Z",
      end: "2026-12-03T11:00:00Z",
      allDay: false,
    },
    {
      id: "tomorrow",
      title: "Tomorrow meeting",
      start: "2026-12-04T10:00:00Z",
      end: "2026-12-04T11:00:00Z",
      allDay: false,
    },
  ];
  const savedDashboard = JSON.stringify({
    version: 1,
    layout: { preset: "focus", assignments: { focus: { a: "calendar" } } },
    tags: { version: 1, icons: [] },
    calendars: [],
    activities,
    widgetData: {},
  });
  const ui = app({ savedDashboard, clock });
  try {
    const { w, wait, button, agendaScrolls, advanceTime } = ui;
    await wait(() => agendaScrolls.some((s) => s.target === "current"));
    const list = w.document.querySelector(".calendar-agenda");
    assert.equal(list.scrollTop, 70);
    assert.ok(w.document.body.textContent.includes("Earlier meeting"));
    assert.equal(w.document.querySelector('[data-event-id="tomorrow"]'), null);
    button("Next day").click();
    await wait(() => w.document.querySelector('[data-event-id="tomorrow"]'));
    assert.equal(w.document.querySelector('[data-event-id="current"]'), null);
    button("Previous day").click();
    await wait(() => w.document.querySelector('[data-event-id="current"]'));
    advanceTime(15 * 60_000);
    await wait(
      () => list.dataset.followTarget === "next" && list.scrollTop === 140,
    );
    list.scrollTop = 0;
    const count = agendaScrolls.length;
    advanceTime(60_000);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(
      list.scrollTop,
      0,
      "Manual scrolling stays put until the focus event changes",
    );
    assert.equal(agendaScrolls.length, count);
    button("Expand calendar").click();
    await wait(() => button("Month"));
    assert.equal(
      w.document.querySelector("[data-calendar-view]").dataset.calendarView,
      "week",
    );
    await wait(
      () => w.document.querySelectorAll(".calendar-time-column").length === 7,
    );
    button("Month").click();
    await wait(() => w.document.querySelector(".month-grid"));
    const afterMonth = agendaScrolls.length;
    advanceTime(60 * 60_000);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(
      agendaScrolls.length,
      afterMonth,
      "Month browsing is not moved by the clock",
    );
    button("Day").click();
    await wait(() =>
      w.document.querySelector(".calendar-time-scroll.single-day"),
    );
    assert.equal(
      w.document.querySelector(".calendar-time-scroll").dataset.visibleDays,
      "2026-12-03",
    );
    assert.equal(
      w.document.querySelector('[data-event-id="tomorrow"]'),
      null,
      "Day view excludes tomorrow",
    );
    assert.ok(
      w.document.querySelector(".calendar-free-slot"),
      "Day view shows availability",
    );
    button("Next day").click();
    await wait(() => w.document.querySelector('[data-event-id="tomorrow"]'));
    const future = w.document.querySelector(".calendar-time-scroll");
    future.scrollTop = 0;
    const futureCount = agendaScrolls.length;
    advanceTime(60_000);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(
      agendaScrolls.length,
      futureCount,
      "Browsing another day is not moved by the current clock",
    );
    button("Week").click();
    await wait(
      () => w.document.querySelectorAll(".calendar-time-column").length === 7,
    );
    assert.ok(w.document.querySelector(".calendar-time-day.is-today"));
    assert.ok(w.document.querySelector(".calendar-now-line"));
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: calendar follows current/next meetings as time advances, retains history, respects manual scroll and month browsing.",
  );
}
async function largeCalendarAndFocusLayouts() {
  const clock = Date.parse("2026-12-03T09:45:00Z");
  const config = {
    version: 1,
    layout: { preset: "focus-three", assignments: {} },
    tags: { version: 1, icons: [] },
    calendars: [],
    activities: [
      {
        id: "one",
        title: "Design review",
        start: "2026-12-03T10:00:00Z",
        end: "2026-12-03T11:00:00Z",
        allDay: false,
      },
    ],
    widgetData: {},
  };
  const task = {
    id: "task",
    title: "Compact layout task",
    due: "2026-12-03",
    completed: false,
    createdAt: 1,
  };
  const ui = app({
    clock,
    savedDashboard: JSON.stringify(config),
    savedTasks: JSON.stringify([task]),
    calendarSize: { width: 600, height: 450 },
  });
  try {
    const { w, wait, button } = ui;
    await wait(
      () => w.document.querySelectorAll(".calendar-time-column").length === 3,
    );
    assert.equal(
      w.document.querySelector("[data-calendar-view]").dataset.calendarView,
      "days",
    );
    const heading = w.document.querySelector(".today-heading");
    assert.ok(
      heading.querySelector(".today-count").textContent.includes("0 of 1"),
    );
    assert.ok(heading.querySelector('[role="progressbar"]'));
    assert.ok(heading.querySelector('[aria-label="New task"]'));
    button("Complete: Compact layout task").click();
    await wait(
      () =>
        heading
          .querySelector('[role="progressbar"]')
          .getAttribute("aria-valuenow") === "100",
    );
    const dayColumn = w.document.querySelector(
      '.calendar-time-column[data-day="2026-12-03"]',
    );
    dayColumn.dispatchEvent(
      new w.MouseEvent("click", { bubbles: true, clientY: 608, clientX: 100 }),
    );
    const editor = await wait(() => w.document.querySelector("dialog"));
    assert.equal(
      editor.querySelector('input[type="date"]').value,
      "2026-12-03",
    );
    assert.equal(editor.querySelector('input[type="time"]').value, "09:30");
    assert.equal(
      editor.querySelector("select"),
      null,
      "Recurrence choices stay inside the scrollable form",
    );
    button("Work", editor).click();
    button("Weekly", editor).click();
    await ui.submit(editor, "Scheduled from slot");
    await wait(() => !w.document.querySelector("dialog"));
    const added = JSON.parse(
      w.localStorage.getItem("daylight.dashboard.v1"),
    ).activities.find((a) => a.title === "Scheduled from slot");
    assert.equal(added.category, "work");
    assert.equal(added.recurrence, "weekly");
    const date = w.document.querySelector(".calendar-time-scroll").dataset
      .visibleDays;
    button("Next day").click();
    await wait(
      () =>
        w.document.querySelector(".calendar-time-scroll").dataset
          .visibleDays !== date,
    );
    assert.equal(
      w.document
        .querySelector(".calendar-time-scroll")
        .dataset.visibleDays.split(",")[0],
      "2026-12-04",
    );
    button("Previous day").click();
    await wait(() => w.document.querySelector('[data-event-id="one"]'));
    w.document.querySelector('[data-event-id="one"]').click();
    const detail = await wait(() => w.document.querySelector("dialog"));
    assert.ok(detail.textContent.includes("Design review"));
    button("Close").click();
    await wait(() => !w.document.querySelector("dialog"));
    button("Expand calendar").click();
    await wait(() => button("Month"));
    button("Month").click();
    await wait(() => w.document.querySelector(".month-grid"));
    assert.ok(
      w.document.querySelector(".month-grid .category-mixed"),
      "Work and personal events produce a mixed day",
    );
    assert.equal(w.document.querySelectorAll(".month-grid .outside").length, 0);
    assert.ok(
      w.document.querySelectorAll(".month-grid>button").length >= 28 &&
        w.document.querySelectorAll(".month-grid>button").length <= 31,
    );
    button("Back to widgets").click();
    await wait(() => button("Edit layout"));
    button("Edit layout").click();
    const picker = await wait(() => w.document.querySelector(".layout-dialog"));
    assert.equal(picker.querySelectorAll(".layout-choice").length, 24);
    [...picker.querySelectorAll(".layout-choice")]
      .find((b) => b.textContent.includes("Six equal tiles"))
      .click();
    await wait(() => w.document.querySelectorAll(".widget-slot").length === 6);
    assert.equal(
      [...w.document.querySelectorAll(".widget-slot")].filter(
        (s) => !s.dataset.widget,
      ).length,
      2,
    );
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  const incomplete = app({
    clock,
    calendarSize: { width: 600, height: 450 },
    savedDashboard: JSON.stringify({
      ...config,
      calendars: [
        {
          id: "bad",
          name: "Unsupported zone",
          importedAt: clock,
          content:
            "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:unknown\r\nDTSTART;TZID=Unknown/Zone:20261203T100000\r\nSUMMARY:Unknown\r\nEND:VEVENT\r\nEND:VCALENDAR",
        },
      ],
    }),
  });
  try {
    await incomplete.wait(() =>
      incomplete.w.document.querySelector(".calendar-warnings"),
    );
    assert.equal(
      incomplete.w.document.querySelectorAll(".calendar-free-slot").length,
      0,
      "Incomplete calendar imports cannot claim that the remaining time is free",
    );
    assert.deepEqual(incomplete.errors, []);
  } finally {
    incomplete.close();
  }
  console.log(
    "PASS: large calendar has three date columns, day navigation/details work, task metrics share the Today header, and six-slot layouts preserve empty spaces.",
  );
}

async function appUpdates() {
  const version = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  ).version;
  const release = {
    version: "99.0.0",
    currentVersion: version,
    notes: "A new release <b>plain text</b>",
    canInstall: true,
    releaseUrl:
      "https://github.com/vinicius-caputo/daylight/releases/tag/v99.0.0",
  };
  const writes = [];
  const desktop = {
    onServices() {
      return () => {};
    },
    async invoke(command) {
      if (command === "load_tasks") return [];
      if (command === "service_state")
        return {
          active: null,
          spotify: { media: null },
          discord: { voice: null, audio: null, notifications: null },
        };
      if (command === "load_settings")
        return {
          fullscreen: false,
          ambientArtwork: true,
          progressEnabled: true,
        };
      if (["save_tasks", "save_settings"].includes(command)) {
        writes.push(command);
        return;
      }
      if (["focus_editor", "open_web_link"].includes(command)) {
        writes.push(command);
        return;
      }
      if (command === "get_spotify_progress") return null;
      throw new Error("Unexpected update fixture command: " + command);
    },
  };
  let checks = 0,
    installs = 0,
    rejectInstall;
  const ui = app({
    desktop,
    updateService: {
      async check() {
        checks++;
        return release;
      },
      install(requested) {
        assert.equal(requested, release.version);
        installs++;
        writes.push("install");
        return new Promise((_, reject) => {
          rejectInstall = reject;
        });
      },
    },
  });
  try {
    await ui.wait(() => ui.button("Update now"));
    assert.equal(checks, 1, "StrictMode uses one startup check");
    assert.equal(
      ui.w.document.querySelector(".update-notes b"),
      null,
      "Release notes are text, not HTML",
    );
    ui.button("Update now").click();
    await ui.wait(() => installs === 1);
    assert.deepEqual(writes, ["save_tasks", "save_settings", "install"]);
    await ui.wait(() => ui.w.document.body.textContent.includes("25%"));
    assert.equal(ui.button("Later").disabled, true);
    assert.equal(ui.button("Close").disabled, true);
    const dialog = ui.w.document.querySelector("dialog");
    const event = new ui.w.Event("cancel", { cancelable: true, bubbles: true });
    dialog.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
    assert.equal(dialog.hasAttribute("open"), true);
    rejectInstall(new Error("Signature verification failed"));
    await ui.wait(
      () => ui.button("Update now") && !ui.button("Update now").disabled,
    );
    assert.match(
      ui.w.document.querySelector('[role="alert"]').textContent,
      /Signature verification failed/,
    );
    assert.equal(installs, 1);
    ui.button("Later").click();
    await ui.wait(() => !ui.w.document.querySelector(".update-dialog"));
    ui.button("Settings").click();
    await ui.wait(() => ui.w.document.querySelector(".settings-version"));
    assert.equal(
      ui.w.document.querySelector(".settings-version").textContent,
      "Daylight " + version,
    );
    ui.button("Close").click();
    await ui.wait(() => !ui.w.document.querySelector("dialog"));
    assert.equal(checks, 1);
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  const portable = app({
    desktop,
    updateService: {
      check: async () => ({ ...release, canInstall: false }),
      install: () => {
        throw Error("Portable must not install");
      },
    },
  });
  try {
    await portable.wait(() => portable.button("Download installer"));
    assert.equal(portable.button("Update now"), undefined);
    portable.button("Download installer").click();
    await portable.wait(
      () => !portable.w.document.querySelector(".update-dialog"),
    );
    assert.equal(writes.at(-1), "open_web_link");
  } finally {
    portable.close();
  }
  for (const check of [
    async () => null,
    async () => {
      throw Error("Offline");
    },
  ]) {
    let called = false;
    const quiet = app({
      desktop,
      updateService: {
        check: async () => {
          called = true;
          return check();
        },
      },
    });
    try {
      await quiet.wait(() => called && quiet.button("New task"));
      assert.equal(
        Boolean(quiet.w.document.querySelector(".update-dialog")),
        false,
      );
      assert.equal(
        Boolean(quiet.w.document.querySelector(".toast")),
        false,
        quiet.w.document.querySelector(".toast")?.textContent,
      );
      assert.deepEqual(quiet.errors, []);
    } finally {
      quiet.close();
    }
  }
  console.log(
    "PASS: update startup deduplication, confirmation, save-before-install, progress, blocked dismissal, signature failure, portable fallback, offline startup and settings version.",
  );
}
(async () => {
  console.log("RUN Windows media regression");
  await windowsMediaWithoutWebPlayer();
  await isolatedProgressFlow();
  await widgetAudioControls();
  await removedGainSettings();
  await backgroundBlurPreference();
  await bluetoothPanelFlow();
  await largeCalendarAndFocusLayouts();
  await calendarFollowsTime();
  await holdToChangeWidget();
  await layoutCalendarAndTags();
  await corruptedDashboard();
  await taskFlow();
  await corruptedData();
  await embeddedFlow();
  await appUpdates();
  console.log(
    "DOM checks passed; visual layout and live sites are not tested.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
