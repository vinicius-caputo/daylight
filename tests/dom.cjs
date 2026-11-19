const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "dist/index.html"), "utf8");
const asset = html.match(/src="([^" ]+\.js)"/)[1];
const bundle = fs.readFileSync(path.join(root, "dist", asset), "utf8");
function app({ savedTasks, savedSettings, desktop, tauri } = {}) {
  const dom = new JSDOM(html, {
    url: "http://127.0.0.1:1420",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window,
    errors = [];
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
  if (desktop) w.daylight = desktop;
  if (tauri) w.__TAURI__ = tauri;
  w.eval(bundle);
  const wait = async (check) => {
    for (let i = 0; i < 200; i++) {
      const value = check();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Timed out: ${check}\n${w.document.body.textContent}`);
  };
  const button = (name, parent = w.document) =>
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
  return { w, wait, button, input, submit, errors, close: () => w.close() };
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
    assert.equal(button("Bluetooth do Windows"), undefined);
    assert.equal(
      w.document.querySelector('progress[aria-label="Progresso da música"]'),
      null,
    );
    assert.ok(button("Discord microphone unavailable").disabled);
    assert.ok(button("Discord audio unavailable").disabled);
    await wait(() => button("Game mode") && !button("Game mode").disabled);
    assert.equal(button("Game mode").textContent.trim(), "");
    button("Game mode").click();
    await wait(
      () => button("Game mode").getAttribute("aria-pressed") === "true",
    );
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
    "PASS: fullscreen, no Bluetooth, optional progress, full services-state snapshots, Windows media controls, Discord mute/deafen and saved sessions (mocked Tauri boundary).",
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
    assert.equal(ui.button("Bluetooth do Windows"), undefined);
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
    assert.equal(
      heading.lastElementChild.getAttribute("aria-label"),
      "Expand Discord window",
    );
    assert.ok(
      heading
        .querySelector(".discord-audio-controls")
        .compareDocumentPosition(heading.lastElementChild) &
        w.Node.DOCUMENT_POSITION_FOLLOWING,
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
      { fullscreen: false, ambientArtwork: false, progressEnabled: true },
    );
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.close();
  }
  console.log(
    "PASS: legacy gain settings are ignored and removed on save without resetting progress/artwork preferences.",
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
(async () => {
  console.log("RUN Windows media regression");
  await windowsMediaWithoutWebPlayer();
  await isolatedProgressFlow();
  await widgetAudioControls();
  await removedGainSettings();
  await taskFlow();
  await corruptedData();
  await embeddedFlow();
  console.log(
    "DOM checks passed; visual layout and live sites are not tested.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
