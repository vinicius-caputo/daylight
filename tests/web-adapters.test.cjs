const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { JSDOM } = require("jsdom");
const scripts = Object.fromEntries(
  ["spotify", "discord"].map((service) => [
    service,
    readFileSync(`${__dirname}/../src-tauri/src/web/${service}.js`, "utf8"),
  ]),
);
function page(service, html, check) {
  const dom = new JSDOM(html, {
    url: `https://${service === "spotify" ? "open.spotify.com" : "discord.com"}/`,
    runScripts: "outside-only",
  });
  try {
    const read = () =>
      JSON.parse(JSON.stringify(dom.window.eval(scripts[service])));
    check(
      dom.window,
      () => {
        const value = read();
        return service === "discord" && "voice" in value ? value.voice : value;
      },
      read,
    );
  } finally {
    dom.window.close();
  }
}
const player = `<button aria-label="Play" id="playlist">Play playlist</button>
  <footer data-testid="now-playing-bar"><div data-testid="now-playing-widget">
    <a data-testid="context-item-info-title">A música</a><a data-testid="context-item-info-artist">Artista</a>
    <img data-testid="cover-art-image" src="https://i.scdn.co/image/album"></div>
    <button data-testid="control-button-skip-back">Anterior</button>
    <button data-testid="control-button-playpause" aria-label="Pausar">Pause</button>
    <button data-testid="control-button-skip-forward">Próxima</button></footer>`;
test("Spotify reads rendered track and controls without requiring Media Session", () =>
  page("spotify", player, (w, read) => {
    const value = read();
    assert.equal(value.title, "A música");
    assert.equal(value.artist, "Artista");
    assert.equal(value.artwork, "https://i.scdn.co/image/album");
    assert.equal(value.playing, true);
    assert.equal(value.canNext, true);
    assert.equal(value.canPlayPause, true);
    const clicks = [];
    w.document
      .querySelectorAll("button")
      .forEach(
        (b) => (b.onclick = () => clicks.push(b.dataset.testid || b.id)),
      );
    for (const action of ["previous", "toggle", "next"]) {
      w.__daylightRequestedAction = action;
      assert.equal(read().ok, true);
    }
    assert.deepEqual(clicks, [
      "control-button-skip-back",
      "control-button-playpause",
      "control-button-skip-forward",
    ]);
  }));
test("Spotify does not click a random playlist Play button or a disabled control", () =>
  page("spotify", player, (w, read) => {
    let clicked = false;
    w.document.querySelector("#playlist").onclick = () => (clicked = true);
    w.document
      .querySelector('[data-testid="control-button-playpause"]')
      .remove();
    assert.equal(read().canPlayPause, false);
    w.__daylightRequestedAction = "toggle";
    assert.equal(read().ok, false);
    const next = w.document.querySelector(
      '[data-testid="control-button-skip-forward"]',
    );
    next.setAttribute("aria-disabled", "true");
    next.onclick = () => (clicked = true);
    w.__daylightRequestedAction = "next";
    assert.equal(read().ok, false);
    assert.equal(clicked, false);
  }));
test("Spotify falls back to a valid Media Session cover when the rendered image is a blob", () =>
  page("spotify", player, (w, read) => {
    w.document.querySelector("img").src = "blob:https://open.spotify.com/cover";
    Object.defineProperty(w.navigator, "mediaSession", {
      value: {
        metadata: {
          title: "Session",
          artwork: [{ src: "https://i.scdn.co/image/fallback" }],
        },
      },
    });
    assert.equal(read().artwork, "https://i.scdn.co/image/fallback");
    assert.equal(read().title, "A música");
  }));
test("Spotify supports PT/EN controls scoped to the actual player", () =>
  page(
    "spotify",
    '<button id="other" aria-label="Play"></button><footer data-testid="now-playing-bar"><a href="/track/123">Song</a><button aria-label="Play"></button></footer>',
    (w, read) => {
      let target;
      w.document
        .querySelectorAll("button")
        .forEach((button) => (button.onclick = () => (target = button)));
      assert.equal(read().playing, false);
      w.__daylightRequestedAction = "toggle";
      assert.equal(read().ok, true);
      assert.equal(target.closest("footer")?.tagName, "FOOTER");
    },
  ));
