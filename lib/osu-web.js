const fs = require("fs");
const os = require("os");
const path = require("path");
const https = require("https");
const crypto = require("crypto");
const { execFile } = require("child_process");

const CACHE_DIR = path.join(os.tmpdir(), "osustudio_webcache");
const IMG_DIR = path.join(CACHE_DIR, "img");
const JSON_DIR = path.join(CACHE_DIR, "json");

const memUserCache = new Map();
const memBeatmapCache = new Map();

function ensureDirs() {
  try {
    fs.mkdirSync(IMG_DIR, { recursive: true });
    fs.mkdirSync(JSON_DIR, { recursive: true });
  } catch {}
}

function httpsGetBuffer(url, timeoutMs = 8000, redirects = 4) {
  return new Promise((resolve, reject) => {
    if (!url || !/^https?:\/\//i.test(url)) return reject(new Error("Invalid URL"));
    const req = https.get(
      url,
      {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          Accept: "text/html,application/json,image/*,*/*;q=0.8",
        },
      },
      (resp) => {
        if (resp.statusCode >= 300 && resp.statusCode < 400 && resp.headers.location && redirects > 0) {
          resp.resume();
          try {
            const nextUrl = new URL(resp.headers.location, url).toString();
            return httpsGetBuffer(nextUrl, timeoutMs, redirects - 1).then(resolve, reject);
          } catch (e) {
            return reject(e);
          }
        }
        const chunks = [];
        resp.on("data", (c) => chunks.push(c));
        resp.on("end", () => {
          resolve({
            status: resp.statusCode || 0,
            contentType: String(resp.headers["content-type"] || ""),
            buf: Buffer.concat(chunks),
          });
        });
      }
    );
    req.on("error", reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      reject(new Error("timeout"));
    });
  });
}

function decodeHtmlEntities(s) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#039;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function isGdiCompatibleImage(buf) {
  if (!buf || buf.length < 12) return false;
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // GIF
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return true;
  // BMP
  if (buf[0] === 0x42 && buf[1] === 0x4d) return true;
  return false;
}

function convertToPngViaFfmpeg(ffmpegExe, srcPath, dstPath) {
  return new Promise((resolve) => {
    if (!ffmpegExe || !fs.existsSync(ffmpegExe)) return resolve(false);
    execFile(
      ffmpegExe,
      ["-y", "-loglevel", "error", "-i", srcPath, "-frames:v", "1", dstPath],
      { windowsHide: true, timeout: 6000 },
      (err) => resolve(!err && fs.existsSync(dstPath) && fs.statSync(dstPath).size > 100)
    );
  });
}

