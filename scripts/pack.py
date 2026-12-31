"""Stage and smoke-test a relocatable desktop build from the SDK CI job."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

win = sys.platform == "win32"
prefix = Path(os.environ["CONDA_PREFIX"])
deps = prefix / "Library" if win else prefix
sdk = next(Path("sdk").glob("fast-gdb-*"))
build = Path("build") / ("windows-sdk" if win else "macos-sdk")
name = "fast-gdb-explorer"
dest = Path("dist").absolute()
dest.mkdir(exist_ok=True)
stage = Path(tempfile.mkdtemp(prefix="Explorer portable "))
out = stage / name
out.mkdir()
if win:
    for exe in [name, "explorer-runner"]:
        shutil.copy2(build / "Release" / (exe + ".exe"), out)
    for directory in (deps / "bin", sdk / "bin"):
        for dll in directory.glob("*.dll"):
            shutil.copy2(dll, out)
    runner = out / "explorer-runner.exe"
    resources = out
else:
    app = out / (name + ".app")
    shutil.copytree(build / app.name, app)
    runner = app / "Contents/MacOS/explorer-runner"
    libs = app / "Contents/Frameworks"
    libs.mkdir(exist_ok=True)
    resources = app / "Contents/Resources"
    queue = [runner]
    seen = set()
    while queue:
        binary = queue.pop()
        listing = subprocess.check_output(
            ["otool", "-L", binary], text=True
        ).splitlines()
        changes = []
        for line in listing[1:]:
            old = line.strip().split(" (compatibility")[0]
            if old.startswith(("/usr/lib/", "/System/")):
                continue
            leaf = Path(old).name
            if leaf == binary.name:
                continue
            if leaf not in seen:
                source = next(
                    p / "lib" / leaf for p in (sdk, deps) if (p / "lib" / leaf).exists()
                )
                shutil.copy2(source, libs / leaf)
                seen.add(leaf)
                queue.append(libs / leaf)
            changes += ["-change", old, "@executable_path/../Frameworks/" + leaf]
        if binary != runner:
            changes += ["-id", "@rpath/" + binary.name]
        for line in subprocess.check_output(["otool", "-l", binary], text=True).split(
            "cmd LC_RPATH\n"
        )[1:]:
            value = line.split("path ", 1)[1].split(" (offset")[0]
            if value.startswith("/"):
                changes += ["-delete_rpath", value]
        binary.chmod(0o755)
        if changes:
            subprocess.run(["install_name_tool", *changes, binary], check=True)
        subprocess.run(["codesign", "--force", "--sign", "-", binary], check=True)

for sub in ["gdal", "proj"]:
    shutil.copytree(deps / "share" / sub, resources / "share" / sub)
notices = out / "licenses"
for directory in [
    prefix / "info/licenses",
    sdk / "share",
    *Path("build", build.name, "_deps").glob("*-src"),
]:
    if directory.exists():
        for file in directory.rglob("*"):
            if file.is_file() and (
                directory.name == "licenses"
                or file.name.lower().startswith(("license", "copying", "notice"))
            ):
                target = notices / directory.name / file.relative_to(directory)
                target.parent.mkdir(exist_ok=True, parents=True)
                shutil.copyfile(file, target)
if not win:
    subprocess.run(["codesign", "--force", "--sign", "-", app], check=True)
    subprocess.run(["codesign", "--verify", "--deep", "--strict", app], check=True)
# No SDK or conda directories on the child process search path.
env = {
    k: v
    for k, v in os.environ.items()
    if k.upper()
    in {"SYSTEMROOT", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE", "LOCALAPPDATA"}
}
env["PATH"] = (
    os.path.join(os.environ["SYSTEMROOT"], "System32") if win else "/usr/bin:/bin"
)
sample = Path("fixture/test_data/gdb/acceptance_metadata.gdb").resolve()
request = dict(
    path=str(sample),
    action="benchmark",
    layer="/TransportFD/roads",
    field="name",
    where="status = 'OPEN'",
    repeats=1,
)
reply = subprocess.check_output(
    [runner],
    cwd=stage,
    env=env,
    input=json.dumps(request) + "\n",
    text=True,
    timeout=45,
)
result = json.loads(reply)
assert result["consistent"] and result["count"] == result["gdalCount"] == 4, result
if win:
    shutil.make_archive(str(dest / (name + "-windows-x64")), "zip", stage, name)
else:
    subprocess.run(
        ["ditto", "-c", "-k", "--keepParent", out, dest / (name + "-macos-arm64.zip")],
        check=True,
    )
