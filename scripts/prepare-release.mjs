import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function prepareRelease(
  root = process.cwd(),
  output = path.join(root, "release-assets"),
) {
  const pkg = JSON.parse(
    await readFile(path.join(root, "package.json"), "utf8"),
  );
  const config = JSON.parse(
    await readFile(path.join(root, "src-tauri/tauri.conf.json"), "utf8"),
  );
  const cargo = await readFile(path.join(root, "src-tauri/Cargo.toml"), "utf8");
  const version = pkg.version;
  if (
    !/^\d+\.\d+\.\d+$/.test(version) ||
    config.version !== version ||
    cargo.match(/^version\s*=\s*"([^"]+)"/m)?.[1] !== version
  )
    throw Error("Application versions must match.");
  const notes = await readFile(
    path.join(root, `docs/releases/v${version}.md`),
    "utf8",
  );
  const bundle = path.join(root, "src-tauri/target/release/bundle/nsis");
  const files = await readdir(bundle);
  const installers = files.filter((name) => name.endsWith(".exe"));
  if (installers.length !== 1)
    throw Error("Expected exactly one Windows installer.");
  const installer = installers[0];
  const updateBundle =
    files.find(
      (name) => name.endsWith(".nsis.zip") && files.includes(name + ".sig"),
    ) || installer;
  if (!files.includes(updateBundle + ".sig"))
    throw Error(
      "Signed updater artifact is missing. Configure DAYLIGHT_UPDATER_PRIVATE_KEY before building.",
    );
  const signature = (
    await readFile(path.join(bundle, updateBundle + ".sig"), "utf8")
  ).trim();
  if (!signature) throw Error("Updater signature is empty.");
  const executable = await readFile(
    path.join(root, "src-tauri/target/release/mini-monitor.exe"),
  );
  if (executable.length < 64 || executable.toString("ascii", 0, 2) !== "MZ")
    throw Error("Invalid portable Windows executable.");
  const pe = executable.readUInt32LE(0x3c);
  if (
    pe + 6 > executable.length ||
    executable.toString("ascii", pe, pe + 4) !== "PE\0\0" ||
    executable.readUInt16LE(pe + 4) !== 0x8664
  )
    throw Error("Expected Windows x64 executable.");
  await mkdir(output, { recursive: true });
  const portableName = `Daylight-${version}-x64.exe`,
    setupName = `Daylight-${version}-x64-setup.exe`;
  const checksum = async (name) => {
    const bytes = await readFile(path.join(output, name));
    await writeFile(
      path.join(output, name + ".sha256"),
      `${createHash("sha256").update(bytes).digest("hex")}  ${name}\n`,
    );
  };
  await writeFile(path.join(output, portableName), executable);
  await checksum(portableName);
  await copyFile(path.join(bundle, installer), path.join(output, setupName));
  await checksum(setupName);
  const artifactName = updateBundle.endsWith(".zip")
    ? `Daylight-${version}-x64-update.nsis.zip`
    : setupName;
  if (artifactName !== setupName)
    await copyFile(
      path.join(bundle, updateBundle),
      path.join(output, artifactName),
    );
  await writeFile(path.join(output, artifactName + ".sig"), signature + "\n");
  await writeFile(
    path.join(output, "latest.json"),
    JSON.stringify(
      {
        version,
        notes,
        pub_date: new Date().toISOString(),
        platforms: {
          "windows-x86_64": {
            url: `https://github.com/vinicius-caputo/daylight/releases/download/v${version}/${encodeURIComponent(artifactName)}`,
            signature,
          },
        },
      },
      null,
      2,
    ) + "\n",
  );
  return { version, artifactName };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  console.log(await prepareRelease());
}