async function cacheImage(url, ffmpegExe = null, timeoutMs = 5500) {
  if (!url || !/^https?:\/\//i.test(url)) return "";
  ensureDirs();
  const hash = crypto.createHash("sha1").update(url).digest("hex");
  const pngPath = path.join(IMG_DIR, `${hash}.png`);
  const jpgPath = path.join(IMG_DIR, `${hash}.jpg`);
  if (fs.existsSync(pngPath) && fs.statSync(pngPath).size > 100) return pngPath;
  if (fs.existsSync(jpgPath) && fs.statSync(jpgPath).size > 100) return jpgPath;

  try {
    const resp = await httpsGetBuffer(url, timeoutMs);
    if (resp.status !== 200 || resp.buf.length < 100) return "";
    if (isGdiCompatibleImage(resp.buf)) {
      const isPng = resp.buf[0] === 0x89;
      const outPath = isPng ? pngPath : jpgPath;
      fs.writeFileSync(outPath, resp.buf);
      return outPath;
    }
    // WebP / AVIF / etc. -> convert to PNG once via bundled ffmpeg so System.Drawing.Bitmap loads cleanly!
    const rawTmp = path.join(IMG_DIR, `${hash}.raw`);
    fs.writeFileSync(rawTmp, resp.buf);
    const ok = await convertToPngViaFfmpeg(ffmpegExe, rawTmp, pngPath);
    try { fs.unlinkSync(rawTmp); } catch {}
    return ok ? pngPath : "";
  } catch {
    return "";
  }
}

function readDiskJson(key, maxAgeMs = 1000 * 60 * 60 * 6) {
  ensureDirs();
  const fp = path.join(JSON_DIR, `${key}.json`);
  try {
    if (!fs.existsSync(fp)) return null;
    const st = fs.statSync(fp);
    if (Date.now() - st.mtimeMs > maxAgeMs) return null;
    return JSON.parse(fs.readFileSync(fp, "utf8"));
  } catch {
    return null;
  }
}

function writeDiskJson(key, data) {
  ensureDirs();
  const fp = path.join(JSON_DIR, `${key}.json`);
  try { fs.writeFileSync(fp, JSON.stringify(data), "utf8"); } catch {}
}

async function fetchPlayerProfile(username, ffmpegExe = null) {
  const cleanName = String(username || "").trim();
  if (!cleanName) return null;
  const key = `user_${crypto.createHash("sha1").update(cleanName.toLowerCase()).digest("hex")}`;
  if (memUserCache.has(key)) return memUserCache.get(key);

  let data = readDiskJson(key, 1000 * 60 * 60 * 3);
  if (!data) {
    try {
      const resp = await httpsGetBuffer(`https://osu.ppy.sh/users/${encodeURIComponent(cleanName)}`, 8000);
      if (resp.status !== 200) return null;
      const html = resp.buf.toString("utf8");
      const m = html.match(/data-initial-data="([^"]+)"/);
      if (!m) return null;
      const parsed = JSON.parse(decodeHtmlEntities(m[1]));
      const usr = parsed.user || parsed;
      if (!usr || !usr.id) return null;

      let monthlyPlaycounts = [];
      try {
        const hist = await httpsGetBuffer(`https://osu.ppy.sh/users/${usr.id}/extra-pages/historical?mode=osu`, 7000);
        if (hist.status === 200) {
          const hj = JSON.parse(hist.buf.toString("utf8"));
          if (Array.isArray(hj.monthly_playcounts)) {
            monthlyPlaycounts = hj.monthly_playcounts
              .map((p) => ({ date: String(p.start_date || ""), count: Number(p.count) || 0 }))
              .filter((p) => p.date);
          }
        }
      } catch {}

      const stats = usr.statistics || {};
      data = {
        id: usr.id,
        username: usr.username || cleanName,
        countryCode: usr.country_code || "",
        countryName: (usr.country && usr.country.name) || usr.country_code || "",
        isSupporter: Boolean(usr.is_supporter),
        globalRank: Number(stats.global_rank) || 0,
        countryRank: Number(stats.country_rank) || 0,
        pp: Math.round(Number(stats.pp) || 0),
        playCount: Number(stats.play_count) || 0,
        playHours: Math.round((Number(stats.play_time) || 0) / 3600),
        avatarUrl: usr.avatar_url || "",
        coverUrl: (usr.cover && usr.cover.url) || usr.cover_url || "",
        monthlyPlaycounts,
      };
      writeDiskJson(key, data);
    } catch {
      return null;
    }
  }

  const [avatarPath, coverPath] = await Promise.all([
    cacheImage(data.avatarUrl, ffmpegExe),
    cacheImage(data.coverUrl, ffmpegExe),
  ]);
  const full = { ...data, avatarPath, coverPath };
  memUserCache.set(key, full);
  return full;
}

function normalizeGrade(rank) {
  const r = String(rank || "S").toUpperCase();
  if (r === "XH" || r === "X") return "SS";
  if (r === "SH") return "S";
  return r;
}

function cleanScoreMods(modsArr) {
  if (!Array.isArray(modsArr)) return [];
  const out = [];
  for (const m of modsArr) {
    const ac = typeof m === "string" ? m : (m && m.acronym ? String(m.acronym) : "");
    if (!ac || ac === "CL" || ac === "Lazer" || ac === "NM") continue;
    if (!out.includes(ac)) out.push(ac);
  }
  return out;
}

