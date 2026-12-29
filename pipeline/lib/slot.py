"""One of a few machine-wide work slots, shared with tools/cpu.sh. Importing lib.blend takes one for the whole process."""
import atexit
import os
import pathlib
import shutil
import sys
import time

SLOTS = int(os.environ.get("WPD_SLOTS", "5"))


def _alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        pass
    return True


def take(patience: float = 900) -> None:
    """Waits for a slot. Jobs inside a slot or the GPU lock pass, and after `patience` seconds everybody does."""
    if os.environ.get("WPD_SLOT") or os.environ.get("WPD_GPU"):
        return
    start, told = time.monotonic(), False
    while time.monotonic() - start < patience:
        for i in range(1, SLOTS + 1):
            lock = pathlib.Path(f"/tmp/was-passiert-dann-cpu.{i}")
            try:
                lock.mkdir()
            except FileExistsError:
                try:
                    if not _alive(int((lock / "pid").read_text())):
                        shutil.rmtree(lock, ignore_errors=True)
                except (OSError, ValueError):
                    pass
                continue
            (lock / "pid").write_text(str(os.getpid()))
            atexit.register(shutil.rmtree, lock, ignore_errors=True)
            os.environ["WPD_SLOT"] = "1"
            os.nice(5)
            return
        if not told and time.monotonic() - start > 10:
            print("[cpu] warte auf einen freien Platz (kein Fehler)", file=sys.stderr, flush=True)
            told = True
        time.sleep(1)
