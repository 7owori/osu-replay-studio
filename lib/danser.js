const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, execFile } = require("child_process");
const { getReplaySimulation, getLocalBeatmapRecords, findSkinSprite } = require("./replay-sim");
const { fetchOnlineBundle } = require("./osu-web");

const PROJECT_ROOT = path.resolve(__dirname, "..");

// Cache exact 2026-07-06 danser-cli Stars & SS PP per (beatmapMd5|mods|lazer) so both preview & video match osu.ppy.sh 100%!
const exactEngineDiffCache = new Map();

function parseEngineDiffFromLog(text) {
  let stars = null;
  let ssPp = null;
  const mStar = text.match(/Stars:\s*[\r\n]+[\s\S]{0,240}?Total:\s*([\d.]+)/);
  if (mStar) stars = parseFloat(mStar[1]);
  const mPp = text.match(/SS PP:\s*[\r\n]+[\s\S]{0,260}?Total:\s*([\d.]+)/);
  if (mPp) ssPp = parseFloat(mPp[1]);
  return {
    stars: Number.isFinite(stars) && stars > 0 ? stars : null,
    ssPp: Number.isFinite(ssPp) && ssPp > 0 ? ssPp : null,
  };
}

function applyExactCalibration(sim, engineDiff) {
  if (!sim || !engineDiff) return sim;
  const stars = engineDiff.stars ? Number(engineDiff.stars.toFixed(2)) : sim.meta.stars;
  const scale = (engineDiff.ssPp && sim.meta.fcFullPP > 0) ? (engineDiff.ssPp / sim.meta.fcFullPP) : 1.0;
  return {
    ...sim,
    meta: {
      ...sim.meta,
      stars,
      fcFullPP: engineDiff.ssPp ? Math.round(engineDiff.ssPp) : sim.meta.fcFullPP,
    },
    hitResults: Math.abs(scale - 1.0) > 0.002
      ? sim.hitResults.map((h) => ({
          ...h,
          pp: Math.round(h.pp * scale),
          fcPp: Math.round(h.fcPp * scale),
        }))
      : sim.hitResults,
  };
}

function findSkinGradeSprite(skinDir, grade, hasHdOrFl) {
  if (!skinDir || !fs.existsSync(skinDir)) return "";
  const names = [];
  if (grade === "SS") {
    if (hasHdOrFl) names.push("ranking-XH", "ranking-xh");
    names.push("ranking-X", "ranking-x");
  } else if (grade === "S") {
    if (hasHdOrFl) names.push("ranking-SH", "ranking-sh");
    names.push("ranking-S", "ranking-s");
  } else {
    names.push(`ranking-${grade}`, `ranking-${grade.toLowerCase()}`);
  }
  for (const nm of names) {
    const p = findSkinSprite(skinDir, null, nm);
    if (p) return p;
  }
  return "";
}

// Valid 1x1 fully transparent PNG (67 bytes) to silently hide ONLY the Lazer mod badge
// on Results Screen without ever touching .osr gameVersion or breaking Lazer 313pp scoring!
const TRANSPARENT_PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIAAAUAAeImBZsAAAAASUVORK5CYII=",
  "base64"
);

function createCleanFallbackSkin(osuSkinsDir, selectedSkinName) {
  const name = `_osustudio_fb_${process.pid}_${Date.now()}`;
  const dir = path.join(osuSkinsDir, name);
  const lazerFallbackDir = path.join(PROJECT_ROOT, "build", "lazer_fallback");
  try {
    fs.mkdirSync(dir, { recursive: true });
    // Hide Lazer mod badge, rainbow SKIP button, and red warning arrows when omitted by skin
    const hideFiles = [
      "selection-mod-lazer.png", "selection-mod-lazer@2x.png", "mod-lazer.png",
      "play-skip.png", "play-skip@2x.png", "play-skip-0.png", "play-skip-0@2x.png",
      "play-warningarrow.png", "play-warningarrow@2x.png", "arrow-warning.png",
    ];
    for (const file of hideFiles) {
      fs.writeFileSync(path.join(dir, file), TRANSPARENT_PNG_1X1);
    }

    // Supply official osu!lazer sleek white section-pass & section-fail sprites (instead of danser's 2008 giant pink checkmark!)
    // If the user's selected skin HAS its own section-pass/fail, danser always uses CurrentSkin first.
    for (const sp of ["section-pass@2x.png", "section-fail@2x.png"]) {
      const src = path.join(lazerFallbackDir, sp);
      if (fs.existsSync(src)) {
        try { fs.copyFileSync(src, path.join(dir, sp)); } catch {}
      }
    }

    // If the selected skin omits mod icons, supply clean modern mod icons from a local skin
    // so danser never falls back to 2008 default mod icons (while NEVER bringing back Lazer!)
    const selDir = selectedSkinName && selectedSkinName !== "default" ? path.join(osuSkinsDir, selectedSkinName) : null;
    const selHasMods = selDir && fs.existsSync(selDir) && (
      fs.existsSync(path.join(selDir, "selection-mod-hardrock.png")) ||
      fs.existsSync(path.join(selDir, "selection-mod-hardrock@2x.png"))
    );
    if (!selHasMods) {
      const donorName = findDefaultFallbackSkin(osuSkinsDir);
      const donorDir = donorName !== "default" ? path.join(osuSkinsDir, donorName) : null;
      if (donorDir && fs.existsSync(donorDir)) {
        try {
          for (const f of fs.readdirSync(donorDir)) {
            if (/^selection-mod-(?!lazer)/i.test(f) && /\.png$/i.test(f)) {
              fs.copyFileSync(path.join(donorDir, f), path.join(dir, f));
            }
          }
        } catch {}
      }
    }
    return {
      name,
      cleanup() {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
      },
    };
  } catch {
    return { name: "default", cleanup() {} };
  }
}

