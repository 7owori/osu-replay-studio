const $ = (id) => document.getElementById(id);

let allReplays = [];
let allSkins = [];
let selectedReplay = null;
let currentVideoPath = null;
let isRendering = false;
let previewDebounce = null;
let previewSeq = 0;

function showToast(msg, ms = 3200) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add("hidden"), ms);
}

function fmtSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function fmtDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch { return ""; }
}

function modBadgesHtml(mods) {
  if (!mods || !mods.length) return `<span class="mod-pill">NM</span>`;
  return mods.map((m) => `<span class="mod-pill ${m.toLowerCase()}">${m}</span>`).join("");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ============================================================
// REAL DANSER-GO 16:9 FRAME PREVIEW ENGINE
// ============================================================
const ZONES = {
  full:       { left: "1%",  top: "2%",  width: "98%", height: "96%", label: "Весь экран" },
  playfield:  { left: "15%", top: "3%",  width: "70%", height: "94%", label: "Игровое поле" },
  hp:         { left: "0%",  top: "0%",  width: "35%", height: "11%", label: "Полоса HP" },
  score:      { left: "75%", top: "0%",  width: "24%", height: "15%", label: "Счёт и точность" },
  mods:       { left: "82%", top: "14%", width: "17%", height: "14%", label: "Иконки модов" },
  pp:         { left: "0%",  top: "17%", width: "22%", height: "10%", label: "PP / FC PP" },
  hitCounter: { left: "0%",  top: "24%", width: "18%", height: "8%",  label: "100 / 50 / Miss / SB" },
  strain:     { left: "0%",  top: "31%", width: "13%", height: "12%", label: "График сложности" },
  scoreboard: { left: "0%",  top: "41%", width: "16%", height: "28%", label: "Таблица очков" },
  combo:      { left: "0%",  top: "84%", width: "16%", height: "15%", label: "Комбо" },
  keys:       { left: "93%", top: "36%", width: "7%",  height: "32%", label: "Клавиши K1/K2" },
  bpm:        { left: "82%", top: "44%", width: "13%", height: "12%", label: "BPM нажатий" },
  aimError:   { left: "86%", top: "74%", width: "13%", height: "22%", label: "Aim Error Meter" },
  hitError:   { left: "38%", top: "93%", width: "24%", height: "7%",  label: "Hit Error Bar" },
  ur:         { left: "43%", top: "89%", width: "14%", height: "7%",  label: "Unstable Rate (UR)" },
};

function updateStaticIndicators() {
  const o = collectOptions();
  const encLabel = o.encoder === "h264_nvenc" ? "NVENC H.264" : o.encoder === "hevc_nvenc" ? "NVENC HEVC" : "CPU x264";
  const mbChip = o.motionBlur ? `<span class="pv-spec-chip accent">MB ${o.mbMultiplier}x</span>` : "";
  $("pvSpecPills").innerHTML = `
    <span class="pv-spec-chip">${o.width}&times;${o.height}</span>
    <span class="pv-spec-chip">${o.fps} FPS</span>
    <span class="pv-spec-chip accent">${encLabel} CQ${o.quality}</span>
    ${mbChip}
  `;

  // Audio meters
  $("pvMeterGlobal").style.width = `${o.volumeGlobal}%`;
  $("pvMeterMusic").style.width = `${Math.round((o.volumeMusic * o.volumeGlobal) / 100)}%`;
  $("pvMeterHit").style.width = `${Math.round((o.volumeHitsound * o.volumeGlobal) / 100)}%`;
  $("pvNoBmHit").classList.toggle("hidden", !o.ignoreBeatmapHitsounds);

  // Clip timeline
  const totalRef = 180;
  const s = o.startSec !== "" ? Math.max(0, Number(o.startSec)) : null;
  const e = o.endSec !== "" ? Math.max(0, Number(o.endSec)) : null;
  $("pvSkipZone").style.width = o.skipIntro && s === null ? "10%" : "0%";
  if (s !== null || e !== null) {
    const startPct = s !== null ? Math.min(95, (s / totalRef) * 100) : (o.skipIntro ? 10 : 0);
    const endPct = e !== null ? Math.min(100, Math.max(startPct + 4, (e / totalRef) * 100)) : 100;
    $("pvClipRange").style.left = `${startPct}%`;
    $("pvClipRange").style.width = `${endPct - startPct}%`;
    $("pvClipLabel").textContent = `${s ?? 0}с — ${e ?? "конец"}с`;
  } else {
    $("pvClipRange").style.left = o.skipIntro ? "10%" : "0%";
    $("pvClipRange").style.width = o.skipIntro ? "90%" : "100%";
    $("pvClipLabel").textContent = o.skipIntro ? "Без интро" : "Вся карта";
  }
}

function schedulePreviewRender(delayMs = 550) {
  updateStaticIndicators();
  if (!selectedReplay || isRendering) return;
  clearTimeout(previewDebounce);
  previewDebounce = setTimeout(fetchRealPreviewFrame, delayMs);
}

async function fetchRealPreviewFrame() {
  if (!selectedReplay || isRendering) return;
  const mySeq = ++previewSeq;
  const timeSec = Math.max(1, Number($("pvTimeSec").value) || 45);

  $("pvDot").classList.add("busy");
  $("pvLoadingBadge").classList.remove("hidden");
  $("pvPlaceholderText").textContent = "Рендер реального кадра из danser-go (~2–3с)...";

  try {
    const resp = await fetch("/api/preview-frame", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        replayPath: selectedReplay.filePath,
        options: collectOptions(),
        timeSec,
      }),
    }).then((r) => r.json());

    if (mySeq !== previewSeq) return; // Superseded by newer change

    if (resp.ok && resp.url) {
      const img = $("pvRealImg");
      img.onload = () => {
        img.classList.remove("hidden");
        $("pvPlaceholder").classList.add("hidden");
        $("pvLoadingBadge").classList.add("hidden");
        $("pvDot").classList.remove("busy");
      };
      img.onerror = () => {
        $("pvLoadingBadge").classList.add("hidden");
        $("pvDot").classList.remove("busy");
      };
      img.src = resp.url;
    } else {
      $("pvLoadingBadge").classList.add("hidden");
      $("pvDot").classList.remove("busy");
      if ($("pvRealImg").classList.contains("hidden")) {
        $("pvPlaceholderText").textContent = resp.error || "Не удалось снять кадр";
      }
    }
  } catch {
    if (mySeq === previewSeq) {
      $("pvLoadingBadge").classList.add("hidden");
      $("pvDot").classList.remove("busy");
    }
  }
}

