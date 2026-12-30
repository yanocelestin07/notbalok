/* ================================================================
   CatatDrum — Professional SVG Drum Notation Renderer
   5-line percussion staff, dual-voice beaming, smart duration
   collapsing, simile (%), slash, repeats, cues & live playhead.
   ================================================================ */
(function () {
  window.CatatDrum = window.CatatDrum || {};

  const SVG_NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs, parent) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (attrs[k] !== undefined && attrs[k] !== null) {
          node.setAttribute(k, String(attrs[k]));
        }
      });
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function slotToY(slot, staffTop, halfSpace) {
    return staffTop + slot * halfSpace;
  }

  // Draw miniature recognizable SVG illustration for each drum piece
  function drawDrumIcon(parent, x, y, inst, val, ink, scale, isDarkBg) {
    const s = scale || 1;
    const isGhost = val === 3;
    const g = el("g", {
      transform: `translate(${x} ${y}) scale(${s})`,
      opacity: isGhost ? "0.58" : "1",
    }, parent);
    const headFill = isDarkBg ? "#1f2430" : "#fffdf7";
    const c = inst.color || ink;

    switch (inst.id) {
      case "kick": {
        // Bass drum front view with hoop, drumhead, port hole & side spurs
        el("line", { x1: -5.2, y1: 3.4, x2: -8.0, y2: 6.4, stroke: ink, "stroke-width": 1.4, "stroke-linecap": "round" }, g);
        el("line", { x1: 5.2, y1: 3.4, x2: 8.0, y2: 6.4, stroke: ink, "stroke-width": 1.4, "stroke-linecap": "round" }, g);
        el("circle", { cx: 0, cy: 0, r: 6.5, fill: c, stroke: ink, "stroke-width": 1.2 }, g);
        el("circle", { cx: 0, cy: 0, r: 4.7, fill: headFill, stroke: ink, "stroke-width": 0.9 }, g);
        el("circle", { cx: 2.0, cy: 1.8, r: 1.5, fill: ink }, g);
        break;
      }
      case "snare": {
        // Side-view snare shell with bright rims & diagonal snare wires/tension rods
        el("rect", { x: -6.4, y: -3.2, width: 12.8, height: 6.4, rx: 1.3, fill: c, stroke: ink, "stroke-width": 1.15 }, g);
        el("line", { x1: -6.8, y1: -3.1, x2: 6.8, y2: -3.1, stroke: headFill, "stroke-width": 1.5, "stroke-linecap": "round" }, g);
        el("line", { x1: -6.8, y1: -3.1, x2: 6.8, y2: -3.1, stroke: ink, "stroke-width": 0.9, "stroke-linecap": "round" }, g);
        el("line", { x1: -6.8, y1: 3.1, x2: 6.8, y2: 3.1, stroke: ink, "stroke-width": 1.1, "stroke-linecap": "round" }, g);
        // Tension rods
        [-4, 0, 4].forEach((tx) => {
          el("line", { x1: tx, y1: -2.8, x2: tx, y2: 2.8, stroke: "#ffffff", "stroke-width": 0.9, opacity: "0.9" }, g);
        });
        break;
      }
      case "xstick": {
        // Snare rim with diagonal drumstick across it
        el("rect", { x: -5.8, y: -2.0, width: 11.6, height: 5.2, rx: 1.2, fill: c, stroke: ink, "stroke-width": 1.1 }, g);
        el("line", { x1: -6.2, y1: -2.0, x2: 6.2, y2: -2.0, stroke: ink, "stroke-width": 1.1 }, g);
        el("line", { x1: -7.2, y1: -5.8, x2: 6.4, y2: -1.6, stroke: "#b45309", "stroke-width": 1.85, "stroke-linecap": "round" }, g);
        el("circle", { cx: -7.2, cy: -5.8, r: 1.0, fill: ink }, g);
        break;
      }
      case "hh_closed": {
        // Two closed bronze hi-hat cymbals clamped together on stand rod
        el("line", { x1: 0, y1: -5.5, x2: 0, y2: 5.2, stroke: ink, "stroke-width": 1.1, "stroke-linecap": "round" }, g);
        el("path", { d: "M -7.5 -0.4 Q 0 -3.2 7.5 -0.4 Z", fill: "#eab308", stroke: ink, "stroke-width": 1.0, "stroke-linejoin": "round" }, g);
        el("path", { d: "M -7.5 0.6 Q 0 3.2 7.5 0.6 Z", fill: "#ca8a04", stroke: ink, "stroke-width": 1.0, "stroke-linejoin": "round" }, g);
        el("line", { x1: -7.6, y1: 0.1, x2: 7.6, y2: 0.1, stroke: ink, "stroke-width": 1.1 }, g);
        break;
      }
      case "hh_open": {
        // Two hi-hat cymbals clearly parted open with shimmer arcs
        el("line", { x1: 0, y1: -6.2, x2: 0, y2: 5.8, stroke: ink, "stroke-width": 1.0, "stroke-linecap": "round" }, g);
        el("path", { d: "M -7.2 -2.2 Q 0 -5.2 7.2 -2.2 Z", fill: "#f59e0b", stroke: ink, "stroke-width": 1.0, "stroke-linejoin": "round" }, g);
        el("path", { d: "M -7.2 2.4 Q 0 5.2 7.2 2.4 Z", fill: "#d97706", stroke: ink, "stroke-width": 1.0, "stroke-linejoin": "round" }, g);
        el("line", { x1: -8.6, y1: 0.1, x2: -6.8, y2: 0.1, stroke: "#d97706", "stroke-width": 1.15, "stroke-linecap": "round" }, g);
        el("line", { x1: 6.8, y1: 0.1, x2: 8.6, y2: 0.1, stroke: "#d97706", "stroke-width": 1.15, "stroke-linecap": "round" }, g);
        break;
      }
      case "hh_pedal": {
        // Foot pedal plate & side lever
        el("rect", { x: -7.0, y: 2.2, width: 14.0, height: 2.1, rx: 0.7, fill: ink }, g);
        el("line", { x1: -5.5, y1: 2.6, x2: 4.5, y2: -3.4, stroke: c, "stroke-width": 2.4, "stroke-linecap": "round" }, g);
        el("line", { x1: 4.8, y1: 2.2, x2: 4.8, y2: -5.2, stroke: ink, "stroke-width": 1.25, "stroke-linecap": "round" }, g);
        break;
      }
      case "ride": {
        // Wide arched ride cymbal with distinct bell dome
        el("line", { x1: 0, y1: -1.0, x2: 0, y2: 5.5, stroke: ink, "stroke-width": 1.05, "stroke-linecap": "round" }, g);
        el("path", { d: "M -8.4 1.6 Q -3.0 -2.6 0 -2.8 Q 3.0 -2.6 8.4 1.6 Q 0 0.2 -8.4 1.6 Z", fill: "#38bdf8", stroke: ink, "stroke-width": 1.0, "stroke-linejoin": "round" }, g);
        el("path", { d: "M -2.3 -1.2 Q 0 -4.2 2.3 -1.2 Z", fill: "#0284c7", stroke: ink, "stroke-width": 0.9 }, g);
        break;
      }
      case "crash": {
        // Tilted bright amber crash cymbal with impact burst rays
        const cg = el("g", { transform: "rotate(-14)" }, g);
        el("path", { d: "M -8.6 1.4 Q 0 -3.2 8.6 1.4 Q 0 0 -8.6 1.4 Z", fill: "#fbbf24", stroke: ink, "stroke-width": 1.05, "stroke-linejoin": "round" }, cg);
        // Burst rays above cymbal
        el("line", { x1: 0, y1: -3.2, x2: 0, y2: -6.4, stroke: "#d97706", "stroke-width": 1.25, "stroke-linecap": "round" }, cg);
        el("line", { x1: -4.2, y1: -2.4, x2: -6.2, y2: -5.0, stroke: "#d97706", "stroke-width": 1.2, "stroke-linecap": "round" }, cg);
        el("line", { x1: 4.2, y1: -2.4, x2: 6.2, y2: -5.0, stroke: "#d97706", "stroke-width": 1.2, "stroke-linecap": "round" }, cg);
        break;
      }
      case "tom_hi": {
        // Compact rack tom 1
        el("rect", { x: -4.9, y: -3.6, width: 9.8, height: 6.8, rx: 1.5, fill: c, stroke: ink, "stroke-width": 1.1 }, g);
        el("ellipse", { cx: 0, cy: -3.2, rx: 4.9, ry: 1.6, fill: headFill, stroke: ink, "stroke-width": 0.95 }, g);
        el("text", { x: 0, y: 2.0, "font-size": 5.3, "font-weight": "900", "text-anchor": "middle", fill: "#fff" }, g).textContent = "1";
        break;
      }
      case "tom_mid": {
        // Mid rack tom 2
        el("rect", { x: -5.6, y: -3.8, width: 11.2, height: 7.4, rx: 1.5, fill: c, stroke: ink, "stroke-width": 1.1 }, g);
        el("ellipse", { cx: 0, cy: -3.3, rx: 5.6, ry: 1.7, fill: headFill, stroke: ink, "stroke-width": 0.95 }, g);
        el("text", { x: 0, y: 2.2, "font-size": 5.4, "font-weight": "900", "text-anchor": "middle", fill: "#fff" }, g).textContent = "2";
        break;
      }
      case "tom_floor": {
        // Tall floor tom with two straight legs
        el("line", { x1: -5.0, y1: 1.5, x2: -6.2, y2: 6.6, stroke: ink, "stroke-width": 1.2, "stroke-linecap": "round" }, g);
        el("line", { x1: 5.0, y1: 1.5, x2: 6.2, y2: 6.6, stroke: ink, "stroke-width": 1.2, "stroke-linecap": "round" }, g);
        el("rect", { x: -5.5, y: -4.2, width: 11.0, height: 8.6, rx: 1.5, fill: c, stroke: ink, "stroke-width": 1.1 }, g);
        el("ellipse", { cx: 0, cy: -3.8, rx: 5.5, ry: 1.7, fill: headFill, stroke: ink, "stroke-width": 0.95 }, g);
        el("text", { x: 0, y: 2.3, "font-size": 5.0, "font-weight": "900", "text-anchor": "middle", fill: "#fff" }, g).textContent = "F";
        break;
      }
      default: {
        el("ellipse", { cx: 0, cy: 0, rx: 4.5, ry: 3.2, fill: c, stroke: ink, "stroke-width": 0.9 }, g);
        break;
      }
    }

    // Ghost note parentheses
    if (isGhost) {
      el("text", {
        x: x - 8.4 * s,
        y: y + 3.2 * s,
        "font-size": 10 * s,
        "font-weight": "700",
        fill: ink,
        "text-anchor": "end",
      }, parent).textContent = "(";
      el("text", {
        x: x + 8.4 * s,
        y: y + 3.2 * s,
        "font-size": 10 * s,
        "font-weight": "700",
        fill: ink,
        "text-anchor": "start",
      }, parent).textContent = ")";
    }
  }

  // Standalone tiny SVG icon helper for buttons, labels, and legend strip
  function createInstIconSVG(inst, size, theme) {
    const px = size || 20;
    const isDark = theme === "stage";
    const ink = isDark ? "#f3f4f6" : "#1a1714";
    const svg = el("svg", {
      xmlns: SVG_NS,
      viewBox: "-10 -9 20 18",
      width: px,
      height: Math.round(px * 0.9),
      "aria-hidden": "true",
    });
    drawDrumIcon(svg, 0, 0, inst, 1, ink, 1, isDark);
    return svg;
  }

  // Draw standard tilted oval notehead or X notehead or open HH circle
  function drawNoteHead(parent, x, y, inst, val, ink, scale, noteStyle, isDarkBg) {
    if (noteStyle === "icon") {
      drawDrumIcon(parent, x, y, inst, val, ink, scale, isDarkBg);
      return;
    }
    const s = scale || 1;
    const isGhost = val === 3;
    const rx = (isGhost ? 3.5 : 4.7) * s;
    const ry = (isGhost ? 2.5 : 3.3) * s;

    // Ledger line for crash above staff
    if (inst.ledger) {
      el("line", {
        x1: x - 8.2 * s,
        y1: y,
        x2: x + 8.2 * s,
        y2: y,
        stroke: ink,
        "stroke-width": 1.45 * s,
        "stroke-linecap": "round",
      }, parent);
    }

    if (inst.head === "x_open") {
      // School of Rock / standard rock chart Open Hi-Hat: X inside a tilted oval (⊗)
      const ox = (isGhost ? 4.2 : 5.0) * s;
      const oy = (isGhost ? 3.0 : 3.6) * s;
      const sz = (isGhost ? 2.6 : 3.3) * s;
      el("ellipse", {
        cx: x,
        cy: y,
        rx: ox,
        ry: oy,
        fill: "none",
        stroke: ink,
        "stroke-width": 1.5 * s,
        transform: `rotate(-18 ${x} ${y})`,
      }, parent);
      el("line", {
        x1: x - sz, y1: y - sz * 0.85, x2: x + sz, y2: y + sz * 0.85,
        stroke: ink, "stroke-width": 1.45 * s, "stroke-linecap": "round",
      }, parent);
      el("line", {
        x1: x - sz, y1: y + sz * 0.85, x2: x + sz, y2: y - sz * 0.85,
        stroke: ink, "stroke-width": 1.45 * s, "stroke-linecap": "round",
      }, parent);
    } else if (inst.head === "x") {
      const sz = (isGhost ? 3.2 : 4.2) * s;
      el("line", {
        x1: x - sz, y1: y - sz * 0.9, x2: x + sz, y2: y + sz * 0.9,
        stroke: ink, "stroke-width": 1.65 * s, "stroke-linecap": "round",
      }, parent);
      el("line", {
        x1: x - sz, y1: y + sz * 0.9, x2: x + sz, y2: y - sz * 0.9,
        stroke: ink, "stroke-width": 1.65 * s, "stroke-linecap": "round",
      }, parent);
    } else {
      el("ellipse", {
        cx: x,
        cy: y,
        rx: rx,
        ry: ry,
        fill: ink,
        transform: `rotate(-18 ${x} ${y})`,
      }, parent);
    }

    // Ghost note parentheses
    if (isGhost) {
      el("text", {
        x: x - 5.6 * s,
        y: y + 3.2 * s,
        "font-size": 10 * s,
        "font-weight": "600",
        fill: ink,
        "text-anchor": "end",
      }, parent).textContent = "(";
      el("text", {
        x: x + 5.6 * s,
        y: y + 3.2 * s,
        "font-size": 10 * s,
        "font-weight": "600",
        fill: ink,
        "text-anchor": "start",
      }, parent).textContent = ")";
    }
  }

  function drawAccent(parent, x, y, ink, scale) {
    const s = scale || 1;
    const p = `M ${x - 4.2 * s} ${y - 2.6 * s} L ${x + 4.2 * s} ${y} L ${x - 4.2 * s} ${y + 2.6 * s}`;
    el("path", {
      d: p,
      fill: "none",
      stroke: ink,
      "stroke-width": 1.45 * s,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }, parent);
  }

  // Stylized quarter rest (compact crisp SVG path)
  function drawQuarterRest(parent, x, midY, ink, scale) {
    const s = scale || 1;
    const d = `M ${x - 1.5 * s} ${midY - 8 * s} L ${x + 2.5 * s} ${midY - 3 * s} L ${x - 2 * s} ${midY + 1.5 * s} L ${x + 2.5 * s} ${midY + 6.5 * s} C ${x} ${midY + 5 * s}, ${x - 3 * s} ${midY + 6.8 * s}, ${x - 0.8 * s} ${midY + 9.5 * s}`;
    el("path", {
      d: d,
      fill: "none",
      stroke: ink,
      "stroke-width": 1.8 * s,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }, parent);
  }

  // Whole rest hanging from line 4
  function drawWholeRest(parent, x, staffTop, halfSpace, ink) {
    const line4Y = staffTop + 2 * halfSpace;
    el("rect", {
      x: x - 6.5,
      y: line4Y,
      width: 13,
      height: 4.5,
      fill: ink,
      rx: 0.5,
    }, parent);
  }

  // Neutral / percussion clef
  function drawPercussionClef(parent, x, staffTop, halfSpace, ink) {
    const yTop = staffTop + 2 * halfSpace; // line 4
    const yBot = staffTop + 6 * halfSpace; // line 2
    el("rect", {
      x: x,
      y: yTop,
      width: 4.2,
      height: yBot - yTop,
      fill: ink,
      rx: 0.6,
    }, parent);
    el("rect", {
      x: x + 8,
      y: yTop,
      width: 4.2,
      height: yBot - yTop,
      fill: ink,
      rx: 0.6,
    }, parent);
  }

  // Time signature stacked numerals
  function drawTimeSig(parent, x, staffTop, halfSpace, timeSig, ink) {
    const { num, den } = window.CatatDrum.parseTimeSig(timeSig);
    const fontSize = Math.round(halfSpace * 4.4);
    el("text", {
      x: x,
      y: staffTop + 3.7 * halfSpace,
      "font-size": fontSize,
      "font-weight": "800",
      "font-family": "Georgia, 'Times New Roman', serif",
      "text-anchor": "middle",
      fill: ink,
    }, parent).textContent = String(num);
    el("text", {
      x: x,
      y: staffTop + 7.7 * halfSpace,
      "font-size": fontSize,
      "font-weight": "800",
      "font-family": "Georgia, 'Times New Roman', serif",
      "text-anchor": "middle",
      fill: ink,
    }, parent).textContent = String(den);
  }

  // Simile (%) repeat-previous-bar symbol
  function drawSimileSymbol(parent, cx, staffTop, halfSpace, ink) {
    const midY = staffTop + 4 * halfSpace;
    el("line", {
      x1: cx - 10,
      y1: midY + 9,
      x2: cx + 10,
      y2: midY - 9,
      stroke: ink,
      "stroke-width": 4.2,
      "stroke-linecap": "round",
    }, parent);
    el("circle", { cx: cx - 7, cy: midY - 5, r: 3.1, fill: ink }, parent);
    el("circle", { cx: cx + 7, cy: midY + 5, r: 3.1, fill: ink }, parent);
  }

  // Repeat barlines |: or :|
  function drawBarline(parent, x, staffTop, staffHeight, opts, ink) {
    const y1 = staffTop;
    const y2 = staffTop + staffHeight;
    const dotY1 = staffTop + staffHeight * 0.375;
    const dotY2 = staffTop + staffHeight * 0.625;

    if (opts.type === "repeatStart") {
      el("rect", { x: x, y: y1, width: 3.8, height: staffHeight, fill: ink }, parent);
      el("line", { x1: x + 7, y1: y1, x2: x + 7, y2: y2, stroke: ink, "stroke-width": 1.3 }, parent);
      el("circle", { cx: x + 12.5, cy: dotY1, r: 2.2, fill: ink }, parent);
      el("circle", { cx: x + 12.5, cy: dotY2, r: 2.2, fill: ink }, parent);
    } else if (opts.type === "repeatEnd") {
      el("circle", { cx: x - 12.5, cy: dotY1, r: 2.2, fill: ink }, parent);
      el("circle", { cx: x - 12.5, cy: dotY2, r: 2.2, fill: ink }, parent);
      el("line", { x1: x - 7, y1: y1, x2: x - 7, y2: y2, stroke: ink, "stroke-width": 1.3 }, parent);
      el("rect", { x: x - 3.8, y: y1, width: 3.8, height: staffHeight, fill: ink }, parent);
    } else if (opts.type === "final") {
      el("line", { x1: x - 6.5, y1: y1, x2: x - 6.5, y2: y2, stroke: ink, "stroke-width": 1.3 }, parent);
      el("rect", { x: x - 3.5, y: y1, width: 3.5, height: staffHeight, fill: ink }, parent);
    } else {
      el("line", { x1: x, y1: y1, x2: x, y2: y2, stroke: ink, "stroke-width": 1.35 }, parent);
    }
  }

  // Flag path for single unbeamed note
  function drawFlag(parent, x, tipY, isUp, levels, ink, scale) {
    const s = scale || 1;
    const dir = isUp ? 1 : -1;
    for (let lv = 0; lv < levels; lv++) {
      const fy = tipY + dir * lv * 5.2 * s;
      const d = isUp
        ? `M ${x} ${fy} C ${x + 5 * s} ${fy + 2 * s}, ${x + 7.5 * s} ${fy + 7.5 * s}, ${x + 4.2 * s} ${fy + 12 * s}`
        : `M ${x} ${fy} C ${x + 5 * s} ${fy - 2 * s}, ${x + 7.5 * s} ${fy - 7.5 * s}, ${x + 4.2 * s} ${fy - 12 * s}`;
      el("path", {
        d: d,
        fill: "none",
        stroke: ink,
        "stroke-width": 1.75 * s,
        "stroke-linecap": "round",
      }, parent);
    }
  }

  // Smartly determine the visual rhythmic level (0=quarter, 1=8th, 2=16th, 3=triplet)
  // for a single beat slice of events
  function getBeatBeamLevel(events, stepsPerBeat) {
    if (stepsPerBeat === 3) return 3; // triplet
    if (stepsPerBeat === 1) return 0;
    if (events.length === 0) return 0;
    if (events.length === 1 && events[0].sub === 0) {
      // Single hit right on the downbeat looks cleanest as a quarter note
      return 0;
    }
    if (stepsPerBeat === 2) return 1;
    // stepsPerBeat === 4
    const hasOdd = events.some((ev) => ev.sub % 2 === 1);
    return hasOdd ? 2 : 1;
  }

  // Render one voice (up or down) inside a beat with clean beaming
  function drawVoiceBeat(parent, events, voice, beatX, beatW, stepsPerBeat, staffTop, halfSpace, ink, scale, noteStyle, isDarkBg) {
    if (!events.length) return;
    const s = scale || 1;
    const isIcon = noteStyle === "icon";
    const isUp = voice === "up";
    const level = getBeatBeamLevel(events, stepsPerBeat);
    const stemOffsetX = (isUp ? (isIcon ? 6.2 : 4.2) : (isIcon ? -6.2 : -4.2)) * s;
    const beamThickness = 3.2 * s;
    const beamGap = 4.9 * s;
    const staffHeight = 8 * halfSpace;

    // Position notehead centers evenly inside the beat
    const positioned = events.map((ev) => {
      const ratio = (ev.sub + 0.5) / stepsPerBeat;
      const x = beatX + ratio * beatW;
      const ys = ev.notes.map((n) => slotToY(n.inst.slot, staffTop, halfSpace));
      return {
        sub: ev.sub,
        x: x,
        stemX: x + stemOffsetX,
        notes: ev.notes,
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
        hasAccent: ev.notes.some((n) => n.val === 2),
      };
    });

    // Draw noteheads & accents first
    positioned.forEach((p) => {
      p.notes.forEach((n) => {
        const y = slotToY(n.inst.slot, staffTop, halfSpace);
        drawNoteHead(parent, p.x, y, n.inst, n.val, ink, isIcon ? s * 0.94 : s, noteStyle, isDarkBg);
      });
      if (p.hasAccent) {
        const ay = isUp
          ? Math.min(staffTop - 16 * s, p.minY - 12 * s)
          : Math.max(staffTop + staffHeight + 17 * s, p.maxY + 12 * s);
        drawAccent(parent, p.x, ay, ink, s * 0.9);
      }
    });

    // Compute common beam Y (flat horizontal beam for clean readable drum charts!)
    let beamY;
    if (isUp) {
      const highest = Math.min(...positioned.map((p) => p.minY));
      beamY = Math.min(staffTop - 14 * s, highest - 20 * s);
    } else {
      const lowest = Math.max(...positioned.map((p) => p.maxY));
      beamY = Math.max(staffTop + staffHeight + 14 * s, lowest + 19 * s);
    }

    // Draw stems
    positioned.forEach((p) => {
      const yFrom = isUp ? p.maxY : p.minY;
      el("line", {
        x1: p.stemX,
        y1: yFrom,
        x2: p.stemX,
        y2: beamY,
        stroke: ink,
        "stroke-width": 1.3 * s,
        "stroke-linecap": "round",
      }, parent);
    });

    // Single event: flag or quarter stem
    if (positioned.length === 1) {
      if (level === 1 || level === 3) drawFlag(parent, positioned[0].stemX, beamY, isUp, 1, ink, s);
      else if (level === 2) drawFlag(parent, positioned[0].stemX, beamY, isUp, 2, ink, s);
      return;
    }

    // Multiple events: draw primary beam
    const firstX = positioned[0].stemX;
    const lastX = positioned[positioned.length - 1].stemX;
    const beamDir = isUp ? 1 : -1;

    el("rect", {
      x: firstX,
      y: isUp ? beamY : beamY - beamThickness,
      width: Math.max(1, lastX - firstX),
      height: beamThickness,
      fill: ink,
    }, parent);

    // Secondary 16th beams (smartly connect consecutive 16th gaps, else draw short stub)
    if (level === 2) {
      const y2 = beamY + beamDir * beamGap;
      const stubW = Math.min(8.5 * s, (beatW / stepsPerBeat) * 0.55);

      for (let i = 0; i < positioned.length; i++) {
        const cur = positioned[i];
        const prev = positioned[i - 1];
        const next = positioned[i + 1];

        // Group secondary 16th beams within each half-beat pair (0-1 and 2-3)
        const sameHalfNext = next && next.sub - cur.sub === 1 && Math.floor(cur.sub / 2) === Math.floor(next.sub / 2);
        const sameHalfPrev = prev && cur.sub - prev.sub === 1 && Math.floor(cur.sub / 2) === Math.floor(prev.sub / 2);

        if (sameHalfNext) {
          el("rect", {
            x: cur.stemX,
            y: isUp ? y2 : y2 - beamThickness,
            width: Math.max(1, next.stemX - cur.stemX),
            height: beamThickness,
            fill: ink,
          }, parent);
        } else if (!sameHalfPrev && cur.sub % 2 === 1) {
          // Lonely odd 16th (e.g. 'e' or 'a') gets a left-pointing stub
          el("rect", {
            x: cur.stemX - stubW,
            y: isUp ? y2 : y2 - beamThickness,
            width: stubW,
            height: beamThickness,
            fill: ink,
          }, parent);
        } else if (!sameHalfPrev && cur.sub % 2 === 0 && next && Math.floor(cur.sub / 2) === Math.floor(next.sub / 2)) {
          el("rect", {
            x: cur.stemX,
            y: isUp ? y2 : y2 - beamThickness,
            width: stubW,
            height: beamThickness,
            fill: ink,
          }, parent);
        }
      }
    }

    // Triplet marker "3"
    if (level === 3) {
      const midX = (firstX + lastX) / 2;
      el("text", {
        x: midX,
        y: isUp ? beamY - 5 * s : beamY + 12 * s,
        "font-size": 10.5 * s,
        "font-weight": "800",
        "font-style": "italic",
        "text-anchor": "middle",
        fill: ink,
      }, parent).textContent = "3";
    }
  }

  // Draw contents of a single bar (used by both full sheet and mini template previews)
  function drawBarContent(parent, bar, opts) {
    const {
      x,
      width,
      staffTop,
      halfSpace,
      timeSig,
      ink,
      showRests,
      scale,
      barIndex,
      playheadTarget,
    } = opts;

    const s = scale || 1;
    const staffHeight = 8 * halfSpace;
    const { num, den } = window.CatatDrum.parseTimeSig(timeSig);
    const beatCount = den === 8 ? num : num;
    const padL = opts.padLeft !== undefined ? opts.padLeft : 12 * s;
    const padR = opts.padRight !== undefined ? opts.padRight : 12 * s;
    const innerX = x + padL;
    const innerW = Math.max(20, width - padL - padR);

    // Simile (%) bar
    if (bar.mode === "simile") {
      drawSimileSymbol(parent, x + width / 2, staffTop, halfSpace, ink);
      return { innerX, innerW };
    }

    // Slash / groove bar
    if (bar.mode === "slash") {
      const beatW = innerW / beatCount;
      const midY = staffTop + 4 * halfSpace;
      for (let b = 0; b < beatCount; b++) {
        const cx = innerX + (b + 0.5) * beatW;
        el("line", {
          x1: cx - 5.5 * s,
          y1: midY + 7.5 * s,
          x2: cx + 5.5 * s,
          y2: midY - 7.5 * s,
          stroke: ink,
          "stroke-width": 3.4 * s,
          "stroke-linecap": "round",
        }, parent);
      }
      return { innerX, innerW };
    }

    // Notes bar
    const totalSteps = window.CatatDrum.getTotalSteps(timeSig, bar.subdiv || 2);
    const stepsPerBeat = totalSteps / beatCount;
    const beatW = innerW / beatCount;

    // Check if bar is completely empty
    let hasAnyNote = false;
    const stepsObj = bar.steps || {};
    for (let i = 0; i < totalSteps; i++) {
      if (stepsObj[i] && Object.keys(stepsObj[i]).some((k) => stepsObj[i][k])) {
        hasAnyNote = true;
        break;
      }
    }

    if (!hasAnyNote) {
      const isDiam = /diam|tacet|stop/i.test(String(bar.section || "") + " " + String(bar.cue || ""));
      if (isDiam) {
        drawWholeRest(parent, x + width / 2, staffTop - 2, halfSpace, ink);
        el("text", {
          x: x + width / 2,
          y: staffTop + 7.2 * halfSpace,
          "font-size": 10 * s,
          "font-weight": "800",
          "text-anchor": "middle",
          fill: opts.diamColor || "#dc2626",
          "letter-spacing": "0.06em",
        }, parent).textContent = "DIAM";
      } else if (showRests) {
        drawWholeRest(parent, x + width / 2, staffTop, halfSpace, ink);
      }
      return { innerX, innerW };
    }

    const INST_MAP = window.CatatDrum.INST_MAP;

    for (let b = 0; b < beatCount; b++) {
      const bx = innerX + b * beatW;
      const upEvents = [];
      const downEvents = [];

      for (let sub = 0; sub < stepsPerBeat; sub++) {
        const stepIdx = b * stepsPerBeat + sub;
        const cell = stepsObj[stepIdx];
        if (!cell) continue;

        const upNotes = [];
        const downNotes = [];
        Object.keys(cell).forEach((instId) => {
          const val = cell[instId];
          const inst = INST_MAP[instId];
          if (!val || !inst) return;
          if (inst.voice === "down") downNotes.push({ inst, val });
          else upNotes.push({ inst, val });
        });

        if (upNotes.length) upEvents.push({ sub, notes: upNotes });
        if (downNotes.length) downEvents.push({ sub, notes: downNotes });
      }

      if (upEvents.length) {
        drawVoiceBeat(parent, upEvents, "up", bx, beatW, stepsPerBeat, staffTop, halfSpace, ink, s, opts.noteStyle, opts.isDarkBg);
      } else if (showRests && downEvents.length === 0) {
        drawQuarterRest(parent, bx + beatW * 0.5, staffTop + 4 * halfSpace, ink, s * 0.85);
      }

      if (downEvents.length) {
        drawVoiceBeat(parent, downEvents, "down", bx, beatW, stepsPerBeat, staffTop, halfSpace, ink, s, opts.noteStyle, opts.isDarkBg);
      }
    }

    // Optional store geometry for live playhead tracking
    if (playheadTarget && barIndex !== undefined) {
      playheadTarget[barIndex] = {
        x: x,
        width: width,
        innerX: innerX,
        innerW: innerW,
        staffTop: staffTop,
        staffHeight: staffHeight,
      };
    }

    return { innerX, innerW };
  }

  // Render full multi-line sheet music SVG
  function renderSheetSVG(container, song, options) {
    const opts = Object.assign(
      {
        barsPerLine: 4,
        activeBarIndex: 0,
        showRests: true,
        theme: "paper",
        noteStyle: "icon",
        forExport: false,
      },
      options || {}
    );

    const isStage = opts.theme === "stage" && !opts.forExport;
    const ink = opts.forExport ? "#000000" : isStage ? "#f3f4f6" : "#1a1714";
    const staffLineColor = opts.forExport ? "#333333" : isStage ? "#6b7689" : "#5a5247";
    const mutedColor = opts.forExport ? "#555555" : isStage ? "#9ca3af" : "#786f63";
    const sectionBg = opts.forExport ? "#111111" : isStage ? "#f59e0b" : "#1f1b16";
    const sectionFg = opts.forExport ? "#ffffff" : isStage ? "#141414" : "#fffdf8";
    const cueBg = opts.forExport ? "#f3f3f3" : isStage ? "rgba(245,158,11,0.22)" : "#fef3c7";
    const cueFg = opts.forExport ? "#111111" : isStage ? "#fcd34d" : "#92400e";
    const cueStroke = opts.forExport ? "#111111" : "#f59e0b";
    const activeBg = opts.forExport ? "transparent" : isStage ? "rgba(245,158,11,0.10)" : "rgba(217,119,6,0.08)";
    const activeStroke = opts.forExport ? "transparent" : "#d97706";

    const bars = song.bars || [];
    const barsPerLine = Math.max(1, Math.min(8, Number(opts.barsPerLine) || 4));
    const lines = Math.max(1, Math.ceil(bars.length / barsPerLine));

    const viewWidth = 1040;
    const marginX = 12;
    const usableW = viewWidth - marginX * 2;
    const halfSpace = 4.6; // 9.2px per staff space -> crisp standard proportions
    const staffHeight = 8 * halfSpace; // 36.8px
    const isIcon = opts.noteStyle === "icon";
    const topPad = opts.compact ? 42 : 48; // room for section badge + cue + crash/high stems
    const baseLineHeight = opts.compact ? (isIcon ? 112 : 104) : (isIcon ? 134 : 126); // extra breathing room for drum icons
    const bottomPad = opts.compact ? 14 : 24;

    // Dynamically add extra vertical space only for rows that contain a bar note
    const rowTops = [];
    const rowHeights = [];
    let cursorY = 0;
    for (let lineIdx = 0; lineIdx < lines; lineIdx++) {
      const startBar = lineIdx * barsPerLine;
      const endBar = Math.min(bars.length, startBar + barsPerLine);
      let rowHasNote = false;
      for (let bi = startBar; bi < endBar; bi++) {
        if (bars[bi] && (bars[bi].note || "").trim()) {
          rowHasNote = true;
          break;
        }
      }
      const rh = baseLineHeight + (rowHasNote ? 20 : 0);
      rowTops.push(cursorY);
      rowHeights.push(rh);
      cursorY += rh;
    }
    const viewHeight = cursorY + bottomPad;

    const svg = el("svg", {
      xmlns: SVG_NS,
      viewBox: `0 0 ${viewWidth} ${viewHeight}`,
      width: viewWidth,
      height: viewHeight,
      role: "img",
      "aria-label": `Not balok drum: ${song.title || "Tanpa Judul"}`,
    });

    if (opts.forExport) {
      el("rect", { x: 0, y: 0, width: viewWidth, height: viewHeight, fill: "#ffffff" }, svg);
    }

    const barGeomMap = {};
    const barElements = {};

    for (let lineIdx = 0; lineIdx < lines; lineIdx++) {
      const startBar = lineIdx * barsPerLine;
      const endBar = Math.min(bars.length, startBar + barsPerLine);
      const countInLine = endBar - startBar;
      const staffTop = rowTops[lineIdx] + topPad;

      const clefAreaW = lineIdx === 0 ? 52 : 28;
      const barAvailW = usableW - clefAreaW;
      const slotW = barAvailW / barsPerLine;

      // Full-row staff lines spanning actual bars in this row
      const rowEndX = marginX + clefAreaW + countInLine * slotW;
      for (let ln = 0; ln < 5; ln++) {
        const ly = staffTop + ln * 2 * halfSpace;
        el("line", {
          x1: marginX,
          y1: ly,
          x2: rowEndX,
          y2: ly,
          stroke: staffLineColor,
          "stroke-width": 1.05,
        }, svg);
      }

      // Opening vertical line
      el("line", {
        x1: marginX,
        y1: staffTop,
        x2: marginX,
        y2: staffTop + staffHeight,
        stroke: ink,
        "stroke-width": 1.5,
      }, svg);

      // Neutral clef
      drawPercussionClef(svg, marginX + 6, staffTop, halfSpace, ink);

      // Time signature on first line
      if (lineIdx === 0) {
        drawTimeSig(svg, marginX + 36, staffTop, halfSpace, song.timeSig || "4/4", ink);
      }

      // Draw each bar in this row
      for (let bOffset = 0; bOffset < countInLine; bOffset++) {
        const barIdx = startBar + bOffset;
        const bar = bars[barIdx];
        const bx = marginX + clefAreaW + bOffset * slotW;
        const isActive = !opts.forExport && barIdx === opts.activeBarIndex;

        // Interactive background highlight / hit target
        const hitRect = el("rect", {
          x: bx,
          y: staffTop - 22,
          width: slotW,
          height: staffHeight + 48,
          rx: 5,
          fill: isActive ? activeBg : "transparent",
          stroke: isActive ? activeStroke : "transparent",
          "stroke-width": isActive ? 1.5 : 0,
          "stroke-dasharray": isActive ? "4 3" : null,
          class: "notation-bar-hit",
          "data-bar-index": barIdx,
        }, svg);
        barElements[barIdx] = hitRect;

        // Bar number
        el("text", {
          x: bx + 4,
          y: staffTop - 9,
          "font-size": 10.5,
          "font-weight": "700",
          fill: mutedColor,
          "pointer-events": "none",
        }, svg).textContent = String(barIdx + 1);

        // Section Marker Badge (e.g. Intro, Verse 1, Reff, DIAM)
        let badgeX = bx + 20;
        if (bar.section && bar.section.trim()) {
          const text = bar.section.trim();
          const isDiamSec = /^diam$/i.test(text);
          const isReffSec = /^reff|^chorus/i.test(text);
          const bw = Math.max(36, text.length * 6.8 + 14);
          el("rect", {
            x: badgeX,
            y: staffTop - 42,
            width: bw,
            height: 17,
            rx: 4,
            fill: isDiamSec ? "#dc2626" : isReffSec ? "#d97706" : sectionBg,
            "pointer-events": "none",
          }, svg);
          el("text", {
            x: badgeX + bw / 2,
            y: staffTop - 30,
            "font-size": 10.5,
            "font-weight": "800",
            "text-anchor": "middle",
            fill: isDiamSec ? "#ffffff" : isReffSec ? "#15120d" : sectionFg,
            "pointer-events": "none",
          }, svg).textContent = text;
          badgeX += bw + 6;
        }

        // Cue Tag (e.g. Stop!, Build up, Fill tom, DIAM)
        if (bar.cue && bar.cue.trim()) {
          const cueText = bar.cue.trim();
          const isDiamCue = /^diam!?$/i.test(cueText);
          const cw = Math.max(30, cueText.length * 6.2 + 12);
          el("rect", {
            x: badgeX,
            y: staffTop - 41,
            width: cw,
            height: 16,
            rx: 4,
            fill: isDiamCue ? "#dc2626" : cueBg,
            stroke: isDiamCue ? "#991b1b" : cueStroke,
            "stroke-width": 1,
            "pointer-events": "none",
          }, svg);
          el("text", {
            x: badgeX + cw / 2,
            y: staffTop - 29.5,
            "font-size": 10,
            "font-weight": "700",
            "text-anchor": "middle",
            fill: isDiamCue ? "#ffffff" : cueFg,
            "pointer-events": "none",
          }, svg).textContent = cueText;
        }

        // Repeat count above closing barline (e.g., 2x, 4x)
        if (bar.repeatEnd && bar.repeatCount) {
          el("text", {
            x: bx + slotW - 4,
            y: staffTop - 10,
            "font-size": 11.5,
            "font-weight": "800",
            "text-anchor": "end",
            fill: ink,
            "pointer-events": "none",
          }, svg).textContent = String(bar.repeatCount);
        }

        // Start repeat barline
        const padLeft = bar.repeatStart ? 20 : 12;
        const padRight = bar.repeatEnd ? 20 : barIdx === bars.length - 1 ? 16 : 10;

        if (bar.repeatStart) {
          drawBarline(svg, bx, staffTop, staffHeight, { type: "repeatStart" }, ink);
        }

        // Draw notes / simile / slash inside bar
        const g = el("g", { "pointer-events": "none" }, svg);
        drawBarContent(g, bar, {
          x: bx,
          width: slotW,
          staffTop,
          halfSpace,
          timeSig: song.timeSig || "4/4",
          ink,
          showRests: opts.showRests,
          noteStyle: opts.noteStyle || "icon",
          isDarkBg: isStage,
          scale: 1,
          padLeft,
          padRight,
          barIndex: barIdx,
          playheadTarget: barGeomMap,
        });

        // Also store geometry for simile/slash bars so playhead moves cleanly
        if (!barGeomMap[barIdx]) {
          barGeomMap[barIdx] = {
            x: bx,
            width: slotW,
            innerX: bx + padLeft,
            innerW: Math.max(20, slotW - padLeft - padRight),
            staffTop,
            staffHeight,
          };
        }

        // Closing barline
        const isLast = barIdx === bars.length - 1;
        if (bar.repeatEnd) {
          drawBarline(svg, bx + slotW, staffTop, staffHeight, { type: "repeatEnd" }, ink);
        } else if (isLast) {
          drawBarline(svg, bx + slotW, staffTop, staffHeight, { type: "final" }, ink);
        } else {
          drawBarline(svg, bx + slotW, staffTop, staffHeight, { type: "single" }, ink);
        }

        // Freeform note underneath this bar (if any)
        const barNoteText = (bar.note || "").trim();
        if (barNoteText) {
          const maxChars = Math.max(16, Math.floor((slotW - 10) / 5.4));
          const displayNote = barNoteText.length > maxChars
            ? barNoteText.slice(0, maxChars - 1) + "…"
            : barNoteText;
          el("rect", {
            x: bx + 3,
            y: staffTop + staffHeight + 25,
            width: Math.max(24, slotW - 6),
            height: 16,
            rx: 3,
            fill: isStage ? "rgba(245,158,11,0.14)" : "#fef9e7",
            stroke: isStage ? "rgba(245,158,11,0.45)" : "#e5d5a8",
            "stroke-width": 0.9,
            "pointer-events": "none",
          }, svg);
          el("text", {
            x: bx + 8,
            y: staffTop + staffHeight + 36.5,
            "font-size": 9.8,
            "font-style": "italic",
            "font-weight": "600",
            fill: isStage ? "#fde68a" : "#5c4a1e",
            "pointer-events": "none",
          }, svg).textContent = displayNote;
        }
      }
    }

    // Playhead indicator rect + line (hidden initially, moved cleanly at playback)
    const playheadBand = el("rect", {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      rx: 3,
      fill: isStage ? "rgba(245, 158, 11, 0.25)" : "rgba(217, 119, 6, 0.20)",
      "pointer-events": "none",
      visibility: "hidden",
    }, svg);

    const playheadLine = el("line", {
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 0,
      stroke: "#d97706",
      "stroke-width": 2.4,
      "stroke-linecap": "round",
      "pointer-events": "none",
      visibility: "hidden",
    }, svg);

    container.innerHTML = "";
    container.appendChild(svg);

    return {
      svg,
      barGeomMap,
      barElements,
      updatePlayhead(barIdx, stepIdx, totalSteps) {
        const g = barGeomMap[barIdx];
        if (!g) {
          playheadBand.setAttribute("visibility", "hidden");
          playheadLine.setAttribute("visibility", "hidden");
          return null;
        }
        const stepW = g.innerW / Math.max(1, totalSteps);
        const px = g.innerX + stepIdx * stepW;
        playheadBand.setAttribute("x", String(px));
        playheadBand.setAttribute("y", String(g.staffTop - 16));
        playheadBand.setAttribute("width", String(Math.max(8, stepW)));
        playheadBand.setAttribute("height", String(g.staffHeight + 34));
        playheadBand.setAttribute("visibility", "visible");

        playheadLine.setAttribute("x1", String(px + 1));
        playheadLine.setAttribute("y1", String(g.staffTop - 18));
        playheadLine.setAttribute("x2", String(px + 1));
        playheadLine.setAttribute("y2", String(g.staffTop + g.staffHeight + 18));
        playheadLine.setAttribute("visibility", "visible");
        return g;
      },
      clearPlayhead() {
        playheadBand.setAttribute("visibility", "hidden");
        playheadLine.setAttribute("visibility", "hidden");
      },
      setActiveBar(nextIdx, prevIdx) {
        const prevRect = barElements[prevIdx];
        if (prevRect) {
          prevRect.setAttribute("fill", "transparent");
          prevRect.setAttribute("stroke", "transparent");
          prevRect.setAttribute("stroke-width", "0");
          prevRect.removeAttribute("stroke-dasharray");
        }
        const nextRect = barElements[nextIdx];
        if (nextRect) {
          nextRect.setAttribute("fill", activeBg);
          nextRect.setAttribute("stroke", activeStroke);
          nextRect.setAttribute("stroke-width", "1.5");
          nextRect.setAttribute("stroke-dasharray", "4 3");
        }
      },
    };
  }

  // Mini 1-bar preview SVG for Groove Template cards
  function renderMiniBarSVG(template, theme, noteStyle) {
    const isDark = theme === "stage";
    const ink = isDark ? "#f3f4f6" : "#1a1714";
    const lineColor = isDark ? "#6b7689" : "#78716c";
    const w = 220;
    const h = 66;
    const halfSpace = 3.5;
    const staffTop = 20;
    const staffHeight = 8 * halfSpace;

    const svg = el("svg", {
      xmlns: SVG_NS,
      viewBox: `0 0 ${w} ${h}`,
      width: w,
      height: h,
    });

    for (let ln = 0; ln < 5; ln++) {
      const ly = staffTop + ln * 2 * halfSpace;
      el("line", { x1: 4, y1: ly, x2: w - 4, y2: ly, stroke: lineColor, "stroke-width": 0.9 }, svg);
    }
    el("line", { x1: 4, y1: staffTop, x2: 4, y2: staffTop + staffHeight, stroke: ink, "stroke-width": 1.2 }, svg);
    el("line", { x1: w - 4, y1: staffTop, x2: w - 4, y2: staffTop + staffHeight, stroke: ink, "stroke-width": 1.2 }, svg);

    const mockBar = {
      mode: "notes",
      subdiv: template.subdiv,
      steps: window.CatatDrum.stepsFromPatterns(template.patterns),
    };

    drawBarContent(svg, mockBar, {
      x: 4,
      width: w - 8,
      staffTop,
      halfSpace,
      timeSig: "4/4",
      ink,
      showRests: false,
      noteStyle: noteStyle || "icon",
      isDarkBg: isDark,
      scale: 0.72,
      padLeft: 8,
      padRight: 8,
    });

    return svg;
  }

  // Mini single-instrument SVG for the Legend modal
  function renderLegendItemSVG(inst, theme, noteStyle) {
    const isDark = theme === "stage";
    const ink = isDark ? "#f3f4f6" : "#1a1714";
    const lineColor = isDark ? "#6b7689" : "#78716c";
    const style = noteStyle || "icon";
    const w = 78;
    const h = 58;
    const halfSpace = 4;
    const staffTop = 16;

    const svg = el("svg", {
      xmlns: SVG_NS,
      viewBox: `0 0 ${w} ${h}`,
      width: w,
      height: h,
    });

    for (let ln = 0; ln < 5; ln++) {
      const ly = staffTop + ln * 2 * halfSpace;
      el("line", { x1: 8, y1: ly, x2: w - 8, y2: ly, stroke: lineColor, "stroke-width": 0.9 }, svg);
    }

    const cx = w / 2;
    const cy = slotToY(inst.slot, staffTop, halfSpace);
    drawNoteHead(svg, cx, cy, inst, 1, ink, style === "icon" ? 1.0 : 0.95, style, isDark);
    const stemX = cx + (inst.voice === "up" ? (style === "icon" ? 6.2 : 4) : (style === "icon" ? -6.2 : -4));
    const stemEnd = inst.voice === "up" ? cy - 16 : cy + 16;
    el("line", {
      x1: stemX, y1: cy, x2: stemX, y2: stemEnd,
      stroke: ink, "stroke-width": 1.3,
    }, svg);

    return svg;
  }

  // Mini 1-bar preview SVG from an actual bar object (for Peta HP / Compact Gig Map)
  function renderMiniBarFromBar(bar, timeSig, theme, noteStyle) {
    const isDark = theme === "stage";
    const ink = isDark ? "#f3f4f6" : "#1a1714";
    const lineColor = isDark ? "#6b7689" : "#78716c";
    const w = 220;
    const h = 64;
    const halfSpace = 3.5;
    const staffTop = 20;
    const staffHeight = 8 * halfSpace;

    const svg = el("svg", {
      xmlns: SVG_NS,
      viewBox: `0 0 ${w} ${h}`,
      width: w,
      height: h,
    });

    for (let ln = 0; ln < 5; ln++) {
      const ly = staffTop + ln * 2 * halfSpace;
      el("line", { x1: 4, y1: ly, x2: w - 4, y2: ly, stroke: lineColor, "stroke-width": 0.9 }, svg);
    }
    el("line", { x1: 4, y1: staffTop, x2: 4, y2: staffTop + staffHeight, stroke: ink, "stroke-width": 1.2 }, svg);
    el("line", { x1: w - 4, y1: staffTop, x2: w - 4, y2: staffTop + staffHeight, stroke: ink, "stroke-width": 1.2 }, svg);

    drawBarContent(svg, bar, {
      x: 4,
      width: w - 8,
      staffTop,
      halfSpace,
      timeSig: timeSig || "4/4",
      ink,
      showRests: false,
      noteStyle: noteStyle || "icon",
      isDarkBg: isDark,
      scale: 0.72,
      padLeft: 8,
      padRight: 8,
    });

    return svg;
  }

  window.CatatDrum.renderSheetSVG = renderSheetSVG;
  window.CatatDrum.renderMiniBarSVG = renderMiniBarSVG;
  window.CatatDrum.renderMiniBarFromBar = renderMiniBarFromBar;
  window.CatatDrum.renderLegendItemSVG = renderLegendItemSVG;
  window.CatatDrum.createInstIconSVG = createInstIconSVG;
})();
