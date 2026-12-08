import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prepareRelease } from "../scripts/prepare-release.mjs";
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "daylight-release-"));
  for (const dir of ["src-tauri/target/release/bundle/nsis", "docs/releases"])
    await mkdir(path.join(root, dir), { recursive: true });
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ version: "0.17.0" }),
  );
  await writeFile(
    path.join(root, "src-tauri/tauri.conf.json"),
    JSON.stringify({ version: "0.17.0" }),
  );
  await writeFile(
    path.join(root, "src-tauri/Cargo.toml"),
    '[package]\nversion = "0.17.0"\n',
  );
  await writeFile(path.join(root, "docs/releases/v0.17.0.md"), "Release notes");
  const exe = Buffer.alloc(256);
  exe.write("MZ");
  exe.writeUInt32LE(128, 0x3c);
  exe.write("PE\0\0", 128);
  exe.writeUInt16LE(0x8664, 132);
  await writeFile(
    path.join(root, "src-tauri/target/release/mini-monitor.exe"),
    exe,
  );
  await writeFile(
    path.join(root, "src-tauri/target/release/bundle/nsis/app.exe"),
    "installer fixture",
  );
  return root;
}
test("updater manifest references the copied signed installer and emits matching checksums", async () => {
  const root = await fixture();
  try {
    await writeFile(
      path.join(root, "src-tauri/target/release/bundle/nsis/app.exe.sig"),
      "fixture-signature",
    );
    const result = await prepareRelease(root);
    assert.equal(result.artifactName, "Daylight-0.17.0-x64-setup.exe");
    const manifest = JSON.parse(
      await readFile(path.join(root, "release-assets/latest.json"), "utf8"),
    );
    assert.equal(
      manifest.platforms["windows-x86_64"].signature,
      "fixture-signature",
    );
    assert.equal(
      manifest.platforms["windows-x86_64"].url,
      "https://github.com/vinicius-caputo/daylight/releases/download/v0.17.0/Daylight-0.17.0-x64-setup.exe",
    );
    assert.equal(
      await readFile(
        path.join(root, "release-assets/" + result.artifactName),
        "utf8",
      ),
      "installer fixture",
    );
    assert.match(
      await readFile(
        path.join(root, "release-assets/" + result.artifactName + ".sha256"),
        "utf8",
      ),
      /^[a-f0-9]{64}  Daylight-0.17.0-x64-setup.exe\n$/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("missing/empty signatures and mismatched versions prevent publishing an update manifest", async () => {
  const root = await fixture();
  try {
    await assert.rejects(
      prepareRelease(root),
      /Signed updater artifact is missing/,
    );
    await writeFile(
      path.join(root, "src-tauri/target/release/bundle/nsis/app.exe.sig"),
      "",
    );
    await assert.rejects(prepareRelease(root), /signature is empty/);
    await writeFile(
      path.join(root, "package.json"),
      JSON.stringify({ version: "0.17.1" }),
    );
    await assert.rejects(prepareRelease(root), /versions must match/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("zip updater artifacts use their own signature, keeping the installer separate", async () => {
  const root = await fixture();
  try {
    await writeFile(
      path.join(root, "src-tauri/target/release/bundle/nsis/app.nsis.zip"),
      "zip fixture",
    );
    await writeFile(
      path.join(root, "src-tauri/target/release/bundle/nsis/app.nsis.zip.sig"),
      "zip-signature",
    );
    const result = await prepareRelease(root);
    assert.equal(result.artifactName, "Daylight-0.17.0-x64-update.nsis.zip");
    const manifest = JSON.parse(
      await readFile(path.join(root, "release-assets/latest.json"), "utf8"),
    );
    assert.equal(
      manifest.platforms["windows-x86_64"].signature,
      "zip-signature",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
