/* ================================================================
   CatatDrum — Drum Definitions, Groove Templates & Demo Songs
   ================================================================ */
(function () {
  window.CatatDrum = window.CatatDrum || {};

  // Standard 5-line drum staff slot system:
  // Line 5 (top)    = slot 0  (F5)
  // Space 4         = slot 1  (E5)
  // Line 4          = slot 2  (D5)
  // Space 3         = slot 3  (C5)
  // Line 3 (middle) = slot 4  (B4)
  // Space 2         = slot 5  (A4)
  // Line 2          = slot 6  (G4)
  // Space 1         = slot 7  (F4)
  // Line 1 (bottom) = slot 8  (E4)
  // Below line 1    = slot 9  (D4)
  // Above line 5    = slot -1 (G5), slot -2 (A5, ledger line)
  const INSTRUMENTS = [
    {
      id: "crash",
      label: "Crash",
      short: "CC",
      key: "C",
      slot: -2,
      head: "x",
      voice: "up",
      ledger: true,
      color: "#d97706",
      desc: "Simbal Crash (di atas garis bantu atas)",
    },
    {
      id: "hh_open",
      label: "Open HH",
      short: "OH",
      key: "O",
      slot: -1,
      head: "x_open",
      voice: "up",
      color: "#b45309",
      desc: "Open Hi-Hat (X dilingkari oval di atas garis 5)",
    },
    {
      id: "hh_closed",
      label: "Closed HH",
      short: "HH",
      key: "H",
      slot: -1,
      head: "x",
      voice: "up",
      color: "#78716c",
      desc: "Closed Hi-Hat (X di atas garis 5)",
    },
    {
      id: "ride",
      label: "Ride",
      short: "RD",
      key: "R",
      slot: 0,
      head: "x",
      voice: "up",
      color: "#0284c7",
      desc: "Ride Cymbal (X pada garis ke-5)",
    },
    {
      id: "tom_hi",
      label: "Tom Drum 1",
      short: "T1",
      key: "1",
      slot: 1,
      head: "circle",
      voice: "up",
      color: "#059669",
      desc: "Tom Drum 1 / High Tom (spasi ke-4)",
    },
    {
      id: "tom_mid",
      label: "Tom Drum 2",
      short: "T2",
      key: "2",
      slot: 2,
      head: "circle",
      voice: "up",
      color: "#0d9488",
      desc: "Tom Drum 2 / Mid Tom (garis ke-4)",
    },
    {
      id: "snare",
      label: "Snare",
      short: "SD",
      key: "S",
      slot: 3,
      head: "circle",
      voice: "up",
      color: "#dc2626",
      desc: "Snare Drum (spasi ke-3)",
    },
    {
      id: "xstick",
      label: "Cross-stick",
      short: "XS",
      key: "X",
      slot: 3,
      head: "x",
      voice: "up",
      color: "#9333ea",
      desc: "Rim / Cross-stick (X di spasi ke-3)",
    },
    {
      id: "tom_floor",
      label: "Floor Tom",
      short: "FT",
      key: "3",
      slot: 5,
      head: "circle",
      voice: "up",
      color: "#0f766e",
      desc: "Floor Tom (spasi ke-2)",
    },
    {
      id: "kick",
      label: "Kick / Bass",
      short: "BD",
      key: "K",
      slot: 7,
      head: "circle",
      voice: "down",
      color: "#2563eb",
      desc: "Kick / Bass Drum (spasi ke-1)",
    },
    {
      id: "hh_pedal",
      label: "HH Pedal",
      short: "HP",
      key: "P",
      slot: 9,
      head: "x",
      voice: "down",
      color: "#57534e",
      desc: "Hi-Hat Injak / Pedal (X di bawah garis 1)",
    },
  ];

  const INST_MAP = {};
  INSTRUMENTS.forEach((inst) => {
    INST_MAP[inst.id] = inst;
  });

  function parseTimeSig(ts) {
    const [numStr, denStr] = String(ts || "4/4").split("/");
    const num = Math.max(1, parseInt(numStr, 10) || 4);
    const den = Math.max(1, parseInt(denStr, 10) || 4);
    return { num, den };
  }

  // Number of beats displayed in a bar based on time signature
  function getBeatCount(timeSig) {
    const { num, den } = parseTimeSig(timeSig);
    if (den === 8) {
      // For 6/8, 12/8 group by 3 eighths if divisible, else keep num eighth-beats
      return num;
    }
    return num;
  }

  function getTotalSteps(timeSig, subdiv) {
    const { num, den } = parseTimeSig(timeSig);
    const sd = Math.max(1, parseInt(subdiv, 10) || 4);
    if (den === 8) {
      // In x/8, subdiv=1 means eighth note, subdiv=2 means 16th note, etc.
      const mult = sd >= 4 ? 2 : 1;
      return num * mult;
    }
    return num * sd;
  }

  function createEmptyBar(overrides) {
    return Object.assign(
      {
        id: "bar_" + Math.random().toString(36).slice(2, 9),
        section: "",
        cue: "",
        note: "",
        mode: "notes", // "notes" | "simile" | "slash"
        subdiv: 2, // default 1/8 note for super clean, fast editing
        repeatStart: false,
        repeatEnd: false,
        repeatCount: "",
        steps: {}, // { [stepIndex]: { [instId]: 1 | 2 (accent) | 3 (ghost) } }
      },
      overrides || {}
    );
  }

  // Helper to build a steps map concisely from pattern strings
  // e.g. { hh_closed: "x.x.x.x.", snare: "..x...x.", kick: "x...x..." }
  // 'x' = normal (1), 'X' = accent (2), 'g' = ghost (3), '.' or '-' or ' ' = rest
  function stepsFromPatterns(patterns) {
    const steps = {};
    Object.keys(patterns).forEach((instId) => {
      const str = patterns[instId].replace(/\s+/g, "");
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        let val = 0;
        if (ch === "x" || ch === "o" || ch === "1") val = 1;
        else if (ch === "X" || ch === ">" || ch === "2") val = 2;
        else if (ch === "g" || ch === "3") val = 3;
        if (val) {
          if (!steps[i]) steps[i] = {};
          steps[i][instId] = val;
        }
      }
    });
    return steps;
  }

  const GROOVE_TEMPLATES = [
    {
      id: "rock_8",
      name: "Rock / Pop Dasar (8th)",
      cat: "groove",
      subdiv: 2,
      desc: "HH 1/8, Kick 1 & 3, Snare 2 & 4",
      patterns: {
        hh_closed: "x x x x x x x x",
        snare:     ". . x . . . x .",
        kick:      "x . . . x . . .",
      },
    },
    {
      id: "pop_sync",
      name: "Pop Modern / Band",
      cat: "groove",
      subdiv: 2,
      desc: "Kick sinkopasi 1, 2&, 3& — enak buat lagu pop Indo",
      patterns: {
        hh_closed: "x x x x x x x x",
        snare:     ". . x . . . x .",
        kick:      "x . . x . x . .",
      },
    },
    {
      id: "rock_drive",
      name: "Rock Chorus (Open HH / Crash)",
      cat: "groove",
      subdiv: 2,
      desc: "Crash di 1, Open HH kencang, Kick dobel",
      patterns: {
        crash:   "X . . . . . . .",
        hh_open: ". x x x x x x x",
        snare:   ". . X . . . X .",
        kick:    "x . . x x . . .",
      },
    },
    {
      id: "disco_4",
      name: "Disco / Four on the Floor",
      cat: "groove",
      subdiv: 2,
      desc: "Kick di tiap ketukan 1-2-3-4 + Open HH di up-beat",
      patterns: {
        hh_closed: "x . x . x . x .",
        hh_open:   ". x . x . x . x",
        snare:     ". . x . . . x .",
        kick:      "x . x . x . x .",
      },
    },
    {
      id: "ballad_xs",
      name: "Ballad / Verse Kalem",
      cat: "groove",
      subdiv: 2,
      desc: "Cross-stick di 2 & 4, HH halus",
      patterns: {
        hh_closed: "x x x x x x x x",
        xstick:    ". . x . . . x .",
        kick:      "x . . . x x . .",
      },
    },
    {
      id: "funk_16",
      name: "Funk Groove (Ghost Snare)",
      cat: "groove",
      subdiv: 4,
      desc: "Pola 16th dengan aksen & ghost note snare",
      patterns: {
        hh_closed: "x.x. x.x. x.x. x.x.",
        snare:     ".... X..g .g.. X..g",
        kick:      "x..x ..x. ..x. ....",
      },
    },
    {
      id: "dangdut_koplo",
      name: "Dangdut / Koplo Groove",
      cat: "groove",
      subdiv: 4,
      desc: "Ride/HH rapat + pola kick-snare khas panggung",
      patterns: {
        hh_closed: "x.x. x.x. x.x. x.x.",
        snare:     ".... X... ..x. X...",
        tom_floor: "..x. ..x. .... ..x.",
        kick:      "x... ...x x... ..x.",
      },
    },
    {
      id: "reggae_onedrop",
      name: "Reggae / Ska One-Drop",
      cat: "groove",
      subdiv: 2,
      desc: "Kick & cross-stick jatuh bareng di ketukan 3",
      patterns: {
        hh_closed: "x x x x x x x x",
        xstick:    ". . . . x . . .",
        kick:      ". . . . x . . .",
      },
    },
    {
      id: "bossa_nova",
      name: "Bossa Nova / Jazz Ringan",
      cat: "groove",
      subdiv: 2,
      desc: "Cross-stick clave + Kick 1, 2&, 3, 4&",
      patterns: {
        hh_closed: "x x x x x x x x",
        xstick:    "x . . x . . x .",
        kick:      "x . . x x . . x",
      },
    },
    {
      id: "punk_fast",
      name: "Punk / Up-Beat Cepat",
      cat: "groove",
      subdiv: 2,
      desc: "Kick-snare rapat bersahutan tempo tinggi",
      patterns: {
        hh_open: "x x x x x x x x",
        snare:   ". x . x . x . x",
        kick:    "x . x x x . x .",
      },
    },
    {
      id: "ride_chorus",
      name: "Ride Chorus / Anthem",
      cat: "groove",
      subdiv: 2,
      desc: "Ride di 8th note, HH pedal di 2 & 4",
      patterns: {
        ride:     "x x x x x x x x",
        snare:    ". . X . . . X .",
        kick:     "x . . . x x . .",
        hh_pedal: ". . x . . . x .",
      },
    },
    {
      id: "halftime",
      name: "Half-Time Groove (Berat)",
      cat: "groove",
      subdiv: 2,
      desc: "Snare cuma di ketukan 3 — megah buat bridge/outro",
      patterns: {
        crash:   "X . . . . . . .",
        hh_open: ". x x x x x x x",
        snare:   ". . . . X . . .",
        kick:    "x . x . . . . x",
      },
    },
    {
      id: "fill_toms_16",
      name: "Fill Keliling Tom (16th)",
      cat: "fill",
      subdiv: 4,
      desc: "Snare → High Tom → Mid Tom → Floor Tom",
      patterns: {
        snare:     "Xxxx .... .... ....",
        tom_hi:    ".... Xxxx .... ....",
        tom_mid:   ".... .... Xxxx ....",
        tom_floor: ".... .... .... Xxxx",
        kick:      ".... .... .... x...",
      },
    },
    {
      id: "fill_pop_short",
      name: "Fill Pendek (2 Ketuk Akhir)",
      cat: "fill",
      subdiv: 4,
      desc: "Groove setengah bar lalu fill snare-tom di ketukan 3-4",
      patterns: {
        hh_closed: "x.x. x.x. .... ....",
        snare:     ".... X... X.x. ....",
        tom_hi:    ".... .... ..x. x...",
        tom_mid:   ".... .... .... .x..",
        tom_floor: ".... .... .... ..xx",
        kick:      "x... .... x... ....",
      },
    },
    {
      id: "fill_buildup",
      name: "Build-Up Snare & Floor",
      cat: "fill",
      subdiv: 2,
      desc: "Crescendo menjelang Chorus",
      patterns: {
        snare:     "x x x x X X X X",
        tom_floor: "x x x x X X X X",
        kick:      "x . x . x . x .",
      },
    },
    {
      id: "fill_kick_snare",
      name: "Fill Aksen Kick-Snare",
      cat: "fill",
      subdiv: 4,
      desc: "Kombinasi linear snare-tom-kick buat transisi modern",
      patterns: {
        snare:     "X... X... .x.. X.x.",
        tom_hi:    ".x.. .... ..x. ....",
        tom_floor: "..x. .... ...x ....",
        kick:      "...x ..xx x... ...x",
      },
    },
    {
      id: "hit_stop_1",
      name: "Stop / Crash Hit (Ketukan 1)",
      cat: "hit",
      subdiv: 2,
      desc: "Pukulan akhir lagu atau break di ketukan 1",
      patterns: {
        crash: "X . . . . . . .",
        kick:  "x . . . . . . .",
      },
    },
    {
      id: "hit_accent_13",
      name: "Tutti / Hit Ketukan 1 & 3",
      cat: "hit",
      subdiv: 2,
      desc: "Aksen bareng band di ketukan 1 dan 3",
      patterns: {
        crash: "X . . . X . . .",
        snare: ". . . . X . . .",
        kick:  "x . . . x . . .",
      },
    },
  ];

  function createDemoSongs() {
    const song1 = {
      id: "song_demo_pop",
      title: "Separuh Aku (Contoh Chart)",
      artist: "Latihan Setlist",
      bpm: 118,
      timeSig: "4/4",
      swing: 0,
      notes: "Contoh chart lengkap manggung: Intro drum pelan, Verse cross-stick, Chorus open HH.",
      bars: [
        createEmptyBar({
          section: "Intro",
          cue: "Count-in 4x",
          subdiv: 2,
          repeatStart: true,
          steps: stepsFromPatterns({
            hh_closed: "x x x x x x x x",
            xstick:    ". . x . . . x .",
            kick:      "x . . . x . . .",
          }),
        }),
        createEmptyBar({ mode: "simile" }),
        createEmptyBar({ mode: "simile" }),
        createEmptyBar({
          cue: "Fill masuk",
          subdiv: 4,
          repeatEnd: true,
          repeatCount: "2x",
          steps: stepsFromPatterns({
            hh_closed: "x.x. x.x. .... ....",
            snare:     ".... X... Xx.. ....",
            tom_hi:    ".... .... ..xx ....",
            tom_mid:   ".... .... .... xx..",
            tom_floor: ".... .... .... ..xx",
            kick:      "x... .... .... ....",
          }),
        }),
        createEmptyBar({
          section: "Verse 1",
          cue: "Kalem (mp)",
          subdiv: 2,
          steps: stepsFromPatterns({
            crash:     "X . . . . . . .",
            hh_closed: ". x x x x x x x",
            xstick:    ". . x . . . x .",
            kick:      "x . . x . x . .",
          }),
        }),
        createEmptyBar({ mode: "simile" }),
        createEmptyBar({ mode: "simile" }),
        createEmptyBar({
          cue: "Build up!",
          subdiv: 2,
          steps: stepsFromPatterns({
            snare:     "x x x x X X X X",
            tom_floor: "x x x x X X X X",
            kick:      "x . x . x . x .",
          }),
        }),
        createEmptyBar({
          section: "Chorus",
          cue: "Kencang (f)",
          subdiv: 2,
          repeatStart: true,
          steps: stepsFromPatterns({
            crash:   "X . . . . . . .",
            hh_open: ". x x x x x x x",
            snare:   ". . X . . . X .",
            kick:    "x . . x x . . .",
          }),
        }),
        createEmptyBar({ mode: "simile" }),
        createEmptyBar({
          subdiv: 2,
          steps: stepsFromPatterns({
            ride:     "x x x x x x x x",
            snare:    ". . X . . . X .",
            kick:     "x . . . x x . .",
            hh_pedal: ". . x . . . x .",
          }),
        }),
        createEmptyBar({
          cue: "Fill tom",
          subdiv: 4,
          repeatEnd: true,
          repeatCount: "2x",
          steps: stepsFromPatterns({
            snare:     "Xxxx .... .... ....",
            tom_hi:    ".... Xxxx .... ....",
            tom_mid:   ".... .... Xxxx ....",
            tom_floor: ".... .... .... Xxxx",
            kick:      ".... .... .... x...",
          }),
        }),
        createEmptyBar({
          section: "Break / Outro",
          cue: "Stop!",
          subdiv: 2,
          steps: stepsFromPatterns({
            crash: "X . . . . . . .",
            kick:  "x . . . . . . .",
          }),
        }),
      ],
    };

    const song2 = {
      id: "song_demo_funk",
      title: "Funk Jam 16th (Contoh)",
      artist: "Soundcheck Groove",
      bpm: 102,
      timeSig: "4/4",
      swing: 10,
      notes: "Fokus ghost note snare di sela ketukan 2 dan 4. Bisa di-loop untuk pemanasan.",
      bars: [
        createEmptyBar({
          section: "Groove",
          cue: "Ghost pelan",
          subdiv: 4,
          repeatStart: true,
          steps: stepsFromPatterns({
            hh_closed: "x.x. x.x. x.x. x.x.",
            snare:     ".... X..g .g.. X..g",
            kick:      "x..x ..x. ..x. ....",
          }),
        }),
        createEmptyBar({
          subdiv: 4,
          steps: stepsFromPatterns({
            hh_closed: "x.x. x.x. x.x. ..o.",
            snare:     ".... X..g .g.. X...",
            kick:      "x..x ..x. x.x. x...",
          }),
        }),
        createEmptyBar({
          cue: "Buka HH",
          subdiv: 4,
          steps: stepsFromPatterns({
            hh_closed: "x.x. x.x. x.x. x...",
            hh_open:   ".... .... .... ..x.",
            snare:     ".... X..g .g.. X..g",
            kick:      "x..x ..x. ..x. ....",
          }),
        }),
        createEmptyBar({
          cue: "Fill linear",
          subdiv: 4,
          repeatEnd: true,
          repeatCount: "4x",
          steps: stepsFromPatterns({
            snare:     "X... X... .x.. X.x.",
            tom_hi:    ".x.. .... ..x. ....",
            tom_floor: "..x. .... ...x ....",
            kick:      "...x ..xx x... ...x",
          }),
        }),
      ],
    };

    return [song1, song2];
  }

  window.CatatDrum.INSTRUMENTS = INSTRUMENTS;
  window.CatatDrum.INST_MAP = INST_MAP;
  window.CatatDrum.parseTimeSig = parseTimeSig;
  window.CatatDrum.getBeatCount = getBeatCount;
  window.CatatDrum.getTotalSteps = getTotalSteps;
  window.CatatDrum.createEmptyBar = createEmptyBar;
  window.CatatDrum.stepsFromPatterns = stepsFromPatterns;
  window.CatatDrum.GROOVE_TEMPLATES = GROOVE_TEMPLATES;
  window.CatatDrum.createDemoSongs = createDemoSongs;
})();
