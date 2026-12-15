# Build size utility

Find the largest files in an unpacked game build before you ship it. BuildSift reads file sizes locally and works with any engine. It requires Python 3.12 or newer and uses only the standard library.

## Measure a release

From this checkout, point the scanner at a finished build directory.

```sh
python buildsift.py scan "path/to/Game" --top 5 --out v1.buildsift.json
```

```text
2 files | 4.00 MiB (4,194,304 bytes)
Largest files
    3.00 MiB   75.0%  Game_Data/level0
    1.00 MiB   25.0%  Game.exe
```

Omit `--out` for a quick look. The display defaults to ten files. A snapshot records **all** relative filenames and logical sizes in bytes, including zero-length files. Store it outside the build and use a fresh name each time. Check filenames for sensitive information before sharing.

The scanner skips symbolic links and directory junctions. It counts hard links once per path. A packed archive counts as one file. These totals measure unpacked file sizes, which can differ from download size and disk usage.

Run the tests with `python -m unittest -v`.