function bindPreviewInteractions() {
  // Visual controls trigger debounced real danser frame refresh
  const visualIds = new Set([
    "optSkin", "optBgDim", "optBgBlur", "optCursorScale",
    "optUseSkinCursor", "optUseSkinColors", "optUseBeatmapColors",
    "optSnakingIn", "optShowStoryboard", "optShowVideo", "optCursorRipples", "optShowHitLighting",
    "optShowHud", "optShowPP", "optShowFcPP", "optShowTapBpm",
    "optShowHitCounter", "optShowSliderBreaks", "optShowUR", "optShowHitError",
    "optShowAimError", "optShowStrainGraph", "optShowKeyOverlay",
    "optShowScore", "optShowCombo", "optShowHpBar", "optShowMods",
    "optShowBoundaries", "optShowScoreboard", "optClassicScore",
  ]);

  document.querySelectorAll(".settings-body input, .settings-body select").forEach((el) => {
    el.addEventListener("input", () => {
      updateStaticIndicators();
      if (visualIds.has(el.id)) schedulePreviewRender(650);
    });
    el.addEventListener("change", () => {
      updateStaticIndicators();
      if (visualIds.has(el.id)) schedulePreviewRender(300);
    });
  });

  // Preview time controls
  $("btnPvPrev").addEventListener("click", () => {
    const cur = Math.max(1, (Number($("pvTimeSec").value) || 45) - 15);
    $("pvTimeSec").value = cur;
    schedulePreviewRender(100);
  });
  $("btnPvNext").addEventListener("click", () => {
    const cur = Math.min(999, (Number($("pvTimeSec").value) || 45) + 15);
    $("pvTimeSec").value = cur;
    schedulePreviewRender(100);
  });
  $("pvTimeSec").addEventListener("change", () => schedulePreviewRender(200));
  $("btnPvRefresh").addEventListener("click", () => fetchRealPreviewFrame());

  // Subtle hover zone overlay on the real danser frame
  const zoneBox = $("pvZoneBox");
  const zoneLbl = $("pvZoneLabel");
  document.querySelectorAll("[data-zone]").forEach((ctrl) => {
    ctrl.addEventListener("mouseenter", () => {
      const zKey = ctrl.dataset.zone;
      $("pvAudioBox").classList.toggle("pv-highlight", zKey === "audio");
      $("pvTimelineBox").classList.toggle("pv-highlight", zKey === "timeline");
      const z = ZONES[zKey];
      if (z) {
        zoneBox.style.left = z.left;
        zoneBox.style.top = z.top;
        zoneBox.style.width = z.width;
        zoneBox.style.height = z.height;
        zoneLbl.textContent = z.label;
        zoneBox.classList.remove("hidden");
      } else {
        zoneBox.classList.add("hidden");
      }
    });
    ctrl.addEventListener("mouseleave", () => {
      zoneBox.classList.add("hidden");
      $("pvAudioBox").classList.remove("pv-highlight");
      $("pvTimelineBox").classList.remove("pv-highlight");
    });
  });
}

