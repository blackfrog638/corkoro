"""Exercise the distribution outside the checkout using only the installed paths."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import quote
from urllib.request import urlopen
from zipfile import ZipFile

with tempfile.TemporaryDirectory(prefix="corkoro-desktop-") as temp:
    work = Path(temp).resolve()
    kit, vault, output = work / "desktop kit", work / "新库", work / "output"
    with ZipFile(sys.argv[1]) as archive:
        archive.extractall(kit)
    (vault / ".obsidian").mkdir(parents=True)
    subprocess.run([shutil.which("pnpm"), "install", "--prod", "--frozen-lockfile"],
                   cwd=kit, check=True)
    install = ["node", str(kit / "install.mjs"), str(vault)]
    manifest = kit / "corkoro/manifest.json"
    metadata = json.loads(manifest.read_text("utf-8"))
    manifest.write_text(json.dumps(dict(metadata, version="0.0.1")), encoding="utf-8")
    mismatched = subprocess.run(install, cwd=work, capture_output=True, timeout=30)
    assert mismatched.returncode != 0
    assert not (vault / ".obsidian/plugins/corkoro").exists()
    manifest.write_text(json.dumps(metadata), encoding="utf-8")
    subprocess.run(install, cwd=work, check=True)
    settings_file = vault / ".obsidian/plugins/corkoro/data.json"
    settings = json.loads(settings_file.read_text("utf-8"))
    cli = [settings["nodePath"], settings["cliPath"]]
    assert Path(cli[1]).is_relative_to(kit)
    assert subprocess.run(install, cwd=work).returncode != 0
    assert json.loads(settings_file.read_text("utf-8")) == settings

    upgrade = [install[0], install[1], "--upgrade", install[2]]
    plugin = settings_file.parent
    extra = plugin / "user-notes.txt"
    extra.write_text("keep", encoding="utf-8")
    original = dict(settings, cliPath="previous-cli", custom={"nested": True})
    settings_file.write_text(json.dumps(original), encoding="utf-8")
    old_main = b"// previous plugin"
    (plugin / "main.js").write_bytes(old_main)
    # Fail after the old directory has moved, before the new one is active.
    fault = work / "fail-promotion.mjs"
    fault.write_text("""
import fs from 'node:fs/promises';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
const rename = fs.rename;
fs.rename = async (from, to) => {
  if (path.basename(from) === 'new' && path.basename(to) === 'corkoro')
    throw Error('injected promotion failure');
  return rename(from, to);
};
syncBuiltinESMExports();
""", encoding="utf-8")
    failure = subprocess.run(["node", "--import", fault.as_uri(), *upgrade[1:]],
                             cwd=work, capture_output=True)
    assert failure.returncode != 0 and b"injected promotion failure" in failure.stderr
    assert (plugin / "main.js").read_bytes() == old_main
    assert json.loads(settings_file.read_text("utf-8")) == original
    for _ in range(2):
        subprocess.run(upgrade, cwd=work, check=True)
        assert json.loads(settings_file.read_text("utf-8")) == dict(original, **settings)
        assert (plugin / "main.js").read_bytes() == (kit / "corkoro/main.js").read_bytes()
        assert extra.read_text("utf-8") == "keep"

    def run(*args):
        result = subprocess.run([*cli, *map(str, args), "--json"], cwd=work,
                                capture_output=True, encoding="utf-8", timeout=180)
        assert result.returncode == 0, result.stdout + result.stderr
        return json.loads(result.stdout)

    release = run("capabilities")
    assert release["version"] == metadata["version"] == subprocess.check_output(
        [*cli, "--version"], cwd=work, text=True).strip()
    assert release["version"] == json.loads((kit / "package.json").read_text("utf-8"))["version"]
    config = vault / "site/config.json"
    config.parent.mkdir()
    (vault / "文章.md").write_text("---\nblog_publish: true\n---\n# Desktop acceptance\n\nPackage smoke test.", encoding="utf-8")
    (vault / "私人.md").write_text("# Private", encoding="utf-8")
    run("inspect", "--source", vault, "--format", "obsidian-markdown")
    run("init", "--source", vault, "--format", "obsidian-markdown", "--out-dir", output, "--config", config)
    version = run("content", "list", "--config", config)["configVersion"]
    synced = run("content", "sync", "blog_publish", "--source", vault.resolve(),
                 "--version", version, "--config", config)
    selected = synced["data"]["entries"]
    assert len(selected) == 1 and selected[0]["source"] == "文章.md"
    site = dict(title="Desktop smoke", address=None, profile=None, friends=[],
                theme=dict(colorMode="dark", accentColor="#2563eb"))
    saved = run("content", "site", json.dumps(site), "--config", config,
                "--version", synced["configVersion"])
    assert saved["data"]["changed"] and saved["configVersion"] != synced["configVersion"]
    updated = json.loads(config.read_text("utf-8"))
    assert updated["publication"]["entries"] == selected
    assert updated["site"]["title"] == site["title"] and updated["theme"]["settings"] == site["theme"]
    site["theme"] = dict(name="folio", apiVersion=1, settings=dict(
        colorMode="light", accentColor="#a34a32", fontSize=19, homeLabel="Desktop theme"))
    run("content", "site", json.dumps(site), "--config", config,
        "--version", saved["configVersion"])
    assert json.loads(config.read_text("utf-8"))["theme"] == site["theme"]
    run("build", "--config", config)
    preview = subprocess.Popen([*cli, "preview", "--out-dir", str(output), "--port", "0", "--json"],
                               cwd=work, stdout=subprocess.PIPE, encoding="utf-8")
    try:
        url = json.loads(preview.stdout.readline())["data"]["url"]
        with urlopen(url + quote(selected[0]["slug"]) + "/", timeout=10) as page:
            assert b"Package smoke test" in page.read()
        with urlopen(url, timeout=10) as page:
            home = page.read()
            assert b"Desktop smoke" in home and "私人".encode() not in home
            assert b'data-theme="folio"' in home and b"Desktop theme" in home
    finally:
        preview.terminate()
        preview.wait(timeout=10)
        preview.stdout.close()
    print("Verified source-free installation, selection, site settings, build and HTTP preview.")
