import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

import buildsift


class Workspace(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.build = self.base / "Game build"
        self.build.mkdir()

    def cli(self, *args):
        stdout = io.StringIO()
        stderr = io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr):
            code = buildsift.main(list(map(str, args)))
        return code, stdout.getvalue(), stderr.getvalue()


class ScanTests(Workspace):
    def test_portable_snapshot_includes_files_outside_top_list(self):
        data = self.build / "Game_Data"
        data.mkdir()
        (data / "héros.bin").write_bytes(b"a" * 1024)
        (self.build / "game.exe").write_bytes(b"abc")
        out = self.base / "first.json"
        code, report, err = self.cli("scan", self.build, "--out", out, "--top", 1)
        self.assertEqual((code, err), (0, ""))
        self.assertIn("1,027 bytes", report)
        self.assertIn("Game_Data/héros.bin", report)
        self.assertNotIn("game.exe", report)
        self.assertEqual(
            json.loads(out.read_bytes()),
            {
                "format": "buildsift/v1",
                "files": {"Game_Data/héros.bin": 1024, "game.exe": 3},
            },
        )
        second = self.base / "second.json"
        self.cli("scan", self.build, "--out", second)
        self.assertEqual(out.read_bytes(), second.read_bytes())

    def test_empty_build_and_zero_byte_files(self):
        self.assertEqual(buildsift.scan(self.build), {})
        for name in ("z.txt", "a.txt"):
            (self.build / name).touch()
        code, report, _ = self.cli("scan", self.build)
        self.assertEqual(code, 0)
        self.assertIn("0.0%", report)
        self.assertLess(report.index("a.txt"), report.index("z.txt"))

    def test_missing_directory_fails_without_snapshot(self):
        out = self.base / "result.json"
        code, _, err = self.cli("scan", self.base / "missing", "--out", out)
        self.assertEqual(code, 2)
        self.assertIn("directory", err)
        self.assertFalse(out.exists())

    def test_cannot_overwrite_prior_results_or_measure_own_output(self):
        out = self.base / "prior.json"
        out.write_text("saved")
        self.assertEqual(self.cli("scan", self.build, "--out", out)[0], 2)
        self.assertEqual(out.read_text(), "saved")
        inside = self.build / "inside.json"
        self.assertEqual(self.cli("scan", self.build, "--out", inside)[0], 2)
        self.assertFalse(inside.exists())

    def test_directory_links_are_skipped(self):
        outside = self.base / "outside"
        outside.mkdir()
        (outside / "unrelated").touch()
        try:
            (self.build / "linked").symlink_to(outside, target_is_directory=True)
        except OSError as exc:
            self.skipTest(str(exc))
        self.assertEqual(buildsift.scan(self.build), {})