// ============================================================
// TABS & FORM CONTROLS
// ============================================================
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
    $(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

const rangeMap = [
  ["optQuality", "valQuality", (v) => v],
  ["optBgDim", "valBgDim", (v) => v],
  ["optBgBlur", "valBgBlur", (v) => v],
  ["optCursorScale", "valCursorScale", (v) => Number(v).toFixed(2)],
  ["optVolGlobal", "valVolGlobal", (v) => v],
  ["optVolMusic", "valVolMusic", (v) => v],
  ["optVolHit", "valVolHit", (v) => v],
  ["optMbMult", "valMbMult", (v) => v],
  ["optMbBlend", "valMbBlend", (v) => v],
];
for (const [inpId, lblId, fn] of rangeMap) {
  $(inpId).addEventListener("input", () => { $(lblId).textContent = fn($(inpId).value); });
}

$("optMotionBlur").addEventListener("change", () => {
  $("mbSettings").classList.toggle("hidden", !$("optMotionBlur").checked);
});

function collectOptions() {
  const [w, h] = $("optResolution").value.split("x").map(Number);
  return {
    width: w,
    height: h,
    fps: Number($("optFps").value),
    encoder: $("optEncoder").value,
    quality: Number($("optQuality").value),
    motionBlur: $("optMotionBlur").checked,
    mbMultiplier: Number($("optMbMult").value),
    mbBlendFrames: Number($("optMbBlend").value),
    skipIntro: $("optSkipIntro").checked,
    showResultsScreen: $("optShowResults").checked,
    ignoreFails: $("optIgnoreFails").checked,

    skin: $("optSkin").value,
    bgDim: Number($("optBgDim").value),
    bgBlur: Number($("optBgBlur").value),
    cursorScale: Number($("optCursorScale").value),
    useSkinCursor: $("optUseSkinCursor").checked,
    useSkinColors: $("optUseSkinColors").checked,
    useBeatmapColors: $("optUseBeatmapColors").checked,
    snakingIn: $("optSnakingIn").checked,
    showStoryboard: $("optShowStoryboard").checked,
    showVideo: $("optShowVideo").checked,
    cursorRipples: $("optCursorRipples").checked,
    showHitLighting: $("optShowHitLighting").checked,

    showHud: $("optShowHud").checked,
    showPP: $("optShowPP").checked,
    showFcPP: $("optShowFcPP").checked,
    showTapBpm: $("optShowTapBpm").checked,
    showHitCounter: $("optShowHitCounter").checked,
    showUR: $("optShowUR").checked,
    showHitError: $("optShowHitError").checked,
    showAimError: $("optShowAimError").checked,
    showStrainGraph: $("optShowStrainGraph").checked,
    showKeyOverlay: $("optShowKeyOverlay").checked,
    showScore: $("optShowScore").checked,
    showCombo: $("optShowCombo").checked,
    showHpBar: $("optShowHpBar").checked,
    showMods: $("optShowMods").checked,
    showPlayfieldBorder: $("optShowBoundaries").checked,
    showScoreboard: $("optShowScoreboard").checked,
    showSliderBreaks: $("optShowSliderBreaks").checked,
    classicScore: $("optClassicScore").checked,

    volumeGlobal: Number($("optVolGlobal").value),
    volumeMusic: Number($("optVolMusic").value),
    volumeHitsound: Number($("optVolHit").value),
    ignoreBeatmapHitsounds: $("optIgnoreBeatmapHitsounds").checked,
    startSec: $("optStartSec").value.trim(),
    endSec: $("optEndSec").value.trim(),
  };
}

function applyPreset(p) {
  if (!p) return;
  if (p.width && p.height) {
    const val = `${p.width}x${p.height}`;
    if ([...$("optResolution").options].some((o) => o.value === val)) $("optResolution").value = val;
  }
  const setVal = (id, v) => { if (v !== undefined && v !== null) $(id).value = v; };
  const setChk = (id, v) => { if (typeof v === "boolean") $(id).checked = v; };

  setVal("optFps", p.fps);
  setVal("optEncoder", p.encoder);
  setVal("optQuality", p.quality);
  setChk("optMotionBlur", p.motionBlur);
  $("mbSettings").classList.toggle("hidden", !$("optMotionBlur").checked);
  setVal("optMbMult", p.mbMultiplier);
  setVal("optMbBlend", p.mbBlendFrames);
  setChk("optSkipIntro", p.skipIntro);
  setChk("optShowResults", p.showResultsScreen);
  setChk("optIgnoreFails", p.ignoreFails);

  if (p.skin) setVal("optSkin", p.skin);
  setVal("optBgDim", p.bgDim);
  setVal("optBgBlur", p.bgBlur);
  setVal("optCursorScale", p.cursorScale);
  setChk("optUseSkinCursor", p.useSkinCursor);
  setChk("optUseSkinColors", p.useSkinColors);
  setChk("optUseBeatmapColors", p.useBeatmapColors);
  setChk("optSnakingIn", p.snakingIn);
  setChk("optShowStoryboard", p.showStoryboard);
  setChk("optShowVideo", p.showVideo);
  setChk("optCursorRipples", p.cursorRipples);
  setChk("optShowHitLighting", p.showHitLighting);

  setChk("optShowHud", p.showHud);
  setChk("optShowPP", p.showPP);
  setChk("optShowFcPP", p.showFcPP);
  setChk("optShowTapBpm", p.showTapBpm);
  setChk("optShowHitCounter", p.showHitCounter);
  setChk("optShowUR", p.showUR);
  setChk("optShowHitError", p.showHitError);
  setChk("optShowAimError", p.showAimError);
  setChk("optShowStrainGraph", p.showStrainGraph);
  setChk("optShowKeyOverlay", p.showKeyOverlay);
  setChk("optShowScore", p.showScore);
  setChk("optShowCombo", p.showCombo);
  setChk("optShowHpBar", p.showHpBar);
  setChk("optShowMods", p.showMods);
  setChk("optShowBoundaries", p.showPlayfieldBorder);
  setChk("optShowScoreboard", p.showScoreboard);
  setChk("optShowSliderBreaks", p.showSliderBreaks);
  setChk("optClassicScore", p.classicScore);

  setVal("optVolGlobal", p.volumeGlobal);
  setVal("optVolMusic", p.volumeMusic);
  setVal("optVolHit", p.volumeHitsound);
  setChk("optIgnoreBeatmapHitsounds", p.ignoreBeatmapHitsounds);

  for (const [inpId, lblId, fn] of rangeMap) {
    $(lblId).textContent = fn($(inpId).value);
  }
  updateStaticIndicators();
}

// ============================================================
// REPLAYS, SKINS, VIDEOS, RENDERING, UPDATER
// ============================================================
function renderReplayList() {
  const q = $("replaySearch").value.trim().toLowerCase();
  const filtered = allReplays.filter((r) => {
    if (!q) return true;
    return (
      r.title.toLowerCase().includes(q) ||
      r.player.toLowerCase().includes(q) ||
      (r.mods || []).join("").toLowerCase().includes(q)
    );
  });

  const el = $("replayList");
  if (!filtered.length) {
    el.innerHTML = `<div class="empty-state">Реплеи не найдены</div>`;
    return;
  }

  el.innerHTML = filtered
    .map((r) => {
      const sel = selectedReplay && selectedReplay.filePath === r.filePath ? "selected" : "";
      const missStr = r.countMiss > 0 ? `<span class="miss-bad">${r.countMiss}X</span>` : `<span class="acc-good">FC</span>`;
      return `
        <div class="replay-card ${sel}" data-path="${escapeHtml(r.filePath)}">
          <div class="replay-title">${escapeHtml(r.title)}</div>
          <div class="replay-meta">
            <div class="replay-stats">
              ${modBadgesHtml(r.mods)}
              <span class="acc-good">${r.accuracy.toFixed(2)}%</span>
              ${missStr}
              <span>${r.maxCombo}x</span>
            </div>
            <span class="src-tag">${escapeHtml(r.source)} &middot; ${fmtDate(r.playedAt)}</span>
          </div>
        </div>
      `;
    })
    .join("");

  el.querySelectorAll(".replay-card").forEach((card) => {
    card.addEventListener("click", () => {
      const p = card.dataset.path;
      const found = allReplays.find((x) => x.filePath === p);
      if (found) selectReplay(found);
    });
  });
}

function selectReplay(r) {
  selectedReplay = r;
  renderReplayList();
  $("selectedBanner").innerHTML = `
    <div class="selected-title">${escapeHtml(r.title)}</div>
    <div class="selected-sub">
      <span>Игрок: <strong>${escapeHtml(r.player)}</strong></span>
      ${modBadgesHtml(r.mods)}
      <span class="acc-good">${r.accuracy.toFixed(2)}%</span>
      <span>${r.count300}/${r.count100}/${r.count50}/${r.countMiss}</span>
      <span>Макс. комбо: ${r.maxCombo}x</span>
    </div>
  `;
  $("btnRender").disabled = isRendering;
  schedulePreviewRender(150);
}

function renderSkinSelect(preferredName) {
  const q = $("skinSearch").value.trim().toLowerCase();
  const prev = preferredName || $("optSkin").value;
  const sel = $("optSkin");
  const list = allSkins.filter((s) => !q || s.name.toLowerCase().includes(q));
  sel.innerHTML = `<option value="default">default (стандартный)</option>` +
    list.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`).join("");

  if (prev && [...sel.options].some((o) => o.value === prev)) {
    sel.value = prev;
  } else if ([...sel.options].some((o) => o.value === "rektygon editnov")) {
    sel.value = "rektygon editnov";
  }
}

async function loadReplays() {
  const res = await fetch("/api/replays").then((r) => r.json());
  allReplays = res.replays || [];
  renderReplayList();
  if (!selectedReplay && allReplays.length) selectReplay(allReplays[0]);
}

async function loadSkins(preferredName) {
  const res = await fetch("/api/skins").then((r) => r.json());
  allSkins = res.skins || [];
  renderSkinSelect(preferredName);

  const skinNamesLower = new Set(allSkins.map((s) => s.name.toLowerCase()));
  const unimported = (res.oskFiles || []).filter((o) => !skinNamesLower.has(o.name.toLowerCase()));
  const bar = $("lazerOskBar");
  if (unimported.length) {
    bar.classList.remove("hidden");
    bar.innerHTML = `<span>Найдены .osk из lazer:</span>` +
      unimported.map((o) => `<button class="btn btn-sm btn-secondary" data-osk="${escapeHtml(o.filePath)}">+ ${escapeHtml(o.name)}</button>`).join("");
    bar.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", async () => {
        b.disabled = true;
        b.textContent = "Импорт...";
        const resp = await fetch("/api/import-osk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filePath: b.dataset.osk }),
        }).then((r) => r.json());
        if (resp.skinName) {
          showToast(`Скин «${resp.skinName}» импортирован!`);
          await loadSkins(resp.skinName);
          schedulePreviewRender(150);
        }
      });
    });
  } else {
    bar.classList.add("hidden");
  }
}

async function loadVideos(autoPlayName) {
  const res = await fetch("/api/videos").then((r) => r.json());
  const videos = res.videos || [];
  $("videoCount").textContent = String(videos.length);
  const el = $("videoList");

  if (!videos.length) {
    el.innerHTML = `<div class="empty-state">Пока нет отрендеренных видео</div>`;
    return;
  }

  el.innerHTML = videos
    .map((v) => {
      const act = currentVideoPath === v.filePath ? "active" : "";
      return `
        <div class="video-card ${act}" data-url="${escapeHtml(v.url)}" data-path="${escapeHtml(v.filePath)}" data-name="${escapeHtml(v.name)}">
          <div class="video-name">${escapeHtml(v.name)}</div>
          <div class="video-foot">
            <span>${fmtSize(v.sizeBytes)} &middot; ${fmtDate(v.createdAt)}</span>
            <div class="video-btns">
              <button class="btn btn-ghost btn-sm btn-reveal" data-path="${escapeHtml(v.filePath)}" title="Показать в папке">&#128193;</button>
              <button class="btn btn-ghost btn-sm btn-del" data-name="${escapeHtml(v.name)}" title="Удалить">&#128465;</button>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  el.querySelectorAll(".video-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      playVideo(card.dataset.url, card.dataset.path, card.dataset.name);
    });
  });

  el.querySelectorAll(".btn-reveal").forEach((btn) => {
    btn.addEventListener("click", () => {
      fetch("/api/open-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filePath: btn.dataset.path }),
      });
    });
  });

  el.querySelectorAll(".btn-del").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm(`Удалить ${btn.dataset.name}?`)) return;
      await fetch(`/api/videos/${encodeURIComponent(btn.dataset.name)}`, { method: "DELETE" });
      if (currentVideoPath && currentVideoPath.endsWith(btn.dataset.name)) {
        $("playerWrap").classList.add("hidden");
        $("videoPlayer").pause();
        currentVideoPath = null;
      }
      await loadVideos();
    });
  });

  if (autoPlayName) {
    const target = videos.find((v) => v.name === autoPlayName);
    if (target) playVideo(target.url, target.filePath, target.name);
  }
}

