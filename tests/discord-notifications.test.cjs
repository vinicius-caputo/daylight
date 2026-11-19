const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { JSDOM } = require("jsdom");
const script = readFileSync(
  "src-tauri/src/web/discord_notifications.js",
  "utf8",
);
const home =
  '<nav><a href="/channels/@me" aria-label="Direct Messages">Home</a></nav>';
function page(html, check) {
  const dom = new JSDOM(html, {
    url: "https://discord.com/channels/@me",
    runScripts: "outside-only",
  });
  try {
    check(dom.window, (fresh = true) => {
      if (fresh) delete dom.window.__daylightDmIndicator;
      return dom.window.eval(script);
    });
  } finally {
    dom.window.close();
  }
}
const dm = (inner = "", extra = "") =>
  `<nav><div data-list-item-id="private-channels-uid_123" ${extra}><a href="/channels/@me/123" aria-label="Alice, direct message">Alice</a>${inner}</div></nav>`;
test("DM indicator follows actual unread markers and clears when the DM is read", () =>
  page(home + dm('<span class="unread_test"></span>'), (w, read) => {
    assert.equal(read().unreadDirectMessages, true);
    w.document.querySelector(".unread_test").remove();
    assert.equal(read().unreadDirectMessages, false);
    w.document
      .querySelector("[data-list-item-id]")
      .setAttribute("data-unread", "true");
    assert.equal(read().unreadDirectMessages, true);
    w.document
      .querySelector("[data-list-item-id]")
      .setAttribute("data-unread", "false");
    assert.equal(read().unreadDirectMessages, false);
  }));
test("server mentions, friends requests and message-body links are not private-message notifications", () =>
  page(
    home +
      '<nav><li><div data-list-item-id="guildsnav___777"><img src="https://cdn.discordapp.com/icons/777/icon.png"><span class="numberBadge_test">8</span></div></li><a href="/channels/777/888" aria-label="8 unread messages">Server</a></nav><main role="log"><nav><a href="/channels/@me/123" aria-label="Unread conversation">quoted link</a></nav></main>',
    (w, read) => {
      w.document.title = "(8) Discord";
      w.document.querySelector('a[href="/channels/@me"]').innerHTML =
        '<span class="numberBadge_test">2</span>';
      assert.equal(read().unreadDirectMessages, false);
    },
  ));
test("DM shortcuts with decorative unread badges are detected without counting guild icons", () =>
  page(
    home +
      '<nav><li><div data-list-item-id="guildsnav___123"><img src="https://cdn.discordapp.com/avatars/555/user.png"><div class="numberBadge_test" aria-hidden="true">2</div></div></li></nav>',
    (w, read) => {
      assert.equal(read().unreadDirectMessages, true);
      w.document.querySelector(".numberBadge_test").textContent = "0";
      assert.equal(read().unreadDirectMessages, false);
    },
  ));
test("English and Portuguese unread labels reject explicit zero/no unread states", () =>
  page(
    home + dm("", 'aria-label="Alice, 2 mensagens não lidas"'),
    (w, read) => {
      const row = w.document.querySelector("[data-list-item-id]");
      assert.equal(read().unreadDirectMessages, true);
      for (const label of [
        "Alice, 0 unread messages",
        "Alice, no unread messages",
        "Alice, nenhuma mensagem não lida",
        "Alice, 0 mensagens não lidas",
      ]) {
        row.setAttribute("aria-label", label);
        assert.equal(read().unreadDirectMessages, false, label);
      }
      row.setAttribute("aria-label", "Alice, unread conversation");
      assert.equal(read().unreadDirectMessages, true);
    },
  ));
test("hidden or unavailable navigation does not fabricate unread states; login clears the indicator", () =>
  page(home + dm('<span class="unread_test"></span>', "hidden"), (w, read) => {
    assert.equal(read().unreadDirectMessages, false);
    w.document.body.innerHTML =
      '<section role="dialog"><h2>Voice & Video</h2></section>';
    assert.equal(read(), null);
    w.document.body.innerHTML = '<form><input type="password"></form>';
    assert.equal(read().unreadDirectMessages, false);
  }));
test("a second rendering of the same DM can provide its unread cue", () =>
  page(
    home + dm() + dm('<span data-testid="dm-unread-badge"></span>'),
    (w, read) => {
      assert.equal(read().unreadDirectMessages, true);
    },
  ));
test("notification scans are cached for one second", () =>
  page(home + dm("", 'data-unread="true"'), (w, read) => {
    let now = 0;
    Object.defineProperty(w.performance, "now", { value: () => now });
    assert.equal(read().unreadDirectMessages, true);
    w.document
      .querySelector("[data-list-item-id]")
      .setAttribute("data-unread", "false");
    now = 999;
    assert.equal(read(false).unreadDirectMessages, true);
    now = 1001;
    assert.equal(read(false).unreadDirectMessages, false);
  }));

test("notification scan composes with the existing Discord voice/microphone snapshot", () =>
  page(
    home +
      dm('<span class="unread_test"></span>') +
      '<section data-testid="user-panel"><button aria-label="Mute" aria-checked="true"></button><button aria-label="Deafen" aria-checked="false"></button></section>',
    (w, read) => {
      const voice = readFileSync("src-tauri/src/web/discord.js", "utf8");
      const snapshot = w.eval(
        `(() => {const snapshot=${voice};snapshot.notifications=${script};return snapshot;})()`,
      );
      assert.equal(snapshot.audio.microphoneMuted, true);
      assert.equal(snapshot.audio.deafened, false);
      assert.equal(snapshot.voice, null);
      assert.equal(snapshot.notifications.unreadDirectMessages, true);
    },
  ));