const member = (id, name, speaking = false, muted = false) =>
  `<div class="voiceUser_abcd" data-user-id="${id}"><img class="avatar${speaking ? " avatarSpeaking_123" : ""}" src="https://cdn.discordapp.com/avatars/${id}/photo.png"><span class="name_123">${name}</span>${muted ? '<svg aria-label="Microfone silenciado"></svg>' : ""}</div>`;
const voicePage = `<section data-testid="voice-connection"><span class="rtcConnectionStatus_123">Conectado</span><a class="channel_123" href="/channels/server/channel1">Sala principal / Servidor</a></section><ul>
  <li><a data-list-item-id="channels___channel1"><span class="name_123">Sala principal</span></a><div class="voiceUsers_123">${member("alice", "Alice")}${member("bob", "Bob", true, true)}</div></li>
  <li><a data-list-item-id="channels___channel2"><span class="name_123">Outra sala</span></a>${member("carol", "Carol", true)}</li></ul>`;
test("Discord reads only the connected channel and marks the actual speaker, not the wrapper", () =>
  page("discord", voicePage, (w, read) => {
    const value = read();
    assert.equal(value.channel, "Sala principal");
    assert.deepEqual(
      value.members.map((m) => m.name),
      ["Alice", "Bob"],
    );
    assert.equal(value.members[0].speaking, false);
    assert.equal(value.members[1].speaking, true);
    assert.equal(value.members[1].muted, true);
    w.document
      .querySelector(".avatarSpeaking_123")
      .classList.remove("avatarSpeaking_123");
    assert.equal(read().members[1].speaking, false);
  }));
test("Discord does not infer membership from a browsed channel without a connected call", () =>
  page("discord", voicePage, (w, read) => {
    w.document.querySelector('[data-testid="voice-connection"]').remove();
    assert.equal(read(), null);
  }));
test("Discord uses the connected channel ID when names are duplicated", () =>
  page("discord", voicePage, (w, read) => {
    w.document.querySelector('[data-testid="voice-connection"] a').href =
      "/channels/server/channel2";
    w.document.querySelector(
      '[data-list-item-id="channels___channel2"] .name_123',
    ).textContent = "Sala principal";
    assert.deepEqual(
      read().members.map((member) => member.name),
      ["Carol"],
    );
  }));
test("Discord does not report a call preview as a joined channel", () =>
  page(
    "discord",
    `<div data-testid="voice-call"><h2>Prévia</h2>${member("alice", "Alice")}</div>`,
    (w, read) => assert.equal(read(), null),
  ));
test("Discord reads displayed call tiles with the sidebar collapsed and excludes hidden users", () =>
  page(
    "discord",
    `<button aria-label="Disconnect"></button><div data-testid="voice-call"><h2>Ligação</h2>${member("alice", "Alice", true)}<div style="display:none">${member("hidden", "Oculta")}</div></div>`,
    (w, read) => {
      const value = read();
      assert.equal(value.channel, "Ligação");
      assert.deepEqual(
        value.members.map((m) => m.name),
        ["Alice"],
      );
      assert.equal(value.members[0].speaking, true);
    },
  ));

test("Spotify accepts the pre-progress metadata contract and preserves paused controls", () =>
  page("spotify", player, (w, read) => {
    Object.defineProperty(w.navigator, "mediaSession", {
      value: { playbackState: "playing" },
    });
    w.document
      .querySelector('[data-testid="control-button-playpause"]')
      .setAttribute("aria-label", "Play");
    const result = read();
    assert.equal(result.title, "A música");
    assert.equal(result.playing, false);
    assert.equal(result.canPlayPause, true);
    assert.equal("positionMs" in result, false);
    assert.equal("durationMs" in result, false);
  }));
