/* ================================================================
   CatatDrum — Main Application Controller
   ================================================================ */
(function () {
  const {
    INSTRUMENTS,
    INST_MAP,
    parseTimeSig,
    getTotalSteps,
    createEmptyBar,
    stepsFromPatterns,
    GROOVE_TEMPLATES,
    createDemoSongs,
    DrumAudioEngine,
    renderSheetSVG,
    renderMiniBarSVG,
    renderLegendItemSVG,
  } = window.CatatDrum;

  const STORAGE_KEY = "catatdrum_data_v1";
  const PREFS_KEY = "catatdrum_prefs_v1";

  const audio = new DrumAudioEngine();

  // State
  let songs = [];
  let activeSongId = null;
  let activeBarIndex = 0;
  let cursorStep = 0;
  let articMode = 1; // 1=normal, 2=accent, 3=ghost
  let loopBar = false;
  let countIn = true;
  let voiceCountIn = true;
  let voiceCue = false;
  let metronome = true;

  // Live Record / Tap-to-Chart state
  let liveRecPanelOpen = false;
  let isRecording = false;
  let recCountingIn = false;
  let recTimerId = null;
  let recStartMs = 0;
  let recStartBar = 0;
  let recCurrentBar = 0;
  let recCurrentBeat = 0;
  let recHitCount = 0;
  let recAutoExpand = true;
  let recMonitor = true;
  let recSkipTrack = false;
  let recClearedBars = new Set();
  let trackLoaded = false;
  let trackObjUrl = null;
  let trackSyncPlay = true;
  let recPadMap = {};
  let rdOpen = false;
  let rdPadMap = {};
  let deferredInstallPrompt = null;
  let viewMode = "staff"; // "staff" | "map"
  let noteStyle = "icon"; // "icon" (gambar drum) | "classic" (not balok biasa)
  let showRests = true;
  let barsPerLine = 4;
  let zoom = 100;
  let theme = "paper";
  let setlistOpen = window.innerWidth > 960;
  let editorOpen = true;
  let stageMode = false;
  let autoScroll = false;
  let wakeLock = null;
  let copiedBar = null;
  let templateFilter = "all";
  let ctxTarget = null; // { startIdx, endIdx, label }
  let ctxActiveTab = "note"; // "note" | "beat"

  // Playback visual handle
  let sheetHandle = null;
  let playingBarIdx = -1;
  let playingStepIdx = -1;

  // Undo/Redo per session
  const undoStack = [];
  const redoStack = [];
  const MAX_UNDO = 40;

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  let toastTimer = null;
  function showToast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add("hidden"), 2200);
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getActiveSong() {
    let s = songs.find((x) => x.id === activeSongId);
    if (!s && songs.length) {
      s = songs[0];
      activeSongId = s.id;
    }
    return s;
  }

  function getActiveBar() {
    const song = getActiveSong();
    if (!song || !song.bars.length) return null;
    if (activeBarIndex >= song.bars.length) activeBarIndex = song.bars.length - 1;
    if (activeBarIndex < 0) activeBarIndex = 0;
    return song.bars[activeBarIndex];
  }

  // ==================== STORAGE ====================
  function loadAll() {
    try {
      const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
      if (prefs.theme === "stage" || prefs.theme === "paper") theme = prefs.theme;
      if (prefs.barsPerLine) barsPerLine = Number(prefs.barsPerLine) || 4;
      if (prefs.zoom) zoom = Number(prefs.zoom) || 100;
      if (typeof prefs.showRests === "boolean") showRests = prefs.showRests;
      if (typeof prefs.metronome === "boolean") metronome = prefs.metronome;
      if (typeof prefs.countIn === "boolean") countIn = prefs.countIn;
      if (typeof prefs.voiceCountIn === "boolean") voiceCountIn = prefs.voiceCountIn;
      if (typeof prefs.voiceCue === "boolean") voiceCue = prefs.voiceCue;
      if (prefs.viewMode === "map" || prefs.viewMode === "staff") viewMode = prefs.viewMode;
      if (prefs.noteStyle === "icon" || prefs.noteStyle === "classic") noteStyle = prefs.noteStyle;
      if (typeof prefs.trackSyncPlay === "boolean") trackSyncPlay = prefs.trackSyncPlay;
    } catch (_) {}

    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (raw && Array.isArray(raw.songs) && raw.songs.length) {
        songs = raw.songs;
        activeSongId = raw.activeSongId || songs[0].id;
      } else {
        songs = createDemoSongs();
        activeSongId = songs[0].id;
      }
    } catch (_) {
      songs = createDemoSongs();
      activeSongId = songs[0].id;
    }

    document.documentElement.setAttribute("data-theme", theme);
  }

  let saveTimer = null;
  function saveAll(immediate) {
    const doSave = () => {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ songs, activeSongId })
        );
        localStorage.setItem(
          PREFS_KEY,
          JSON.stringify({ theme, barsPerLine, zoom, showRests, metronome, countIn, voiceCountIn, voiceCue, viewMode, noteStyle, trackSyncPlay })
        );
        const status = $("saveStatus");
        if (status) status.textContent = "Tersimpan otomatis";
      } catch (e) {
        const status = $("saveStatus");
        if (status) status.textContent = "Gagal simpan (memori penuh)";
      }
    };
    clearTimeout(saveTimer);
    if (immediate) doSave();
    else saveTimer = setTimeout(doSave, 180);
  }

  // ==================== UNDO / REDO ====================
  function pushUndo() {
    const song = getActiveSong();
    if (!song) return;
    undoStack.push({ songId: song.id, snapshot: deepClone(song), barIdx: activeBarIndex });
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack.length = 0;
    updateUndoButtons();
  }

  function undo() {
    if (!undoStack.length) return;
    const item = undoStack.pop();
    const idx = songs.findIndex((s) => s.id === item.songId);
    if (idx === -1) return;
    redoStack.push({ songId: item.songId, snapshot: deepClone(songs[idx]), barIdx: activeBarIndex });
    songs[idx] = item.snapshot;
    activeSongId = item.songId;
    activeBarIndex = Math.min(item.barIdx, songs[idx].bars.length - 1);
    updateUndoButtons();
    saveAll();
    renderAll();
    showToast("Undo");
  }

  function redo() {
    if (!redoStack.length) return;
    const item = redoStack.pop();
    const idx = songs.findIndex((s) => s.id === item.songId);
    if (idx === -1) return;
    undoStack.push({ songId: item.songId, snapshot: deepClone(songs[idx]), barIdx: activeBarIndex });
    songs[idx] = item.snapshot;
    activeSongId = item.songId;
    activeBarIndex = Math.min(item.barIdx, songs[idx].bars.length - 1);
    updateUndoButtons();
    saveAll();
    renderAll();
    showToast("Redo");
  }

  function updateUndoButtons() {
    $("btnUndo").disabled = undoStack.length === 0;
    $("btnRedo").disabled = redoStack.length === 0;
  }

  // ==================== RENDERING ====================
  function renderAll() {
    renderSetlist();
    renderSongHeader();
    renderSheet();
    renderEditor();
    syncToolbarUI();
  }

  function syncToolbarUI() {
    $("btnLoopBar").classList.toggle("active", loopBar);
    $("btnCountIn").classList.toggle("active", countIn);
    $("btnVoiceCountIn").classList.toggle("active", voiceCountIn);
    $("btnVoiceCue").classList.toggle("active", voiceCue);
    $("btnMetronome").classList.toggle("active", metronome);
    $("liveRecBar").classList.toggle("hidden", !liveRecPanelOpen);
    $("btnOpenLiveRecBar").classList.toggle("active", liveRecPanelOpen);
    $("btnRecAutoExpand").classList.toggle("active", recAutoExpand);
    $("btnRecMonitor").classList.toggle("active", recMonitor);
    $("btnTrackSyncPlay").classList.toggle("active", trackSyncPlay);
    $("btnViewMode").classList.toggle("active", viewMode === "map");
    $("viewModeText").textContent = viewMode === "map" ? "Lihat Not Balok" : "Peta HP (Ringkas)";
    $("btnStageViewMode").classList.toggle("active", viewMode === "map");
    $("btnStageViewMode").textContent = viewMode === "map" ? "Not Balok" : "Peta HP";
    $("notationContainer").classList.toggle("hidden", viewMode === "map");
    $("phoneMapContainer").classList.toggle("hidden", viewMode !== "map");
    const activeSong = getActiveSong();
    const anchor = activeSong && typeof activeSong.trackAnchorSec === "number" ? activeSong.trackAnchorSec : 0;
    $("trackAnchorLabel").textContent = anchor.toFixed(1) + "s";
    $("btnStageMetronome").classList.toggle("active", metronome);
    $("btnToggleRest").classList.toggle("active", showRests);
    $("btnNoteStyle").classList.toggle("active", noteStyle === "icon");
    $("noteStyleText").textContent = noteStyle === "icon" ? "Not: Gambar" : "Not: Balok";
    $("selectBarsPerLine").value = String(barsPerLine);
    $("zoomLabel").textContent = zoom + "%";
    $("sheetPaper").style.fontSize = "";
    const container = $("notationContainer");
    if (zoom === 100) {
      container.style.width = "100%";
    } else {
      container.style.width = zoom + "%";
    }

    $("setlistPanel").classList.toggle("collapsed", !setlistOpen);
    $("editorDrawer").classList.toggle("collapsed", !editorOpen);
    $("btnToggleEditor").classList.toggle("active", editorOpen);
    $("editorToggleText").textContent = editorOpen ? "Sembunyikan Editor" : "Tampilkan Editor";

    $("iconMoon").classList.toggle("hidden", theme === "stage");
    $("iconSun").classList.toggle("hidden", theme !== "stage");

    const modeNames = { 1: "Normal", 2: "Aksen >", 3: "Ghost ()" };
    $("articModeLabel").textContent = modeNames[articMode] || "Normal";
    $("btnArticMode").classList.toggle("active", articMode !== 1);
  }

  function renderSetlist() {
    const query = ($("inputSearchSong").value || "").trim().toLowerCase();
    const list = $("songList");
    list.innerHTML = "";
    $("setlistCount").textContent = `${songs.length} lagu`;

    songs.forEach((song, idx) => {
      if (query) {
        const hay = `${song.title} ${song.artist} ${song.notes}`.toLowerCase();
        if (!hay.includes(query)) return;
      }

      const li = document.createElement("li");
      li.className = "song-item" + (song.id === activeSongId ? " active" : "");

      const num = document.createElement("div");
      num.className = "song-num";
      num.textContent = String(idx + 1);

      const info = document.createElement("div");
      info.className = "song-info";
      const t = document.createElement("div");
      t.className = "song-item-title";
      t.textContent = (song.title || "").trim() || "Tanpa Judul";
      const m = document.createElement("div");
      m.className = "song-item-meta";
      m.textContent = `${song.bpm} BPM · ${song.timeSig} · ${song.bars.length} bar${song.artist ? " · " + song.artist : ""}`;
      info.appendChild(t);
      info.appendChild(m);

      const actions = document.createElement("div");
      actions.className = "song-item-actions";

      const btnUp = document.createElement("button");
      btnUp.className = "song-act-btn";
      btnUp.title = "Geser ke atas";
      btnUp.textContent = "↑";
      btnUp.onclick = (e) => {
        e.stopPropagation();
        if (idx > 0) {
          const tmp = songs[idx - 1];
          songs[idx - 1] = songs[idx];
          songs[idx] = tmp;
          saveAll();
          renderSetlist();
        }
      };

      const btnDown = document.createElement("button");
      btnDown.className = "song-act-btn";
      btnDown.title = "Geser ke bawah";
      btnDown.textContent = "↓";
      btnDown.onclick = (e) => {
        e.stopPropagation();
        if (idx < songs.length - 1) {
          const tmp = songs[idx + 1];
          songs[idx + 1] = songs[idx];
          songs[idx] = tmp;
          saveAll();
          renderSetlist();
        }
      };

      const btnDup = document.createElement("button");
      btnDup.className = "song-act-btn";
      btnDup.title = "Duplikat lagu";
      btnDup.textContent = "⧉";
      btnDup.onclick = (e) => {
        e.stopPropagation();
        const copy = deepClone(song);
        copy.id = "song_" + Math.random().toString(36).slice(2, 9);
        copy.title = (copy.title || "Lagu") + " (Salinan)";
        songs.splice(idx + 1, 0, copy);
        activeSongId = copy.id;
        activeBarIndex = 0;
        saveAll();
        renderAll();
        showToast("Lagu diduplikat");
      };

      const btnDel = document.createElement("button");
      btnDel.className = "song-act-btn del";
      btnDel.title = "Hapus lagu";
      btnDel.textContent = "✕";
      btnDel.onclick = (e) => {
        e.stopPropagation();
        if (songs.length <= 1) {
          showToast("Minimal harus ada 1 lagu di setlist");
          return;
        }
        if (confirm(`Hapus lagu "${song.title || "Tanpa Judul"}"?`)) {
          songs.splice(idx, 1);
          if (activeSongId === song.id) {
            activeSongId = songs[Math.max(0, idx - 1)].id;
            activeBarIndex = 0;
          }
          saveAll();
          renderAll();
          showToast("Lagu dihapus");
        }
      };

      actions.appendChild(btnUp);
      actions.appendChild(btnDown);
      actions.appendChild(btnDup);
      actions.appendChild(btnDel);

      li.appendChild(num);
      li.appendChild(info);
      li.appendChild(actions);

      li.onclick = () => {
        if (activeSongId !== song.id) {
          if (audio.isPlaying) stopPlayback();
          activeSongId = song.id;
          activeBarIndex = 0;
          cursorStep = 0;
          saveAll();
          renderAll();
          if (window.innerWidth <= 960) {
            setlistOpen = false;
            syncToolbarUI();
          }
        }
      };

      list.appendChild(li);
    });
  }

  function autoResizeTextarea(el) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(180, Math.max(32, el.scrollHeight)) + "px";
  }

  function updateNotesBadge() {
    const song = getActiveSong();
    const btnLbl = $("notesBtnLabel");
    if (!song || !btnLbl) return;
    const barNoteCount = (song.bars || []).filter((b) => (b.note || "").trim()).length;
    const hasMain = Boolean((song.notes || "").trim());
    const total = barNoteCount + (hasMain ? 1 : 0);
    btnLbl.textContent = total > 0 ? `+ Catatan (${total})` : "+ Catatan";
  }

  function renderSongHeader() {
    const song = getActiveSong();
    if (!song) return;
    $("inputSongTitle").value = song.title || "";
    $("inputSongArtist").value = song.artist || "";
    $("inputBpm").value = String(song.bpm || 120);
    $("selectTimeSig").value = song.timeSig || "4/4";
    $("inputSwing").value = String(song.swing || 0);
    $("swingLabel").textContent = (song.swing || 0) + "%";
    const notesText = song.notes || "";
    const ta = $("inputSongNotes");
    ta.value = notesText;
    autoResizeTextarea(ta);

    const printNotes = $("chartNotesDisplay");
    printNotes.textContent = notesText.trim();
    printNotes.classList.toggle("has-notes", Boolean(notesText.trim()));

    $("chartTitleDisplay").textContent = (song.title || "").trim() || "Tanpa Judul";
    $("chartArtistDisplay").textContent = (song.artist || "").trim();
    $("chartTempoBadge").textContent = `♩ = ${song.bpm || 120}${song.swing ? ` (Swing ${song.swing}%)` : ""}`;
    $("chartTimeSigBadge").textContent = song.timeSig || "4/4";

    $("stageSongTitle").textContent = (song.title || "").trim() || "Tanpa Judul";
    $("stageSongMeta").textContent = `${song.bpm || 120} BPM · ${song.timeSig || "4/4"}${song.artist ? " · " + song.artist : ""}`;
    updateNotesBadge();
  }

  function renderLegendBar() {
    const wrap = $("printLegend");
    if (!wrap) return;
    wrap.innerHTML = "";
    if (noteStyle === "icon" && window.CatatDrum.createInstIconSVG) {
      const order = ["crash", "hh_open", "hh_closed", "ride", "tom_hi", "tom_mid", "snare", "xstick", "tom_floor", "kick", "hh_pedal"];
      order.forEach((id) => {
        const inst = INST_MAP[id];
        if (!inst) return;
        const item = document.createElement("span");
        item.className = "legend-mini-item";
        item.appendChild(window.CatatDrum.createInstIconSVG(inst, 18, theme));
        const txt = document.createElement("span");
        txt.textContent = inst.short === "BD" ? "Kick" : inst.short === "SD" ? "Snare" : inst.label;
        item.appendChild(txt);
        wrap.appendChild(item);
      });
      const extra = document.createElement("span");
      extra.className = "legend-mini-item";
      extra.innerHTML = "<strong>%</strong> Ulang Bar";
      wrap.appendChild(extra);
    } else {
      wrap.innerHTML =
        '<span><strong>X</strong> (atas garis 5) = Closed HH</span>' +
        '<span><strong>⊗</strong> = Open HH</span>' +
        '<span><strong>X̶</strong> (ledger atas) = Crash</span>' +
        '<span><strong>X</strong> (garis 5) = Ride</span>' +
        '<span><strong>●</strong> (spasi 4) = Tom 1</span>' +
        '<span><strong>●</strong> (garis 4) = Tom 2</span>' +
        '<span><strong>●</strong> (spasi 3) = Snare</span>' +
        '<span><strong>(●)</strong> = Ghost</span>' +
        '<span><strong>●</strong> (spasi 2) = Floor Tom</span>' +
        '<span><strong>●</strong> (spasi 1) = Kick</span>' +
        '<span><strong>X</strong> (bawah garis 1) = HH Pedal</span>' +
        '<span><strong>%</strong> = Ulang Bar</span>';
    }
  }

  function renderSheet() {
    const song = getActiveSong();
    if (!song) return;
    renderLegendBar();

    if (viewMode === "map") {
      renderPhoneMap(song);
      sheetHandle = null;
      return;
    }

    const container = $("notationContainer");
    sheetHandle = renderSheetSVG(container, song, {
      barsPerLine,
      activeBarIndex,
      showRests,
      theme,
      noteStyle,
      compact: false,
    });

    // Click any bar in the sheet music to jump to it; right-click to open quick edit popover
    if (sheetHandle && sheetHandle.svg) {
      sheetHandle.svg.querySelectorAll(".notation-bar-hit").forEach((rect) => {
        rect.addEventListener("click", () => {
          const idx = parseInt(rect.getAttribute("data-bar-index"), 10);
          if (!isNaN(idx)) {
            selectBar(idx);
          }
        });
        rect.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const idx = parseInt(rect.getAttribute("data-bar-index"), 10);
          if (!isNaN(idx)) {
            const b = song.bars[idx];
            openBarContextPopover(e.clientX, e.clientY, idx, idx, (b && b.section) || "");
          }
        });
      });
    }

    if (playingBarIdx >= 0 && sheetHandle) {
      sheetHandle.updatePlayhead(playingBarIdx, playingStepIdx, getBarTotalSteps(playingBarIdx));
    }
  }

  function isBarSilent(bar) {
    if (!bar) return true;
    if (bar.mode === "simile" || bar.mode === "slash") return false;
    const st = bar.steps || {};
    return !Object.keys(st).some((k) => st[k] && Object.keys(st[k]).some((id) => st[k][id]));
  }

  function describeBarGroove(bar) {
    if (!bar) return "";
    if (bar.mode === "slash") return "Groove / Slash bebas";
    if (isBarSilent(bar)) return "Tidak ada pukulan (DIAM)";
    const found = new Set();
    const st = bar.steps || {};
    Object.keys(st).forEach((s) => {
      Object.keys(st[s]).forEach((id) => {
        if (!st[s][id]) return;
        if (id === "kick") found.add("Kick");
        else if (id === "snare") found.add("Snare");
        else if (id === "xstick") found.add("X-Stick");
        else if (id === "hh_closed") found.add("HH");
        else if (id === "hh_open") found.add("Open HH");
        else if (id === "ride") found.add("Ride");
        else if (id === "crash") found.add("Crash");
        else if (id.startsWith("tom_")) found.add("Tom");
        else if (id === "hh_pedal") found.add("HH Pedal");
      });
    });
    return [...found].join(" · ") || "Groove";
  }

  // Group consecutive bars into compact cards for mobile reading & 1-page PDF print
  function renderPhoneMap(song) {
    const wrap = $("phoneMapContainer");
    wrap.innerHTML = "";
    const bars = song.bars || [];
    if (!bars.length) return;

    const groups = [];
    let cur = null;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const silent = isBarSilent(b);
      const explicitLabel = (b.section || "").trim();
      const hasBreakCue = /diam|stop/i.test(b.cue || "");
      const startsNew =
        !cur ||
        Boolean(explicitLabel) ||
        Boolean(b.repeatStart) ||
        (silent && !cur.isDiam) ||
        (!silent && cur.isDiam) ||
        (hasBreakCue && !cur.isDiam && cur.bars.length > 0 && b.mode !== "simile");

      if (startsNew) {
        cur = {
          label: explicitLabel || (silent || hasBreakCue ? "DIAM" : i === 0 ? "Intro" : "Groove"),
          isDiam: silent && (explicitLabel === "" || /diam|break|stop/i.test(explicitLabel) || /diam|stop/i.test(b.cue || "")),
          startIdx: i,
          endIdx: i,
          bars: [b],
          cues: b.cue ? [b.cue] : [],
          notes: (b.note || "").trim() ? [`Bar ${i + 1}: ${b.note.trim()}`] : [],
          repeatCount: "",
          sampleBar: b.mode === "simile" && i > 0 ? audio.resolveBar(song, i) : b,
        };
        groups.push(cur);
      } else {
        cur.endIdx = i;
        cur.bars.push(b);
        if (b.cue && !cur.cues.includes(b.cue)) cur.cues.push(b.cue);
        if ((b.note || "").trim()) cur.notes.push(`Bar ${i + 1}: ${b.note.trim()}`);
      }
      if (b.repeatEnd && b.repeatCount) cur.repeatCount = b.repeatCount;
    }

    groups.forEach((g) => {
      const card = document.createElement("div");
      const isReff = /^reff|^chorus/i.test(g.label);
      const isDiam = g.isDiam || /^diam$/i.test(g.label);
      const isActive = activeBarIndex >= g.startIdx && activeBarIndex <= g.endIdx;
      card.className =
        "map-card" +
        (isReff ? " is-reff" : "") +
        (isDiam ? " is-diam" : "") +
        (isActive ? " active" : "");

      const badge = document.createElement("div");
      badge.className = "map-card-badge";
      const nm = document.createElement("div");
      nm.className = "map-sec-name";
      nm.textContent = g.label;
      const rng = document.createElement("div");
      rng.className = "map-bar-range";
      rng.textContent = g.startIdx === g.endIdx ? `Bar ${g.startIdx + 1}` : `Bar ${g.startIdx + 1}–${g.endIdx + 1}`;
      badge.appendChild(nm);
      badge.appendChild(rng);

      const info = document.createElement("div");
      info.className = "map-card-info";
      const line1 = document.createElement("div");
      line1.className = "map-count-line";
      const cnt = document.createElement("span");
      cnt.className = "map-bar-count";
      const mult = g.repeatCount ? ` × ${g.repeatCount}` : "";
      cnt.textContent = `${g.bars.length} Bar${mult}`;
      line1.appendChild(cnt);
      g.cues.forEach((c) => {
        const tag = document.createElement("span");
        tag.className = "map-cue-tag";
        tag.textContent = c;
        line1.appendChild(tag);
      });
      const desc = document.createElement("div");
      desc.className = "map-groove-desc";
      desc.textContent = describeBarGroove(g.sampleBar);
      info.appendChild(line1);
      info.appendChild(desc);
      if (g.notes && g.notes.length) {
        g.notes.forEach((nt) => {
          const nl = document.createElement("div");
          nl.className = "map-note-line";
          nl.textContent = "📝 " + nt;
          info.appendChild(nl);
        });
      }

      const prev = document.createElement("div");
      prev.className = "map-card-preview";
      if (isDiam) {
        const box = document.createElement("div");
        box.className = "map-diam-box";
        box.textContent = `DIAM · ${g.bars.length} BAR`;
        prev.appendChild(box);
      } else {
        const renderMini = window.CatatDrum.renderMiniBarFromBar;
        if (renderMini) {
          prev.appendChild(renderMini(g.sampleBar, song.timeSig, theme, noteStyle));
        }
      }

      card.appendChild(badge);
      card.appendChild(info);
      card.appendChild(prev);

      card.onclick = () => {
        viewMode = "staff";
        activeBarIndex = g.startIdx;
        cursorStep = 0;
        saveAll();
        syncToolbarUI();
        renderAll();
      };

      card.oncontextmenu = (e) => {
        e.preventDefault();
        e.stopPropagation();
        openBarContextPopover(e.clientX, e.clientY, g.startIdx, g.endIdx, g.label);
      };

      card.title = "Klik = buka Not Balok · Klik kanan = Edit Catatan & Ketukan langsung di sini";

      wrap.appendChild(card);
    });
  }

  function autoCompactSong() {
    const song = getActiveSong();
    if (!song || song.bars.length < 2) return;
    pushUndo();
    let changed = 0;
    let lastPatternKey = null;

    song.bars.forEach((bar, i) => {
      if (i === 0) {
        lastPatternKey = bar.mode === "notes" && !isBarSilent(bar) ? JSON.stringify(bar.steps || {}) + "|" + (bar.subdiv || 2) : null;
        return;
      }
      if (bar.mode === "simile") return;
      if (bar.mode !== "notes" || isBarSilent(bar)) {
        lastPatternKey = null;
        return;
      }
      const key = JSON.stringify(bar.steps || {}) + "|" + (bar.subdiv || 2);
      const hasMarker = Boolean((bar.section || "").trim() || (bar.cue || "").trim() || bar.repeatStart || bar.repeatEnd);
      if (!hasMarker && lastPatternKey && key === lastPatternKey) {
        bar.mode = "simile";
        changed++;
      } else {
        lastPatternKey = key;
      }
    });

    saveAll();
    renderAll();
    if (changed > 0) {
      showToast(`${changed} birama sama diringkas jadi %!`);
    } else {
      showToast("Tidak ada birama berulang yang bisa dipadatkan");
    }
  }

  function getBarTotalSteps(barIdx) {
    const song = getActiveSong();
    if (!song || !song.bars[barIdx]) return 8;
    const bar = song.bars[barIdx];
    return getTotalSteps(song.timeSig, bar.subdiv || 2);
  }

  function selectBar(idx) {
    const song = getActiveSong();
    if (!song) return;
    const prev = activeBarIndex;
    activeBarIndex = Math.max(0, Math.min(song.bars.length - 1, idx));
    cursorStep = 0;
    if (sheetHandle) sheetHandle.setActiveBar(activeBarIndex, prev);
    renderEditor();
  }

  function renderEditor() {
    const song = getActiveSong();
    const bar = getActiveBar();
    if (!song || !bar) return;

    $("activeBarLabel").textContent = `Bar ${activeBarIndex + 1} / ${song.bars.length}`;
    $("inputSection").value = bar.section || "";
    $("inputCue").value = bar.cue || "";
    $("inputBarNote").value = bar.note || "";
    $("selectSubdiv").value = String(bar.subdiv || 2);
    $("selectBarMode").value = bar.mode || "notes";

    $("btnRepeatStart").classList.toggle("active", !!bar.repeatStart);
    $("btnRepeatEnd").classList.toggle("active", !!bar.repeatEnd);
    $("inputRepeatCount").classList.toggle("hidden", !bar.repeatEnd);
    $("inputRepeatCount").value = bar.repeatCount || "";

    const specialBanner = $("specialBarBanner");
    const gridWrap = $("stepGridWrap");

    if (bar.mode === "simile" || bar.mode === "slash") {
      specialBanner.classList.remove("hidden");
      gridWrap.classList.add("hidden");
      $("specialBarMsg").textContent =
        bar.mode === "simile"
          ? "Birama ini menampilkan simbol % (mengulang otomatis birama sebelumnya saat diputar)."
          : "Birama ini dalam mode Slash / Groove ringkas — cocok untuk mencatat cepat saat latihan.";
      return;
    }

    specialBanner.classList.add("hidden");
    gridWrap.classList.remove("hidden");

    const { num, den } = parseTimeSig(song.timeSig);
    const totalSteps = getTotalSteps(song.timeSig, bar.subdiv || 2);
    const stepsPerBeat = totalSteps / num;
    if (cursorStep >= totalSteps) cursorStep = totalSteps - 1;

    const grid = $("stepGrid");
    grid.innerHTML = "";
    grid.style.gridTemplateColumns = `118px repeat(${totalSteps}, minmax(26px, 1fr))`;

    // Header row (beat numbers & subdivisions)
    const corner = document.createElement("div");
    corner.className = "grid-head-label";
    corner.textContent = "Instrumen";
    grid.appendChild(corner);

    const subLabels4 = ["", "e", "&", "a"];
    const subLabels3 = ["", "t", "l"];

    for (let s = 0; s < totalSteps; s++) {
      const beat = Math.floor(s / stepsPerBeat) + 1;
      const sub = s % stepsPerBeat;
      const h = document.createElement("div");
      h.className = "grid-head-step";
      if (sub === 0) {
        h.classList.add("beat");
        h.textContent = String(beat);
      } else if (stepsPerBeat === 2) {
        h.textContent = "&";
      } else if (stepsPerBeat === 3) {
        h.textContent = subLabels3[sub] || "";
      } else if (stepsPerBeat === 4) {
        h.textContent = subLabels4[sub] || "";
      } else {
        h.textContent = "·";
      }
      if (s === cursorStep) h.classList.add("cursor");
      if (playingBarIdx === activeBarIndex && playingStepIdx === s) h.classList.add("playing");
      h.dataset.step = String(s);
      h.onclick = () => {
        cursorStep = s;
        renderEditor();
      };
      grid.appendChild(h);
    }

    // Instrument rows
    INSTRUMENTS.forEach((inst) => {
      const label = document.createElement("div");
      label.className = "grid-inst-label";
      label.title = `${inst.label} — klik untuk dengar suara (Shortcut: ${inst.key})`;
      const left = document.createElement("span");
      left.className = "grid-inst-left";
      if (window.CatatDrum.createInstIconSVG) {
        left.appendChild(window.CatatDrum.createInstIconSVG(inst, 17, theme));
      }
      const nameSpan = document.createElement("span");
      nameSpan.textContent = inst.label;
      left.appendChild(nameSpan);
      const keySpan = document.createElement("span");
      keySpan.className = "inst-key";
      keySpan.textContent = inst.key;
      label.appendChild(left);
      label.appendChild(keySpan);
      label.onclick = () => {
        audio.trigger(inst.id, undefined, 1);
      };
      grid.appendChild(label);

      for (let s = 0; s < totalSteps; s++) {
        const cellVal = (bar.steps && bar.steps[s] && bar.steps[s][inst.id]) || 0;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "grid-cell";
        btn.style.setProperty("--inst-color", inst.color);
        btn.dataset.step = String(s);

        if (s % stepsPerBeat === 0) btn.classList.add("beat-start");
        if (s === cursorStep) btn.classList.add("cursor-col");
        if (playingBarIdx === activeBarIndex && playingStepIdx === s) btn.classList.add("playing-col");

        if (cellVal) {
          btn.classList.add("on");
          if (cellVal === 2) {
            btn.classList.add("accent");
            btn.textContent = ">";
          } else if (cellVal === 3) {
            btn.classList.add("ghost");
            btn.textContent = "g";
          } else {
            btn.textContent = inst.head === "circle" ? "●" : "×";
          }
        }

        btn.onclick = (e) => {
          cursorStep = s;
          if (e.shiftKey) {
            cycleStepNote(inst.id, s);
          } else {
            toggleStepNote(inst.id, s, articMode);
          }
        };

        btn.oncontextmenu = (e) => {
          e.preventDefault();
          cursorStep = s;
          cycleStepNote(inst.id, s);
        };

        grid.appendChild(btn);
      }
    });
  }

  // ==================== BAR EDITING OPERATIONS ====================
  function toggleStepNote(instId, stepIdx, mode) {
    const bar = getActiveBar();
    if (!bar || bar.mode !== "notes") return;
    pushUndo();
    if (!bar.steps) bar.steps = {};
    if (!bar.steps[stepIdx]) bar.steps[stepIdx] = {};

    const cur = bar.steps[stepIdx][instId] || 0;
    const next = cur === mode ? 0 : mode;
    if (next === 0) {
      delete bar.steps[stepIdx][instId];
      if (!Object.keys(bar.steps[stepIdx]).length) delete bar.steps[stepIdx];
    } else {
      bar.steps[stepIdx][instId] = next;
      audio.trigger(instId, undefined, next);
    }
    saveAll();
    renderSheet();
    renderEditor();
  }

  // Cycle: off -> normal (1) -> accent (2) -> ghost (3) -> off
  function cycleStepNote(instId, stepIdx) {
    const bar = getActiveBar();
    if (!bar || bar.mode !== "notes") return;
    pushUndo();
    if (!bar.steps) bar.steps = {};
    if (!bar.steps[stepIdx]) bar.steps[stepIdx] = {};
    const cur = bar.steps[stepIdx][instId] || 0;
    const next = (cur + 1) % 4;
    if (next === 0) {
      delete bar.steps[stepIdx][instId];
      if (!Object.keys(bar.steps[stepIdx]).length) delete bar.steps[stepIdx];
    } else {
      bar.steps[stepIdx][instId] = next;
      audio.trigger(instId, undefined, next);
    }
    saveAll();
    renderSheet();
    renderEditor();
  }

  function addBar(mode, insertAfterActive) {
    const song = getActiveSong();
    if (!song) return;
    pushUndo();
    const prevBar = getActiveBar();
    const newBar = createEmptyBar({
      mode: mode || "notes",
      subdiv: prevBar && prevBar.subdiv ? prevBar.subdiv : 2,
    });
    const insertIdx = insertAfterActive ? activeBarIndex + 1 : song.bars.length;
    song.bars.splice(insertIdx, 0, newBar);
    activeBarIndex = insertIdx;
    cursorStep = 0;
    saveAll();
    renderAll();
  }

  function duplicateActiveBar() {
    const song = getActiveSong();
    const bar = getActiveBar();
    if (!song || !bar) return;
    pushUndo();
    const copy = deepClone(bar);
    copy.id = "bar_" + Math.random().toString(36).slice(2, 9);
    copy.repeatStart = false;
    copy.repeatEnd = false;
    copy.repeatCount = "";
    song.bars.splice(activeBarIndex + 1, 0, copy);
    activeBarIndex++;
    saveAll();
    renderAll();
    showToast(`Bar ${activeBarIndex} diduplikat`);
  }

  function copyActiveBar() {
    const bar = getActiveBar();
    if (!bar) return;
    copiedBar = deepClone(bar);
    showToast(`Bar ${activeBarIndex + 1} disalin`);
  }

  function pasteToActiveBar() {
    if (!copiedBar) {
      showToast("Belum ada birama yang disalin");
      return;
    }
    const bar = getActiveBar();
    if (!bar) return;
    pushUndo();
    bar.mode = copiedBar.mode;
    bar.subdiv = copiedBar.subdiv;
    bar.steps = deepClone(copiedBar.steps || {});
    saveAll();
    renderSheet();
    renderEditor();
    showToast(`Ditempel ke Bar ${activeBarIndex + 1}`);
  }

  function clearActiveBar() {
    const bar = getActiveBar();
    if (!bar) return;
    pushUndo();
    bar.steps = {};
    bar.mode = "notes";
    saveAll();
    renderSheet();
    renderEditor();
    showToast(`Bar ${activeBarIndex + 1} dikosongkan`);
  }

  function deleteActiveBar() {
    const song = getActiveSong();
    if (!song) return;
    if (song.bars.length <= 1) {
      clearActiveBar();
      return;
    }
    pushUndo();
    song.bars.splice(activeBarIndex, 1);
    if (activeBarIndex >= song.bars.length) activeBarIndex = song.bars.length - 1;
    saveAll();
    renderAll();
    showToast("Birama dihapus");
  }

  function createNewSong() {
    const newSong = {
      id: "song_" + Math.random().toString(36).slice(2, 9),
      title: "Lagu Baru " + (songs.length + 1),
      artist: "",
      bpm: 120,
      timeSig: "4/4",
      swing: 0,
      notes: "",
      bars: [
        createEmptyBar({
          section: "Intro",
          subdiv: 2,
          steps: stepsFromPatterns({
            hh_closed: "x x x x x x x x",
            snare:     ". . x . . . x .",
            kick:      "x . . . x . . .",
          }),
        }),
        createEmptyBar({ mode: "simile" }),
        createEmptyBar({ mode: "simile" }),
        createEmptyBar({ mode: "simile" }),
      ],
    };
    songs.push(newSong);
    activeSongId = newSong.id;
    activeBarIndex = 0;
    cursorStep = 0;
    saveAll();
    renderAll();
    $("inputSongTitle").focus();
    $("inputSongTitle").select();
  }

  // ==================== PLAYBACK ====================
  function updatePlayheadUI(barIdx, stepIdx, totalSteps) {
    playingBarIdx = barIdx;
    playingStepIdx = stepIdx;

    if (sheetHandle) {
      const geom = sheetHandle.updatePlayhead(barIdx, stepIdx, totalSteps);
      if (autoScroll && geom && sheetHandle.svg) {
        const scrollWrap = $("sheetScroll");
        const rect = sheetHandle.svg.getBoundingClientRect();
        const vb = sheetHandle.svg.viewBox.baseVal;
        const scaleY = rect.height / (vb.height || 1);
        const targetY = geom.staffTop * scaleY;
        const viewH = scrollWrap.clientHeight;
        if (targetY < scrollWrap.scrollTop + 40 || targetY > scrollWrap.scrollTop + viewH - 120) {
          scrollWrap.scrollTo({ top: Math.max(0, targetY - viewH * 0.3), behavior: "smooth" });
        }
      }
    }

    // Highlight active column in editor grid without full re-render
    if (barIdx === activeBarIndex && editorOpen) {
      const grid = $("stepGrid");
      grid.querySelectorAll(".playing, .playing-col").forEach((el) => {
        el.classList.remove("playing", "playing-col");
      });
      const head = grid.querySelector(`.grid-head-step[data-step="${stepIdx}"]`);
      if (head) head.classList.add("playing");
      grid.querySelectorAll(`.grid-cell[data-step="${stepIdx}"]`).forEach((c) => c.classList.add("playing-col"));
    }
  }

  function getSecPerBar(song) {
    const { num, den } = parseTimeSig(song.timeSig);
    const bpm = Math.min(260, Math.max(40, Number(song.bpm) || 120));
    const secPerBeat = den === 8 ? 30 / bpm : 60 / bpm;
    return secPerBeat * num;
  }

  function startPlayback() {
    const song = getActiveSong();
    if (!song) return;
    const startBar = loopBar ? activeBarIndex : activeBarIndex;
    const audioEl = $("backingAudio");
    const speed = trackLoaded ? (Number($("trackSpeed").value) || 1) : 1;
    const anchorSec = typeof song.trackAnchorSec === "number" ? song.trackAnchorSec : 0;

    $("btnPlay").classList.add("playing");
    $("iconPlay").classList.add("hidden");
    $("iconStop").classList.remove("hidden");
    $("playBtnText").textContent = "Stop";
    $("btnStagePlay").textContent = "■ Stop";
    $("btnStagePlay").classList.add("playing");
    $("btnRdPlay").textContent = "■ Stop";
    $("btnRdPlay").classList.add("playing");
    $("mNavPlayText").textContent = "Stop";

    const launchBackingTrack = () => {
      if (!trackLoaded || !trackSyncPlay) return;
      const targetSec = Math.max(0, anchorSec + startBar * getSecPerBar(song));
      audioEl.playbackRate = speed;
      if (isFinite(audioEl.duration) && targetSec < audioEl.duration) {
        audioEl.currentTime = targetSec;
      } else if (!isFinite(audioEl.duration)) {
        audioEl.currentTime = targetSec;
      }
      audioEl.play().catch(() => {});
    };

    audio.start(
      () => ({
        song: getActiveSong(),
        loopBar,
        countIn,
        voiceCountIn,
        voiceCue,
        metronome,
        speed,
        activeBarIndex,
      }),
      updatePlayheadUI,
      () => {
        playingBarIdx = -1;
        playingStepIdx = -1;
        if (sheetHandle) sheetHandle.clearPlayhead();
        if (trackLoaded && !audioEl.paused) {
          audioEl.pause();
        }
        $("btnPlay").classList.remove("playing");
        $("iconPlay").classList.remove("hidden");
        $("iconStop").classList.add("hidden");
        $("playBtnText").textContent = "Putar";
        $("btnStagePlay").textContent = "▶ Putar";
        $("btnStagePlay").classList.remove("playing");
        $("btnRdPlay").textContent = "▶ Putar";
        $("btnRdPlay").classList.remove("playing");
        $("mNavPlayText").textContent = "Putar";
        $("stepGrid").querySelectorAll(".playing, .playing-col").forEach((el) => {
          el.classList.remove("playing", "playing-col");
        });
      },
      {
        startBarIndex: startBar,
        onCountInDone: launchBackingTrack,
      }
    );
  }

  function stopPlayback() {
    if (trackLoaded) {
      $("backingAudio").pause();
    }
    audio.stop();
  }

  function togglePlayback() {
    if (audio.isPlaying) stopPlayback();
    else startPlayback();
  }

  // ==================== STAGE MODE & WAKE LOCK ====================
  async function requestWakeLock() {
    if ("wakeLock" in navigator) {
      try {
        wakeLock = await navigator.wakeLock.request("screen");
        $("wakeLockBadge").classList.remove("hidden");
        wakeLock.addEventListener("release", () => {
          $("wakeLockBadge").classList.add("hidden");
        });
      } catch (_) {}
    }
  }

  function releaseWakeLock() {
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
    $("wakeLockBadge").classList.add("hidden");
  }

  function toggleStageMode(force) {
    stageMode = typeof force === "boolean" ? force : !stageMode;
    document.body.classList.toggle("stage-mode", stageMode);
    if (stageMode) {
      // Automatically switch to dark stage theme if user was in paper? Keep user choice, allow quick toggle
      autoScroll = true;
      $("btnStageAutoScroll").classList.add("active");
      requestWakeLock();
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } else {
      releaseWakeLock();
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
    renderSheet();
  }

  function stepSong(delta) {
    if (songs.length < 2) return;
    const idx = songs.findIndex((s) => s.id === activeSongId);
    const nextIdx = (idx + delta + songs.length) % songs.length;
    if (audio.isPlaying) stopPlayback();
    activeSongId = songs[nextIdx].id;
    activeBarIndex = 0;
    cursorStep = 0;
    saveAll();
    renderAll();
    showToast(`Lagu ${nextIdx + 1}/${songs.length}: ${songs[nextIdx].title}`);
  }

  // ==================== MODALS: TEMPLATES & LEGEND ====================
  function openTemplatesModal() {
    renderTemplatesGrid();
    $("modalTemplates").classList.remove("hidden");
  }

  function renderTemplatesGrid() {
    const grid = $("templateGrid");
    grid.innerHTML = "";
    GROOVE_TEMPLATES.forEach((tpl) => {
      if (templateFilter !== "all" && tpl.cat !== templateFilter) return;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "template-card";

      const top = document.createElement("div");
      top.className = "template-card-top";
      const name = document.createElement("span");
      name.className = "template-name";
      name.textContent = tpl.name;
      const tag = document.createElement("span");
      tag.className = "template-tag";
      tag.textContent = tpl.cat;
      top.appendChild(name);
      top.appendChild(tag);

      const desc = document.createElement("div");
      desc.className = "template-desc";
      desc.textContent = tpl.desc;

      const preview = document.createElement("div");
      preview.className = "template-preview";
      preview.appendChild(renderMiniBarSVG(tpl, theme, noteStyle));

      card.appendChild(top);
      card.appendChild(desc);
      card.appendChild(preview);

      card.onclick = () => {
        const song = getActiveSong();
        if (!song) return;
        pushUndo();
        const insertNew = $("chkInsertNewBar").checked;
        const targetSteps = stepsFromPatterns(tpl.patterns);
        if (insertNew) {
          const nb = createEmptyBar({
            mode: "notes",
            subdiv: tpl.subdiv,
            steps: targetSteps,
          });
          song.bars.splice(activeBarIndex + 1, 0, nb);
          activeBarIndex++;
        } else {
          const bar = getActiveBar();
          bar.mode = "notes";
          bar.subdiv = tpl.subdiv;
          bar.steps = targetSteps;
        }
        saveAll();
        renderAll();
        $("modalTemplates").classList.add("hidden");
        showToast(`Template "${tpl.name}" diterapkan`);
      };

      grid.appendChild(card);
    });
  }

  function openNotesModal() {
    renderNotesModal();
    $("modalNotes").classList.remove("hidden");
  }

  function renderNotesModal() {
    const song = getActiveSong();
    if (!song) return;
    $("modalSongNotesInput").value = song.notes || "";

    const sel = $("selectNoteBarTarget");
    sel.innerHTML = "";
    song.bars.forEach((b, i) => {
      const opt = document.createElement("option");
      opt.value = String(i);
      const sec = (b.section || "").trim();
      opt.textContent = `Bar ${i + 1}${sec ? " (" + sec + ")" : ""}`;
      sel.appendChild(opt);
    });
    sel.value = String(activeBarIndex);

    const list = $("barNotesList");
    list.innerHTML = "";
    const withNotes = song.bars
      .map((b, i) => ({ bar: b, idx: i }))
      .filter((x) => (x.bar.note || "").trim());
    $("barNotesCountLabel").textContent = `${withNotes.length} catatan`;

    if (!withNotes.length) {
      const empty = document.createElement("div");
      empty.className = "bar-notes-empty";
      empty.textContent = "Belum ada catatan per birama. Pilih nomor birama di atas lalu klik + Tambah.";
      list.appendChild(empty);
      return;
    }

    withNotes.forEach(({ bar, idx }) => {
      const row = document.createElement("div");
      row.className = "bar-note-item";

      const jumpBtn = document.createElement("button");
      jumpBtn.type = "button";
      jumpBtn.className = "bar-note-jump";
      jumpBtn.textContent = `Bar ${idx + 1}`;
      jumpBtn.title = "Lompat ke birama ini";
      jumpBtn.onclick = () => {
        selectBar(idx);
        $("modalNotes").classList.add("hidden");
      };

      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "bar-note-edit";
      inp.value = bar.note || "";
      inp.oninput = (e) => {
        bar.note = e.target.value;
        saveAll();
        renderSheet();
        if (idx === activeBarIndex) $("inputBarNote").value = bar.note;
        updateNotesBadge();
      };

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "song-act-btn del";
      delBtn.title = "Hapus catatan ini";
      delBtn.textContent = "✕";
      delBtn.onclick = () => {
        pushUndo();
        bar.note = "";
        saveAll();
        renderSheet();
        renderEditor();
        renderNotesModal();
        updateNotesBadge();
      };

      row.appendChild(jumpBtn);
      row.appendChild(inp);
      row.appendChild(delBtn);
      list.appendChild(row);
    });
  }

  function openLegendModal() {
    const wrap = $("legendContent");
    wrap.innerHTML = "";
    INSTRUMENTS.forEach((inst) => {
      const card = document.createElement("div");
      card.className = "legend-item";
      card.appendChild(renderLegendItemSVG(inst, theme, noteStyle));
      const strong = document.createElement("strong");
      strong.textContent = `${inst.label} (${inst.key})`;
      const desc = document.createElement("span");
      desc.textContent = inst.desc;
      card.appendChild(strong);
      card.appendChild(desc);
      card.onclick = () => audio.trigger(inst.id, undefined, 1);
      card.style.cursor = "pointer";
      wrap.appendChild(card);
    });
    $("modalLegend").classList.remove("hidden");
  }

  // ==================== EXPORT / IMPORT ====================
  function safeFileName(name) {
    return (name || "chart-drum").toLowerCase().replace(/[^a-z0-9\-_]+/g, "-").replace(/^-|-$/g, "") || "chart-drum";
  }

  function buildExportSVGString() {
    const song = getActiveSong();
    const tmp = document.createElement("div");
    const handle = renderSheetSVG(tmp, song, {
      barsPerLine,
      activeBarIndex: -1,
      showRests,
      theme: "paper",
      noteStyle,
      forExport: true,
    });
    const svg = handle.svg;
    const vb = svg.viewBox.baseVal;
    const headerH = 68;
    const totalH = vb.height + headerH;

    const svgNS = "http://www.w3.org/2000/svg";
    const outer = document.createElementNS(svgNS, "svg");
    outer.setAttribute("xmlns", svgNS);
    outer.setAttribute("width", String(vb.width));
    outer.setAttribute("height", String(totalH));
    outer.setAttribute("viewBox", `0 0 ${vb.width} ${totalH}`);

    const bg = document.createElementNS(svgNS, "rect");
    bg.setAttribute("width", String(vb.width));
    bg.setAttribute("height", String(totalH));
    bg.setAttribute("fill", "#ffffff");
    outer.appendChild(bg);

    const title = document.createElementNS(svgNS, "text");
    title.setAttribute("x", "16");
    title.setAttribute("y", "34");
    title.setAttribute("font-family", "Segoe UI, Arial, sans-serif");
    title.setAttribute("font-size", "24");
    title.setAttribute("font-weight", "800");
    title.setAttribute("fill", "#111111");
    title.textContent = song.title || "Tanpa Judul";
    outer.appendChild(title);

    const sub = document.createElementNS(svgNS, "text");
    sub.setAttribute("x", "16");
    sub.setAttribute("y", "54");
    sub.setAttribute("font-family", "Segoe UI, Arial, sans-serif");
    sub.setAttribute("font-size", "13");
    sub.setAttribute("fill", "#555555");
    sub.textContent = [song.artist, `Tempo: ${song.bpm} BPM`, `Birama: ${song.timeSig}`, song.notes].filter(Boolean).join("  ·  ");
    outer.appendChild(sub);

    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", "16");
    line.setAttribute("y1", "64");
    line.setAttribute("x2", String(vb.width - 16));
    line.setAttribute("y2", "64");
    line.setAttribute("stroke", "#111111");
    line.setAttribute("stroke-width", "2");
    outer.appendChild(line);

    const group = document.createElementNS(svgNS, "g");
    group.setAttribute("transform", `translate(0, ${headerH})`);
    while (svg.firstChild) group.appendChild(svg.firstChild);
    outer.appendChild(group);

    return {
      svgString: new XMLSerializer().serializeToString(outer),
      width: vb.width,
      height: totalH,
      fileName: safeFileName(song.title),
    };
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportSVG() {
    const { svgString, fileName } = buildExportSVGString();
    downloadBlob(new Blob([svgString], { type: "image/svg+xml;charset=utf-8" }), `${fileName}.svg`);
    showToast("File SVG diekspor");
  }

  function exportPNG() {
    const { svgString, width, height, fileName } = buildExportSVGString();
    const scale = 2;
    const img = new Image();
    const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (blob) {
          downloadBlob(blob, `${fileName}.png`);
          showToast("Gambar PNG siap dikirim!");
        }
      }, "image/png");
    };
    img.src = url;
  }

  function exportJSON() {
    const payload = JSON.stringify({ app: "CatatDrum", version: 1, songs }, null, 2);
    downloadBlob(new Blob([payload], { type: "application/json" }), "catatdrum-setlist.json");
    showToast("Backup setlist JSON diunduh");
  }

  function importJSON(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        const incoming = Array.isArray(data) ? data : data.songs;
        if (!Array.isArray(incoming) || !incoming.length) throw new Error("Format tidak valid");
        songs = incoming;
        activeSongId = songs[0].id;
        activeBarIndex = 0;
        saveAll(true);
        renderAll();
        showToast(`${songs.length} lagu berhasil diimpor!`);
      } catch (e) {
        alert("Gagal membaca file JSON setlist. Pastikan file berasal dari CatatDrum.");
      }
    };
    reader.readAsText(file);
  }

  // ==================== EVENT WIRING ====================
  function bindEvents() {
    // Topbar
    $("btnToggleSetlist").onclick = () => {
      setlistOpen = !setlistOpen;
      syncToolbarUI();
    };

    $("inputSongTitle").oninput = (e) => {
      const s = getActiveSong();
      if (!s) return;
      s.title = e.target.value;
      const disp = (s.title || "").trim() || "Tanpa Judul";
      $("chartTitleDisplay").textContent = disp;
      $("stageSongTitle").textContent = disp;
      saveAll();
      renderSetlist();
    };

    $("inputSongArtist").oninput = (e) => {
      const s = getActiveSong();
      if (!s) return;
      s.artist = e.target.value;
      $("chartArtistDisplay").textContent = s.artist || "";
      saveAll();
      renderSetlist();
    };

    $("inputSongNotes").oninput = (e) => {
      const s = getActiveSong();
      if (!s) return;
      s.notes = e.target.value;
      autoResizeTextarea(e.target);
      const printNotes = $("chartNotesDisplay");
      printNotes.textContent = s.notes.trim();
      printNotes.classList.toggle("has-notes", Boolean(s.notes.trim()));
      updateNotesBadge();
      saveAll();
    };

    $("btnPlay").onclick = togglePlayback;
    $("btnStagePlay").onclick = togglePlayback;

    $("btnLoopBar").onclick = () => {
      loopBar = !loopBar;
      syncToolbarUI();
      showToast(loopBar ? "Loop birama aktif" : "Putar seluruh lagu");
    };

    $("btnCountIn").onclick = () => {
      countIn = !countIn;
      saveAll();
      syncToolbarUI();
    };

    $("btnVoiceCountIn").onclick = () => {
      voiceCountIn = !voiceCountIn;
      if (voiceCountIn && !countIn) countIn = true;
      saveAll();
      syncToolbarUI();
      if (voiceCountIn) {
        audio.speak("One, two, three, four", { rate: 1.35, cancel: true });
        showToast("Voice count-in 1-2-3-4 aktif");
      } else {
        showToast("Voice count-in dimatikan");
      }
    };

    $("btnVoiceCue").onclick = () => {
      voiceCue = !voiceCue;
      saveAll();
      syncToolbarUI();
      if (voiceCue) {
        audio.speak("Guitar", { rate: 1.25, cancel: true });
        showToast("Voice Cue aktif (membaca aba-aba lagu)");
      } else {
        showToast("Voice Cue dimatikan");
      }
    };

    $("btnMetronome").onclick = () => {
      metronome = !metronome;
      saveAll();
      syncToolbarUI();
    };

    $("btnStageMetronome").onclick = () => {
      metronome = !metronome;
      saveAll();
      syncToolbarUI();
    };

    const updateBpm = (val) => {
      const s = getActiveSong();
      if (!s) return;
      s.bpm = Math.min(260, Math.max(40, Math.round(Number(val) || 120)));
      $("inputBpm").value = String(s.bpm);
      renderSongHeader();
      saveAll();
      renderSetlist();
    };

    $("inputBpm").onchange = (e) => updateBpm(e.target.value);
    $("btnBpmMinus").onclick = () => updateBpm((getActiveSong().bpm || 120) - 2);
    $("btnBpmPlus").onclick = () => updateBpm((getActiveSong().bpm || 120) + 2);

    $("btnTapTempo").onclick = () => {
      const bpm = audio.tapTempo();
      audio.ensureContext();
      audio.playClick(audio.ctx.currentTime, true);
      if (bpm) {
        updateBpm(bpm);
        showToast(`Tempo: ${bpm} BPM`);
      }
    };

    $("btnUndo").onclick = undo;
    $("btnRedo").onclick = redo;

    const toggleTheme = () => {
      theme = theme === "paper" ? "stage" : "paper";
      document.documentElement.setAttribute("data-theme", theme);
      saveAll();
      syncToolbarUI();
      buildRecDrumPads();
      renderSheet();
      renderEditor();
    };
    $("btnTheme").onclick = toggleTheme;
    $("btnStageTheme").onclick = toggleTheme;

    $("btnStageMode").onclick = () => toggleStageMode(true);
    $("btnExitStage").onclick = () => toggleStageMode(false);
    $("btnStagePrevSong").onclick = () => stepSong(-1);
    $("btnStageNextSong").onclick = () => stepSong(1);
    $("btnStageAutoScroll").onclick = () => {
      autoScroll = !autoScroll;
      $("btnStageAutoScroll").classList.toggle("active", autoScroll);
    };
    $("btnStageZoomIn").onclick = () => {
      zoom = Math.min(180, zoom + 10);
      saveAll();
      syncToolbarUI();
    };
    $("btnStageZoomOut").onclick = () => {
      zoom = Math.max(70, zoom - 10);
      saveAll();
      syncToolbarUI();
    };

    // Dropdown More Menu
    $("btnMoreMenu").onclick = (e) => {
      e.stopPropagation();
      $("moreMenu").classList.toggle("hidden");
    };
    document.addEventListener("click", () => {
      $("moreMenu").classList.add("hidden");
    });

    $("menuPrint").onclick = () => window.print();
    $("menuExportSvg").onclick = exportSVG;
    $("menuExportPng").onclick = exportPNG;
    $("menuExportJson").onclick = exportJSON;
    $("menuImportJson").onclick = () => $("fileImportJson").click();
    $("fileImportJson").onchange = (e) => {
      if (e.target.files && e.target.files[0]) {
        importJSON(e.target.files[0]);
        e.target.value = "";
      }
    };
    $("menuLegend").onclick = openLegendModal;
    $("menuShortcuts").onclick = () => $("modalShortcuts").classList.remove("hidden");

    // Setlist
    $("btnNewSong").onclick = createNewSong;
    $("inputSearchSong").oninput = renderSetlist;

    // Sheet Toolbar
    $("selectTimeSig").onchange = (e) => {
      const s = getActiveSong();
      if (!s) return;
      pushUndo();
      s.timeSig = e.target.value;
      saveAll();
      renderAll();
    };

    $("selectBarsPerLine").onchange = (e) => {
      barsPerLine = Number(e.target.value) || 4;
      saveAll();
      renderSheet();
    };

    $("btnZoomOut").onclick = () => {
      zoom = Math.max(70, zoom - 10);
      saveAll();
      syncToolbarUI();
    };
    $("btnZoomIn").onclick = () => {
      zoom = Math.min(180, zoom + 10);
      saveAll();
      syncToolbarUI();
    };

    $("inputSwing").oninput = (e) => {
      const s = getActiveSong();
      if (!s) return;
      s.swing = Number(e.target.value) || 0;
      $("swingLabel").textContent = s.swing + "%";
      renderSongHeader();
      saveAll();
    };

    $("btnToggleRest").onclick = () => {
      showRests = !showRests;
      saveAll();
      syncToolbarUI();
      renderSheet();
    };

    $("btnOpenNotes").onclick = openNotesModal;

    $("modalSongNotesInput").oninput = (e) => {
      const s = getActiveSong();
      if (!s) return;
      s.notes = e.target.value;
      renderSongHeader();
      saveAll();
    };

    const addBarNoteFromModal = () => {
      const song = getActiveSong();
      if (!song) return;
      const idx = parseInt($("selectNoteBarTarget").value, 10);
      const text = ($("inputNewBarNote").value || "").trim();
      if (!text) {
        $("inputNewBarNote").focus();
        return;
      }
      if (isNaN(idx) || !song.bars[idx]) return;
      pushUndo();
      song.bars[idx].note = text;
      $("inputNewBarNote").value = "";
      activeBarIndex = idx;
      saveAll();
      renderSheet();
      renderEditor();
      renderNotesModal();
      updateNotesBadge();
      showToast(`Catatan ditambahkan ke Bar ${idx + 1}`);
    };
    $("btnAddBarNote").onclick = addBarNoteFromModal;
    $("inputNewBarNote").onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addBarNoteFromModal();
      }
    };

    $("btnNoteStyle").onclick = () => {
      noteStyle = noteStyle === "icon" ? "classic" : "icon";
      saveAll();
      syncToolbarUI();
      renderSheet();
      showToast(noteStyle === "icon" ? "Tampilan: Gambar Drum (Ikon)" : "Tampilan: Not Balok Biasa");
    };

    $("btnOpenTemplates").onclick = openTemplatesModal;

    // Live Record buttons & panel toggle
    $("btnRecordLive").onclick = () => {
      if (!liveRecPanelOpen) {
        liveRecPanelOpen = true;
        syncToolbarUI();
      }
      toggleLiveRecord();
    };
    $("btnLiveRecToggle").onclick = toggleLiveRecord;
    $("btnOpenLiveRecBar").onclick = () => {
      liveRecPanelOpen = !liveRecPanelOpen;
      syncToolbarUI();
    };
    $("btnCloseLiveRec").onclick = () => {
      if (isRecording) stopLiveRecord();
      liveRecPanelOpen = false;
      syncToolbarUI();
    };
    $("btnRecAutoExpand").onclick = () => {
      recAutoExpand = !recAutoExpand;
      syncToolbarUI();
    };
    $("btnRecMonitor").onclick = () => {
      recMonitor = !recMonitor;
      syncToolbarUI();
    };

    // Optional MP3/WAV backing track sync controls
    const audioEl = $("backingAudio");
    $("btnLoadTrack").onclick = () => $("fileTrackAudio").click();
    $("fileTrackAudio").onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      if (trackObjUrl) URL.revokeObjectURL(trackObjUrl);
      trackObjUrl = URL.createObjectURL(f);
      audioEl.src = trackObjUrl;
      audioEl.volume = Number($("trackVol").value) || 0.7;
      audioEl.playbackRate = Number($("trackSpeed").value) || 1;
      trackLoaded = true;
      $("trackNameLabel").textContent = f.name;
      $("trackControls").classList.remove("hidden");
      $("btnClearTrack").classList.remove("hidden");
      showToast(`Lagu dimuat: ${f.name}`);
      e.target.value = "";
    };
    $("btnClearTrack").onclick = () => {
      audioEl.pause();
      audioEl.src = "";
      if (trackObjUrl) {
        URL.revokeObjectURL(trackObjUrl);
        trackObjUrl = null;
      }
      trackLoaded = false;
      $("trackNameLabel").textContent = "Tanpa file lagu (pakai Metronom / putar YouTube di tab sebelah)";
      $("trackControls").classList.add("hidden");
      $("btnClearTrack").classList.add("hidden");
    };
    const fmtTime = (s) => {
      const sec = Math.max(0, Math.floor(s || 0));
      return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
    };
    audioEl.ontimeupdate = () => {
      if (!audioEl.duration) return;
      $("trackSeek").value = String((audioEl.currentTime / audioEl.duration) * 100);
      $("trackTimeLabel").textContent = `${fmtTime(audioEl.currentTime)} / ${fmtTime(audioEl.duration)}`;
    };
    audioEl.onplay = () => { $("btnTrackPlay").textContent = "❚❚"; };
    audioEl.onpause = () => { $("btnTrackPlay").textContent = "▶"; };
    $("btnTrackPlay").onclick = () => {
      if (audioEl.paused) audioEl.play().catch(() => {});
      else audioEl.pause();
    };
    $("trackSeek").oninput = (e) => {
      if (audioEl.duration) {
        audioEl.currentTime = (Number(e.target.value) / 100) * audioEl.duration;
      }
    };
    $("trackSpeed").onchange = (e) => {
      audioEl.playbackRate = Number(e.target.value) || 1;
    };
    $("trackVol").oninput = (e) => {
      audioEl.volume = Number(e.target.value);
    };
    $("btnTrackSyncPlay").onclick = () => {
      trackSyncPlay = !trackSyncPlay;
      saveAll();
      syncToolbarUI();
      showToast(trackSyncPlay ? "Sync MP3 saat Putar: AKTIF" : "Sync MP3 saat Putar: NONAKTIF");
    };
    $("btnSetTrackAnchor").onclick = () => {
      const s = getActiveSong();
      if (!s || !trackLoaded) return;
      s.trackAnchorSec = Number((audioEl.currentTime || 0).toFixed(2));
      saveAll();
      syncToolbarUI();
      showToast(`Awal Bar 1 diset ke ${s.trackAnchorSec.toFixed(1)} detik`);
    };

    const toggleViewMode = () => {
      viewMode = viewMode === "staff" ? "map" : "staff";
      saveAll();
      syncToolbarUI();
      renderSheet();
      showToast(viewMode === "map" ? "Tampilan Peta HP (Ringkas 1 halaman)" : "Tampilan Not Balok Penuh");
    };
    $("btnViewMode").onclick = toggleViewMode;
    $("btnStageViewMode").onclick = toggleViewMode;
    $("btnAutoCompact").onclick = autoCompactSong;

    // Quick Cue Chips inside editor & live record bar
    document.querySelectorAll(".cue-chip").forEach((chip) => {
      chip.onclick = () => {
        const targetIdx = isRecording ? recCurrentBar : activeBarIndex;
        const song = getActiveSong();
        if (!song || !song.bars[targetIdx]) return;
        const bar = song.bars[targetIdx];
        if (!isRecording) pushUndo();
        const kind = chip.dataset.kind;
        const val = chip.dataset.val;
        if (kind === "diam") {
          bar.mode = "notes";
          bar.steps = {};
          bar.section = "DIAM";
          bar.cue = "DIAM";
        } else if (kind === "section") {
          bar.section = bar.section === val ? "" : val;
        } else {
          bar.cue = bar.cue === val ? "" : val;
        }
        if (voiceCue && (bar.cue === val || bar.section === val || kind === "diam")) {
          audio.speak(val, { rate: 1.25, cancel: true });
        }
        saveAll();
        renderSheet();
        renderEditor();
        showToast(`Ditandai: ${val} (Bar ${targetIdx + 1})`);
      };
    });

    $("btnToggleEditor").onclick = () => {
      editorOpen = !editorOpen;
      syncToolbarUI();
    };

    // Sheet bottom quick buttons
    $("btnAddBarBottom").onclick = () => addBar("notes", false);
    $("btnDupBarBottom").onclick = duplicateActiveBar;
    $("btnAddSimileBottom").onclick = () => addBar("simile", false);
    $("btnAddDiamBottom").onclick = () => {
      const song = getActiveSong();
      if (!song) return;
      pushUndo();
      song.bars.push(createEmptyBar({ mode: "notes", section: "DIAM", cue: "DIAM", steps: {} }));
      activeBarIndex = song.bars.length - 1;
      saveAll();
      renderAll();
      showToast(`Bar ${activeBarIndex + 1} (DIAM) ditambahkan`);
    };
    $("btnAddSlashBottom").onclick = () => addBar("slash", false);

    // Editor controls
    $("btnPrevBar").onclick = () => selectBar(activeBarIndex - 1);
    $("btnNextBar").onclick = () => selectBar(activeBarIndex + 1);

    $("inputSection").oninput = (e) => {
      const bar = getActiveBar();
      if (!bar) return;
      bar.section = e.target.value;
      saveAll();
      renderSheet();
    };

    $("inputCue").oninput = (e) => {
      const bar = getActiveBar();
      if (!bar) return;
      bar.cue = e.target.value;
      saveAll();
      renderSheet();
    };

    $("inputBarNote").oninput = (e) => {
      const bar = getActiveBar();
      if (!bar) return;
      bar.note = e.target.value;
      saveAll();
      renderSheet();
      updateNotesBadge();
    };

    $("selectSubdiv").onchange = (e) => {
      const bar = getActiveBar();
      if (!bar) return;
      pushUndo();
      const newSubdiv = Number(e.target.value) || 2;
      const oldSubdiv = bar.subdiv || 2;
      // Smartly remap existing note step indices when switching 1/8 <-> 1/16
      if (oldSubdiv === 2 && newSubdiv === 4) {
        const mapped = {};
        Object.keys(bar.steps || {}).forEach((k) => {
          mapped[Number(k) * 2] = bar.steps[k];
        });
        bar.steps = mapped;
      } else if (oldSubdiv === 4 && newSubdiv === 2) {
        const mapped = {};
        Object.keys(bar.steps || {}).forEach((k) => {
          const nk = Math.floor(Number(k) / 2);
          mapped[nk] = Object.assign(mapped[nk] || {}, bar.steps[k]);
        });
        bar.steps = mapped;
      }
      bar.subdiv = newSubdiv;
      cursorStep = 0;
      saveAll();
      renderSheet();
      renderEditor();
    };

    $("selectBarMode").onchange = (e) => {
      const bar = getActiveBar();
      if (!bar) return;
      pushUndo();
      bar.mode = e.target.value;
      saveAll();
      renderSheet();
      renderEditor();
    };

    $("btnSwitchToNotes").onclick = () => {
      const bar = getActiveBar();
      if (!bar) return;
      pushUndo();
      bar.mode = "notes";
      saveAll();
      renderSheet();
      renderEditor();
    };

    $("btnRepeatStart").onclick = () => {
      const bar = getActiveBar();
      if (!bar) return;
      pushUndo();
      bar.repeatStart = !bar.repeatStart;
      saveAll();
      renderSheet();
      renderEditor();
    };

    $("btnRepeatEnd").onclick = () => {
      const bar = getActiveBar();
      if (!bar) return;
      pushUndo();
      bar.repeatEnd = !bar.repeatEnd;
      if (bar.repeatEnd && !bar.repeatCount) bar.repeatCount = "2x";
      saveAll();
      renderSheet();
      renderEditor();
    };

    $("inputRepeatCount").oninput = (e) => {
      const bar = getActiveBar();
      if (!bar) return;
      bar.repeatCount = e.target.value;
      saveAll();
      renderSheet();
    };

    $("btnArticMode").onclick = () => {
      articMode = articMode === 1 ? 2 : articMode === 2 ? 3 : 1;
      syncToolbarUI();
    };

    $("btnCopyBar").onclick = copyActiveBar;
    $("btnPasteBar").onclick = pasteToActiveBar;
    $("btnDupBar").onclick = duplicateActiveBar;
    $("btnClearBar").onclick = clearActiveBar;
    $("btnAddBar").onclick = () => addBar("notes", true);
    $("btnDeleteBar").onclick = deleteActiveBar;

    // Template filter tabs
    $("templateFilterTabs").querySelectorAll(".filter-tab").forEach((tab) => {
      tab.onclick = () => {
        $("templateFilterTabs").querySelectorAll(".filter-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        templateFilter = tab.dataset.cat;
        renderTemplatesGrid();
      };
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.onclick = () => $(btn.dataset.close).classList.add("hidden");
    });
    document.querySelectorAll(".modal-backdrop").forEach((bd) => {
      bd.onclick = (e) => {
        if (e.target === bd) bd.classList.add("hidden");
      };
    });

    // Right-click context popover wiring
    bindContextPopoverEvents();

    // Real Drum Studio & Mobile Navigation & PWA Install wiring
    bindRealDrumAndPwaEvents();

    // Compact staff automatically when printing full notation to avoid overly long PDFs
    window.addEventListener("beforeprint", () => {
      if (viewMode === "staff") {
        const song = getActiveSong();
        if (song) {
          renderSheetSVG($("notationContainer"), song, {
            barsPerLine: Math.max(barsPerLine, 4),
            activeBarIndex: -1,
            showRests,
            theme: "paper",
            noteStyle,
            compact: true,
          });
        }
      }
    });
    window.addEventListener("afterprint", () => {
      if (viewMode === "staff") renderSheet();
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", handleKeyDown);
  }

  function handleKeyDown(e) {
    const tag = (e.target.tagName || "").toLowerCase();
    const isTyping = tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable;

    // Escape closes context popover, Real Drum, modals, stops recording, or exits stage mode
    if (e.key === "Escape") {
      if (!$("barContextPopover").classList.contains("hidden")) {
        closeBarContextPopover();
        return;
      }
      if (rdOpen) {
        if (isRecording) stopLiveRecord();
        else closeRealDrum();
        return;
      }
      if (isRecording) {
        stopLiveRecord();
        return;
      }
      const openModal = document.querySelector(".modal-backdrop:not(.hidden)");
      if (openModal) {
        openModal.classList.add("hidden");
        return;
      }
      if (stageMode) {
        toggleStageMode(false);
        return;
      }
    }

    // Undo / Redo
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !isTyping) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y" && !isTyping) {
      e.preventDefault();
      redo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && !isTyping) {
      e.preventDefault();
      duplicateActiveBar();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && !isTyping && !String(window.getSelection())) {
      copyActiveBar();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v" && !isTyping) {
      e.preventDefault();
      pasteToActiveBar();
      return;
    }

    if (e.shiftKey && e.key.toLowerCase() === "r" && !isTyping && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (!liveRecPanelOpen) {
        liveRecPanelOpen = true;
        syncToolbarUI();
      }
      toggleLiveRecord();
      return;
    }

    if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

    const key = e.key.toLowerCase();

    if (e.code === "Space") {
      e.preventDefault();
      if (isRecording) stopLiveRecord();
      else togglePlayback();
      return;
    }

    if (key === "?") {
      $("modalShortcuts").classList.remove("hidden");
      return;
    }

    if (key === "f") {
      toggleStageMode();
      return;
    }

    if (key === "l") {
      setlistOpen = !setlistOpen;
      syncToolbarUI();
      return;
    }

    if (key === "t") {
      $("btnTapTempo").click();
      return;
    }

    const song = getActiveSong();
    const bar = getActiveBar();
    if (!song || !bar) return;

    if (e.key === "Tab") {
      e.preventDefault();
      selectBar(e.shiftKey ? activeBarIndex - 1 : activeBarIndex + 1);
      return;
    }

    const totalSteps = getTotalSteps(song.timeSig, bar.subdiv || 2);

    if (e.key === "ArrowRight") {
      e.preventDefault();
      cursorStep = (cursorStep + 1) % totalSteps;
      renderEditor();
      return;
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      cursorStep = (cursorStep - 1 + totalSteps) % totalSteps;
      renderEditor();
      return;
    }

    if (e.key === "Delete" || e.key === "Backspace") {
      if (bar.steps && bar.steps[cursorStep]) {
        e.preventDefault();
        pushUndo();
        delete bar.steps[cursorStep];
        saveAll();
        renderSheet();
        renderEditor();
      }
      return;
    }

    if (key === "a") {
      // Toggle accent on all active notes at cursorStep
      const cell = bar.steps && bar.steps[cursorStep];
      if (cell && Object.keys(cell).length) {
        pushUndo();
        const anyNormal = Object.values(cell).some((v) => v !== 2);
        Object.keys(cell).forEach((id) => {
          cell[id] = anyNormal ? 2 : 1;
        });
        saveAll();
        renderSheet();
        renderEditor();
      }
      return;
    }

    // Fast drum kit note entry keys
    const keyMap = {
      k: "kick",
      b: "kick",
      s: "snare",
      x: "xstick",
      h: "hh_closed",
      o: "hh_open",
      p: "hh_pedal",
      r: "ride",
      c: "crash",
      "1": "tom_hi",
      "2": "tom_mid",
      "3": "tom_floor",
    };

    if (key === "g") {
      if (isRecording) {
        recordLiveHit("snare", 3);
      } else {
        toggleStepNote("snare", cursorStep, 3);
      }
      return;
    }

    if (keyMap[key]) {
      if (isRecording) {
        recordLiveHit(keyMap[key], articMode);
      } else {
        toggleStepNote(keyMap[key], cursorStep, articMode);
      }
    }
  }

  // ==================== LIVE RECORD / TAP-TO-CHART ====================
  function buildRecDrumPads() {
    const wrap = $("recDrumPads");
    wrap.innerHTML = "";
    recPadMap = {};
    // Order pads ergonomically for fast tapping
    const order = ["kick", "snare", "xstick", "hh_closed", "hh_open", "ride", "crash", "tom_hi", "tom_mid", "tom_floor", "hh_pedal"];
    order.forEach((id) => {
      const inst = INST_MAP[id];
      if (!inst) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "drum-pad";
      btn.style.setProperty("--pad-color", inst.color);
      if (window.CatatDrum.createInstIconSVG) {
        btn.appendChild(window.CatatDrum.createInstIconSVG(inst, 18, theme));
      }
      const lbl = document.createElement("span");
      lbl.textContent = inst.short;
      const kp = document.createElement("span");
      kp.className = "pad-key";
      kp.textContent = inst.key;
      btn.appendChild(lbl);
      btn.appendChild(kp);
      btn.title = `${inst.label} (${inst.key})`;
      btn.onmousedown = (e) => {
        e.preventDefault();
        if (isRecording) recordLiveHit(inst.id, articMode);
        else {
          flashPad(inst.id);
          audio.trigger(inst.id, undefined, 1);
        }
      };
      wrap.appendChild(btn);
      recPadMap[inst.id] = btn;
    });
    renderRecBeatDots(parseTimeSig(getActiveSong().timeSig).num, -1, false);
  }

  function flashPad(instId) {
    const pad = recPadMap[instId];
    if (pad) {
      pad.classList.add("hit");
      setTimeout(() => pad.classList.remove("hit"), 110);
    }
    const rdPad = rdPadMap[instId];
    if (rdPad) {
      rdPad.classList.add("hit");
      setTimeout(() => rdPad.classList.remove("hit"), 100);
    }
  }

  function renderBeatDotsIn(wrap, numBeats, activeBeat, isCountInPhase) {
    if (!wrap) return;
    if (wrap.children.length !== numBeats) {
      wrap.innerHTML = "";
      for (let i = 0; i < numBeats; i++) {
        const dot = document.createElement("span");
        dot.className = "rec-beat-dot";
        wrap.appendChild(dot);
      }
    }
    Array.from(wrap.children).forEach((dot, idx) => {
      dot.classList.remove("on", "countin");
      if (idx === activeBeat) {
        dot.classList.add(isCountInPhase ? "countin" : "on");
      }
    });
  }

  function renderRecBeatDots(numBeats, activeBeat, isCountInPhase) {
    renderBeatDotsIn($("recBeatDots"), numBeats, activeBeat, isCountInPhase);
    renderBeatDotsIn($("rdBeatDots"), numBeats, activeBeat, isCountInPhase);
  }

  function setRecButtonUI(active) {
    $("btnRecordLive").classList.toggle("recording", active);
    $("recBtnText").textContent = active ? "Stop" : "Rekam";
    $("btnLiveRecToggle").classList.toggle("recording", active);
    $("liveRecToggleText").textContent = active ? "Stop Rekam" : "Mulai Rekam";
    $("btnRdRec").classList.toggle("recording", active);
    $("rdRecText").textContent = active ? "Stop" : "Rekam";
    $("rdStatusText").textContent = active ? "Sedang merekam ketukan..." : "Siap rekam ketukan";
  }

  function toggleLiveRecord(opts) {
    if (isRecording) stopLiveRecord();
    else startLiveRecord(opts);
  }

  function startLiveRecord(opts) {
    const song = getActiveSong();
    if (!song) return;
    if (audio.isPlaying) stopPlayback();

    audio.ensureContext();
    pushUndo(); // Entire take undoable in one Ctrl+Z!

    isRecording = true;
    recSkipTrack = Boolean(opts && opts.skipTrack);
    recStartBar = activeBarIndex;
    recCurrentBar = activeBarIndex;
    recCurrentBeat = 0;
    recHitCount = 0;
    recClearedBars = new Set();
    $("recHitCounter").textContent = "0 hit";
    setRecButtonUI(true);

    const { num, den } = parseTimeSig(song.timeSig);
    const bpm = Math.min(260, Math.max(40, Number(song.bpm) || 120));
    const useTrack = trackLoaded && !recSkipTrack;
    const speed = useTrack ? (Number($("trackSpeed").value) || 1) : 1;
    const secPerBeat = (den === 8 ? 30 / bpm : 60 / bpm) / speed;
    const words = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

    const beginMainPhase = () => {
      if (!isRecording) return;
      recCountingIn = false;
      recStartMs = performance.now();
      if (useTrack) {
        const audioEl = $("backingAudio");
        audioEl.playbackRate = speed;
        // Save the MP3 position corresponding to Bar 1 so Putar later syncs automatically!
        const secPerBar = getSecPerBar(song);
        song.trackAnchorSec = Number(Math.max(0, (audioEl.currentTime || 0) - recStartBar * secPerBar).toFixed(2));
        syncToolbarUI();
        audioEl.play().catch(() => {});
      }

      let lastBeatTriggered = -1;
      const tick = () => {
        if (!isRecording) return;
        const elapsed = (performance.now() - recStartMs) / 1000;
        const totalBeats = elapsed / secPerBeat;
        const beatFloor = Math.floor(totalBeats);
        const beatInBar = beatFloor % num;
        const rawBar = Math.floor(totalBeats / num);
        const targetBar = loopBar ? recStartBar : recStartBar + rawBar;

        // Auto-expand bars as playhead progresses
        if (!loopBar && recAutoExpand) {
          while (song.bars.length <= targetBar) {
            song.bars.push(createEmptyBar({ mode: "notes", subdiv: Number($("recQuantize").value) || 2 }));
            renderSheet();
          }
        }

        recCurrentBar = Math.min(targetBar, song.bars.length - 1);
        recCurrentBeat = beatInBar;

        if (beatFloor !== lastBeatTriggered) {
          lastBeatTriggered = beatFloor;
          if (metronome) audio.playClick(audio.ctx.currentTime, beatInBar === 0);
          renderRecBeatDots(num, beatInBar, false);
          const disp = `Bar ${recCurrentBar + 1} · Beat ${beatInBar + 1}`;
          $("recBarBeatDisplay").textContent = disp;
          $("rdBarBeat").textContent = `Bar ${recCurrentBar + 1}`;
          if (rdOpen) renderRealDrumMeta();
          if (sheetHandle) {
            const totalSt = getTotalSteps(song.timeSig, Number($("recQuantize").value) || 2);
            const approxStep = Math.floor((beatInBar / num) * totalSt);
            sheetHandle.updatePlayhead(recCurrentBar, approxStep, totalSt);
          }
        }
      };

      tick();
      recTimerId = setInterval(tick, 20);
    };

    if (countIn) {
      recCountingIn = true;
      let ciBeat = 0;
      const doCountTick = () => {
        if (!isRecording) return;
        if (ciBeat >= num) {
          beginMainPhase();
          return;
        }
        audio.playClick(audio.ctx.currentTime, ciBeat === 0);
        if (voiceCountIn) {
          const rate = Math.min(2.1, Math.max(1.1, (bpm * speed) / 82));
          audio.speak(words[ciBeat + 1] || String(ciBeat + 1), { rate, cancel: true, pitch: ciBeat === 0 ? 1.15 : 1.0 });
        }
        renderRecBeatDots(num, ciBeat, true);
        $("recBarBeatDisplay").textContent = `Count-in · ${ciBeat + 1}`;
        $("rdBarBeat").textContent = `CI ${ciBeat + 1}`;
        $("rdStatusText").textContent = `Hitung masuk ${ciBeat + 1}...`;
        ciBeat++;
        recTimerId = setTimeout(doCountTick, secPerBeat * 1000);
      };
      doCountTick();
    } else {
      beginMainPhase();
    }
  }

  function stopLiveRecord() {
    isRecording = false;
    recCountingIn = false;
    if (recTimerId) {
      clearTimeout(recTimerId);
      clearInterval(recTimerId);
      recTimerId = null;
    }
    audio.cancelSpeech();
    if (trackLoaded && !recSkipTrack) {
      $("backingAudio").pause();
    }
    recSkipTrack = false;
    if (sheetHandle) sheetHandle.clearPlayhead();
    setRecButtonUI(false);
    renderRecBeatDots(parseTimeSig(getActiveSong().timeSig).num, -1, false);
    saveAll(true);
    renderAll();
    if (recHitCount > 0) {
      showToast(`Selesai! ${recHitCount} pukulan tercatat.`);
    } else {
      showToast("Rekaman berhenti");
    }
  }

  function recordLiveHit(instId, velMode) {
    flashPad(instId);
    if (recMonitor) audio.trigger(instId, undefined, velMode || 1);
    if (!isRecording || recCountingIn) return;

    const song = getActiveSong();
    if (!song) return;
    const { num, den } = parseTimeSig(song.timeSig);
    const bpm = Math.min(260, Math.max(40, Number(song.bpm) || 120));
    const speed = (trackLoaded && !recSkipTrack) ? (Number($("trackSpeed").value) || 1) : 1;
    const offsetSec = (Number($("recOffsetMs").value) || 0) / 1000;
    const quantize = Number($("recQuantize").value) || 2;
    const totalSteps = getTotalSteps(song.timeSig, quantize);
    const stepsPerBeat = totalSteps / num;
    const secPerBeat = (den === 8 ? 30 / bpm : 60 / bpm);

    const elapsedRealSec = Math.max(0, (performance.now() - recStartMs) / 1000);
    const elapsedSongSec = Math.max(0, elapsedRealSec * speed - offsetSec);
    const totalBeats = elapsedSongSec / secPerBeat;

    let rawBar = Math.floor(totalBeats / num);
    const beatRemainder = totalBeats - rawBar * num;
    let stepIdx = Math.round(beatRemainder * stepsPerBeat);

    if (stepIdx >= totalSteps) {
      stepIdx = 0;
      rawBar++;
    }
    if (stepIdx < 0) stepIdx = 0;

    let barIdx = loopBar ? recStartBar : recStartBar + rawBar;
    if (barIdx >= song.bars.length) {
      if (recAutoExpand && !loopBar) {
        while (song.bars.length <= barIdx) {
          song.bars.push(createEmptyBar({ mode: "notes", subdiv: quantize }));
        }
      } else {
        barIdx = song.bars.length - 1;
      }
    }

    const bar = song.bars[barIdx];
    const mode = $("recMode").value;
    if (mode === "replace" && !recClearedBars.has(barIdx)) {
      bar.steps = {};
      recClearedBars.add(barIdx);
    }

    if (bar.mode !== "notes") bar.mode = "notes";
    // Upgrade bar subdiv if recording at finer resolution
    if ((bar.subdiv || 2) < quantize) {
      if (bar.subdiv === 2 && quantize === 4) {
        const mapped = {};
        Object.keys(bar.steps || {}).forEach((k) => { mapped[Number(k) * 2] = bar.steps[k]; });
        bar.steps = mapped;
      }
      bar.subdiv = quantize;
    }

    if (!bar.steps) bar.steps = {};
    if (!bar.steps[stepIdx]) bar.steps[stepIdx] = {};
    bar.steps[stepIdx][instId] = velMode || 1;

    recHitCount++;
    $("recHitCounter").textContent = `${recHitCount} hit`;
    activeBarIndex = barIdx;
    saveAll();
    renderSheet();
    if (editorOpen && !rdOpen) renderEditor();
    if (rdOpen) {
      $("rdStatusText").textContent = `Tercatat ${recHitCount} hit`;
      renderRealDrumMeta();
      renderRealDrumPreview();
    }
  }

  // ==================== RIGHT-CLICK CONTEXT POPOVER ====================
  function positionPopoverAt(pop, clientX, clientY) {
    pop.classList.remove("hidden");
    const pad = 10;
    const rect = pop.getBoundingClientRect();
    let left = clientX + 6;
    let top = clientY + 6;
    if (left + rect.width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - rect.width - pad);
    }
    if (top + rect.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - rect.height - pad);
    }
    pop.style.left = left + "px";
    pop.style.top = top + "px";
  }

  function setContextTab(tab) {
    ctxActiveTab = tab;
    $("btnCtxTabNote").classList.toggle("active", tab === "note");
    $("btnCtxTabBeat").classList.toggle("active", tab === "beat");
    $("ctxPaneNote").classList.toggle("hidden", tab !== "note");
    $("ctxPaneBeat").classList.toggle("hidden", tab !== "beat");
    if (tab === "beat") renderContextMiniGrid();
    // Re-clamp inside viewport if height changed
    const pop = $("barContextPopover");
    if (!pop.classList.contains("hidden")) {
      const rect = pop.getBoundingClientRect();
      positionPopoverAt(pop, rect.left - 6, rect.top - 6);
    }
  }

  function openBarContextPopover(clientX, clientY, startIdx, endIdx, label) {
    const song = getActiveSong();
    if (!song || !song.bars[startIdx]) return;
    const bar = song.bars[startIdx];
    ctxTarget = { startIdx, endIdx, label: label || "" };
    activeBarIndex = startIdx;

    const isRange = endIdx > startIdx;
    $("ctxTitle").textContent = isRange ? `Bar ${startIdx + 1}–${endIdx + 1}` : `Bar ${startIdx + 1}`;
    $("ctxSubtitle").textContent = label ? label : `${song.timeSig} · Edit cepat`;

    $("ctxInputSection").value = bar.section || "";
    $("ctxInputCue").value = bar.cue || "";
    $("ctxInputNote").value = bar.note || "";
    $("ctxSelectSubdiv").value = String(bar.subdiv || 2);

    const applyWrap = $("ctxApplyAllWrap");
    applyWrap.classList.toggle("hidden", !isRange);
    $("ctxApplyAllChk").checked = false;
    if (isRange) {
      $("ctxApplyAllLabel").textContent = `Semua ${endIdx - startIdx + 1} bar ini`;
    }

    renderEditor();
    setContextTab(ctxActiveTab || "note");
    positionPopoverAt($("barContextPopover"), clientX, clientY);
    if (ctxActiveTab === "note") {
      setTimeout(() => $("ctxInputNote").focus(), 20);
    }
  }

  function closeBarContextPopover() {
    $("barContextPopover").classList.add("hidden");
    ctxTarget = null;
  }

  function getContextEditBar() {
    if (!ctxTarget) return null;
    const song = getActiveSong();
    if (!song || !song.bars[ctxTarget.startIdx]) return null;
    return song.bars[ctxTarget.startIdx];
  }

  function syncContextChangesToRange(sourceBar) {
    if (!ctxTarget || ctxTarget.endIdx <= ctxTarget.startIdx) return;
    if (!$("ctxApplyAllChk").checked) return;
    const song = getActiveSong();
    if (!song) return;
    for (let i = ctxTarget.startIdx + 1; i <= ctxTarget.endIdx; i++) {
      const target = song.bars[i];
      if (!target) continue;
      target.mode = sourceBar.mode;
      target.subdiv = sourceBar.subdiv;
      target.steps = deepClone(sourceBar.steps || {});
    }
  }

  function renderContextMiniGrid() {
    const song = getActiveSong();
    const bar = getContextEditBar();
    if (!song || !bar) return;

    const { num } = parseTimeSig(song.timeSig);
    const subdiv = bar.subdiv || 2;
    const totalSteps = getTotalSteps(song.timeSig, subdiv);
    const stepsPerBeat = totalSteps / num;
    const grid = $("ctxMiniGrid");
    grid.innerHTML = "";
    grid.style.gridTemplateColumns = `76px repeat(${totalSteps}, minmax(22px, 1fr))`;

    const corner = document.createElement("div");
    corner.className = "ctx-mini-head";
    corner.textContent = "Drum";
    grid.appendChild(corner);

    const subLabels4 = ["", "e", "&", "a"];
    const subLabels3 = ["", "t", "l"];
    for (let s = 0; s < totalSteps; s++) {
      const beat = Math.floor(s / stepsPerBeat) + 1;
      const sub = s % stepsPerBeat;
      const h = document.createElement("div");
      h.className = "ctx-mini-head" + (sub === 0 ? " beat" : "");
      if (sub === 0) h.textContent = String(beat);
      else if (stepsPerBeat === 2) h.textContent = "&";
      else if (stepsPerBeat === 3) h.textContent = subLabels3[sub] || "";
      else if (stepsPerBeat === 4) h.textContent = subLabels4[sub] || "";
      else h.textContent = "·";
      grid.appendChild(h);
    }

    const order = ["crash", "hh_open", "hh_closed", "ride", "tom_hi", "tom_mid", "snare", "xstick", "tom_floor", "kick", "hh_pedal"];
    order.forEach((id) => {
      const inst = INST_MAP[id];
      if (!inst) return;
      const lbl = document.createElement("div");
      lbl.className = "ctx-mini-inst";
      lbl.title = `${inst.label} — klik untuk dengar`;
      if (window.CatatDrum.createInstIconSVG) {
        lbl.appendChild(window.CatatDrum.createInstIconSVG(inst, 15, theme));
      }
      const sp = document.createElement("span");
      sp.textContent = inst.short;
      lbl.appendChild(sp);
      lbl.onclick = () => audio.trigger(inst.id, undefined, 1);
      grid.appendChild(lbl);

      for (let s = 0; s < totalSteps; s++) {
        const val = (bar.steps && bar.steps[s] && bar.steps[s][inst.id]) || 0;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ctx-mini-cell";
        btn.style.setProperty("--inst-color", inst.color);
        if (s % stepsPerBeat === 0) btn.classList.add("beat-start");
        if (val) {
          btn.classList.add("on");
          if (val === 2) {
            btn.classList.add("accent");
            btn.textContent = ">";
          } else if (val === 3) {
            btn.classList.add("ghost");
            btn.textContent = "g";
          } else {
            btn.textContent = inst.head === "circle" ? "●" : "×";
          }
        }

        const applyChange = (nextVal) => {
          pushUndo();
          if (bar.mode !== "notes") bar.mode = "notes";
          if (!bar.steps) bar.steps = {};
          if (!bar.steps[s]) bar.steps[s] = {};
          if (nextVal === 0) {
            delete bar.steps[s][inst.id];
            if (!Object.keys(bar.steps[s]).length) delete bar.steps[s];
          } else {
            bar.steps[s][inst.id] = nextVal;
            audio.trigger(inst.id, undefined, nextVal);
          }
          syncContextChangesToRange(bar);
          saveAll();
          renderSheet();
          renderEditor();
          renderContextMiniGrid();
        };

        btn.onclick = (e) => {
          if (e.shiftKey) applyChange((val + 1) % 4);
          else applyChange(val === 1 ? 0 : 1);
        };
        btn.oncontextmenu = (e) => {
          e.preventDefault();
          e.stopPropagation();
          applyChange((val + 1) % 4);
        };

        grid.appendChild(btn);
      }
    });
  }

  function bindContextPopoverEvents() {
    const pop = $("barContextPopover");
    pop.addEventListener("click", (e) => e.stopPropagation());
    document.addEventListener("mousedown", (e) => {
      if (!pop.classList.contains("hidden") && !pop.contains(e.target)) {
        closeBarContextPopover();
      }
    });

    $("btnCtxClose").onclick = closeBarContextPopover;
    $("btnCtxDone").onclick = closeBarContextPopover;
    $("btnCtxTabNote").onclick = () => setContextTab("note");
    $("btnCtxTabBeat").onclick = () => setContextTab("beat");

    pop.querySelectorAll(".ctx-sec-pick").forEach((chip) => {
      chip.onclick = () => {
        const bar = getContextEditBar();
        if (!bar) return;
        pushUndo();
        const sec = chip.dataset.sec;
        bar.section = sec;
        $("ctxInputSection").value = sec;
        if (sec === "DIAM") {
          bar.mode = "notes";
          bar.steps = {};
          bar.cue = "DIAM";
          $("ctxInputCue").value = "DIAM";
        }
        $("ctxSubtitle").textContent = sec;
        saveAll();
        renderSheet();
        renderEditor();
        updateNotesBadge();
      };
    });

    $("ctxInputSection").oninput = (e) => {
      const bar = getContextEditBar();
      if (!bar) return;
      bar.section = e.target.value;
      $("ctxSubtitle").textContent = bar.section || "Edit cepat";
      saveAll();
      renderSheet();
      renderEditor();
    };

    $("ctxInputCue").oninput = (e) => {
      const bar = getContextEditBar();
      if (!bar) return;
      bar.cue = e.target.value;
      saveAll();
      renderSheet();
      renderEditor();
    };

    $("ctxInputNote").oninput = (e) => {
      const bar = getContextEditBar();
      if (!bar) return;
      bar.note = e.target.value;
      saveAll();
      renderSheet();
      renderEditor();
      updateNotesBadge();
    };

    $("ctxInputNote").onkeydown = (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        closeBarContextPopover();
      }
    };
    $("ctxInputSection").onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); closeBarContextPopover(); }
    };
    $("ctxInputCue").onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); closeBarContextPopover(); }
    };

    $("ctxSelectSubdiv").onchange = (e) => {
      const bar = getContextEditBar();
      if (!bar) return;
      pushUndo();
      const newSubdiv = Number(e.target.value) || 2;
      const oldSubdiv = bar.subdiv || 2;
      if (oldSubdiv === 2 && newSubdiv === 4) {
        const mapped = {};
        Object.keys(bar.steps || {}).forEach((k) => { mapped[Number(k) * 2] = bar.steps[k]; });
        bar.steps = mapped;
      } else if (oldSubdiv === 4 && newSubdiv === 2) {
        const mapped = {};
        Object.keys(bar.steps || {}).forEach((k) => {
          const nk = Math.floor(Number(k) / 2);
          mapped[nk] = Object.assign(mapped[nk] || {}, bar.steps[k]);
        });
        bar.steps = mapped;
      }
      bar.subdiv = newSubdiv;
      syncContextChangesToRange(bar);
      saveAll();
      renderSheet();
      renderEditor();
      renderContextMiniGrid();
    };

    $("btnCtxClearBeat").onclick = () => {
      const bar = getContextEditBar();
      if (!bar) return;
      pushUndo();
      bar.mode = "notes";
      bar.steps = {};
      syncContextChangesToRange(bar);
      saveAll();
      renderSheet();
      renderEditor();
      renderContextMiniGrid();
    };

    $("btnCtxSetDiam").onclick = () => {
      const bar = getContextEditBar();
      if (!bar) return;
      pushUndo();
      bar.mode = "notes";
      bar.steps = {};
      bar.section = "DIAM";
      bar.cue = "DIAM";
      syncContextChangesToRange(bar);
      saveAll();
      renderAll();
      closeBarContextPopover();
      showToast("Birama ditandai DIAM");
    };

    $("btnCtxOpenStaff").onclick = () => {
      if (!ctxTarget) return;
      const idx = ctxTarget.startIdx;
      closeBarContextPopover();
      viewMode = "staff";
      activeBarIndex = idx;
      cursorStep = 0;
      saveAll();
      syncToolbarUI();
      renderAll();
    };

    $("btnCtxDupBar").onclick = () => {
      if (!ctxTarget) return;
      activeBarIndex = ctxTarget.startIdx;
      closeBarContextPopover();
      duplicateActiveBar();
    };

    $("btnCtxDelBar").onclick = () => {
      if (!ctxTarget) return;
      activeBarIndex = ctxTarget.startIdx;
      closeBarContextPopover();
      deleteActiveBar();
    };
  }

  // ==================== REAL DRUM & MOBILE & PWA ====================
  function renderRealDrumMeta() {
    const song = getActiveSong();
    if (!song) return;
    $("rdSongTitle").textContent = (song.title || "").trim() || "Tanpa Judul";
    $("rdBpmLabel").textContent = String(song.bpm || 120);
    $("rdBarSelectLabel").textContent = `Bar ${activeBarIndex + 1} / ${song.bars.length}`;
    $("btnRdClick").classList.toggle("active", metronome);
    $("btnRdCountIn").classList.toggle("active", countIn);
    $("btnRdLoopBar").classList.toggle("active", loopBar);
    $("selectRdQuantize").value = $("recQuantize").value;
    $("selectRdRecMode").value = $("recMode").value;
  }

  function renderRealDrumPreview() {
    const song = getActiveSong();
    const wrap = $("rdLivePreview");
    if (!song || !wrap) return;
    const barIdx = isRecording ? recCurrentBar : activeBarIndex;
    const bar = song.bars[barIdx];
    if (!bar) return;
    wrap.innerHTML = "";
    if (window.CatatDrum.renderMiniBarFromBar) {
      wrap.appendChild(window.CatatDrum.renderMiniBarFromBar(bar, song.timeSig, "stage", noteStyle));
    }
  }

  function openRealDrum() {
    rdOpen = true;
    $("realDrumOverlay").classList.remove("hidden");
    audio.ensureContext();
    renderRealDrumMeta();
    renderRealDrumPreview();
    renderRecBeatDots(parseTimeSig(getActiveSong().timeSig).num, -1, false);
    if (document.documentElement.requestFullscreen && window.innerWidth <= 900) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    requestWakeLock();
  }

  function closeRealDrum() {
    if (isRecording) stopLiveRecord();
    if (audio.isPlaying) stopPlayback();
    rdOpen = false;
    $("realDrumOverlay").classList.add("hidden");
    if (!stageMode) releaseWakeLock();
    if (!stageMode && document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    renderAll();
  }

  async function triggerInstallApp() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try {
        await deferredInstallPrompt.userChoice;
      } catch (_) {}
      deferredInstallPrompt = null;
      $("btnInstallApp").classList.add("hidden");
    } else {
      $("modalInstallHelp").classList.remove("hidden");
    }
  }

  function bindRealDrumAndPwaEvents() {
    // Register Service Worker for offline install
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      $("btnInstallApp").classList.remove("hidden");
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      $("btnInstallApp").classList.add("hidden");
      showToast("CatatDrum berhasil diinstall di HP!");
    });

    $("btnInstallApp").onclick = triggerInstallApp;
    $("menuInstallApp").onclick = triggerInstallApp;

    // Open Real Drum from topbar, menu, or mobile bottom nav
    $("btnOpenRealDrum").onclick = openRealDrum;
    $("menuOpenRealDrum").onclick = openRealDrum;
    $("btnRdClose").onclick = closeRealDrum;

    // Mobile Bottom Navigation
    $("mNavSetlist").onclick = () => {
      setlistOpen = !setlistOpen;
      syncToolbarUI();
    };
    $("mNavMap").onclick = () => {
      viewMode = viewMode === "map" ? "staff" : "map";
      saveAll();
      syncToolbarUI();
      renderSheet();
      $("mNavMap").classList.toggle("active", viewMode === "map");
    };
    $("mNavRealDrum").onclick = openRealDrum;
    $("mNavPlay").onclick = togglePlayback;
    $("mNavNotes").onclick = openNotesModal;

    // Real Drum transport & controls
    $("btnRdPlay").onclick = togglePlayback;
    $("btnRdRec").onclick = () => {
      // Pure drum recording without requiring or launching backing MP3
      if (isRecording) {
        stopLiveRecord();
        renderRealDrumMeta();
        renderRealDrumPreview();
      } else {
        startLiveRecord({ skipTrack: true });
        renderRealDrumMeta();
      }
    };
    $("btnRdUndo").onclick = () => {
      undo();
      renderRealDrumMeta();
      renderRealDrumPreview();
    };
    const bumpRdBpm = (delta) => {
      const s = getActiveSong();
      if (!s) return;
      s.bpm = Math.min(260, Math.max(40, (Number(s.bpm) || 120) + delta));
      $("inputBpm").value = String(s.bpm);
      renderSongHeader();
      renderRealDrumMeta();
      saveAll();
    };
    $("btnRdBpmMinus").onclick = () => bumpRdBpm(-2);
    $("btnRdBpmPlus").onclick = () => bumpRdBpm(2);
    $("btnRdTap").onclick = () => {
      const bpm = audio.tapTempo();
      audio.ensureContext();
      audio.playClick(audio.ctx.currentTime, true);
      if (bpm) {
        const s = getActiveSong();
        if (s) {
          s.bpm = bpm;
          $("inputBpm").value = String(bpm);
          renderSongHeader();
          renderRealDrumMeta();
          saveAll();
          showToast(`Tempo: ${bpm} BPM`);
        }
      }
    };
    $("btnRdClick").onclick = () => {
      metronome = !metronome;
      saveAll();
      syncToolbarUI();
      renderRealDrumMeta();
    };
    $("btnRdCountIn").onclick = () => {
      countIn = !countIn;
      voiceCountIn = countIn;
      saveAll();
      syncToolbarUI();
      renderRealDrumMeta();
    };
    $("btnRdLoopBar").onclick = () => {
      loopBar = !loopBar;
      syncToolbarUI();
      renderRealDrumMeta();
    };
    $("selectRdQuantize").onchange = (e) => {
      $("recQuantize").value = e.target.value;
    };
    $("selectRdRecMode").onchange = (e) => {
      $("recMode").value = e.target.value;
    };
    $("btnRdPrevBar").onclick = () => {
      selectBar(activeBarIndex - 1);
      renderRealDrumMeta();
      renderRealDrumPreview();
    };
    $("btnRdNextBar").onclick = () => {
      selectBar(activeBarIndex + 1);
      renderRealDrumMeta();
      renderRealDrumPreview();
    };
    $("btnRdAddBar").onclick = () => {
      addBar("notes", true);
      renderRealDrumMeta();
      renderRealDrumPreview();
    };
    $("btnRdClearBar").onclick = () => {
      clearActiveBar();
      renderRealDrumPreview();
    };

    // Real Drum quick section/DIAM/cue stamp buttons
    document.querySelectorAll(".rd-stamp").forEach((btn) => {
      btn.onclick = () => {
        const song = getActiveSong();
        const idx = isRecording ? recCurrentBar : activeBarIndex;
        if (!song || !song.bars[idx]) return;
        const bar = song.bars[idx];
        if (!isRecording) pushUndo();
        const kind = btn.dataset.kind;
        const val = btn.dataset.val;
        if (kind === "diam") {
          bar.mode = "notes";
          bar.steps = {};
          bar.section = "DIAM";
          bar.cue = "DIAM";
        } else if (kind === "section") {
          bar.section = bar.section === val ? "" : val;
        } else {
          bar.cue = bar.cue === val ? "" : val;
        }
        saveAll();
        renderRealDrumPreview();
        renderSheet();
        showToast(`${val} → Bar ${idx + 1}`);
      };
    });

    // Multi-touch zero-latency Pointer Events for all Real Drum pads
    rdPadMap = {};
    document.querySelectorAll("#rdKitSurface .rd-pad").forEach((pad) => {
      const instId = pad.dataset.inst;
      if (!instId) return;
      rdPadMap[instId] = pad;
      pad.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        audio.ensureContext();
        if (isRecording) {
          recordLiveHit(instId, 1);
        } else {
          flashPad(instId);
          audio.trigger(instId, undefined, 1);
        }
      });
    });
  }

  // ==================== INIT ====================
  loadAll();
  buildRecDrumPads();
  bindEvents();
  renderAll();
})();
