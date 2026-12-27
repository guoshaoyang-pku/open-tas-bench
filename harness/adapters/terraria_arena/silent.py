"""macOS offscreen recording support for the local, version-pinned BossPilot client."""
from pathlib import Path
import json
import os
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
TML = Path.home() / "Library/Application Support/Steam/steamapps/common/tModLoader"
DOTNET = Path.home() / ".dotnet/dotnet"


def command_prefix(root):
    return [str(DOTNET), "exec", "--additionalprobingpath", str(root / "probes"),
            "--depsfile", str(TML / "tModLoader.deps.json"),
            "--runtimeconfig", str(TML / "tModLoader.runtimeconfig.json")]


def require_recording_host():
    if sys.platform != "darwin":
        raise RuntimeError("This offscreen recorder is macOS only. Use headless mode.")
    if subprocess.run(["pgrep", "-x", "steam_osx"], capture_output=True).returncode:
        raise RuntimeError("Recording needs Steam to already be running. No GUI will be started.")


def prepare(output):
    """Fail before launching any client unless the CLI resolves our isolated graphics backend."""
    require_recording_host()
    root = output / ".runs" / "_offscreen"
    shutil.copytree(HERE / "macos", root)
    env = dict(os.environ, DOTNET_ROOT=str(DOTNET.parent), DOTNET_CLI_TELEMETRY_OPTOUT="1",
               DOTNET_GENERATE_ASPNET_CERTIFICATE="false", DOTNET_NOLOGO="1")
    subprocess.run([str(DOTNET), "build", "CaptureBackend.csproj", "-c", "Release", "-v:q",
                    "-p:TmlRoot=" + str(TML)], cwd=root, env=env, check=True)
    backend = root / "bin/Release/net8.0/CaptureBackend.dll"
    name = Path("FNA/1.0.0/FNA.dll")
    dest = root / "probes" / name
    dest.parent.mkdir(parents=True)
    subprocess.run([str(DOTNET), str(backend), str(TML / "Libraries" / name), str(dest)],
                   cwd=root, env=env, check=True)
    resolution = subprocess.check_output(command_prefix(root) + [str(backend), "resolve"],
                                         cwd=TML, env=env, text=True).strip()
    if Path(resolution).resolve() != dest.resolve():
        raise RuntimeError(f"Not launching a visible client. Renderer resolved to {resolution!r}")
    subprocess.run(["/usr/bin/clang", "-fobjc-arc", "-framework", "Cocoa", "-framework", "CoreGraphics",
                    "-o", str(root / "WindowAudit"), str(root / "WindowAudit.m")], check=True)
    return root


def client(root, rt, dll, save_dir, extra, log):
    """Called by the staged recording runner. An audit failure stops our own client immediately."""
    require_recording_host()
    if not (root/"probes/FNA/1.0.0/FNA.dll").is_file() or not (root/"WindowAudit").is_file():
        raise RuntimeError("Missing offscreen renderer or window audit")
    extra.update(SDL_MAC_BACKGROUND_APP=1, SDL_WINDOW_NO_ACTIVATION_WHEN_SHOWN=1,
                 BOSSPILOT_WINDOW="hidden", SteamTesla=0)
    require_mute(save_dir)
    cmd = command_prefix(root) + [str(dll), "-tmlsavedirectory", str(save_dir)]
    game = subprocess.Popen(cmd, cwd=rt.TML, env=rt.env(**extra), stdin=subprocess.DEVNULL,
                            stdout=log, stderr=subprocess.STDOUT)
    try:
        audit = subprocess.Popen([str(root/"WindowAudit"), str(game.pid), str(save_dir/"window.json")],
                                 stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)
    except BaseException:
        game.kill()
        game.wait()
        raise
    return GuardedClient(game, audit)


class GuardedClient:
    def __init__(self, game, audit):
        self.game = game
        self.audit = audit

    @property
    def returncode(self):
        return self.game.returncode

    def poll(self):
        status = self.game.poll()
        if status is None and self.audit.poll() is not None:
            self.kill()
        if status is not None:
            self.audit.wait(timeout=8)
        return status

    def kill(self):
        self.game.kill()


def require_mute(client_dir):
    config = json.loads((client_dir/"config.json").read_text())
    if any(config.get(k) != 0 for k in ("VolumeSound", "VolumeMusic", "VolumeAmbient")):
        raise RuntimeError("Refusing to run with audible output")


def check_window(sample):
    if sample["samples"] <= 0 or any(sample[k] for k in ("visible", "frontmost", "activations", "failures", "regularPolicy")):
        raise RuntimeError(f"Window audit failed: {sample}")


def check_log(client_dir):
    require_mute(client_dir)
    check_window(json.loads((client_dir/"window.json").read_text()))
    log = (client_dir/"client.log").read_text(errors="replace")
    expected = str(client_dir.parents[1] / "_offscreen/probes/FNA/1.0.0/FNA.dll")
    if "[OpenTAS] offscreen=True backend=" + expected not in log:
        raise RuntimeError(f"Missing startup or audio confirmation: {client_dir.name}")


def probe_movie(movie, ticks):
    """A clip is publishable only if it contains exactly one silent, full-size video stream."""
    data = subprocess.check_output(["ffprobe", "-v", "error", "-of", "json", "-show_entries",
                                    "stream=codec_type,width,height,r_frame_rate,nb_frames", str(movie)])
    streams = json.loads(data)["streams"]
    if streams != [dict(codec_type="video", width=1920, height=1080,
                        r_frame_rate="60/1", nb_frames=str(ticks))]:
        raise RuntimeError(f"Unexpected video stream for {movie.name}: {streams}")
    return streams[0]
