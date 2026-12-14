"""Build the desktop ZIP from the compiled CLI and plugin."""
import json
import subprocess
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[2]
plugin = root / "apps/obsidian-plugin/dist/corkoro"
version = json.loads((plugin / "manifest.json").read_text("utf-8"))["version"]
cli = root / "dist/tools/cli/src/main.js"
if subprocess.check_output(["node", cli, "--version"], cwd=root, text=True).strip() != version:
    raise ValueError("CLI and plugin versions differ. Rebuild both before packaging.")
package = json.loads((root / "package.json").read_text("utf-8"))
runtime = {key: package[key] for key in (
    "name", "type", "private", "engines", "packageManager", "dependencies", "devDependencies"
)}
files = {name: root / name for name in ("pnpm-lock.yaml", "pnpm-workspace.yaml", ".node-version")}
runtime["version"] = version
files["install.mjs"] = root / "tools/desktop/install.mjs"
instructions = (root / "tools/desktop/INSTALL.md").read_text("utf-8").replace(
    "](../../docs/obsidian-plugin-guide.md)", "](docs/obsidian-plugin-guide.md)"
)
for name in ("main.js", "manifest.json", "styles.css"):
    files["corkoro/" + name] = plugin / name
tracked = subprocess.check_output([
    "git", "ls-files", "-z", "--", "packages/*/src/*.ts", "apps/web/src/*.ts",
    "apps/api/src/*.ts", "tools/cli/src/*.ts", "packages/publisher/native",
    "apps/api/migrations/*.sql", "docs/assets/obsidian-plugin",
], cwd=root).decode().split("\0")
# Include locally added themes before git add. Never glob dist, which may
# still contain compiled files for a theme removed since the last build.
themes = "apps/web/src/themes/"
sources = {s for s in tracked if s and not s.startswith(themes)}
sources.update(p.relative_to(root).as_posix() for p in (root / themes).glob("*/**/*.ts")
               if not p.relative_to(root / themes).parts[0].startswith("."))
sources.update(("apps/web/src/themes.generated.ts",
                "packages/content-contract/src/theme-catalog.generated.ts"))
for source in sorted(sources):
    if source.endswith(".d.ts"):
        continue
    if source.startswith("docs/"):
        files[source] = root / source
    else:
        compiled = Path(source).with_suffix(".js").as_posix() if source.endswith(".ts") else source
        files["dist/" + compiled] = root / "dist" / compiled

guide = (root / "docs/obsidian-plugin-guide.md").read_text("utf-8")
guide = guide.replace("](../tools/desktop/INSTALL.md)", "](../README.md)")
# Source builds may precede their release tag. Link to the checked-out revision.
revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
version_url = f"https://github.com/blackfrog638/corkoro/blob/{revision}/"
for link in ("../examples/site/README.md", "publication.md", "runbook.md"):
    target = (root / "docs" / link).resolve().relative_to(root).as_posix()
    guide = guide.replace(f"]({link})", f"]({version_url}{target})")

output = root / "dist" / f"corkoro-desktop-{version}.zip"
with NamedTemporaryFile(dir=output.parent, suffix=".zip", delete=False) as tmp:
    staging = Path(tmp.name)
try:
    with ZipFile(staging, "w", ZIP_DEFLATED) as archive:
        archive.writestr("package.json", json.dumps(runtime, indent=2))
        archive.writestr("README.md", instructions)
        archive.writestr("docs/obsidian-plugin-guide.md", guide)
        for name, file in sorted(files.items()):
            archive.write(file, name)
    staging.replace(output)
finally:
    staging.unlink(missing_ok=True)
print(output)
