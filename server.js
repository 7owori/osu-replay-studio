const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { parseOsrHeader } = require("./lib/osr");
const { RenderManager, resolvePaths, PROJECT_ROOT } = require("./lib/danser");
const { AutoUpdater, GITHUB_REPO } = require("./lib/updater");
const APP_VERSION = require("./package.json").version || "1.0.0";

const LAZER_EXPORTS_DIR = "W:\\Osu!lazer\\exports";
const SEVEN_ZIP = "C:\\Program Files\\7-Zip\\7z.exe";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        const txt = Buffer.concat(chunks).toString("utf8");
        resolve(txt ? JSON.parse(txt) : {});
      } catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

function readRawBody(req, maxBytes = 200 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error("File too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function serveVideoRange(req, res, filePath) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Accept-Ranges": "bytes",
      "Content-Length": chunkSize,
      "Content-Type": "video/mp4",
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      "Content-Length": fileSize,
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
    });
    fs.createReadStream(filePath).pipe(res);
  }
}

function startServer(config = {}) {
  const paths = resolvePaths(config);
  const PUBLIC_DIR = path.join(PROJECT_ROOT, "public");
  const DATA_DIR = config.userDataDir || PROJECT_ROOT;
  const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
  const PRESET_FILE = path.join(DATA_DIR, "user_preset.json");

  fs.mkdirSync(paths.rendersDir, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const sseClients = new Set();
  function broadcast(event, data) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of sseClients) {
      try { res.write(payload); } catch { sseClients.delete(res); }
    }
  }

  const renderManager = new RenderManager(paths, (event, data) => broadcast(event, data));
  const updater = new AutoUpdater(APP_VERSION, {
    onEvent: broadcast,
    onQuitForInstall: config.onQuitForInstall,
    isPackaged: config.isPackaged,
    appDir: config.appDir,
    exePath: config.exePath,
    justUpdated: config.justUpdated,
  });

  function listReplays() {
    const dirs = [
      { dir: LAZER_EXPORTS_DIR, source: "lazer" },
      { dir: paths.osuReplaysDir, source: "stable" },
      { dir: UPLOADS_DIR, source: "uploaded" },
    ];
    const results = [];
    const seen = new Set();
    for (const { dir, source } of dirs) {
      if (!fs.existsSync(dir)) continue;
      let entries;
      try { entries = fs.readdirSync(dir); } catch { continue; }
      for (const name of entries) {
        if (!name.toLowerCase().endsWith(".osr")) continue;
        const full = path.join(dir, name);
        if (seen.has(full.toLowerCase())) continue;
        seen.add(full.toLowerCase());
        try {
          const info = parseOsrHeader(full);
          info.source = source;
          results.push(info);
        } catch {}
      }
    }
    results.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return results.slice(0, 100);
  }

  function listSkins() {
    const skins = [];
    if (fs.existsSync(paths.osuSkinsDir)) {
      for (const entry of fs.readdirSync(paths.osuSkinsDir, { withFileTypes: true })) {
        if (entry.isDirectory()) skins.push({ name: entry.name, source: "stable" });
      }
    }
    skins.sort((a, b) => a.name.localeCompare(b.name));
    const oskFiles = [];
    if (fs.existsSync(LAZER_EXPORTS_DIR)) {
      for (const name of fs.readdirSync(LAZER_EXPORTS_DIR)) {
        if (name.toLowerCase().endsWith(".osk")) {
          oskFiles.push({ name: path.basename(name, ".osk"), filePath: path.join(LAZER_EXPORTS_DIR, name) });
        }
      }
    }
    return { skins, oskFiles };
  }

  function listVideos() {
    if (!fs.existsSync(paths.rendersDir)) return [];
    const vids = [];
    for (const name of fs.readdirSync(paths.rendersDir)) {
      if (!name.toLowerCase().endsWith(".mp4")) continue;
      const full = path.join(paths.rendersDir, name);
      try {
        const st = fs.statSync(full);
        vids.push({
          name,
          filePath: full,
          sizeBytes: st.size,
          mtimeMs: st.mtimeMs,
          createdAt: st.mtime.toISOString(),
          url: `/renders/${encodeURIComponent(name)}`,
        });
      } catch {}
    }
    vids.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return vids;
  }

  function extractOsk(oskPath, skinName) {
    return new Promise((resolve, reject) => {
      const safeName = skinName.replace(/[<>:"/\\|?*]/g, "_").trim();
      const targetDir = path.join(paths.osuSkinsDir, safeName);
      fs.mkdirSync(targetDir, { recursive: true });
      if (fs.existsSync(SEVEN_ZIP)) {
        execFile(SEVEN_ZIP, ["x", "-y", `-o${targetDir}`, oskPath], (err) => {
          if (err) reject(err); else resolve(safeName);
        });
      } else {
        // Fallback to PowerShell Expand-Archive
        const psCmd = `Expand-Archive -Path '${oskPath.replace(/'/g, "''")}' -DestinationPath '${targetDir.replace(/'/g, "''")}' -Force`;
        execFile("powershell", ["-NoProfile", "-Command", psCmd], (err) => {
          if (err) reject(err); else resolve(safeName);
        });
      }
    });
  }

  const bgCache = new Map();
  function findBeatmapBackground(titleHint, md5) {
    const key = (md5 || titleHint || "").toLowerCase();
    if (bgCache.has(key)) return bgCache.get(key);
    let foundPath = null;
    try {
      if (fs.existsSync(paths.osuSongsDir) && titleHint) {
        // Extract artist - title prefix before '(' or '['
        const clean = titleHint.split("(")[0].split("[")[0].trim().toLowerCase();
        const tokens = clean.split(/[\s\-_']+/).filter((t) => t.length >= 3);
        const dirs = fs.readdirSync(paths.osuSongsDir, { withFileTypes: true });
        let bestDir = null;
        let bestScore = 0;
        for (const d of dirs) {
          if (!d.isDirectory()) continue;
          const dn = d.name.toLowerCase();
          let score = 0;
          for (const tok of tokens) {
            if (dn.includes(tok)) score++;
          }
          if (score > bestScore) {
            bestScore = score;
            bestDir = d.name;
          }
        }
        if (bestDir && bestScore >= Math.min(2, tokens.length)) {
          const fullDir = path.join(paths.osuSongsDir, bestDir);
          const entries = fs.readdirSync(fullDir);
          // Parse first .osu file's [Events] background line
          const osuFile = entries.find((f) => f.toLowerCase().endsWith(".osu"));
          if (osuFile) {
            const txt = fs.readFileSync(path.join(fullDir, osuFile), "utf8");
            const m = txt.match(/0,0,"([^"]+\.(?:jpg|jpeg|png|webp))"/i);
            if (m) {
              const cand = path.join(fullDir, m[1]);
              if (fs.existsSync(cand)) foundPath = cand;
            }
          }
          if (!foundPath) {
            const img = entries.find((f) => /\.(jpg|jpeg|png|webp)$/i.test(f));
            if (img) foundPath = path.join(fullDir, img);
          }
        }
      }
    } catch {}
    bgCache.set(key, foundPath);
    return foundPath;
  }

  const server = http.createServer(async (req, res) => {
    const parsed = new URL(req.url, "http://127.0.0.1");
    const pathname = parsed.pathname;

    try {
      if (req.method === "GET" && pathname === "/api/beatmap-bg") {
        const title = parsed.searchParams.get("title") || "";
        const md5 = parsed.searchParams.get("md5") || "";
        const bgPath = findBeatmapBackground(title, md5);
        if (!bgPath || !fs.existsSync(bgPath)) {
          res.writeHead(404);
          res.end();
          return;
        }
        const ext = path.extname(bgPath).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME[ext] || "image/jpeg", "Cache-Control": "max-age=3600" });
        fs.createReadStream(bgPath).pipe(res);
        return;
      }
      if (req.method === "GET" && pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });
        res.write(`event: status\ndata: ${JSON.stringify(renderManager.getStatus())}\n\n`);
        res.write(`event: update\ndata: ${JSON.stringify(updater.getState())}\n\n`);
        sseClients.add(res);
        req.on("close", () => sseClients.delete(res));
        return;
      }

      if (req.method === "GET" && pathname === "/api/info") {
        let preset = null;
        if (fs.existsSync(PRESET_FILE)) {
          try { preset = JSON.parse(fs.readFileSync(PRESET_FILE, "utf8")); } catch {}
        }
        return sendJson(res, 200, {
          version: APP_VERSION,
          githubRepo: GITHUB_REPO,
          danserReady: fs.existsSync(paths.danserExe),
          dbReady: fs.existsSync(path.join(paths.danserDir, "danser.db")),
          songsDir: paths.osuSongsDir,
          skinsDir: paths.osuSkinsDir,
          defaultFallbackSkin: paths.defaultFallbackSkin,
          rendersDir: paths.rendersDir,
          lazerExportsDir: LAZER_EXPORTS_DIR,
          status: renderManager.getStatus(),
          update: updater.getState(),
          preset,
        });
      }

      if (req.method === "GET" && pathname === "/api/update") {
        return sendJson(res, 200, updater.getState());
      }

      if (req.method === "POST" && pathname === "/api/update/check") {
        const st = await updater.checkForUpdates();
        return sendJson(res, 200, st);
      }

      if (req.method === "POST" && pathname === "/api/update/install") {
        updater.downloadAndInstall().catch(() => {});
        return sendJson(res, 200, updater.getState());
      }

      if (req.method === "GET" && pathname === "/api/replays") {
        return sendJson(res, 200, { replays: listReplays() });
      }

      if (req.method === "POST" && pathname === "/api/upload-osr") {
        const rawName = decodeURIComponent(req.headers["x-filename"] || `replay_${Date.now()}.osr`);
        const safeName = path.basename(rawName).replace(/[<>:"/\\|?*]/g, "_");
        const finalName = safeName.toLowerCase().endsWith(".osr") ? safeName : `${safeName}.osr`;
        const buf = await readRawBody(req, 30 * 1024 * 1024);
        const outPath = path.join(UPLOADS_DIR, finalName);
        fs.writeFileSync(outPath, buf);
        const info = parseOsrHeader(outPath);
        info.source = "uploaded";
        return sendJson(res, 200, { replay: info });
      }

      if (req.method === "GET" && pathname === "/api/skins") {
        return sendJson(res, 200, listSkins());
      }

      if (req.method === "POST" && pathname === "/api/import-osk") {
        const ct = req.headers["content-type"] || "";
        if (ct.includes("application/json")) {
          const { filePath } = await readJsonBody(req);
          if (!filePath || !fs.existsSync(filePath)) return sendJson(res, 400, { error: "OSK file not found" });
          const skinName = await extractOsk(filePath, path.basename(filePath, ".osk"));
          return sendJson(res, 200, { skinName, ...listSkins() });
        } else {
          const rawName = decodeURIComponent(req.headers["x-filename"] || `skin_${Date.now()}.osk`);
          const base = path.basename(rawName, ".osk");
          const buf = await readRawBody(req, 200 * 1024 * 1024);
          const tmpOsk = path.join(UPLOADS_DIR, `${base.replace(/[<>:"/\\|?*]/g, "_")}.osk`);
          fs.writeFileSync(tmpOsk, buf);
          const skinName = await extractOsk(tmpOsk, base);
          try { fs.unlinkSync(tmpOsk); } catch {}
          return sendJson(res, 200, { skinName, ...listSkins() });
        }
      }

      if (req.method === "POST" && pathname === "/api/preset") {
        const body = await readJsonBody(req);
        fs.writeFileSync(PRESET_FILE, JSON.stringify(body, null, 2), "utf8");
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === "POST" && pathname === "/api/render") {
        const body = await readJsonBody(req);
        if (!body.replayPath) return sendJson(res, 400, { error: "replayPath is required" });
        if (body.options) {
          try { fs.writeFileSync(PRESET_FILE, JSON.stringify(body.options, null, 2), "utf8"); } catch {}
        }
        const status = renderManager.startRender(body.replayPath, body.options || {});
        return sendJson(res, 200, status);
      }

      if (req.method === "POST" && pathname === "/api/render/cancel") {
        return sendJson(res, 200, { ok: renderManager.cancel() });
      }

      if (req.method === "POST" && pathname === "/api/preview-frame") {
        const body = await readJsonBody(req);
        if (!body.replayPath) return sendJson(res, 400, { error: "replayPath is required" });
        await renderManager.renderPreviewFrame(body.replayPath, body.options || {}, body.timeSec ?? 45);
        return sendJson(res, 200, { ok: true, url: `/api/preview-image?t=${Date.now()}` });
      }

      if (req.method === "GET" && pathname === "/api/preview-image") {
        if (!fs.existsSync(paths.previewImagePath)) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
        fs.createReadStream(paths.previewImagePath).pipe(res);
        return;
      }

      if (req.method === "GET" && pathname === "/api/videos") {
        return sendJson(res, 200, { videos: listVideos() });
      }

      if (req.method === "DELETE" && pathname.startsWith("/api/videos/")) {
        const name = path.basename(decodeURIComponent(pathname.slice("/api/videos/".length)));
        const full = path.join(paths.rendersDir, name);
        if (fs.existsSync(full)) fs.unlinkSync(full);
        return sendJson(res, 200, { ok: true, videos: listVideos() });
      }

      if (req.method === "POST" && pathname === "/api/open-folder") {
        const body = await readJsonBody(req);
        if (body.filePath && fs.existsSync(body.filePath)) {
          execFile("explorer.exe", [`/select,${body.filePath}`], () => {});
        } else {
          execFile("explorer.exe", [paths.rendersDir], () => {});
        }
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === "POST" && pathname === "/api/open-file") {
        const body = await readJsonBody(req);
        if (body.filePath && fs.existsSync(body.filePath)) {
          execFile("cmd.exe", ["/c", "start", "", body.filePath], { windowsHide: true }, () => {});
        }
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === "POST" && pathname === "/api/reindex-db") {
        execFile(paths.danserExe, ["-noupdatecheck", "-id=999999999"], { cwd: paths.danserDir, windowsHide: true }, () => {
          broadcast("db_reindexed", { ok: true });
        });
        return sendJson(res, 200, { started: true });
      }

      if (req.method === "GET" && pathname.startsWith("/renders/")) {
        const name = path.basename(decodeURIComponent(pathname.slice("/renders/".length)));
        return serveVideoRange(req, res, path.join(paths.rendersDir, name));
      }

      let relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const staticFile = path.join(PUBLIC_DIR, path.normalize(relPath));
      if (!staticFile.startsWith(PUBLIC_DIR) || !fs.existsSync(staticFile) || fs.statSync(staticFile).isDirectory()) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(staticFile).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(staticFile).pipe(res);
    } catch (err) {
      sendJson(res, 500, { error: err.message || String(err) });
    }
  });

  const preferredPort = config.port ?? Number(process.env.PORT || 47291);
  return new Promise((resolve, reject) => {
    server.once("error", (err) => {
      if (err.code === "EADDRINUSE" && preferredPort !== 0) {
        server.listen(0, "127.0.0.1", () => {
          const port = server.address().port;
          resolve({ server, port, renderManager, updater, paths });
        });
      } else {
        reject(err);
      }
    });
    server.listen(preferredPort, "127.0.0.1", () => {
      const port = server.address().port;
      resolve({ server, port, renderManager, updater, paths });
    });
  });
}

if (require.main === module) {
  startServer().then(({ port }) => {
    console.log(`OsuReplayStudio running at http://127.0.0.1:${port}`);
  });
}

module.exports = { startServer };
