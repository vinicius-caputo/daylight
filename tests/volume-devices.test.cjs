const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { JSDOM } = require("jsdom");
function page(script, html, run) {
  const dom = new JSDOM(html, {
    runScripts: "outside-only",
    url: "https://discord.com/app",
  });
  try {
    const read = () =>
      dom.window.eval(readFileSync(`src-tauri/src/web/${script}.js`, "utf8"));
    run(dom.window, read);
  } finally {
    dom.window.close();
  }
}
const volume =
  '<input type="range" aria-label="Volume" min="0" max="1" step="0.01" value="0.5">';
const player = (inner) =>
  `<footer data-testid="now-playing-bar">${inner}</footer>`;
test("Spotify volume uses only the rendered player volume and preserves playback actions", () =>
  page(
    "spotify_volume",
    '<input type="range" aria-label="Volume" value="90">' +
      player(
        volume + '<input type="range" aria-label="Track progress" value="15">',
      ),
    (w, read) => {
      w.__daylightRequestedAction = "next";
      assert.equal(read().percent, 50);
      const changes = [];
      const slider = w.document.querySelector("footer input");
      slider.oninput = () => changes.push(slider.value);
      w.__daylightVolumeRequest = { percent: 75 };
      assert.equal(read().ok, true);
      assert.equal(slider.value, "0.75");
      assert.deepEqual(changes, ["0.75"]);
      assert.equal(w.document.querySelector("input").value, "90");
      assert.equal(
        w.document.querySelector('[aria-label="Track progress"]').value,
        "15",
      );
      assert.equal(w.__daylightRequestedAction, "next");
      assert.equal(read().percent, 75);
      w.__daylightVolumeRequest = { percent: 101 };
      assert.equal(read().ok, false);
      assert.equal(slider.value, "0.75");
    },
  ));
test("Spotify volume handles 0–100 ranges and unavailable/disabled controls", () =>
  page(
    "spotify_volume",
    player(
      volume
        .replace('max="1"', 'max="100"')
        .replace('value="0.5"', 'value="80"'),
    ),
    (w, read) => {
      assert.equal(read().percent, 80);
      w.__daylightVolumeRequest = { percent: 0 };
      read();
      assert.equal(read().percent, 0);
      w.document.querySelector("input").disabled = true;
      w.__daylightVolumeRequest = { percent: 60 };
      assert.equal(read().ok, false);
      w.document.querySelector("input").remove();
      assert.equal(read().ok, false);
    },
  ));
test("Spotify custom sliders use events and do not fake aria or audio processing", () =>
  page(
    "spotify_volume",
    player(
      '<div role="slider" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="30"></div>',
    ),
    (w, read) => {
      const slider = w.document.querySelector('[role="slider"]');
      w.PointerEvent = w.MouseEvent;
      slider.getBoundingClientRect = () => ({
        left: 100,
        top: 30,
        width: 200,
        height: 10,
      });
      slider.addEventListener("pointerdown", (e) =>
        slider.setAttribute("aria-valuenow", String((e.clientX - 100) / 2)),
      );
      w.__daylightVolumeRequest = { percent: 60 };
      assert.equal(read().ok, true);
      assert.equal(read().percent, 60);
      const replacement = slider.cloneNode(true);
      slider.replaceWith(replacement);
      w.__daylightVolumeRequest = { percent: 90 };
      assert.equal(read().ok, false);
      assert.equal(replacement.getAttribute("aria-valuenow"), "60");
    },
  ));
const account =
  '<section data-testid="user-panel"><button aria-label="User Settings" id="account"></button><button aria-label="Mute" id="mic"></button></section>';
test("Discord device icon opens account settings then Voice & Video, without touching mute", () =>
  page(
    "discord_devices",
    account + '<button aria-label="Settings" id="other"></button>',
    (w, read) => {
      let mute = 0,
        other = 0;
      w.document.getElementById("mic").onclick = () => mute++;
      w.document.getElementById("other").onclick = () => other++;
      w.document.getElementById("account").onclick = () =>
        w.document.body.insertAdjacentHTML(
          "beforeend",
          '<div data-testid="user-settings"><div role="tab" id="voice">Voice &amp; Video</div></div>',
        );
      assert.equal(read().ready, false);
      w.document.getElementById("voice").onclick = () =>
        w.document
          .querySelector('[data-testid="user-settings"]')
          .insertAdjacentHTML(
            "beforeend",
            "<h3>Input Device</h3><h3>Output Device</h3>",
          );
      assert.equal(read().ready, false);
      assert.equal(read().ready, true);
      assert.equal(mute, 0);
      assert.equal(other, 0);
    },
  ));
test("Discord audio settings support Portuguese and do not claim readiness at login", () =>
  page(
    "discord_devices",
    '<div role="dialog"><button role="tab" id="voice" aria-label="Voz e vídeo"></button></div>',
    (w, read) => {
      w.document.getElementById("voice").onclick = () =>
        w.document
          .querySelector('[role="dialog"]')
          .insertAdjacentHTML(
            "beforeend",
            "<label>Dispositivo de entrada</label><label>Dispositivo de saída</label>",
          );
      assert.equal(read().ready, false);
      assert.equal(read().ready, true);
      w.document.body.innerHTML = '<form><input placeholder="Email"></form>';
      assert.equal(read().ok, false);
      assert.equal(read().retry, true);
    },
  ));

