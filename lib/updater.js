const fs = require("fs");
const os = require("os");
const path = require("path");
const https = require("https");
const { spawn } = require("child_process");

const GITHUB_REPO = "7owori/osu-replay-studio";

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
          if (res.statusCode !== 200) {
            return reject(new Error(`GitHub API HTTP ${res.statusCode}`));
          }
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

class AutoUpdater {
  constructor(currentVersion, onEvent, onQuitForInstall) {
    this.currentVersion = currentVersion;
    this.onEvent = onEvent;
    this.onQuitForInstall = onQuitForInstall;
    this.state = {
      status: "idle", // idle | checking | up-to-date | available | downloading | ready | error
      currentVersion,
      latestVersion: null,
      releaseNotes: "",
      releaseUrl: `https://github.com/${GITHUB_REPO}/releases`,
      downloadUrl: null,
      assetName: null,
      assetSize: 0,
      progress: 0,
      downloadedPath: null,
      error: null,
    };
  }

  getState() {
    return { ...this.state };
  }

  emit() {
    this.onEvent("update", this.getState());
  }

  async checkForUpdates() {
    if (this.state.status === "downloading") return this.getState();
    this.state.status = "checking";
    this.state.error = null;
    this.emit();

    try {
      const rel = await httpsGetJson(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`);
      const tag = String(rel.tag_name || "").replace(/^v/i, "");
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const exeAsset = assets.find((a) => /setup.*\.exe$/i.test(a.name)) || assets.find((a) => /\.exe$/i.test(a.name));

      this.state.latestVersion = tag || this.currentVersion;
      this.state.releaseNotes = rel.body || "";
      this.state.releaseUrl = rel.html_url || this.state.releaseUrl;
      this.state.downloadUrl = exeAsset ? exeAsset.browser_download_url : null;
      this.state.assetName = exeAsset ? exeAsset.name : null;
      this.state.assetSize = exeAsset ? exeAsset.size : 0;

      if (tag && isNewerVersion(tag, this.currentVersion) && this.state.downloadUrl) {
        this.state.status = "available";
      } else {
        this.state.status = "up-to-date";
      }
    } catch (err) {
      this.state.status = "error";
      this.state.error = err.message;
    }
    this.emit();
    return this.getState();
  }

  async downloadAndInstall() {
    if (!this.state.downloadUrl) {
      await this.checkForUpdates();
    }
    if (!this.state.downloadUrl) {
      throw new Error("Не найден файл установщика в последнем релизе GitHub");
    }
    this.state.status = "downloading";
    this.state.progress = 0;
    this.state.error = null;
    this.emit();

    const dest = path.join(os.tmpdir(), this.state.assetName || `ordr-studio-update-${Date.now()}.exe`);
    try {
      await downloadFile(this.state.downloadUrl, dest, (pct) => {
        this.state.progress = pct;
        this.emit();
      });
      this.state.downloadedPath = dest;
      this.state.status = "ready";
      this.state.progress = 100;
      this.emit();

      // Launch NSIS installer detached and quit current app so files can be replaced cleanly
      const child = spawn(dest, [], { detached: true, stdio: "ignore" });
      child.unref();

      setTimeout(() => {
        if (typeof this.onQuitForInstall === "function") {
          this.onQuitForInstall();
        }
      }, 600);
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
