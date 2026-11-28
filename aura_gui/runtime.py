"""Give Windows GUI jobs a hidden console and working inherited stdio."""
from pathlib import Path
import subprocess
import sys


def relaunch_with_hidden_console():
    """Return True when a replacement GUI process has been started.

    pythonw drops stdio in multiprocessing spawn workers. CREATE_NO_WINDOW also
    leaves descendants without a console, so tools such as FFmpeg open their own.
    A hidden console on the GUI's python.exe is inherited by the CLI and workers.
    Keep this before GUI/backend imports; do not alter upstream process handling.
    """
    if sys.platform != "win32":
        return False
    import ctypes
    from ctypes import wintypes

    executable = Path(sys.executable)
    kernel32, user32 = ctypes.windll.kernel32, ctypes.windll.user32
    kernel32.GetConsoleWindow.restype = wintypes.HWND
    user32.IsWindowVisible.argtypes = [wintypes.HWND]
    user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    console = kernel32.GetConsoleWindow()
    if executable.name.lower() != "pythonw.exe" and console:
        if not user32.IsWindowVisible(console):
            # Consume STARTUPINFO's first-ShowWindow override on the console.
            # Otherwise pywebview's first Show() also receives SW_HIDE.
            user32.ShowWindow(console, subprocess.SW_HIDE)
        return False
    python = executable.with_name("python.exe")
    if not python.is_file():
        raise RuntimeError("找不到同一安装中的 python.exe，请修复 WhisperJAV 安装。")
    startup = subprocess.STARTUPINFO()
    startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow = subprocess.SW_HIDE
    flags = ["-I"] if sys.flags.isolated else []
    subprocess.Popen([str(python), *flags, "-X", "utf8", "-m", "aura_gui"],
                     startupinfo=startup, creationflags=subprocess.CREATE_NEW_CONSOLE,
                     close_fds=True)
    return True