test("Spotify custom sliders also support mouse handlers and reject invalid values", () =>
  page(
    "spotify_volume",
    player(
      '<div role="slider" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="30"></div>',
    ),
    (w, read) => {
      const slider = w.document.querySelector('[role="slider"]');
      slider.getBoundingClientRect = () => ({
        left: 10,
        top: 10,
        width: 100,
        height: 10,
      });
      slider.addEventListener("mousedown", (event) =>
        slider.setAttribute("aria-valuenow", String(event.clientX - 10)),
      );
      w.__daylightVolumeRequest = { percent: 90 };
      assert.equal(read().ok, true);
      assert.equal(read().percent, 90);
      for (const percent of [-1, 101, NaN, Infinity, 50.5]) {
        w.__daylightVolumeRequest = { percent };
        assert.equal(read().ok, false);
        assert.equal(slider.getAttribute("aria-valuenow"), "90");
      }
    },
  ));

test("Returning from Discord devices closes only the official settings screen", () =>
  page(
    "discord_devices",
    '<button aria-label="Close" id="other"></button><section data-testid="user-settings"><button aria-label="Fechar" id="close"></button><h3>Input Device</h3><h3>Output Device</h3></section>',
    (w, read) => {
      let other = 0;
      w.document.getElementById("other").onclick = () => other++;
      w.document.getElementById("close").onclick = () =>
        w.document.querySelector("section").remove();
      w.__daylightDevicesAction = "close";
      assert.equal(read().ok, true);
      assert.equal(w.document.querySelector("section"), null);
      assert.equal(other, 0);
      w.__daylightDevicesAction = "close";
      assert.equal(read().ok, true);
    },
  ));

test("Spotify Connect picker opens once, closes on return, and never triggers transport controls", () =>
  page(
    "spotify_devices",
    '<button aria-label="Connect to a device" id="outside"></button>' +
      player(
        '<button data-testid="control-button-connect-device" aria-expanded="false" id="connect"></button><button aria-label="Next" id="next"></button>',
      ),
    (w, read) => {
      let clicks = 0,
        unrelated = 0;
      const connect = w.document.getElementById("connect");
      connect.onclick = () => {
        clicks++;
        connect.setAttribute(
          "aria-expanded",
          connect.getAttribute("aria-expanded") === "true" ? "false" : "true",
        );
      };
      w.document.getElementById("outside").onclick = () => unrelated++;
      w.document.getElementById("next").onclick = () => unrelated++;
      w.__daylightRequestedAction = "next";
      assert.equal(read().ok, true);
      assert.equal(clicks, 1);
      assert.equal(read().ok, true);
      assert.equal(clicks, 1);
      w.__daylightSpotifyDevicesAction = "close";
      assert.equal(read().ok, true);
      assert.equal(clicks, 2);
      w.__daylightSpotifyDevicesAction = "close";
      assert.equal(read().ok, true);
      assert.equal(clicks, 2);
      assert.equal(unrelated, 0);
      assert.equal(w.__daylightRequestedAction, "next");
    },
  ));
test("Spotify Connect supports Portuguese labels and reports login/disabled controls", () =>
  page(
    "spotify_devices",
    player(
      '<button aria-label="Conectar a um dispositivo" id="connect"></button>',
    ),
    (w, read) => {
      let clicks = 0;
      const connect = w.document.getElementById("connect");
      connect.onclick = () => clicks++;
      assert.equal(read().ok, true);
      assert.equal(clicks, 1);
      connect.disabled = true;
      assert.equal(read().ok, false);
      assert.equal(clicks, 1);
      w.document.body.innerHTML = "<button>Log in</button>";
      assert.equal(read().ok, false);
      w.__daylightSpotifyDevicesAction = "close";
      assert.equal(read().ok, true);
    },
  ));

test("Discord settings click each stage once while a slow page takes six polls to render", () =>
  page("discord_devices", account, (w, read) => {
    let gearClicks = 0,
      voiceClicks = 0;
    w.document.getElementById("account").onclick = () => gearClicks++;
    const poll = () => {
      w.__daylightDevicesRequestId = "request-one";
      return read();
    };
    for (let i = 0; i < 6; i++) poll();
    assert.equal(gearClicks, 1);
    w.document.body.insertAdjacentHTML(
      "beforeend",
      '<section data-testid="user-settings"><button role="tab" id="voice">Voice &amp; Video</button><button aria-label="Close" id="close"></button></section>',
    );
    w.document.getElementById("voice").onclick = () => voiceClicks++;
    w.document.getElementById("close").onclick = () =>
      w.document.querySelector('section[data-testid="user-settings"]').remove();
    for (let i = 0; i < 6; i++) poll();
    assert.equal(voiceClicks, 1);
    assert.equal(gearClicks, 1);
    w.document
      .querySelector('[data-testid="user-settings"]')
      .insertAdjacentHTML(
        "beforeend",
        "<h3>Input Device</h3><h3>Output Device</h3>",
      );
    assert.equal(poll().ready, true);
    w.__daylightDevicesAction = "close";
    assert.equal(read().ok, true);
    assert.equal(poll().cancelled, true);
    assert.equal(gearClicks, 1);
    w.__daylightDevicesRequestId = "request-two";
    read();
    assert.equal(
      gearClicks,
      2,
      "Only a new user request allows a new account-settings click",
    );
  }));

test("native settings request flags preserve one click after a page-script state reset", () =>
  page("discord_devices", account, (w, read) => {
    let count = 0;
    w.document.getElementById("account").onclick = () => count++;
    w.__daylightDevicesRequestId = "same-request";
    const first = read();
    assert.equal(first.accountClicked, true);
    assert.equal(count, 1);
    delete w.__daylightDevicesNavigation;
    w.__daylightDevicesRequestId = "same-request";
    w.__daylightDevicesClicked = {
      account: first.accountClicked,
      voice: first.voiceClicked,
    };
    read();
    assert.equal(count, 1);
  }));
