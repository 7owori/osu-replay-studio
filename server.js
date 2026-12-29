const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { parseOsrHeader } = require("./lib/osr");
const { RenderManager, resolvePaths, PROJECT_ROOT, exactEngineDiffCache, applyExactCalibration } = require("./lib/danser");
const { getReplaySimulation, getLocalBeatmapRecords, parseSkinIni, findSkinSprite, findSkinAudio, lookupBeatmapMetaMap, searchBeatmapMd5Set } = require("./lib/replay-sim");
const { fetchOnlineBundle, IMG_DIR } = require("./lib/osu-web");
const { AutoUpdater, GITHUB_REPO } = require("./lib/updater");
const APP_VERSION = require("./package.json").version || "2.1.0";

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
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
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

function openInExplorerFallback(targetPath, rendersDir) {
  fs.mkdirSync(rendersDir, { recursive: true });
  const norm = targetPath ? path.resolve(targetPath) : path.resolve(rendersDir);
  if (fs.existsSync(norm) && !fs.statSync(norm).isDirectory()) {
    execFile("explorer.exe", ["/select,", norm], () => {});
  } else {
    execFile("explorer.exe", [fs.existsSync(norm) ? norm : path.resolve(rendersDir)], () => {});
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

  const OSU_DATA_R_DIR = path.join(process.env.LOCALAPPDATA, "osu!", "Data", "r");
  let dataRIndex = null; // cached sorted [{ name, md5, ts }] from osu!\Data\r
  let dataRIndexTime = 0;

  function getDataRIndex(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && dataRIndex && now - dataRIndexTime < 60000) return dataRIndex;
    const list = [];
    if (fs.existsSync(OSU_DATA_R_DIR)) {
      try {
        const entries = fs.readdirSync(OSU_DATA_R_DIR);
        for (let i = 0; i < entries.length; i++) {
          const name = entries[i];
          if (!name.endsWith(".osr")) continue;
          const dash = name.indexOf("-");
          if (dash !== 32) continue;
          const md5 = name.slice(0, 32).toLowerCase();
          const tsStr = name.slice(33, -4);
          const ts = Number(tsStr) || 0;
          list.push({ name, md5, ts });
        }
        list.sort((a, b) => b.ts - a.ts);
      } catch {}
    }
    dataRIndex = list;
    dataRIndexTime = now;
    return list;
  }

  function listReplays({ source = "all", q = "", limit = 160, refresh = false } = {}) {
    const query = String(q || "").trim().toLowerCase();
    const results = [];
    const seen = new Set();

    const addFromDir = (dir, srcTag) => {
      if (!fs.existsSync(dir)) return;
      let entries;
      try { entries = fs.readdirSync(dir); } catch { return; }
      for (const name of entries) {
        if (!name.toLowerCase().endsWith(".osr")) continue;
        const full = path.join(dir, name);
        if (seen.has(full.toLowerCase())) continue;
        seen.add(full.toLowerCase());
        try {
          const info = parseOsrHeader(full);
          info.source = srcTag;
          results.push(info);
        } catch {}
      }
    };

    if (source === "all" || source === "lazer") {
      addFromDir(LAZER_EXPORTS_DIR, "lazer");
      addFromDir(UPLOADS_DIR, "uploaded");
    }

    if (source === "all" || source === "stable") {
      addFromDir(paths.osuReplaysDir, "stable");

      // Fast indexed scan of osu!\Data\r (handles 15,000+ local scores in <40ms!)
      const idx = getDataRIndex(refresh);
      let candidates;
      if (query) {
        const md5Matches = searchBeatmapMd5Set(paths.danserDir, query);
        candidates = [];
        for (let i = 0; i < idx.length && candidates.length < 250; i++) {
          if (md5Matches.has(idx[i].md5)) candidates.push(idx[i]);
        }
        // Also scan latest 150 in case user searched by player/mod (e.g. "HR", "DT", "owori")
        for (let i = 0; i < Math.min(idx.length, 150) && candidates.length < 320; i++) {
          if (!md5Matches.has(idx[i].md5)) candidates.push(idx[i]);
        }
      } else {
        candidates = idx.slice(0, source === "stable" ? 180 : 120);
      }

      for (const item of candidates) {
        const full = path.join(OSU_DATA_R_DIR, item.name);
        if (seen.has(full.toLowerCase())) continue;
        seen.add(full.toLowerCase());
        try {
          const info = parseOsrHeader(full);
          info.source = "stable";
          results.push(info);
        } catch {}
      }
    }

    // Resolve beatmap titles from danser.db for all replays whose filename is <md5>-<ticks>.osr
    const needTitleMd5s = [];
    for (const r of results) {
      if (/^[0-9a-f]{32}-\d+$/i.test(r.title) && r.beatmapMd5) {
        needTitleMd5s.push(r.beatmapMd5);
      }
    }
    if (needTitleMd5s.length) {
      const titleMap = lookupBeatmapMetaMap(paths.danserDir, needTitleMd5s);
      for (const r of results) {
        const resolved = titleMap.get((r.beatmapMd5 || "").toLowerCase());
        if (resolved && /^[0-9a-f]{32}-\d+$/i.test(r.title)) {
          r.title = resolved;
        }
      }
    }

    // Filter out orphaned Data/r replays whose beatmap isn't installed locally
    let filtered = results.filter((r) => !/^[0-9a-f]{32}-\d+$/i.test(r.title));

    if (query) {
      filtered = filtered.filter((r) =>
        r.title.toLowerCase().includes(query) ||
        r.player.toLowerCase().includes(query) ||
        (r.mods || []).join("").toLowerCase().includes(query)
      );
    }

    // Sort newest played first (using real .osr playedAt timestamp!)
    filtered.sort((a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime());
    return {
      replays: filtered.slice(0, limit),
      counts: {
        stableTotal: getDataRIndex(false).length,
      },
    };
  }

  function listSkins() {
    const skins = [];
    if (fs.existsSync(paths.osuSkinsDir)) {
      for (const entry of fs.readdirSync(paths.osuSkinsDir, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.name.startsWith("_osustudio_")) {
          skins.push({ name: entry.name, source: "stable" });
        }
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
        const psCmd = `Expand-Archive -Path '${oskPath.replace(/'/g, "''")}' -DestinationPath '${targetDir.replace(/'/g, "''")}' -Force`;
        execFile("powershell", ["-NoProfile", "-Command", psCmd], (err) => {
          if (err) reject(err); else resolve(safeName);
        });
      }
    });
  }

  const server = http.createServer(async (req, res) => {
    const parsed = new URL(req.url, "http://127.0.0.1");
    const pathname = parsed.pathname;

    try {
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
          engineReady: fs.existsSync(paths.danserExe),
          dbReady: fs.existsSync(path.join(paths.danserDir, "danser.db")),
          songsDir: paths.osuSongsDir,
          skinsDir: paths.osuSkinsDir,
          defaultFallbackSkin: paths.defaultFallbackSkin,
          rendersDir: paths.rendersDir,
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
        const source = parsed.searchParams.get("source") || "all";
        const q = parsed.searchParams.get("q") || "";
        const refresh = parsed.searchParams.get("refresh") === "1";
        return sendJson(res, 200, listReplays({ source, q, refresh }));
      }

      // Fast <50ms real replay simulation data + cached 2026-07-06 exact SR/PP + real local beatmap records!
      if (req.method === "GET" && pathname === "/api/replay-data") {
        const rp = parsed.searchParams.get("path") || "";
        if (!rp || !fs.existsSync(rp)) return sendJson(res, 404, { error: "Replay not found" });
        let sim = getReplaySimulation(rp, paths.danserDir, paths.osuSongsDir);
        const cacheKey = `${sim.meta.beatmapMd5}|${(sim.meta.mods || []).join(",")}|${sim.meta.isLazer ? 1 : 0}`;
        const cachedExact = exactEngineDiffCache.get(cacheKey);
        if (cachedExact) sim = applyExactCalibration(sim, cachedExact);
        const localRecords = getLocalBeatmapRecords(sim.meta.beatmapMd5, rp, [LAZER_EXPORTS_DIR, paths.osuReplaysDir, UPLOADS_DIR]);
        return sendJson(res, 200, {
          meta: { ...sim.meta, bgPath: undefined, audioPath: undefined, exactCalibrated: Boolean(cachedExact) },
          localRecords,
          bpmPoints: sim.bpmPoints,
          aimStrains: sim.aimStrains,
          speedStrains: sim.speedStrains,
          readingStrains: sim.readingStrains,
          k1Events: sim.k1Events,
          k2Events: sim.k2Events,
          hitResults: sim.hitResults,
          hitObjects: sim.hitObjects,
          previewCursor: sim.previewCursor,
        });
      }

      // Async exact 2026-07-06 SR & PP probe matching osu.ppy.sh to the exact decimal (cached!)
      if (req.method === "GET" && pathname === "/api/replay-exact-pp") {
        const rp = parsed.searchParams.get("path") || "";
        if (!rp || !fs.existsSync(rp)) return sendJson(res, 404, { error: "Replay not found" });
        const exact = await renderManager.probeExactDiff(rp);
        return sendJson(res, 200, exact || {});
      }

      // Async public osu.ppy.sh data for Intro Cards & Online Leaderboard (cached, non-blocking!)
      if (req.method === "GET" && pathname === "/api/osu-online") {
        const rp = parsed.searchParams.get("path") || "";
        if (!rp || !fs.existsSync(rp)) return sendJson(res, 404, { error: "Replay not found" });
        const sim = getReplaySimulation(rp, paths.danserDir, paths.osuSongsDir);
        const toAssetUrl = (fp) => (fp ? `/api/osu-asset?file=${encodeURIComponent(path.basename(fp))}` : "");
        const bundle = await fetchOnlineBundle({
          playerName: sim.meta.player,
          beatmapId: sim.meta.beatmapId,
          ffmpegExe: paths.ffmpegExe,
          withScoreAvatars: true,
        });
        return sendJson(res, 200, {
          player: bundle.player
            ? {
                ...bundle.player,
                avatarPath: undefined,
                coverPath: undefined,
                avatarUrl: toAssetUrl(bundle.player.avatarPath) || bundle.player.avatarUrl,
                coverUrl: toAssetUrl(bundle.player.coverPath) || bundle.player.coverUrl,
              }
            : null,
          beatmap: bundle.beatmap
            ? {
                ...bundle.beatmap,
                coverPath: undefined,
                mapperAvatarPath: undefined,
                coverUrl: toAssetUrl(bundle.beatmap.coverPath) || bundle.beatmap.coverUrl,
                mapperAvatarUrl: toAssetUrl(bundle.beatmap.mapperAvatarPath) || bundle.beatmap.mapperAvatarUrl,
              }
            : null,
          onlineScores: (bundle.onlineScores || []).map((s) => ({
            ...s,
            avatarPath: undefined,
            avatarUrl: toAssetUrl(s.avatarPath) || s.avatarUrl,
          })),
        });
      }

      // Serve cached osu.ppy.sh images (avatars/covers) safely to the preview canvas
      if (req.method === "GET" && pathname === "/api/osu-asset") {
        const file = path.basename(parsed.searchParams.get("file") || "");
        if (!file || !/^[a-f0-9]+\.(png|jpg|jpeg)$/i.test(file)) { res.writeHead(400); res.end(); return; }
        const full = path.join(IMG_DIR, file);
        if (!fs.existsSync(full)) { res.writeHead(404); res.end(); return; }
        const ext = path.extname(full).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME[ext] || "image/png", "Cache-Control": "max-age=86400" });
        fs.createReadStream(full).pipe(res);
        return;
      }

      // Serve exact beatmap audio with HTTP Range support for Rewind-style preview!
      if (req.method === "GET" && pathname === "/api/replay-audio") {
        const rp = parsed.searchParams.get("path") || "";
        if (!rp || !fs.existsSync(rp)) { res.writeHead(404); res.end(); return; }
        const sim = getReplaySimulation(rp, paths.danserDir, paths.osuSongsDir);
        const audioPath = sim.meta.audioPath;
        if (!audioPath || !fs.existsSync(audioPath)) { res.writeHead(404); res.end(); return; }
        const stat = fs.statSync(audioPath);
        const total = stat.size;
        const ext = path.extname(audioPath).toLowerCase();
        const ct = MIME[ext] || "audio/mpeg";
        const range = req.headers.range;
        if (range) {
          const m = range.match(/bytes=(\d+)-(\d*)/);
          if (m) {
            const start = parseInt(m[1], 10);
            const end = m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
            const chunkSize = Math.max(0, end - start + 1);
            res.writeHead(206, {
              "Content-Range": `bytes ${start}-${end}/${total}`,
              "Accept-Ranges": "bytes",
              "Content-Length": chunkSize,
              "Content-Type": ct,
              "Cache-Control": "max-age=3600",
            });
            fs.createReadStream(audioPath, { start, end }).pipe(res);
            return;
          }
        }
        res.writeHead(200, {
          "Content-Type": ct,
          "Content-Length": total,
          "Accept-Ranges": "bytes",
          "Cache-Control": "max-age=3600",
        });
        fs.createReadStream(audioPath).pipe(res);
        return;
      }

      // Serve exact beatmap background for instant preview
      if (req.method === "GET" && pathname === "/api/replay-bg") {
        const rp = parsed.searchParams.get("path") || "";
        if (!rp || !fs.existsSync(rp)) { res.writeHead(404); res.end(); return; }
        const sim = getReplaySimulation(rp, paths.danserDir, paths.osuSongsDir);
        const bgPath = sim.meta.bgPath;
        if (!bgPath || !fs.existsSync(bgPath)) { res.writeHead(404); res.end(); return; }
        const ext = path.extname(bgPath).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME[ext] || "image/jpeg", "Cache-Control": "max-age=3600" });
        fs.createReadStream(bgPath).pipe(res);
        return;
      }

      // Single-skin metadata, sprites & hitsounds for true Rewind-style preview
      if (req.method === "GET" && pathname === "/api/skin-info") {
        const skin = parsed.searchParams.get("skin") || "default";
        const skinDir = skin !== "default" ? path.join(paths.osuSkinsDir, skin) : null;
        const ini = parseSkinIni(skinDir);
        const wanted = [
          "hitcircle", "hitcircleoverlay", "approachcircle", "cursor", "cursortrail",
          "sliderb0", "sliderfollowcircle", "reversearrow", "followpoint",
          "hit100", "hit50", "hit0", "scorebar-bg",
          "ranking-X", "ranking-XH", "ranking-S", "ranking-SH", "ranking-A", "ranking-B", "ranking-C", "ranking-D",
        ];
        const sprites = {};
        if (skinDir) {
          for (const name of wanted) {
            const p = findSkinSprite(skinDir, null, name);
            if (p) {
              sprites[name] = `/api/skin-sprite?skin=${encodeURIComponent(skin)}&name=${encodeURIComponent(name)}`;
            }
          }
          const prefix = (ini.hitCirclePrefix || "default").replace(/\\/g, "/");
          for (let d = 0; d <= 9; d++) {
            const base = `${prefix}-${d}`;
            const p = findSkinSprite(skinDir, null, base) || findSkinSprite(skinDir, null, `default-${d}`);
            if (p) {
              const rel = path.relative(skinDir, p).replace(/\\/g, "/").replace(/@2x\.png$|\.png$/i, "");
              sprites[`d${d}`] = `/api/skin-sprite?skin=${encodeURIComponent(skin)}&name=${encodeURIComponent(rel)}`;
            }
          }
        }
        const hasSkinBorder = Boolean(sprites["scorebar-bg"]);
        const hasHitAudio = Boolean(skinDir && findSkinAudio(skinDir, ["normal-hitnormal", "soft-hitnormal", "drum-hitnormal"]));
        const hasMissAudio = Boolean(skinDir && findSkinAudio(skinDir, ["combobreak"]));
        return sendJson(res, 200, { ...ini, hasSkinBorder, hasHitAudio, hasMissAudio, sprites });
      }

      if (req.method === "GET" && pathname === "/api/skin-sprite") {
        const skin = parsed.searchParams.get("skin") || "default";
        const name = (parsed.searchParams.get("name") || "").replace(/[^a-zA-Z0-9_/-]/g, "").replace(/\.\./g, "");
        if (!name || skin === "default") { res.writeHead(404); res.end(); return; }
        const skinDir = path.join(paths.osuSkinsDir, skin);
        const p = findSkinSprite(skinDir, null, name);
        if (!p || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "max-age=600" });
        fs.createReadStream(p).pipe(res);
        return;
      }

      if (req.method === "GET" && pathname === "/api/skin-audio") {
        const skin = parsed.searchParams.get("skin") || "default";
        const kind = parsed.searchParams.get("kind") || "hit";
        if (skin === "default") { res.writeHead(404); res.end(); return; }
        const skinDir = path.join(paths.osuSkinsDir, skin);
        const names = kind === "miss"
          ? ["combobreak"]
          : ["normal-hitnormal", "soft-hitnormal", "drum-hitnormal"];
        const p = findSkinAudio(skinDir, names);
        if (!p || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
        const ext = path.extname(p).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME[ext] || "audio/ogg", "Cache-Control": "max-age=600" });
        fs.createReadStream(p).pipe(res);
        return;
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
        if (!fs.existsSync(paths.previewImagePath)) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
        fs.createReadStream(paths.previewImagePath).pipe(res);
        return;
      }

      if (req.method === "POST" && pathname === "/api/open-folder") {
        const body = await readJsonBody(req);
        const target = body.filePath && fs.existsSync(body.filePath) ? body.filePath : paths.rendersDir;
        fs.mkdirSync(paths.rendersDir, { recursive: true });
        if (typeof config.onShowInFolder === "function") {
          config.onShowInFolder(target);
        } else {
          openInExplorerFallback(target, paths.rendersDir);
        }
        return sendJson(res, 200, { ok: true, path: target });
      }

      if (req.method === "POST" && pathname === "/api/open-file") {
        const body = await readJsonBody(req);
        if (body.filePath && fs.existsSync(body.filePath)) {
          if (typeof config.onOpenFile === "function") {
            config.onOpenFile(body.filePath);
          } else {
            execFile("cmd.exe", ["/c", "start", "", path.resolve(body.filePath)], { windowsHide: true }, () => {});
          }
        }
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === "POST" && pathname === "/api/reindex-db") {
        execFile(paths.danserExe, ["-noupdatecheck", "-id=999999999"], { cwd: paths.danserDir, windowsHide: true }, () => {
          broadcast("db_reindexed", { ok: true });
        });
        return sendJson(res, 200, { started: true });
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
    console.log(`osu! Studio running at http://127.0.0.1:${port}`);
  });
}

module.exports = { startServer };