function playVideo(url, filePath, name) {
  currentVideoPath = filePath;
  $("playerWrap").classList.remove("hidden");
  $("playerTitle").textContent = name;
  const vp = $("videoPlayer");
  vp.src = url;
  vp.load();
  vp.play().catch(() => {});
  document.querySelectorAll(".video-card").forEach((c) => {
    c.classList.toggle("active", c.dataset.path === filePath);
  });
}

async function uploadOsrFile(file) {
  if (!file) return;
  showToast(`Загрузка ${file.name}...`);
  const resp = await fetch("/api/upload-osr", {
    method: "POST",
    headers: { "X-Filename": encodeURIComponent(file.name) },
    body: await file.arrayBuffer(),
  }).then((r) => r.json());
  if (resp.replay) {
    await loadReplays();
    selectReplay(resp.replay);
    showToast("Реплей загружен!");
  } else {
    showToast(`Ошибка: ${resp.error || "не удалось прочитать .osr"}`);
  }
}

const dz = $("dropZone");
dz.addEventListener("click", () => $("fileInputOsr").click());
$("fileInputOsr").addEventListener("change", (e) => uploadOsrFile(e.target.files[0]));
dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
dz.addEventListener("drop", (e) => {
  e.preventDefault();
  dz.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (file) uploadOsrFile(file);
});

