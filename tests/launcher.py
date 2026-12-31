"""Exercise macOS launcher decisions without starting the UI or touching local builds."""

from pathlib import Path
import os
import subprocess
import tempfile
import unittest


def executable(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("#!/bin/bash\n" + body + "\n")
    path.chmod(0o755)


class Launcher(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="Explorer tests ")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.launch = self.root / "run.sh"
        script = (Path(__file__).resolve().parents[1] / "run.sh").read_text()
        self.launch.write_text(script.replace("/opt/homebrew/", "./brew/"))
        self.tools = self.root / "bin"
        executable(
            self.tools / "uname",
            "if [[ $1 == -s ]]; then echo Darwin; else echo arm64; fi",
        )
        executable(self.tools / "open", 'echo "open $*"')
        executable(self.tools / "xcrun", 'echo "compiler check"')
        bootstrap = self.root / "build/bootstrap"
        for name in ("deps", "fast-gdb-1.0.1-unified-Darwin-arm64"):
            (bootstrap / name).mkdir(parents=True)
            (bootstrap / name / ".ready").touch()
        executable(
            bootstrap / "deps/bin/cmake",
            """
echo "cmake $*"
if [[ $1 == --build ]]; then
  dir=build/launch/fast-gdb-explorer.app/Contents/MacOS
  mkdir -p "$dir"
  printf "#!/bin/bash\\nexit 0\\n" > "$dir/explorer-runner"
  cp "$dir/explorer-runner" "$dir/fast-gdb-explorer"
  chmod +x "$dir/"*
fi""",
        )

    def bundle(self, folder, body="exit 0"):
        path = self.root / "build" / folder / "fast-gdb-explorer.app/Contents/MacOS"
        executable(path / "fast-gdb-explorer", "exit 0")
        executable(path / "explorer-runner", body)

    def launch_with(self, *args, code=0):
        result = subprocess.run(
            ["bash", str(self.launch), *args],
            text=True,
            capture_output=True,
            env=dict(os.environ, PATH=str(self.tools) + ":" + os.environ["PATH"]),
        )
        self.assertEqual(result.returncode, code, result.stderr)
        return result.stdout

    def test_reuse(self):
        self.launch_with("--run-only", code=1)
        self.launch_with("--unknown", code=2)
        self.bundle("macos-sdk")
        self.assertTrue(self.launch_with().startswith("open "))
        self.bundle("launch", "exit 1")
        self.assertIn("/macos-sdk/", self.launch_with("--run-only"))
        self.bundle("launch")
        self.assertIn("/launch/", self.launch_with())

    def test_x265(self):
        (self.root / "brew/Cellar/x265/4.2/lib").mkdir(parents=True)
        self.bundle(
            "macos-sdk",
            'echo "missing x265" >&2; [[ $DYLD_LIBRARY_PATH == */4.2/lib ]]',
        )
        self.assertIn(
            "open --env DYLD_LIBRARY_PATH=./brew/Cellar/x265/4.2/lib",
            self.launch_with(),
        )

    def test_build_modes(self):
        self.assertIn("cmake --build", self.launch_with())
        self.assertNotIn("cmake", self.launch_with())
        self.assertIn("open ", self.launch_with("--build"))
        self.assertNotIn("open ", self.launch_with("--build-only"))
        clean = self.launch_with("--clean")
        for item in ("--fresh", "--clean-first", "open "):
            self.assertIn(item, clean)


if __name__ == "__main__":
    unittest.main()
