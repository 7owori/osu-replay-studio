const fs = require("fs");
const os = require("os");
const path = require("path");
const https = require("https");
const { spawn, execFile } = require("child_process");

const GITHUB_REPO = "7owori/osu-replay-studio";
const SEVEN_ZIP = "C:\\Program Files\\7-Zip\\7z.exe";

function parseSemver(v) {
  const clean = String(v || "0.0.0").replace(/^v/i, "").split("-")[0];
  const parts = clean.split(".").map((n) => parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isNewerVersion(remote, local) {
  const a = parseSemver(remote);
  const b = parseSemver(local);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

function httpsGetJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { "User-Agent": "osu-replay-studio-updater", Accept: "application/vnd.github+json" } },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(httpsGetJson(res.headers.location));
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          if (res.statusCode !== 200) return reject(new Error(`GitHub API HTTP ${res.statusCode}`));
          try { resolve(JSON.parse(text)); } catch (e) { reject(e); }
        });
      }
    );
    req.on("error", reject);
    req.setTimeout(10000, () => { req.destroy(new Error("Timeout")); });
  });
}

function downloadFile(url, destPath, onProgress) {
  return new Promise((resolve, reject) => {
    const doGet = (targetUrl, depth = 0) => {
      if (depth > 8) return reject(new Error("Too many redirects"));
      https.get(targetUrl, { headers: { "User-Agent": "osu-replay-studio-updater" } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return doGet(res.headers.location, depth + 1);
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Download HTTP ${res.statusCode}`));
        }
        const total = parseInt(res.headers["content-length"] || "0", 10);
        let received = 0;
        let lastPct = -1;
        const out = fs.createWriteStream(destPath);
        res.on("data", (chunk) => {
          received += chunk.length;
          if (total > 0) {
            const pct = Math.min(100, Math.round((received / total) * 100));
            if (pct !== lastPct) {
              lastPct = pct;
              onProgress(pct, received, total);
            }
          }
        });
        res.pipe(out);
        out.on("finish", () => out.close(() => resolve(destPath)));
        out.on("error", (err) => {
          try { fs.unlinkSync(destPath); } catch {}
          reject(err);
        });
      }).on("error", reject);
    };
    doGet(url);
  });
}

function extractZip(zipPath, destDir) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(destDir, { recursive: true });
    if (fs.existsSync(SEVEN_ZIP)) {
      execFile(SEVEN_ZIP, ["x", "-y", `-o${destDir}`, zipPath], (err) => (err ? reject(err) : resolve()));
    } else {
      const cmd = `Expand-Archive -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`;
      execFile("powershell", ["-NoProfile", "-Command", cmd], (err) => (err ? reject(err) : resolve()));
    }
  });
}

/**
 * YaytsePlayer-style seamless GitHub Releases auto-updater:
 * - Checks 5s after startup and every 20 minutes while running
 * - Prefers tiny fast OsuReplayStudio-Update.zip (replaces app.asar + relaunches in ~2s!)
 * - Falls back to OsuReplayStudio-Setup.exe /S /RELAUNCH if Update.zip is absent
 */
class AutoUpdater {
  constructor(currentVersion, opts = {}) {
    this.currentVersion = currentVersion;
    this.onEvent = opts.onEvent || (() => {});
    this.onQuitForInstall = opts.onQuitForInstall || null;
    this.isPackaged = Boolean(opts.isPackaged);
    this.appDir = opts.appDir || (this.isPackaged ? path.dirname(process.execPath) : process.cwd());
    this.exePath = opts.exePath || process.execPath;
    this.justUpdated = Boolean(opts.justUpdated);

    this.state = {
      status: "idle", // idle | check | fresh | found | load | ready | error
      currentVersion,
      ver: "",
      releaseNotes: "",
      releaseUrl: `https://github.com/${GITHUB_REPO}/releases`,
      downloadUrl: null,
      assetName: null,
      assetType: null, // "zip" | "exe"
      assetSize: 0,
      progress: -1,
      error: null,
      justUpdated: this.justUpdated,
    };

    // Start background watcher (5s after launch, then every 20m — exact YaytsePlayer cadence)
    this._timer = setTimeout(() => {
      this.checkForUpdates().catch(() => {});
      this._interval = setInterval(() => {
        if (this.state.status === "idle" || this.state.status === "fresh" || this.state.status === "error") {
          this.checkForUpdates().catch(() => {});
        }
      }, 20 * 60 * 1000);
    }, 5000);
  }

  dispose() {
    clearTimeout(this._timer);
    clearInterval(this._interval);
  }

  getState() {
    return { ...this.state };
  }

  emit() {
    this.onEvent("update", this.getState());
  }

  async checkForUpdates() {
    if (this.state.status === "load") return this.getState();
    this.state.status = "check";
    this.state.error = null;
    this.state.progress = -1;
    this.emit();

    try {
      const rel = await httpsGetJson(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`);
      const tag = String(rel.tag_name || "").replace(/^v/i, "");
      const assets = Array.isArray(rel.assets) ? rel.assets : [];

      // Prefer fast tiny Update.zip (just like YaytsePlayer!), fallback to Setup.exe
      const zipAsset = assets.find((a) => /update.*\.zip$/i.test(a.name));
      const exeAsset = assets.find((a) => /setup.*\.exe$/i.test(a.name)) || assets.find((a) => /\.exe$/i.test(a.name));
      const chosen = (this.isPackaged && zipAsset) ? zipAsset : (exeAsset || zipAsset);

      this.state.ver = tag || this.currentVersion;
      this.state.releaseNotes = rel.body || "";
      this.state.releaseUrl = rel.html_url || this.state.releaseUrl;
      this.state.downloadUrl = chosen ? chosen.browser_download_url : null;
      this.state.assetName = chosen ? chosen.name : null;
      this.state.assetType = chosen && /\.zip$/i.test(chosen.name) ? "zip" : "exe";
      this.state.assetSize = chosen ? chosen.size : 0;

      if (tag && isNewerVersion(tag, this.currentVersion) && this.state.downloadUrl) {
        this.state.status = "found";
      } else {
        this.state.status = "fresh";
      }
    } catch (err) {
      this.state.status = "error";
      this.state.error = err.message;
    }
    this.emit();
    return this.getState();
  }

  async downloadAndInstall() {
    if (!this.state.downloadUrl) await this.checkForUpdates();
    if (!this.state.downloadUrl) {
      throw new Error("Не найден файл обновления на GitHub");
    }

    this.state.status = "load";
    this.state.progress = 0;
    this.state.error = null;
    this.emit();

    const tmpRoot = path.join(os.tmpdir(), `OsuReplayStudio_upd_${Date.now()}`);
    fs.mkdirSync(tmpRoot, { recursive: true });
    const destFile = path.join(tmpRoot, this.state.assetName || "update.bin");

    try {
      await downloadFile(this.state.downloadUrl, destFile, (pct) => {
        this.state.progress = pct;
        this.emit();
      });

      this.state.progress = 100;
      this.state.status = "ready";
      this.emit();

      if (this.state.assetType === "zip" && this.isPackaged) {
        // 100% pure-VBS Win32 GUI updater (wscript.exe): ZERO cmd.exe, ZERO find.exe, ZERO Windows Terminal popup!
        const stageDir = path.join(tmpRoot, "stage");
        await extractZip(destFile, stageDir);

        const vbsPath = path.join(tmpRoot, "apply_update.vbs");
        const esc = (s) => String(s).replace(/"/g, '""');
        const pid = process.pid;
        const vbs = [
          "On Error Resume Next",
          'Set fso = CreateObject("Scripting.FileSystemObject")',
          'Set sh = CreateObject("WScript.Shell")',
          'Set wmi = GetObject("winmgmts:\\\\.\\root\\cimv2")',
          `pid = ${pid}`,
          `stageDir = "${esc(stageDir)}"`,
          `appDir = "${esc(this.appDir)}"`,
          `exePath = "${esc(this.exePath)}"`,
          `tmpRoot = "${esc(tmpRoot)}"`,
          "For i = 1 To 16",
          '  Set procs = wmi.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE ProcessId=" & pid)',
          "  If procs.Count = 0 Then Exit For",
          "  If i = 10 Then",
          "    For Each p In procs",
          "      p.Terminate()",
          "    Next",
          "  End If",
          "  WScript.Sleep 250",
          "Next",
          "WScript.Sleep 250",
          "For retry = 1 To 6",
          "  Err.Clear",
          "  fso.CopyFolder stageDir & \"\\*\", appDir & \"\\\", True",
          "  Err.Clear",
          "  fso.CopyFile stageDir & \"\\*\", appDir & \"\\\", True",
          "  If Err.Number = 0 Then Exit For",
          "  WScript.Sleep 350",
          "Next",
          'sh.Run """" & exePath & """ --updated", 1, False',
          "WScript.Sleep 1500",
          "fso.DeleteFolder tmpRoot, True",
        ].join("\r\n");
        fs.writeFileSync(vbsPath, "\ufeff" + vbs, "utf16le");

        const child = spawn("wscript.exe", ["//B", "//Nologo", vbsPath], {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        });
        child.unref();
      } else {
        // Silent Yaytse-style Setup.exe /S /RELAUNCH /DIR=...
        const args = this.isPackaged
          ? ["/S", "/RELAUNCH", `/DIR=${this.appDir}`]
          : [];
        const child = spawn(destFile, args, { detached: true, stdio: "ignore" });
        child.unref();
      }

      setTimeout(() => {
        if (typeof this.onQuitForInstall === "function") this.onQuitForInstall();
      }, 650);
      return this.getState();
    } catch (err) {
      this.state.status = "error";
      this.state.error = err.message;
      this.emit();
      throw err;
    }
  }
}

module.exports = { AutoUpdater, GITHUB_REPO };