function findDefaultFallbackSkin(skinsDir) {
  const preferred = [
    "-         《CK》 WhiteCat 2.0 _ new",
    "- YUGEN -",
    "Vaxei_2023",
    "-         《CK》 WhiteCat 2.0 _ old",
    "-         《CK》 Bacon boi 1.0 『clrs』",
  ];
  if (fs.existsSync(skinsDir)) {
    for (const name of preferred) {
      const full = path.join(skinsDir, name);
      if (fs.existsSync(full)) return name;
    }
    try {
      for (const e of fs.readdirSync(skinsDir, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const p = path.join(skinsDir, e.name);
        if (fs.existsSync(path.join(p, "selection-mod-hardrock.png")) ||
            fs.existsSync(path.join(p, "selection-mod-hardrock@2x.png"))) {
          return e.name;
        }
      }
    } catch {}
  }
  return "default";
}

function resolvePaths(overrides = {}) {
  const isPackaged = Boolean(overrides.isPackaged);
  const appDir = overrides.appDir || (isPackaged ? path.dirname(process.execPath) : PROJECT_ROOT);
  const danserDir = overrides.danserDir || (isPackaged
    ? path.join(process.resourcesPath, "danser")
    : path.join(PROJECT_ROOT, "bin", "danser"));
  // Always keep rendered videos directly inside <appDir>\Videos
  const rendersDir = overrides.rendersDir || path.join(appDir, "Videos");
  const osuSkinsDir = path.join(process.env.LOCALAPPDATA, "osu!", "Skins");
  return {
    appDir,
    danserDir,
    danserExe: path.join(danserDir, "danser-cli.exe"),
    ffmpegExe: path.join(danserDir, "ffmpeg", "ffmpeg.exe"),
    overlayExe: path.join(danserDir, "overlay-render.exe"),
    defaultSettingsPath: path.join(danserDir, "settings", "default.json"),
    activeSettingsName: "studio_active",
    activeSettingsPath: path.join(danserDir, "settings", "studio_active.json"),
    previewSettingsName: "studio_preview",
    previewSettingsPath: path.join(danserDir, "settings", "studio_preview.json"),
    previewImagePath: path.join(danserDir, "screenshots", "studio_preview.png"),
    rendersDir,
    osuSongsDir: path.join(process.env.LOCALAPPDATA, "osu!", "Songs"),
    osuSkinsDir,
    osuReplaysDir: path.join(process.env.LOCALAPPDATA, "osu!", "Replays"),
    defaultFallbackSkin: findDefaultFallbackSkin(osuSkinsDir),
  };
}

function buildDanserSettings(paths, opts, forPreview = false) {
  const base = JSON.parse(fs.readFileSync(paths.defaultSettingsPath, "utf8"));

  base.General.OsuSongsDir = opts.songsDir || paths.osuSongsDir;
  base.General.OsuSkinsDir = opts.skinsDir || paths.osuSkinsDir;
  base.General.OsuReplaysDir = paths.osuReplaysDir;
  base.General.DiscordPresenceOn = false;
  base.General.UnpackOszFiles = true;

  // Fast 854x480 for optional engine snapshot preview; full target resolution for final video
  const width = forPreview ? 854 : (Number(opts.width) || 1920);
  const height = forPreview ? 480 : (Number(opts.height) || 1080);
  const fps = Number(opts.fps) || 60;
  const encoder = opts.encoder || "h264_nvenc";

  base.Graphics.Width = width;
  base.Graphics.Height = height;
  base.Recording.FrameWidth = width;
  base.Recording.FrameHeight = height;
  base.Recording.FPS = fps;
  base.Recording.Encoder = encoder;
  base.Recording.OutputDir = paths.rendersDir;
  base.Recording.Container = "mp4";
  base.Recording.ShowFFmpegLogs = false;

  const quality = Number(opts.quality ?? 19);
  if (encoder === "h264_nvenc") {
    base.Recording.h264_nvenc.RateControl = "cq";
    base.Recording.h264_nvenc.CQ = quality;
    base.Recording.h264_nvenc.Preset = opts.nvencPreset || "p6";
    base.Recording.h264_nvenc.Profile = "high";
  } else if (encoder === "hevc_nvenc") {
    base.Recording.hevc_nvenc.RateControl = "cq";
    base.Recording.hevc_nvenc.CQ = quality;
    base.Recording.hevc_nvenc.Preset = opts.nvencPreset || "p6";
  } else if (encoder === "libx264") {
    base.Recording.libx264.RateControl = "crf";
    base.Recording.libx264.CRF = quality;
    base.Recording.libx264.Preset = "faster";
  }

  base.Recording.MotionBlur.Enabled = !forPreview && Boolean(opts.motionBlur);
  if (opts.motionBlur) {
    base.Recording.MotionBlur.OversampleMultiplier = Number(opts.mbMultiplier) || 8;
    base.Recording.MotionBlur.BlendFrames = Number(opts.mbBlendFrames) || 12;
  }

  // Load everything cleanly from ONE selected skin (with silent internal fallback only to hide Lazer mod badge!)
  base.Skin.CurrentSkin = opts.skin || "default";
  base.Skin.FallbackSkin = opts._internalFallbackSkin || "default";
  base.Skin.UseColorsFromSkin = opts.useSkinColors !== false;
  base.Skin.UseBeatmapColors = Boolean(opts.useBeatmapColors);
  base.Skin.Cursor.UseSkinCursor = opts.useSkinCursor !== false;
  base.Skin.Cursor.Scale = Number(opts.cursorScale ?? 1.0);
  base.Skin.Cursor.TrailScale = Number(opts.cursorScale ?? 1.0);

  base.Cursor.CursorRipples = Boolean(opts.cursorRipples);
  base.Cursor.Colors.EnableRainbow = Boolean(opts.cursorRainbow);

  base.Objects.Colors.UseSkinComboColors = opts.useSkinColors !== false;
  base.Objects.Colors.UseBeatmapComboColors = Boolean(opts.useBeatmapColors);
  base.Objects.Colors.UseComboColors = false;
  base.Objects.Sliders.Snaking.In = opts.snakingIn !== false;
  base.Objects.Sliders.Snaking.Out = Boolean(opts.snakingOut);
  base.Objects.HitAnimations = opts.hitAnimations !== false;
  base.Objects.DrawFollowPoints = opts.drawFollowPoints !== false;

  // Background & Playfield (Parallax OFF by default!)
  const dim = Math.max(0, Math.min(1, Number(opts.bgDim ?? 90) / 100));
  const breakDim = Math.max(0, Math.min(1, dim * 0.65));
  base.Playfield.Background.Dim.Intro = Math.max(0, dim * 0.5);
  base.Playfield.Background.Dim.Normal = dim;
  base.Playfield.Background.Dim.Breaks = breakDim;
  base.Playfield.Background.LoadStoryboards = Boolean(opts.showStoryboard);
  base.Playfield.Background.LoadVideos = Boolean(opts.showVideo);
  base.Playfield.Background.Parallax.Enabled = Boolean(opts.bgParallax);
  const blurVal = Number(opts.bgBlur ?? 0) / 100;
  base.Playfield.Background.Blur.Enabled = blurVal > 0;
  base.Playfield.Background.Blur.Values.Normal = blurVal;
  base.Playfield.Background.Blur.Values.Breaks = blurVal * 0.5;
  base.Playfield.SeizureWarning.Enabled = false;
  base.Playfield.Logo.Enabled = false;
  base.Playfield.Logo.DrawSpectrum = false;
  base.Playfield.Logo.Dim.Intro = 1;
  base.Playfield.Logo.Dim.Normal = 1;
  base.Playfield.Logo.Dim.Breaks = 1;
  base.Playfield.LeadInTime = opts._introLeadInSec || 0.5;
  base.Playfield.LeadInHold = 0;
  base.Playfield.FadeOutTime = 1.5;

  const showHud = opts.showHud !== false;
  const useCpol = (opts.hudStyle || "cpol") === "cpol";
  const showKeyOverlay = showHud && opts.showKeyOverlay !== false;
  const showPP = showHud && opts.showPP !== false;
  const showFcPP = showHud && opts.showFcPP !== false;

  // NEVER show the Lazer mod icon!
  base.Gameplay.Mods.Show = showHud && opts.showMods !== false;
  base.Gameplay.Mods.ShowLazerMod = false;
  base.Gameplay.ShowWarningArrows = false;
  base.Gameplay.Score.ShowGradeAlways = false;

  if (useCpol) {
    // Clean gameplay canvas: custom cpol HUD overlay draws Top Bar, Strain Graph, Key Waterfall+BPM, Bottom Combo/UR/HitError/PP!
    base.Gameplay.Score.Show = false;
    base.Gameplay.ComboCounter.Show = false;
    base.Gameplay.HpBar.Show = false;
    base.Gameplay.KeyOverlay.Show = false;
    base.Gameplay.HitErrorMeter.Show = false;
    base.Gameplay.HitErrorMeter.ShowUnstableRate = false;
    base.Gameplay.PPCounter.Show = false;
    base.Gameplay.HitCounter.Show = false;
    base.Gameplay.StrainGraph.Show = false;
    base.Gameplay.Statistics = [];
    base.Gameplay.AimErrorMeter.Show = showHud && Boolean(opts.showAimError);
    base.Gameplay.ScoreBoard.Show = false;
  } else {
    // Classic skin HUD mode
    base.Gameplay.Score.Show = showHud && opts.showScore !== false;
    base.Gameplay.ComboCounter.Show = showHud && opts.showCombo !== false;
    base.Gameplay.HpBar.Show = showHud && opts.showHpBar !== false;
    base.Gameplay.KeyOverlay.Show = showKeyOverlay;
    base.Gameplay.HitErrorMeter.Show = showHud && opts.showHitError !== false;
    base.Gameplay.HitErrorMeter.ShowUnstableRate = showHud && opts.showUR !== false;
    base.Gameplay.HitErrorMeter.YOffset = Boolean(opts.showPlayfieldBorder) ? -28 : 0;
    base.Gameplay.HitErrorMeter.Scale = 0.92;
    base.Gameplay.HitErrorMeter.Opacity = 0.82;
    base.Gameplay.AimErrorMeter.Show = showHud && Boolean(opts.showAimError);
    base.Gameplay.PPCounter.Show = showPP && !showFcPP;
    base.Gameplay.HitCounter.Show = showHud && opts.showHitCounter !== false;
    base.Gameplay.HitCounter.ShowSliderBreaks = Boolean(opts.showSliderBreaks);
    base.Gameplay.StrainGraph.Show = showHud && Boolean(opts.showStrainGraph);
    base.Gameplay.ScoreBoard.Show = false;

    base.Gameplay.Statistics = [];
    if (showFcPP) {
      base.Gameplay.Statistics.push({
        Show: true,
        Template: showPP
          ? "{{formatF 0 .ppRoll0}}pp ({{formatF 0 .fcPPRoll0}} FC)"
          : "{{formatF 0 .fcPPRoll0}}pp FC",
        XPosition: 5,
        YPosition: 148,
        Align: "Left",
        Anchor: "TopLeft",
        Size: 24,
        Opacity: 1,
        Color: { Hue: 0, Saturation: 0, Value: 1 },
      });
    }
    if (showHud && opts.showTapBpm !== false) {
      base.Gameplay.Statistics.push({
        Show: true,
        Template: "{{formatF 0 (mul .kpsRoll1 15)}} BPM",
        XPosition: showKeyOverlay ? -72 : -16,
        YPosition: 14,
        Align: "Right",
        Anchor: "Right",
        Size: 22,
        Opacity: 1,
        Color: { Hue: 0, Saturation: 0, Value: 1 },
      });
    }
  }

  base.Gameplay.Boundaries.Enabled = false;
  base.Gameplay.Boundaries.BackgroundOpacity = 0;
  base.Gameplay.Boundaries.BorderOpacity = 0;

  // In Minimal Ghost (cpol) mode, our native overlay renders the clean Minimalist Results Screen
  // (using FFmpeg tpad hold + end fade-to-black), so disable danser's built-in results screen to
  // guarantee ZERO double-HUD overlap or skin-specific results bleed-through on ANY map/skin!
  base.Gameplay.ShowResultsScreen = useCpol ? false : (opts.showResultsScreen !== false);
  base.Gameplay.ResultsScreenTime = Number(opts.resultsScreenTime ?? 4);
  base.Gameplay.ShowHitLighting = Boolean(opts.showHitLighting);
  base.Gameplay.AlwaysSkipIntro = Boolean(opts.skipIntro);
  base.Gameplay.IgnoreFailsInReplays = Boolean(opts.ignoreFails);
  base.Gameplay.LazerClassicScore = Boolean(opts.classicScore);

  base.Audio.GeneralVolume = forPreview ? 0 : Math.max(0, Math.min(1, Number(opts.volumeGlobal ?? 70) / 100));
  base.Audio.MusicVolume = Math.max(0, Math.min(1, Number(opts.volumeMusic ?? 70) / 100));
  base.Audio.SampleVolume = Math.max(0, Math.min(1, Number(opts.volumeHitsound ?? 80) / 100));
  base.Audio.IgnoreBeatmapSamples = Boolean(opts.ignoreBeatmapHitsounds);

  return base;
}

function sanitizeFilename(str) {
  return str
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function probeVideoDurationSec(ffmpegExe, mp4Path) {
  return new Promise((resolve) => {
    execFile(ffmpegExe, ["-i", mp4Path], { windowsHide: true }, (_err, _stdout, stderr) => {
      const m = String(stderr || "").match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (m) {
        const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
        return resolve(sec);
      }
      resolve(0);
    });
  });
}

class RenderManager {
  constructor(paths, onEvent) {
    this.paths = paths;
    this.onEvent = onEvent;
    this.current = null;
    this.previewProc = null;
  }

  getStatus() {
    if (!this.current) return { state: "idle" };
    return {
      state: this.current.state,
      id: this.current.id,
      progress: this.current.progress,
      stage: this.current.stage,
      speed: this.current.speed,
      outputFile: this.current.outputFile,
      outputPath: this.current.outputPath,
      startedAt: this.current.startedAt,
      elapsedSec: this.current.elapsedSec || null,
      replayName: this.current.replayName,
      logs: this.current.logs.slice(-80),
      error: this.current.error || null,
    };
  }

  probeExactDiff(replayPath) {
    return new Promise((resolve) => {
      if (!replayPath || !fs.existsSync(replayPath) || !fs.existsSync(this.paths.danserExe)) {
        return resolve(null);
      }
      const sim = getReplaySimulation(replayPath, this.paths.danserDir, this.paths.osuSongsDir);
      const cacheKey = `${sim.meta.beatmapMd5}|${(sim.meta.mods || []).join(",")}|${sim.meta.isLazer ? 1 : 0}`;
      if (exactEngineDiffCache.has(cacheKey)) {
        return resolve(exactEngineDiffCache.get(cacheKey));
      }
      if (this.current && this.current.state === "running") {
        return resolve(null);
      }

      const tmpName = `studio_probe_${Date.now()}`;
      const args = [
        "-noupdatecheck",
        "-nodbcheck",
        "-quickstart",
        `-r=${replayPath}`,
        "-ss=1",
        `-out=${tmpName}`,
      ];
      let outText = "";
      let settled = false;
      const proc = spawn(this.paths.danserExe, args, {
        cwd: this.paths.danserDir,
        windowsHide: true,
      });

      const finish = (val) => {
        if (settled) return;
        settled = true;
        try { fs.unlinkSync(path.join(this.paths.danserDir, "screenshots", `${tmpName}.png`)); } catch {}
        if (val && (val.stars || val.ssPp)) exactEngineDiffCache.set(cacheKey, val);
        resolve(val);
      };

      const checkChunk = (buf) => {
        outText += buf.toString("utf8");
        const parsed = parseEngineDiffFromLog(outText);
        if (parsed.stars && parsed.ssPp) {
          try { execFile("taskkill", ["/PID", String(proc.pid), "/T", "/F"], () => {}); } catch {}
          finish(parsed);
        }
      };
      proc.stdout.on("data", checkChunk);
      proc.stderr.on("data", checkChunk);
      proc.on("error", () => finish(null));
      proc.on("close", () => finish(parseEngineDiffFromLog(outText)));
    });
  }

  renderPreviewFrame(replayPath, opts = {}, timeSec = 45) {
    return new Promise((resolve, reject) => {
      if (this.current && this.current.state === "running") {
        return reject(new Error("Идёт рендер видео"));
      }
      if (!fs.existsSync(replayPath)) {
        return reject(new Error("Файл реплея не найден"));
      }

      if (this.previewProc) {
        try { execFile("taskkill", ["/PID", String(this.previewProc.pid), "/T", "/F"], () => {}); } catch {}
        this.previewProc = null;
      }

      const fbSkin = createCleanFallbackSkin(opts.skinsDir || this.paths.osuSkinsDir, opts.skin);
      const settings = buildDanserSettings(this.paths, { ...opts, _internalFallbackSkin: fbSkin.name }, true);
      fs.writeFileSync(this.paths.previewSettingsPath, JSON.stringify(settings, null, 2), "utf8");

      const sec = Math.max(1, Number(timeSec) || 45);
      const args = [
        `-settings=${this.paths.previewSettingsName}`,
        "-noupdatecheck",
        "-nodbcheck",
        "-quickstart",
        `-r=${replayPath}`,
        `-ss=${sec}`,
        "-out=studio_preview",
      ];

      const proc = spawn(this.paths.danserExe, args, {
        cwd: this.paths.danserDir,
        windowsHide: true,
      });
      this.previewProc = proc;

      let errOut = "";
      proc.stderr.on("data", (b) => { errOut += b.toString("utf8"); });
      proc.on("error", (err) => {
        fbSkin.cleanup();
        if (this.previewProc === proc) this.previewProc = null;
        reject(err);
      });
      proc.on("close", (code) => {
        fbSkin.cleanup();
        if (this.previewProc === proc) this.previewProc = null;
        if (code === 0 && fs.existsSync(this.paths.previewImagePath)) {
          resolve(this.paths.previewImagePath);
        } else {
          reject(new Error(`Не удалось снять кадр (${code}): ${errOut.slice(-180)}`));
        }
      });
    });
  }

  startRender(replayPath, opts = {}) {
    if (this.current && this.current.state === "running") {
      throw new Error("Рендер уже запущен");
    }
    if (this.previewProc) {
      try { execFile("taskkill", ["/PID", String(this.previewProc.pid), "/T", "/F"], () => {}); } catch {}
      this.previewProc = null;
    }
    if (!fs.existsSync(replayPath)) {
      throw new Error(`Файл реплея не найден: ${replayPath}`);
    }
    if (!fs.existsSync(this.paths.danserExe)) {
      throw new Error("Не найден движок рендера");
    }

    fs.mkdirSync(this.paths.rendersDir, { recursive: true });

    const useCpolOverlay =
      (opts.hudStyle || "cpol") === "cpol" &&
      opts.showHud !== false &&
      fs.existsSync(this.paths.overlayExe) &&
      fs.existsSync(this.paths.ffmpegExe);

    // Coordinate intro card timing (~4.1s) cleanly so intro finishes right as the first note arrives!
    const wantIntro = useCpolOverlay && Boolean(opts.showIntroCard) && !(opts.startSec !== undefined && opts.startSec !== "" && Number(opts.startSec) > 0);
    let effectiveStartSec = opts.startSec;
    let effectiveSkipIntro = Boolean(opts.skipIntro);
    let introLeadInSec = 0.5;
    if (wantIntro) {
      try {
        const simPre = getReplaySimulation(replayPath, this.paths.danserDir, this.paths.osuSongsDir);
        const cr = simPre.meta.clockRate || 1.0;
        if (effectiveSkipIntro && simPre.meta.mapStart > 5400 * cr) {
          // Start ~4.5 real seconds before mapStart (danser adds 1.6s pre-roll before -start)
          effectiveStartSec = ((simPre.meta.mapStart - 2900 * cr) / 1000).toFixed(2);
          effectiveSkipIntro = false;
        } else if (simPre.meta.mapStart < 4200 * cr) {
          effectiveSkipIntro = false;
          introLeadInSec = 4.2;
        }
      } catch {}
    }

    const fbSkin = createCleanFallbackSkin(opts.skinsDir || this.paths.osuSkinsDir, opts.skin);
    const settings = buildDanserSettings(
      this.paths,
      { ...opts, skipIntro: effectiveSkipIntro, _introLeadInSec: introLeadInSec, _internalFallbackSkin: fbSkin.name },
      false
    );
    fs.writeFileSync(this.paths.activeSettingsPath, JSON.stringify(settings, null, 2), "utf8");

    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const rawTitle = opts.outputName || path.basename(replayPath, ".osr");
    const outBase = sanitizeFilename(`${rawTitle}_${ts}`);
    const finalOutput = path.join(this.paths.rendersDir, `${outBase}.mp4`);
    const danserBase = useCpolOverlay ? `_tmp_raw_${outBase}` : outBase;
    const danserOutput = path.join(this.paths.rendersDir, `${danserBase}.mp4`);

    const args = [
      `-settings=${this.paths.activeSettingsName}`,
      "-noupdatecheck",
      "-preciseprogress",
      `-r=${replayPath}`,
      `-out=${danserBase}`,
    ];
    if (opts.noDbCheck !== false) args.push("-nodbcheck");
    if (effectiveSkipIntro) args.push("-skip");
    if (effectiveStartSec !== undefined && effectiveStartSec !== "" && Number(effectiveStartSec) > 0) {
      args.push(`-start=${Number(effectiveStartSec)}`);
    }
    if (opts.endSec !== undefined && opts.endSec !== "" && Number(opts.endSec) > 0) {
      args.push(`-end=${Number(opts.endSec)}`);
    }
    const renderOpts = {
      ...opts,
      startSec: effectiveStartSec,
      skipIntro: effectiveSkipIntro,
      _introLeadInSec: introLeadInSec,
      _wantIntro: wantIntro,
    };

    const id = `rnd_${Date.now()}`;
    const job = {
      id,
      state: "running",
      phase: "init",
      lastRawPct: 0,
      progress: 0,
      stage: "Подготовка…",
      speed: "",
      outputFile: `${outBase}.mp4`,
      outputPath: finalOutput,
      startedAt: Date.now(),
      replayName: path.basename(replayPath),
      logs: [],
      procs: [],
      cancelled: false,
      error: null,
      rawLogText: "",
    };
    this.current = job;

    const vidWeight = useCpolOverlay ? 68 : 83;
    const audStart = 2 + vidWeight;
    const audWeight = useCpolOverlay ? 8 : 11;
    const ovStart = audStart + audWeight; // 78% when cpol overlay is enabled

    const pushLog = (line) => {
      const clean = line.trimEnd();
      if (!clean) return;
      // Hide raw engine name from log stream
      const sanitized = clean.replace(/danser-go|danser-cli|danser/gi, "engine");
      job.logs.push(sanitized);
      if (job.logs.length > 300) job.logs.shift();

      if (/Starting encoding|Starting rendering/i.test(clean) && job.phase === "init") {
        job.phase = "video";
        job.progress = Math.max(job.progress, 2);
        job.stage = "Рендеринг видео · 0%";
      } else if (/Video pipe closed|Starting audio|Mixing audio|Rendering audio/i.test(clean)) {
        job.phase = "audio";
        job.lastRawPct = 0;
        job.progress = Math.max(job.progress, audStart);
        job.stage = "Сведение аудио…";
      } else if (/Starting composing|Combining|Muxing|Merging/i.test(clean)) {
        job.phase = "mux";
        job.progress = Math.max(job.progress, useCpolOverlay ? ovStart - 1 : 97);
        job.stage = useCpolOverlay ? "Подготовка HUD-оверлея…" : "Сборка MP4…";
      } else if (!useCpolOverlay && (/^.*Finished!$/i.test(clean) || /Video is available at:/i.test(clean))) {
        job.phase = "done";
        job.progress = 100;
        job.stage = "Готово";
      }

      const mProg = clean.match(/Progress:\s*(\d+)%/i);
      if (mProg) {
        const raw = Number(mProg[1]);
        if (job.phase === "init") job.phase = "video";
        if (job.phase === "video" && job.lastRawPct >= 90 && raw <= 20) {
          job.phase = "audio";
        }
        job.lastRawPct = raw;

        if (job.phase === "video") {
          const mapped = Math.round(2 + (raw / 100) * vidWeight);
          job.progress = Math.max(job.progress, mapped);
          job.stage = `Рендеринг видео · ${raw}%`;
        } else if (job.phase === "audio") {
          const mapped = Math.round(audStart + (raw / 100) * audWeight);
          job.progress = Math.max(job.progress, mapped);
          job.stage = `Сведение аудио · ${raw}%`;
        }
      }

      const mSpeed = clean.match(/(\d+(?:\.\d+)?x|\d+\s*fps)/i);
      if (mSpeed && mProg) job.speed = mSpeed[1];

      this.onEvent("progress", {
        id: job.id,
        state: job.state,
        progress: job.progress,
        stage: job.stage,
        speed: job.speed,
        log: sanitized,
      });
    };

    const proc = spawn(this.paths.danserExe, args, {
      cwd: this.paths.danserDir,
      windowsHide: true,
    });
    job.procs.push(proc);

    const handleChunk = (buf) => {
      const txt = buf.toString("utf8");
      if (job.rawLogText.length < 64000) job.rawLogText += txt;
      for (const line of txt.split(/\r?\n/)) pushLog(line);
    };
    proc.stdout.on("data", handleChunk);
    proc.stderr.on("data", handleChunk);

    proc.on("error", (err) => {
      fbSkin.cleanup();
      job.state = "error";
      job.error = err.message;
      job.stage = `Ошибка: ${err.message}`;
      this.onEvent("done", this.getStatus());
    });

    proc.on("close", async (code) => {
      fbSkin.cleanup();
      job.procs = job.procs.filter((p) => p !== proc);
      if (job.cancelled) {
        job.state = "cancelled";
        job.stage = "Отменено";
        try { if (fs.existsSync(danserOutput)) fs.unlinkSync(danserOutput); } catch {}
        try { if (fs.existsSync(finalOutput)) fs.unlinkSync(finalOutput); } catch {}
        this.onEvent("done", this.getStatus());
        return;
      }

      if (code !== 0 || !fs.existsSync(danserOutput)) {
        job.state = "error";
        job.error = `Движок завершился с кодом ${code}. ${job.logs.slice(-5).join(" | ")}`;
        job.stage = "Ошибка рендера";
        this.onEvent("done", this.getStatus());
        return;
      }

      if (!useCpolOverlay) {
        job.state = "done";
        job.progress = 100;
        job.stage = "Готово";
        job.elapsedSec = Number(((Date.now() - job.startedAt) / 1000).toFixed(1));
        this.onEvent("done", this.getStatus());
        return;
      }

      // Phase 2: Composite native 60/120fps cpol HUD overlay via overlay-render.exe | ffmpeg.exe
      try {
        await this.compositeCpolOverlay(job, replayPath, danserOutput, finalOutput, renderOpts, ovStart);
        try { if (fs.existsSync(danserOutput)) fs.unlinkSync(danserOutput); } catch {}
        if (job.cancelled) {
          job.state = "cancelled";
          job.stage = "Отменено";
          try { if (fs.existsSync(finalOutput)) fs.unlinkSync(finalOutput); } catch {}
        } else if (fs.existsSync(finalOutput)) {
          job.state = "done";
          job.progress = 100;
          job.stage = "Готово";
          job.elapsedSec = Number(((Date.now() - job.startedAt) / 1000).toFixed(1));
        } else {
          throw new Error("Итоговый файл не создан");
        }
      } catch (err) {
        try { if (fs.existsSync(danserOutput)) fs.unlinkSync(danserOutput); } catch {}
        job.state = "error";
        job.error = err.message;
        job.stage = "Ошибка наложения HUD";
      }
      this.onEvent("done", this.getStatus());
    });

    this.onEvent("started", this.getStatus());
    return this.getStatus();
  }

  async compositeCpolOverlay(job, replayPath, rawMp4, finalMp4, opts, ovStartPct) {
    let sim = getReplaySimulation(replayPath, this.paths.danserDir, this.paths.osuSongsDir);
    const parsedDiff = parseEngineDiffFromLog(job.rawLogText || "");
    const cacheKey = `${sim.meta.beatmapMd5}|${(sim.meta.mods || []).join(",")}|${sim.meta.isLazer ? 1 : 0}`;
    if (parsedDiff.stars || parsedDiff.ssPp) {
      exactEngineDiffCache.set(cacheKey, parsedDiff);
    }
    const exactDiff = parsedDiff.stars ? parsedDiff : exactEngineDiffCache.get(cacheKey);
    if (exactDiff) sim = applyExactCalibration(sim, exactDiff);

    const width = Number(opts.width) || 1920;
    const height = Number(opts.height) || 1080;
    const fps = Number(opts.fps) || 60;
    const encoder = opts.encoder || "h264_nvenc";
    const quality = Number(opts.quality ?? 19);

    const rawDurSec = await probeVideoDurationSec(this.paths.ffmpegExe, rawMp4);
    const baseDurSec = rawDurSec > 0.5 ? rawDurSec : Math.max(5, (sim.meta.mapEnd - sim.meta.mapStart) / (1000 * sim.meta.clockRate) + 4);
    const wantResults = opts.showResultsScreen !== false && !(opts.endSec !== undefined && opts.endSec !== "" && Number(opts.endSec) > 0);
    const resultsHoldSec = wantResults ? Math.max(3.0, Number(opts.resultsScreenTime ?? 4.2)) : 0;
    const durationSec = baseDurSec + resultsHoldSec;

    // Compute EXACT map timestamp at video t=0 (calibrated to danser-cli's 1600ms pre-roll!)
    const clockRate = sim.meta.clockRate || 1.0;
    const preRollMs = 1600 * clockRate;
    const leadInMs = Math.max((opts._introLeadInSec || 0.5) * 1000, 1600, sim.meta.audioLeadIn || 0);
    let startMapMs = -leadInMs * clockRate;
    if (opts.startSec !== undefined && opts.startSec !== "" && Number(opts.startSec) > 0) {
      startMapMs = Number(opts.startSec) * 1000 - preRollMs;
    } else if (opts.skipIntro && sim.meta.mapStart > 2600 * clockRate) {
      startMapMs = sim.meta.mapStart - preRollMs;
    }

    // Resolve optional skin border (scorebar-bg.png) & skin grade sprite strictly from the selected skin
    let skinBorderPath = "";
    let rankingSpritePath = "";
    const lastHr = sim.hitResults.length ? sim.hitResults[sim.hitResults.length - 1] : null;
    const computeGrade = (h) => {
      if (!h) return "SS";
      const tot = h.n300 + h.n100 + h.n50 + h.nMiss;
      if (tot <= 0 || (h.n100 === 0 && h.n50 === 0 && h.nMiss === 0)) return "SS";
      const r300 = h.n300 / tot, r50 = h.n50 / tot;
      if (r300 > 0.9 && r50 <= 0.01 && h.nMiss === 0) return "S";
      if ((r300 > 0.8 && h.nMiss === 0) || r300 > 0.9) return "A";
      if ((r300 > 0.7 && h.nMiss === 0) || r300 > 0.8) return "B";
      if (r300 > 0.6) return "C";
      return "D";
    };
    const finalGrade = computeGrade(lastHr);
    const hasHdOrFl = (sim.meta.mods || []).some((m) => m === "HD" || m === "FL");

    if (opts.skin && opts.skin !== "default") {
      const selSkinDir = path.join(this.paths.osuSkinsDir, opts.skin);
      if (opts.showSkinBorder) {
        const foundBorder = findSkinSprite(selSkinDir, null, "scorebar-bg");
        if (foundBorder) skinBorderPath = foundBorder;
      }
      rankingSpritePath = findSkinGradeSprite(selSkinDir, finalGrade, hasHdOrFl);
    }
    if (!rankingSpritePath) {
      // Official osu!lazer high-res @2x ranking grade sprite (matches what osu! displays when skin omits ranking-*.png!)
      rankingSpritePath = findSkinGradeSprite(path.join(PROJECT_ROOT, "build", "lazer_fallback"), finalGrade, hasHdOrFl);
    }

    const lbMode = opts.leaderboardMode || (opts.showRecords === false ? "off" : "global");
    const wantGlobalLb = lbMode === "global";
    const wantLocalLb = lbMode === "local";

    // Fetch public osu.ppy.sh player profile, beatmap stats & Top-50 online leaderboard (with 10s safety cap)
    let online = { player: null, beatmap: null, onlineScores: [] };
    if (opts._wantIntro || wantGlobalLb || wantLocalLb) {
      job.stage = "Загрузка данных с osu.ppy.sh…";
      this.onEvent("progress", {
        id: job.id, state: job.state, progress: job.progress, stage: job.stage, speed: "",
        log: "Запрос профиля игрока, карты и лидерборда с osu.ppy.sh…",
      });
      try {
        online = await Promise.race([
          fetchOnlineBundle({
            playerName: sim.meta.player,
            beatmapId: (opts._wantIntro || wantGlobalLb) ? sim.meta.beatmapId : 0,
            ffmpegExe: this.paths.ffmpegExe,
            withScoreAvatars: wantGlobalLb,
          }),
          new Promise((res) => setTimeout(() => res({ player: null, beatmap: null, onlineScores: [] }), 10000)),
        ]);
      } catch {}
    }

    const useLazerScale = Boolean(sim.meta.isLazer) && !opts.classicScore;
    let leaderboard = [];
    if (wantGlobalLb && online.onlineScores && online.onlineScores.length) {
      leaderboard = online.onlineScores.map((s) => ({
        id: s.id,
        player: s.player,
        score: useLazerScale ? s.score : s.classicScore,
        maxCombo: s.maxCombo,
        acc: s.acc,
        pp: s.pp,
        grade: s.grade,
        misses: s.misses,
        mods: s.mods,
        avatarPath: s.avatarPath || "",
        isCurrent: false,
      }));
    } else if (wantLocalLb || (wantGlobalLb && (!online.onlineScores || !online.onlineScores.length))) {
      const localRecords = getLocalBeatmapRecords(sim.meta.beatmapMd5, replayPath, ["W:\\Osu!lazer\\exports", this.paths.osuReplaysDir]);
      const pNameLower = String(sim.meta.player || "").toLowerCase();
      const pAvPath = (online.player && online.player.avatarPath) || "";
      leaderboard = localRecords.map((r, idx) => ({
        id: `loc_${idx}`,
        player: r.player,
        score: r.score,
        maxCombo: r.maxCombo,
        acc: r.acc,
        pp: 0,
        grade: r.grade || (r.acc >= 99.99 ? "SS" : r.acc >= 95 ? "S" : r.acc >= 88 ? "A" : "B"),
        misses: r.misses || 0,
        mods: Array.isArray(r.mods) ? r.mods : [],
        avatarPath: String(r.player || "").toLowerCase() === pNameLower ? pAvPath : "",
        isCurrent: false,
      }));
    }

    const fontsDir = path.join(PROJECT_ROOT, "public", "fonts");
    const introPlayer = online.player
      ? {
          username: online.player.username || sim.meta.player || "Player",
          countryCode: online.player.countryCode || "",
          countryName: online.player.countryName || "",
          isSupporter: Boolean(online.player.isSupporter),
          globalRank: online.player.globalRank || 0,
          countryRank: online.player.countryRank || 0,
          pp: online.player.pp || 0,
          playCount: online.player.playCount || 0,
          playHours: online.player.playHours || 0,
          avatarPath: online.player.avatarPath || "",
          coverPath: online.player.coverPath || "",
          monthlyPlaycounts: online.player.monthlyPlaycounts || [],
        }
      : {
          username: sim.meta.player || "Player",
          countryCode: "",
          countryName: "",
          isSupporter: false,
          globalRank: 0,
          countryRank: 0,
          pp: 0,
          playCount: 0,
          playHours: 0,
          avatarPath: "",
          coverPath: "",
          monthlyPlaycounts: [],
        };

    const introBeatmap = {
      title: sim.meta.title || (online.beatmap && online.beatmap.title) || "",
      artist: sim.meta.artist || (online.beatmap && online.beatmap.artist) || "",
      version: sim.meta.version || (online.beatmap && online.beatmap.version) || "",
      creator: sim.meta.creator || (online.beatmap && online.beatmap.creator) || "",
      status: (online.beatmap && online.beatmap.status) || "ranked",
      favs: (online.beatmap && online.beatmap.favs) || 0,
      plays: (online.beatmap && online.beatmap.plays) || 0,
      coverPath: (online.beatmap && online.beatmap.coverPath) || sim.meta.bgPath || "",
      mapperAvatarPath: (online.beatmap && online.beatmap.mapperAvatarPath) || "",
      failCurve: (online.beatmap && online.beatmap.failCurve) || [],
      effAr: sim.meta.effAr || sim.meta.ar || 9,
      arMs: sim.meta.arMs || Math.round((sim.meta.preempt || 600) / clockRate),
      effOd: sim.meta.effOd || sim.meta.od || 8,
      odMs: sim.meta.odMs || Number(((sim.meta.w300 || 30)).toFixed(1)),
      cs: sim.meta.cs || 4,
      hp: sim.meta.hp || 5,
      bpm: Math.round((sim.bpmPoints && sim.bpmPoints[0] && sim.bpmPoints[0].bpm) || 180),
    };

    const timelinePath = path.join(os.tmpdir(), `osustudio_ov_${job.id}.json`);
    const payload = {
      width,
      height,
      fps,
      durationSec,
      rawDurationSec: baseDurSec,
      startMapMs,
      clockRate,
      stars: sim.meta.stars,
      w300: sim.meta.w300,
      w100: sim.meta.w100,
      w50: sim.meta.w50,
      mapStart: sim.meta.mapStart,
      mapEnd: sim.meta.mapEnd,
      fcFullPP: sim.meta.fcFullPP,
      finalTotalScore: sim.meta.totalScore || (lastHr ? (opts.classicScore ? (lastHr.classicScore || lastHr.score) : lastHr.score) : 0),
      fontsDir: fs.existsSync(fontsDir) ? fontsDir : "",
      skinBorderPath,
      rankingSpritePath,
      fallbackRankingSpritePath: findSkinGradeSprite(path.join(PROJECT_ROOT, "build", "lazer_fallback"), finalGrade, hasHdOrFl),
      bgPath: sim.meta.bgPath || "",
      showResultsScreen: wantResults,
      showIntroCard: Boolean(opts._wantIntro),
      introDurationSec: 4.55,
      introPlayer,
      introBeatmap,
      playerAvatarPath: introPlayer.avatarPath || "",

      mapTitle: sim.meta.artist ? `${sim.meta.artist} - ${sim.meta.title}` : sim.meta.title,
      mapVersion: sim.meta.version || "",
      mapCreator: sim.meta.creator || "",
      playerName: sim.meta.player || "Player",
      playedAt: sim.meta.playedAt || "",
      modsList: sim.meta.mods || [],
      finalMaxCombo: sim.meta.maxCombo || 0,

      showTopBar: opts.showTopBar !== false,
      showScore: opts.showScore !== false,
      showHpBar: opts.showHpBar !== false,
      showStrainGraph: opts.showStrainGraph !== false,
      showKeyOverlay: opts.showKeyOverlay !== false,
      showTapBpm: opts.showTapBpm !== false,
      showCombo: opts.showCombo !== false,
      showHitError: opts.showHitError !== false,
      showUR: opts.showUR !== false,
      showHitCounter: opts.showHitCounter !== false,
      showRecords: lbMode !== "off",
      showPP: opts.showPP !== false,
      showFcPP: opts.showFcPP !== false,

      localRecords: leaderboard,
      aimStrains: sim.aimStrains,
      speedStrains: sim.speedStrains,
      readingStrains: sim.readingStrains,
      bpmPoints: sim.bpmPoints,
      k1Events: sim.k1Events,
      k2Events: sim.k2Events,
      hitResults: opts.classicScore
        ? sim.hitResults.map((h) => ({ ...h, score: h.classicScore || h.score }))
        : sim.hitResults,
    };
    fs.writeFileSync(timelinePath, JSON.stringify(payload), "utf8");

    job.stage = "Наложение HUD-оверлея · 0%";
    job.progress = Math.max(job.progress, ovStartPct);
    this.onEvent("progress", {
      id: job.id, state: job.state, progress: job.progress, stage: job.stage, speed: "",
      log: `Композитинг HUD (${width}x${height} @ ${fps}fps, ${durationSec.toFixed(1)}s)…`,
    });

    // Pad end cleanly for custom Results Screen + silky 0.85s fade-to-black at the very end!
    const fadeOutDur = 0.85;
    const fadeOutStart = Math.max(0.5, durationSec - fadeOutDur);
    const vChain = resultsHoldSec > 0.1
      ? `[0:v]tpad=stop_mode=clone:stop_duration=${resultsHoldSec.toFixed(2)}[base];[base][1:v]overlay=0:0:shortest=1:alpha=premultiplied,fade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOutDur.toFixed(2)},format=yuv420p[vout]`
      : `[0:v][1:v]overlay=0:0:shortest=1:alpha=premultiplied,fade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOutDur.toFixed(2)},format=yuv420p[vout]`;

    const ffArgs = [
      "-y",
      "-i", rawMp4,
      "-f", "rawvideo",
      "-pix_fmt", "bgra",
      "-s", `${width}x${height}`,
      "-r", String(fps),
      "-i", "pipe:0",
      "-filter_complex", vChain,
      "-map", "[vout]",
      "-map", "0:a?",
    ];
    if (resultsHoldSec > 0.1) {
      ffArgs.push("-af", `apad=pad_dur=${resultsHoldSec.toFixed(2)},afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOutDur.toFixed(2)}`, "-c:a", "aac", "-b:a", "256k", "-t", durationSec.toFixed(3));
    } else {
      ffArgs.push("-af", `afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOutDur.toFixed(2)}`, "-c:a", "aac", "-b:a", "256k");
    }
    if (encoder === "h264_nvenc") {
      ffArgs.push("-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", String(quality), "-b:v", "0");
    } else if (encoder === "hevc_nvenc") {
      ffArgs.push("-c:v", "hevc_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", String(quality), "-b:v", "0");
    } else {
      ffArgs.push("-c:v", "libx264", "-preset", "fast", "-crf", String(quality));
    }
    ffArgs.push("-movflags", "+faststart", finalMp4);

    return new Promise((resolve, reject) => {
      const ovProc = spawn(this.paths.overlayExe, [timelinePath], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      const ffProc = spawn(this.paths.ffmpegExe, ffArgs, { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] });
      job.procs.push(ovProc, ffProc);

      ovProc.stdout.pipe(ffProc.stdin);
      ffProc.stdin.on("error", () => {}); // Ignore EPIPE if ffmpeg closes early on shortest=1

      let ffErr = "";
      ffProc.stderr.on("data", (buf) => {
        const s = buf.toString("utf8");
        ffErr += s;
        const mTime = s.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        const mSpd = s.match(/speed=\s*([\d.]+x)/);
        if (mTime && durationSec > 0) {
          const curSec = Number(mTime[1]) * 3600 + Number(mTime[2]) * 60 + Number(mTime[3]);
          const ratio = Math.max(0, Math.min(1, curSec / durationSec));
          const pct = Math.min(99, Math.round(ovStartPct + ratio * (99 - ovStartPct)));
          job.progress = Math.max(job.progress, pct);
          job.stage = `Наложение HUD-оверлея · ${Math.round(ratio * 100)}%`;
          if (mSpd) job.speed = mSpd[1];
          this.onEvent("progress", {
            id: job.id, state: job.state, progress: job.progress, stage: job.stage, speed: job.speed,
          });
        }
      });

      ffProc.on("close", (code) => {
        job.procs = job.procs.filter((p) => p !== ovProc && p !== ffProc);
        try { ovProc.kill(); } catch {}
        try { fs.unlinkSync(timelinePath); } catch {}
        if (code === 0 || job.cancelled) resolve();
        else reject(new Error(`FFmpeg overlay failed (${code}): ${ffErr.slice(-240)}`));
      });

      ffProc.on("error", (err) => {
        try { ovProc.kill(); } catch {}
        try { fs.unlinkSync(timelinePath); } catch {}
        reject(err);
      });
    });
  }

  cancel() {
    if (this.previewProc) {
      try { execFile("taskkill", ["/PID", String(this.previewProc.pid), "/T", "/F"], () => {}); } catch {}
      this.previewProc = null;
    }
    if (!this.current || !this.current.procs || !this.current.procs.length) return false;
    this.current.cancelled = true;
    for (const p of this.current.procs) {
      try { execFile("taskkill", ["/PID", String(p.pid), "/T", "/F"], () => {}); } catch {}
    }
    return true;
  }
}

module.exports = { RenderManager, resolvePaths, PROJECT_ROOT, findDefaultFallbackSkin, exactEngineDiffCache, applyExactCalibration };