test("Discord picks avatar CSS images, accepts the media CDN, and requests small static thumbnails", () =>
  page("discord", voicePage, (w, read) => {
    const alice = w.document.querySelector('[data-user-id="alice"]');
    alice.querySelector("img").remove();
    alice.insertAdjacentHTML(
      "afterbegin",
      '<div class="avatar_abc" style="background-image:url(https://cdn.discordapp.com/avatars/123/a_photo.gif)"></div>',
    );
    const bob = w.document.querySelector('[data-user-id="bob"] img');
    bob.src = "https://media.discordapp.net/avatars/456/photo.webp?size=128";
    const result = read();
    assert.equal(
      result.members[0].avatar,
      "https://cdn.discordapp.com/avatars/123/a_photo.png?size=64",
    );
    assert.match(result.members[1].avatar, /media\.discordapp\.net/);
  }));
test("Discord does not collapse different users sharing a default avatar", () =>
  page("discord", voicePage, (w, read) => {
    w.document.querySelectorAll("[data-user-id]").forEach((row) => {
      row.removeAttribute("data-user-id");
      row.querySelector("img").src =
        "https://cdn.discordapp.com/embed/avatars/0.png";
    });
    assert.deepEqual(
      read().members.map((member) => member.name),
      ["Alice", "Bob"],
    );
  }));

const userAudio = `<section class="panels_test"><button id="mic" aria-label="Mute" aria-pressed="false"></button><button id="audio" aria-label="Deafen" aria-pressed="false"></button></section>`;
test("Discord reads the current user's mute/deafen state and clicks only their own controls", () =>
  page(
    "discord",
    '<button id="someone" aria-label="Mute"></button>' + userAudio,
    (w, read, snapshot) => {
      const clicked = [];
      for (const id of ["someone", "mic", "audio"])
        w.document.getElementById(id).onclick = (event) => {
          clicked.push(id);
          event.currentTarget.setAttribute("aria-pressed", "true");
        };
      assert.equal(snapshot().audio.microphoneMuted, false);
      assert.equal(snapshot().audio.deafened, false);
      w.__daylightDiscordAction = "toggle_microphone";
      assert.equal(snapshot().ok, true);
      assert.equal(snapshot().audio.microphoneMuted, true);
      w.__daylightDiscordAction = "toggle_audio";
      assert.equal(snapshot().ok, true);
      assert.equal(snapshot().audio.deafened, true);
      assert.deepEqual(clicked, ["mic", "audio"]);
      assert.equal(read(), null);
    },
  ));
test("Discord recognizes Portuguese mute/deafen action labels without guessing unavailable controls", () =>
  page(
    "discord",
    '<section data-testid="user-panel"><button aria-label="Ativar microfone (Ctrl+Shift+M)"></button><button aria-label="Ativar áudio (Ctrl+Shift+D)"></button></section>',
    (w, read, snapshot) => {
      assert.equal(snapshot().audio.microphoneMuted, true);
      assert.equal(snapshot().audio.deafened, true);
      w.document
        .querySelectorAll("button")
        .forEach((button) => button.remove());
      const audio = snapshot().audio;
      assert.equal(audio.microphoneMuted, null);
      assert.equal(audio.deafened, null);
      assert.equal(audio.canToggleMicrophone, false);
      w.__daylightDiscordAction = "toggle_microphone";
      assert.equal(snapshot().ok, false);
    },
  ));
test("Discord never mistakes the audio button for the microphone button and respects disabled controls", () =>
  page(
    "discord",
    '<section data-testid="user-panel"><button id="headphones" aria-label="Silenciar áudio" disabled></button></section>',
    (w, read, snapshot) => {
      const audio = snapshot().audio;
      assert.equal(audio.microphoneMuted, null);
      assert.equal(audio.deafened, false);
      assert.equal(audio.canToggleAudio, false);
      let clicked = false;
      w.document.querySelector("button").onclick = () => (clicked = true);
      w.__daylightDiscordAction = "toggle_audio";
      assert.equal(snapshot().ok, false);
      assert.equal(clicked, false);
    },
  ));