$("btnImportOsk").addEventListener("click", () => $("fileInputOsk").click());
$("fileInputOsk").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  showToast(`Импорт скина ${file.name}...`);
  const resp = await fetch("/api/import-osk", {
    method: "POST",
    headers: { "X-Filename": encodeURIComponent(file.name) },
    body: await file.arrayBuffer(),
  }).then((r) => r.json());
  if (resp.skinName) {
    showToast(`Скин «${resp.skinName}» готов!`);
    await loadSkins(resp.skinName);
    schedulePreviewRender(150);
  }
});

$("replaySearch").addEventListener("input", renderReplayList);
$("skinSearch").addEventListener("input", () => renderSkinSelect());
$("btnRefreshReplays").addEventListener("click", loadReplays);
$("btnOpenRenders").addEventListener("click", () => {
  fetch("/api/open-folder", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
});
$("btnPlayerReveal").addEventListener("click", () => {
  if (!currentVideoPath) return;
  fetch("/api/open-folder", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filePath: currentVideoPath }),
  });
});
$("btnReindex").addEventListener("click", async () => {
  showToast("Обновляю базу карт danser-go в фоне...");
  await fetch("/api/reindex-db", { method: "POST" });
});

// Auto-updater UI
function applyUpdateState(st, showFeedback = false) {
  if (!st) return;
  if (st.currentVersion) $("appVersion").textContent = `v${st.currentVersion}`;
  const btnUp = $("btnUpdateNow");
  const btnChk = $("btnCheckUpdate");

  if (st.status === "available") {
    btnUp.classList.remove("hidden");
    btnUp.disabled = false;
    btnUp.textContent = `⬇ Обновить до v${st.latestVersion}`;
    if (showFeedback) showToast(`Доступна новая версия v${st.latestVersion}!`, 4500);
  } else if (st.status === "downloading") {
    btnUp.classList.remove("hidden");
    btnUp.disabled = true;
    btnUp.textContent = `Скачивание ${st.progress || 0}%...`;
  } else if (st.status === "ready") {
    btnUp.classList.remove("hidden");
    btnUp.disabled = true;
    btnUp.textContent = "Запуск установщика...";
    showToast("Обновление скачано! Запускаю установщик...", 4000);
  } else {
    btnUp.classList.add("hidden");
    if (showFeedback && st.status === "up-to-date") {
      showToast(`Установлена последняя версия (v${st.currentVersion})`);
    } else if (showFeedback && st.status === "error") {
      showToast(`Не удалось проверить обновления: ${st.error}`, 4500);
    }
  }
  btnChk.disabled = st.status === "checking" || st.status === "downloading";
}

