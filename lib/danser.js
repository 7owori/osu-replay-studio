const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, execFile } = require("child_process");

const PROJECT_ROOT = path.resolve(__dirname, "..");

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
    // Otherwise pick first skin that contains selection-mod-hardrock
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
  const danserDir = overrides.danserDir || (isPackaged
    ? path.join(process.resourcesPath, "danser")
    : path.join(PROJECT_ROOT, "bin", "danser"));
  const rendersDir = overrides.rendersDir || (isPackaged
    ? path.join(os.homedir(), "Videos", "OsuReplayStudio")
    : path.join(PROJECT_ROOT, "renders"));
  const osuSkinsDir = path.join(process.env.LOCALAPPDATA, "osu!", "Skins");
  return {
    danserDir,
    danserExe: path.join(danserDir, "danser-cli.exe"),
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

  // Paths
  base.General.OsuSongsDir = opts.songsDir || paths.osuSongsDir;
  base.General.OsuSkinsDir = opts.skinsDir || paths.osuSkinsDir;
  base.General.OsuReplaysDir = paths.osuReplaysDir;
  base.General.DiscordPresenceOn = false;
  base.General.UnpackOszFiles = true;

  // Resolution & Encoding
  const width = forPreview ? 1280 : (Number(opts.width) || 1920);
  const height = forPreview ? 720 : (Number(opts.height) || 1080);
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

  // Motion Blur
  base.Recording.MotionBlur.Enabled = !forPreview && Boolean(opts.motionBlur);
  if (opts.motionBlur) {
    base.Recording.MotionBlur.OversampleMultiplier = Number(opts.mbMultiplier) || 8;
    base.Recording.MotionBlur.BlendFrames = Number(opts.mbBlendFrames) || 12;
  }

  // Skin & FallbackSkin (uses a clean osu! skin for missing mod/grade icons instead of danser default!)
  base.Skin.CurrentSkin = opts.skin || "default";
  base.Skin.FallbackSkin = opts.fallbackSkin || paths.defaultFallbackSkin || "default";
  base.Skin.UseColorsFromSkin = opts.useSkinColors !== false;
  base.Skin.UseBeatmapColors = Boolean(opts.useBeatmapColors);
  base.Skin.Cursor.UseSkinCursor = opts.useSkinCursor !== false;
  base.Skin.Cursor.Scale = Number(opts.cursorScale ?? 1.0);
  base.Skin.Cursor.TrailScale = Number(opts.cursorScale ?? 1.0);

  base.Cursor.CursorRipples = Boolean(opts.cursorRipples);
  base.Cursor.Colors.EnableRainbow = Boolean(opts.cursorRainbow);

  // Objects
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
  base.Playfield.LeadInTime = 0.5;
  base.Playfield.LeadInHold = 0;
  base.Playfield.FadeOutTime = 1.5;

  // HUD & Overlays
  const showHud = opts.showHud !== false;
  const showKeyOverlay = showHud && opts.showKeyOverlay !== false;
  const showPP = showHud && opts.showPP !== false;
  const showFcPP = showHud && opts.showFcPP !== false;

  base.Gameplay.Score.Show = showHud && opts.showScore !== false;
  base.Gameplay.Score.ShowGradeAlways = false;
  base.Gameplay.ComboCounter.Show = showHud && opts.showCombo !== false;
  base.Gameplay.HpBar.Show = showHud && opts.showHpBar !== false;
  base.Gameplay.KeyOverlay.Show = showKeyOverlay;

  // HitErrorMeter: never collides with playfield border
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
  base.Gameplay.ScoreBoard.Show = showHud && Boolean(opts.showScoreboard);
  base.Gameplay.Mods.Show = showHud && opts.showMods !== false;
  base.Gameplay.Mods.ShowLazerMod = false;

  // Boundaries: transparent inner fill so it doesn't clash with skin bg or hitbar
  base.Gameplay.Boundaries.Enabled = Boolean(opts.showPlayfieldBorder);
  base.Gameplay.Boundaries.BackgroundOpacity = 0;
  base.Gameplay.Boundaries.BorderOpacity = 0.55;

  base.Gameplay.ShowResultsScreen = opts.showResultsScreen !== false;
  base.Gameplay.ResultsScreenTime = Number(opts.resultsScreenTime ?? 4);
  base.Gameplay.ShowWarningArrows = false;
  base.Gameplay.ShowHitLighting = Boolean(opts.showHitLighting);
  base.Gameplay.AlwaysSkipIntro = Boolean(opts.skipIntro);
  base.Gameplay.IgnoreFailsInReplays = Boolean(opts.ignoreFails);
  base.Gameplay.LazerClassicScore = Boolean(opts.classicScore);

  // Custom Statistics: Live Tapping BPM (next to K1/K2) + FC PP counter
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

  // Audio
  base.Audio.GeneralVolume = Math.max(0, Math.min(1, Number(opts.volumeGlobal ?? 70) / 100));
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

  renderPreviewFrame(replayPath, opts = {}, timeSec = 45) {
    return new Promise((resolve, reject) => {
      if (this.current && this.current.state === "running") {
        return reject(new Error("Render in progress"));
      }
      if (!fs.existsSync(replayPath)) {
        return reject(new Error("Replay file not found"));
      }

      if (this.previewProc) {
        try { execFile("taskkill", ["/PID", String(this.previewProc.pid), "/T", "/F"], () => {}); } catch {}
        this.previewProc = null;
      }

      const settings = buildDanserSettings(this.paths, opts, true);
      fs.writeFileSync(this.paths.previewSettingsPath, JSON.stringify(settings, null, 2), "utf8");

      const sec = Math.max(1, Number(timeSec) || 45);
      const args = [
        `-settings=${this.paths.previewSettingsName}`,
        "-noupdatecheck",
        "-nodbcheck",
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
        if (this.previewProc === proc) this.previewProc = null;
        reject(err);
      });
      proc.on("close", (code) => {
        if (this.previewProc === proc) this.previewProc = null;
        if (code === 0 && fs.existsSync(this.paths.previewImagePath)) {
          resolve(this.paths.previewImagePath);
        } else {
          reject(new Error(`Preview frame failed (code ${code}): ${errOut.slice(-200)}`));
        }
      });
    });
  }

  startRender(replayPath, opts = {}) {
    if (this.current && this.current.state === "running") {
      throw new Error("A render is already in progress");
    }
    if (this.previewProc) {
      try { execFile("taskkill", ["/PID", String(this.previewProc.pid), "/T", "/F"], () => {}); } catch {}
      this.previewProc = null;
    }
    if (!fs.existsSync(replayPath)) {
      throw new Error(`Replay file not found: ${replayPath}`);
    }
    if (!fs.existsSync(this.paths.danserExe)) {
      throw new Error(`danser-cli.exe not found at ${this.paths.danserExe}`);
    }

    fs.mkdirSync(this.paths.rendersDir, { recursive: true });

    const settings = buildDanserSettings(this.paths, opts, false);
    fs.writeFileSync(this.paths.activeSettingsPath, JSON.stringify(settings, null, 2), "utf8");

    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const rawTitle = opts.outputName || path.basename(replayPath, ".osr");
    const outBase = sanitizeFilename(`${rawTitle}_${ts}`);
    const expectedOutput = path.join(this.paths.rendersDir, `${outBase}.mp4`);

    const args = [
      `-settings=${this.paths.activeSettingsName}`,
      "-noupdatecheck",
      "-preciseprogress",
      `-r=${replayPath}`,
      `-out=${outBase}`,
    ];
    if (opts.noDbCheck !== false) args.push("-nodbcheck");
    if (opts.skipIntro) args.push("-skip");
    if (opts.startSec !== undefined && opts.startSec !== "" && Number(opts.startSec) > 0) {
      args.push(`-start=${Number(opts.startSec)}`);
    }
    if (opts.endSec !== undefined && opts.endSec !== "" && Number(opts.endSec) > 0) {
      args.push(`-end=${Number(opts.endSec)}`);
    }

    const id = `rnd_${Date.now()}`;
    const job = {
      id,
      state: "running",
      phase: "init",     // init -> video (0..85) -> audio (85..96) -> mux (96..100)
      lastRawPct: 0,
      progress: 0,
      stage: "Подготовка...",
      speed: "",
      outputFile: `${outBase}.mp4`,
      outputPath: expectedOutput,
      startedAt: Date.now(),
      replayName: path.basename(replayPath),
      logs: [],
      proc: null,
      cancelled: false,
      error: null,
    };
    this.current = job;

    // Single unified strictly-monotonic progress bar:
    //   0..2%   Init / loading beatmap
    //   2..85%  Video encoding (danser first Progress: 0..100%)
    //  85..96%  Audio mixing   (danser second Progress: 0..100%)
    //  96..100% Muxing MP4
    const pushLog = (line) => {
      const clean = line.trimEnd();
      if (!clean) return;
      job.logs.push(clean);
      if (job.logs.length > 300) job.logs.shift();

      if (/Starting encoding|Starting rendering/i.test(clean) && job.phase === "init") {
        job.phase = "video";
        job.progress = Math.max(job.progress, 2);
        job.stage = "Рендеринг видео · 0%";
      } else if (/Video pipe closed|Starting audio|Mixing audio|Rendering audio/i.test(clean)) {
        job.phase = "audio";
        job.lastRawPct = 0;
        job.progress = Math.max(job.progress, 85);
        job.stage = "Сведение аудио...";
      } else if (/Starting composing|Combining|Muxing|Merging/i.test(clean)) {
        job.phase = "mux";
        job.progress = Math.max(job.progress, 97);
        job.stage = "Сборка MP4...";
      } else if (/^.*Finished!$/i.test(clean) || /Video is available at:/i.test(clean)) {
        job.phase = "done";
        job.progress = 100;
        job.stage = "Готово";
      }

      const mProg = clean.match(/Progress:\s*(\d+)%/i);
      if (mProg) {
        const raw = Number(mProg[1]);
        // If danser didn't print an explicit transition line, detect reset from >=90% down to <=20%
        if (job.phase === "init") job.phase = "video";
        if (job.phase === "video" && job.lastRawPct >= 90 && raw <= 20) {
          job.phase = "audio";
        }
        job.lastRawPct = raw;

        if (job.phase === "video") {
          const mapped = Math.round(2 + (raw / 100) * 83); // 2..85
          job.progress = Math.max(job.progress, mapped);
          job.stage = `Рендеринг видео · ${raw}%`;
        } else if (job.phase === "audio") {
          const mapped = Math.round(85 + (raw / 100) * 11); // 85..96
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
        log: clean,
      });
    };

    const proc = spawn(this.paths.danserExe, args, {
      cwd: this.paths.danserDir,
      windowsHide: true,
    });
    job.proc = proc;

    const handleChunk = (buf) => {
      for (const line of buf.toString("utf8").split(/\r?\n/)) pushLog(line);
    };
    proc.stdout.on("data", handleChunk);
    proc.stderr.on("data", handleChunk);

    proc.on("error", (err) => {
      job.state = "error";
      job.error = err.message;
      job.stage = `Ошибка: ${err.message}`;
      this.onEvent("done", this.getStatus());
    });

    proc.on("close", (code) => {
      job.proc = null;
      if (job.cancelled) {
        job.state = "cancelled";
        job.stage = "Отменено";
        if (fs.existsSync(expectedOutput)) {
          try { fs.unlinkSync(expectedOutput); } catch {}
        }
      } else if (code === 0 && fs.existsSync(expectedOutput)) {
        job.state = "done";
        job.progress = 100;
        job.stage = "Готово";
        job.elapsedSec = Number(((Date.now() - job.startedAt) / 1000).toFixed(1));
      } else {
        job.state = "error";
        job.error = `danser-cli завершился с кодом ${code}. ${job.logs.slice(-5).join(" | ")}`;
        job.stage = "Ошибка рендера";
      }
      this.onEvent("done", this.getStatus());
    });

    this.onEvent("started", this.getStatus());
    return this.getStatus();
  }

  cancel() {
    if (this.previewProc) {
      try { execFile("taskkill", ["/PID", String(this.previewProc.pid), "/T", "/F"], () => {}); } catch {}
      this.previewProc = null;
    }
    if (!this.current || !this.current.proc) return false;
    this.current.cancelled = true;
    const pid = this.current.proc.pid;
    execFile("taskkill", ["/PID", String(pid), "/T", "/F"], () => {});
    return true;
  }
}

module.exports = { RenderManager, resolvePaths, PROJECT_ROOT };
