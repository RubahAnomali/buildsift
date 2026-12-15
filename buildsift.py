"""Inspect the file sizes of unpacked game builds."""

import argparse
import json
import stat
import sys
from pathlib import Path

FORMAT = "buildsift/v1"


def scan(root: Path) -> dict[str, int]:
    """Measure logical bytes without opening assets or following directory links."""
    if root.is_symlink() or root.is_junction() or not root.is_dir():
        raise ValueError(f"expected a real build directory: {root}")
    sizes = {}
    pending = [root]
    while pending:
        for entry in pending.pop().iterdir():
            info = entry.lstat()
            if stat.S_ISLNK(info.st_mode) or entry.is_junction():
                continue
            if stat.S_ISDIR(info.st_mode):
                pending.append(entry)
            elif stat.S_ISREG(info.st_mode):
                sizes[entry.relative_to(root).as_posix()] = info.st_size
    return sizes


def save_snapshot(root: Path, output: Path, sizes: dict[str, int]) -> None:
    if output.resolve().is_relative_to(root.resolve()):
        raise ValueError("save the snapshot outside the build directory")
    payload = json.dumps({"format": FORMAT, "files": sizes}, sort_keys=True, indent=2)
    # Preserve previous measurements even when a name is accidentally reused.
    with output.open("x", encoding="utf-8", newline="\n") as stream:
        stream.write(payload + "\n")


def display_size(size: int) -> str:
    for unit, scale in (("GiB", 1 << 30), ("MiB", 1 << 20), ("KiB", 1024)):
        if size >= scale:
            return f"{size / scale:.2f} {unit}"
    return f"{size} B"


def show_build(sizes: dict[str, int], top: int) -> None:
    total = sum(sizes.values())
    print(f"{len(sizes)} files | {display_size(total)} ({total:,} bytes)")
    if not sizes:
        return
    print("Largest files")
    for name in sorted(sizes, key=lambda n: (-sizes[n], n))[:top]:
        share = sizes[name] / total if total else 0
        print(f"{display_size(sizes[name]):>12}  {share:6.1%}  {name}")


def positive(value: str) -> int:
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError("expected a positive number")
    return number


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    inspect = commands.add_parser("scan", help="measure a build folder")
    inspect.add_argument("folder", type=Path)
    inspect.add_argument(
        "--top", type=positive, default=10, help="files to list (default 10)"
    )
    inspect.add_argument("--out", type=Path, help="create a new JSON snapshot")
    args = parser.parse_args(argv)
    try:
        sizes = scan(args.folder)
        if args.out is not None:
            save_snapshot(args.folder, args.out, sizes)
        show_build(sizes, args.top)
        return 0
    except (OSError, ValueError) as exc:
        print(f"buildsift: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