test("Spotify rollback never accesses timeline properties", () =>
  page("spotify", player + "<audio></audio>", (w, read) => {
    const audio = w.document.querySelector("audio");
    Object.defineProperty(audio, "duration", {
      get() {
        throw new Error("Timeline unavailable");
      },
    });
    const result = read();
    assert.equal(result.title, "A música");
    assert.equal(result.artwork, "https://i.scdn.co/image/album");
    assert.equal("positionMs" in result, false);
    assert.equal("durationMs" in result, false);
    assert.equal(result.canPlayPause, true);
  }));
test("Discord reads status icons beside a nested avatar/name and detects both mute and deafen", () =>
  page("discord", voicePage, (w, read) => {
    const bob = w.document.querySelector('[data-user-id="bob"]');
    bob.removeAttribute("data-user-id");
    const inner = w.document.createElement("div");
    inner.setAttribute("data-user-id", "bob");
    while (bob.firstChild) inner.appendChild(bob.firstChild);
    bob.appendChild(inner);
    bob.insertAdjacentHTML(
      "beforeend",
      '<svg data-icon="HeadphoneOff"><title>Deafened</title></svg>',
    );
    const result = read();
    assert.equal(result.members.length, 2);
    assert.equal(result.members[1].name, "Bob");
    assert.equal(result.members[1].deafened, true);
    assert.equal(result.members[1].muted, true);
    assert.equal(result.members[0].deafened, false);
    assert.equal(result.members[0].muted, false);
  }));
test("Discord recognizes Portuguese server mute/deafen tooltips", () =>
  page("discord", voicePage, (w, read) => {
    w.document
      .querySelector('[data-user-id="alice"]')
      .insertAdjacentHTML(
        "beforeend",
        '<span title="Microfone silenciado pelo servidor"><svg aria-hidden="true"></svg></span>',
      );
    w.document
      .querySelector('[data-user-id="bob"]')
      .insertAdjacentHTML(
        "beforeend",
        '<span data-tooltip-text="Áudio desativado"><svg aria-hidden="true"></svg></span>',
      );
    const result = read();
    assert.equal(result.members[0].muted, true);
    assert.equal(result.members[0].deafened, false);
    assert.equal(result.members[1].deafened, true);
  }));

test("Optional web timeline reads visible time without consuming playback actions", () => {
  const dom = new JSDOM(
    player.replace(
      "</footer>",
      '<span data-testid="playback-position">1:23</span><span data-testid="playback-duration">3:45</span></footer>',
    ),
    { runScripts: "outside-only" },
  );
  try {
    dom.window.__daylightRequestedAction = "next";
    let clicks = 0;
    dom.window.document
      .querySelectorAll("button")
      .forEach((button) => (button.onclick = () => clicks++));
    const script = readFileSync(
      `${__dirname}/../src-tauri/src/web/spotify_progress.js`,
      "utf8",
    );
    const result = dom.window.eval(script);
    assert.equal(result.title, "A música");
    assert.equal(result.artist, "Artista");
    assert.equal(result.positionMs, 83000);
    assert.equal(result.durationMs, 225000);
    assert.equal(result.playing, true);
    assert.equal(clicks, 0);
    assert.equal(dom.window.__daylightRequestedAction, "next");
    dom.window.document.querySelector(
      '[data-testid="playback-duration"]',
    ).textContent = "LIVE";
    assert.equal(dom.window.eval(script), null);
    dom.window.document.querySelector(
      '[data-testid="playback-duration"]',
    ).textContent = "0:10";
    assert.equal(dom.window.eval(script), null);
  } finally {
    dom.window.close();
  }
});

test("Discord microphone-only mute follows the rendered slash icon when its label stays Mute", () =>
  page("discord", userAudio, (w, read, snapshot) => {
    const mic = w.document.getElementById("mic");
    assert.equal(snapshot().audio.microphoneMuted, false);
    mic.innerHTML =
      '<svg aria-hidden="true"><path class="strikethrough_test" /></svg>';
    assert.equal(snapshot().audio.microphoneMuted, true);
    assert.equal(snapshot().audio.deafened, false);
    mic.innerHTML = "";
    assert.equal(snapshot().audio.microphoneMuted, false);
    mic.innerHTML =
      '<svg style="display:none"><path class="strikethrough_test" /></svg>';
    assert.equal(
      snapshot().audio.microphoneMuted,
      false,
      "A hidden slash must not mark the microphone muted",
    );
  }));

