"""Release checks against the ZIPs that are actually delivered to users."""

import json
import re
import struct
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from tools.package_extension import package


class ExtensionPackages(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.folder = Path(temporary.name)

    def test_packages_are_reproducible_and_self_contained(self):
        for target in ("chromium", "firefox"):
            with self.subTest(browser=target):
                path = package(self.folder, target)
                original = path.read_bytes()
                self.assertEqual(original, package(self.folder, target).read_bytes())
                with ZipFile(path) as archive:
                    self.assertIsNone(archive.testzip())
                    names = set(archive.namelist())
                    self.assertEqual(len(names), len(archive.namelist()))
                    manifest = json.loads(archive.read("manifest.json"))
                    self.assertIn(manifest["version"], path.name)
                    popup = manifest["action"]["default_popup"]
                    files = {"manifest.json", popup}
                    for source in manifest["declarative_net_request"]["rule_resources"]:
                        self.assertTrue(json.loads(archive.read(source["path"])))
                        files.add(source["path"])
                    for icons in (
                        manifest["icons"],
                        manifest["action"]["default_icon"],
                    ):
                        for size, filename in icons.items():
                            data = archive.read(filename)
                            self.assertEqual(data[:8], b"\x89PNG\r\n\x1a\n")
                            self.assertEqual(
                                struct.unpack(">II", data[16:24]),
                                (int(size), int(size)),
                            )
                            files.add(filename)
                    html = archive.read(popup).decode()
                    files.update(re.findall(r'(?:src|href)="([^"]+)"', html))
                    for name in names:
                        self.assertNotIn("/", name)
                        if name.endswith(".mjs"):
                            code = archive.read(name).decode()
                            self.assertNotIn("\ufffd", code)
                            for dependency in re.findall(
                                r'from\s+["\']([^"\']+)', code
                            ):
                                self.assertTrue(dependency.startswith("./"))
                                files.add(dependency[2:])
                    self.assertSetEqual(names, files)

    def test_firefox_privacy_declaration_and_shared_runtime(self):
        with (
            ZipFile(package(self.folder, "chromium")) as chrome,
            ZipFile(package(self.folder, "firefox")) as firefox,
        ):
            manifest = json.loads(firefox.read("manifest.json"))
            base = json.loads(chrome.read("manifest.json"))
            gecko = manifest.pop("browser_specific_settings")["gecko"]
            self.assertEqual(
                gecko["data_collection_permissions"], {"required": ["none"]}
            )
            self.assertEqual(gecko["strict_min_version"], "142.0")
            self.assertNotIn("browser_specific_settings", base)
            base.pop("minimum_chrome_version")
            self.assertEqual(base, manifest)
            self.assertEqual(set(chrome.namelist()), set(firefox.namelist()))
            for name in set(chrome.namelist()) - {"manifest.json"}:
                self.assertEqual(chrome.read(name), firefox.read(name))