$("btnCheckUpdate").addEventListener("click", async () => {
  $("btnCheckUpdate").disabled = true;
  showToast("Проверяю обновления на GitHub...");
  const st = await fetch("/api/update/check", { method: "POST" }).then((r) => r.json());
  applyUpdateState(st, true);
});

$("btnUpdateNow").addEventListener("click", async () => {
  $("btnUpdateNow").disabled = true;
  showToast("Скачиваю обновление с GitHub...");
  await fetch("/api/update/install", { method: "POST" });
});

$("btnToggleLog").addEventListener("click", () => {
  const log = $("renderLog");
  const hidden = log.classList.toggle("hidden");
  $("btnToggleLog").textContent = hidden ? "Показать лог" : "Скрыть лог";
});

function setRenderUI(status) {
  isRendering = status.state === "running";
  $("btnRender").disabled = isRendering || !selectedReplay;
  $("btnRender").classList.toggle("hidden", isRendering);
  $("btnCancel").classList.toggle("hidden", !isRendering);

  if (status.state === "idle") {
    $("progressBox").classList.add("hidden");
    return;
  }

  $("progressBox").classList.remove("hidden");
  $("progressStage").textContent = status.stage || status.state;
  $("progressPct").textContent = `${status.progress || 0}%`;
  $("progressBar").style.width = `${status.progress || 0}%`;
  $("progressSpeed").textContent = status.speed ? `Скорость: ${status.speed}` : "";

  if (status.logs && status.logs.length) {
    $("renderLog").textContent = status.logs.join("\n");
    $("renderLog").scrollTop = $("renderLog").scrollHeight;
  }
}