async function fetchBeatmapOnline(beatmapId, ffmpegExe = null, downloadScoreAvatars = true) {
  const id = parseInt(beatmapId, 10) || 0;
  if (id <= 0) return null;
  const key = `bm_${id}`;
  if (memBeatmapCache.has(key)) {
    const cached = memBeatmapCache.get(key);
    if (!downloadScoreAvatars || cached._avatarsReady) return cached;
  }

  let data = readDiskJson(key, 1000 * 60 * 60 * 3);
  if (!data) {
    try {
      const [pageResp, scoresResp] = await Promise.all([
        httpsGetBuffer(`https://osu.ppy.sh/b/${id}`, 8000).catch(() => ({ status: 0, buf: Buffer.alloc(0) })),
        httpsGetBuffer(`https://osu.ppy.sh/beatmaps/${id}/scores?mode=osu`, 8000).catch(() => ({ status: 0, buf: Buffer.alloc(0) })),
      ]);

      let beatmap = null;
      if (pageResp.status === 200) {
        const html = pageResp.buf.toString("utf8");
        const m = html.match(/<script id="json-beatmapset" type="application\/json">([\s\S]*?)<\/script>/);
        if (m) {
          const bms = JSON.parse(m[1]);
          const bm = (bms.beatmaps || []).find((x) => Number(x.id) === id) || (bms.beatmaps || [])[0] || {};
          const ft = bm.failtimes || {};
          const failCurve = [];
          const fails = Array.isArray(ft.fail) ? ft.fail : [];
          const exits = Array.isArray(ft.exit) ? ft.exit : [];
          const len = Math.max(fails.length, exits.length);
          for (let i = 0; i < len; i++) failCurve.push((Number(fails[i]) || 0) + (Number(exits[i]) || 0));

          beatmap = {
            id,
            setId: Number(bms.id) || 0,
            title: bms.title || "",
            artist: bms.artist || "",
            version: bm.version || "",
            creator: bms.creator || "",
            status: String(bms.status || "ranked").toLowerCase(),
            favs: Number(bms.favourite_count) || 0,
            plays: Number(bm.playcount) || Number(bms.play_count) || 0,
            coverUrl: (bms.covers && (bms.covers.card || bms.covers.cover)) || "",
            mapperAvatarUrl: (bms.user && bms.user.avatar_url) || "",
            failCurve,
          };
        }
      }

      const onlineScores = [];
      if (scoresResp.status === 200) {
        try {
          const sj = JSON.parse(scoresResp.buf.toString("utf8"));
          const rawScores = Array.isArray(sj.scores) ? sj.scores : [];
          for (let i = 0; i < rawScores.length && i < 50; i++) {
            const s = rawScores[i];
            const stats = s.statistics || {};
            const acc = Number(s.accuracy) <= 1.001 ? Number(s.accuracy) * 100 : Number(s.accuracy) || 0;
            onlineScores.push({
              id: `on_${s.id || i}`,
              rankPos: i + 1,
              player: (s.user && s.user.username) || "Player",
              avatarUrl: (s.user && s.user.avatar_url) || "",
              score: Number(s.total_score) || 0,
              classicScore: Number(s.classic_total_score) || Number(s.total_score) || 0,
              maxCombo: Number(s.max_combo) || 0,
              acc: Number(acc.toFixed(2)),
              pp: Math.round(Number(s.pp) || 0),
              grade: normalizeGrade(s.rank),
              misses: Number(stats.miss) || 0,
              mods: cleanScoreMods(s.mods),
              isCurrent: false,
            });
          }
        } catch {}
      }

      if (!beatmap && !onlineScores.length) return null;
      data = { beatmap, onlineScores };
      writeDiskJson(key, data);
    } catch {
      return null;
    }
  }

  let coverPath = "";
  let mapperAvatarPath = "";
  if (data.beatmap) {
    [coverPath, mapperAvatarPath] = await Promise.all([
      cacheImage(data.beatmap.coverUrl, ffmpegExe),
      cacheImage(data.beatmap.mapperAvatarUrl, ffmpegExe),
    ]);
  }

  let scoresOut = data.onlineScores || [];
  let avatarsReady = false;
  if (downloadScoreAvatars && scoresOut.length) {
    // Download avatars concurrently in small batches (fast, <2s total, cached on disk!)
    const CONC = 10;
    const out = new Array(scoresOut.length);
    for (let i = 0; i < scoresOut.length; i += CONC) {
      const slice = scoresOut.slice(i, i + CONC);
      const resolved = await Promise.all(
        slice.map(async (sc) => {
          const ap = await cacheImage(sc.avatarUrl, ffmpegExe, 4000);
          return { ...sc, avatarPath: ap };
        })
      );
      for (let j = 0; j < resolved.length; j++) out[i + j] = resolved[j];
    }
    scoresOut = out;
    avatarsReady = true;
  }

  const full = {
    beatmap: data.beatmap ? { ...data.beatmap, coverPath, mapperAvatarPath } : null,
    onlineScores: scoresOut,
    _avatarsReady: avatarsReady,
  };
  memBeatmapCache.set(key, full);
  return full;
}

async function fetchOnlineBundle({ playerName, beatmapId, ffmpegExe = null, withScoreAvatars = true }) {
  const [player, bm] = await Promise.all([
    fetchPlayerProfile(playerName, ffmpegExe).catch(() => null),
    fetchBeatmapOnline(beatmapId, ffmpegExe, withScoreAvatars).catch(() => null),
  ]);
  return {
    player,
    beatmap: bm ? bm.beatmap : null,
    onlineScores: bm ? bm.onlineScores : [],
  };
}

module.exports = {
  CACHE_DIR,
  IMG_DIR,
  fetchPlayerProfile,
  fetchBeatmapOnline,
  fetchOnlineBundle,
  cacheImage,
};
