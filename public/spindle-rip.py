#!/usr/bin/env python3
"""Rip an audio CD into a new directory using a local installation of cdparanoia."""
import argparse
import pathlib
import shutil
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", help="New output directory for this album")
    parser.add_argument("--drive", help="Optional CD-ROM device path")
    args = parser.parse_args()
    program = shutil.which("cdparanoia")
    if not program:
        parser.exit(2, "Install cdparanoia and insert an audio CD first.\n")
    drive = ["-d", args.drive] if args.drive else []
    subprocess.run([program, *drive, "-Q"], check=True)
    directory = pathlib.Path(args.directory)
    directory.mkdir(parents=True, exist_ok=False)
    with (directory / "extraction.txt").open("w") as log:
        result = subprocess.run([program, *drive, "-X", "-B"], cwd=directory,
                                stdout=log, stderr=subprocess.STDOUT)
    if result.returncode:
        sys.exit("Extraction stopped. Review extraction.txt before using partial files.")
    print(f"WAV tracks saved in {directory.resolve()}")


if __name__ == "__main__":
    main()