test("Discord uses the checkbox state before a generic pressed style and reads the live tooltip", () =>
  page("discord", userAudio, (w, read, snapshot) => {
    const mic = w.document.getElementById("mic");
    mic.setAttribute("role", "switch");
    mic.setAttribute("aria-checked", "true");
    assert.equal(snapshot().audio.microphoneMuted, true);
    mic.setAttribute("aria-checked", "false");
    assert.equal(snapshot().audio.microphoneMuted, false);
    mic.removeAttribute("aria-checked");
    mic.setAttribute("data-tooltip-text", "Desativar silenciamento");
    assert.equal(snapshot().audio.microphoneMuted, true);
    mic.removeAttribute("data-tooltip-text");
    mic.setAttribute("aria-describedby", "mic-state");
    w.document.body.insertAdjacentHTML(
      "beforeend",
      '<div id="mic-state">Unmute</div>',
    );
    assert.equal(snapshot().audio.microphoneMuted, true);
    w.document.getElementById("mic-state").textContent = "Mute";
    assert.equal(snapshot().audio.microphoneMuted, false);
  }));

test("Discord applies the local account's mute state only to the matching channel member", () =>
  page(
    "discord",
    userAudio.replace(
      'class="panels_test"',
      'class="panels_test" data-user-id="alice"',
    ) + voicePage,
    (w, read, snapshot) => {
      const mic = w.document.getElementById("mic");
      mic.innerHTML =
        '<svg data-icon="microphone-off" aria-hidden="true"></svg>';
      assert.equal(snapshot().audio.microphoneMuted, true);
      assert.equal(
        read().members.find((member) => member.id === "alice").muted,
        true,
      );
      assert.equal(
        read().members.find((member) => member.id === "alice").deafened,
        false,
      );
      mic.innerHTML = "";
      assert.equal(
        read().members.find((member) => member.id === "alice").muted,
        false,
      );
      assert.equal(
        read().members.find((member) => member.id === "bob").muted,
        true,
      );
    },
  ));

test("Discord account switches remain clickable without a native button tag", () =>
  page(
    "discord",
    '<section data-testid="user-panel"><div role="switch" aria-label="Mute" aria-checked="true" id="mic"></div><button aria-label="Deafen" aria-checked="false"></button></section>',
    (w, read, snapshot) => {
      const mic = w.document.getElementById("mic");
      mic.onclick = () => mic.setAttribute("aria-checked", "false");
      assert.equal(snapshot().audio.microphoneMuted, true);
      assert.equal(snapshot().audio.canToggleMicrophone, true);
      w.__daylightDiscordAction = "toggle_microphone";
      assert.equal(snapshot().ok, true);
      assert.equal(snapshot().audio.microphoneMuted, false);
      assert.equal(snapshot().audio.deafened, false);
    },
  ));

test("Spotify prefers the largest supplied artwork and rejects untrusted image hosts", () => {
  page("spotify", player, (w, read) => {
    Object.defineProperty(w.navigator, "mediaSession", {
      configurable: true,
      value: {
        metadata: {
          artwork: [
            { src: "https://i.scdn.co/image/small", sizes: "64x64" },
            { src: "https://example.org/unsafe", sizes: "4096x4096" },
            {
              src: "https://i.scdn.co/image/large?quality=original",
              sizes: "640x640",
            },
          ],
        },
      },
    });
    assert.equal(
      read().artwork,
      "https://i.scdn.co/image/large?quality=original",
    );
    const image = w.document.querySelector("img");
    image.srcset =
      "https://i.scdn.co/image/medium 320w, https://i.scdn.co/image/full 1024w";
    assert.equal(read().artwork, "https://i.scdn.co/image/full");
  });
});