$("btnRender").addEventListener("click", async () => {
  if (!selectedReplay || isRendering) return;
  const options = collectOptions();
  options.outputName = selectedReplay.title;
  $("renderLog").textContent = "";
  const resp = await fetch("/api/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ replayPath: selectedReplay.filePath, options }),
  }).then((r) => r.json());
  if (resp.error) {
    showToast(`Ошибка: ${resp.error}`, 5000);
  } else {
    setRenderUI(resp);
  }
});

$("btnCancel").addEventListener("click", async () => {
  await fetch("/api/render/cancel", { method: "POST" });
  showToast("Отмена рендера...");
});

function connectSSE() {
  const es = new EventSource("/api/events");
  es.addEventListener("status", (e) => setRenderUI(JSON.parse(e.data)));
  es.addEventListener("started", (e) => setRenderUI(JSON.parse(e.data)));
  es.addEventListener("progress", (e) => {
    const d = JSON.parse(e.data);
    $("progressStage").textContent = d.stage;
    $("progressPct").textContent = `${d.progress}%`;
    $("progressBar").style.width = `${d.progress}%`;
    if (d.speed) $("progressSpeed").textContent = `Скорость: ${d.speed}`;
    if (d.log) {
      const logEl = $("renderLog");
      logEl.textContent += (logEl.textContent ? "\n" : "") + d.log;
      logEl.scrollTop = logEl.scrollHeight;
    }
  });
  es.addEventListener("done", async (e) => {
    const d = JSON.parse(e.data);
    setRenderUI(d);
    if (d.state === "done") {
      showToast(`Видео готово за ${d.elapsedSec || "?"}с!`, 4500);
      await loadVideos(d.outputFile);
    } else if (d.state === "error") {
      showToast("Ошибка рендера — открой лог для деталей", 5000);
      $("renderLog").classList.remove("hidden");
      $("btnToggleLog").textContent = "Скрыть лог";
    }
  });
  es.addEventListener("db_reindexed", () => showToast("База карт обновлена!"));
  es.addEventListener("update", (e) => applyUpdateState(JSON.parse(e.data), false));
}

// Init
(async function init() {
  bindPreviewInteractions();
  const info = await fetch("/api/info").then((r) => r.json());
  if (info.version) $("appVersion").textContent = `v${info.version}`;
  if (info.update) applyUpdateState(info.update, false);
  await loadSkins(info.preset?.skin);
  if (info.preset) applyPreset(info.preset);
  await loadReplays();
  await loadVideos();
  if (info.status) setRenderUI(info.status);
  updateStaticIndicators();
  connectSSE();
})();
