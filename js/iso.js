// Live ISO 1219-1 pneumatic circuit diagram + ISA 5.1 / S7-300 P&ID overview.
import { VALVES, ACTUATORS, PLC_IO } from "./data.js";

const NS = "http://www.w3.org/2000/svg";
const C = {
  air: "#22d3ee", exh: "#c084fc", vent: "#5c5048", blow: "#fb923c",
  coil: "#facc15", on: "#4ade80", off: "#2e2824", sym: "#a39a92",
  txt: "#ddd4cc", dim: "#b3a89f", hi: "#facc15",
};

const X0 = 320, PITCH = 210, VY = 275, AY = 95;
const W = X0 + VALVES.length * PITCH + 80, H = 400;
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
const T = (x, y, s, c = "t", a = "middle") => `<text x="${x}" y="${y}" class="${c}" text-anchor="${a}">${esc(s)}</text>`;

function valveSym(v, x) {
  const w = 32, h = 26;
  const sq = (i) => {
    const sx = i * w, kind = i === 0 ? "a" : "b";
    const inner = kind === "b"
      ? `<path d="M${sx + 16},${h}L${sx + 6},2M${sx + 26},2L${sx + 26},${h}" class="sym" marker-end="url(#ah)"/>`
      : `<path d="M${sx + 16},${h}L${sx + 26},2M${sx + 6},2L${sx + 6},${h}" class="sym" marker-end="url(#ah)"/>`;
    return `<g><rect x="${sx}" width="${w}" height="${h}" class="sq" data-sq="${kind}"/>${inner}</g>`;
  };
  const wtot = 2 * w;
  const coilL = `<g data-coil="${v.coils.c14 || ""}"><rect x="-15" y="6" width="13" height="14" class="coil"/><path d="M-15,20L-2,6" class="sym"/></g>`;
  const right = v.coils.c12
    ? `<g data-coil="${v.coils.c12}"><rect x="${wtot + 2}" y="6" width="13" height="14" class="coil"/><path d="M${wtot + 2},20L${wtot + 15},6" class="sym"/></g>`
    : `<path d="M${wtot},13h4l2,-5 3,10 3,-10 3,10 2,-5h4" class="sym"/>`;
  return `<g transform="translate(${x - 16},${VY})"><g class="spool" data-v="${v.id}">${sq(0)}${sq(1)}${coilL}${right}</g></g>`;
}

function actSym(k, a, x) {
  let body = "";
  if (k === "cyl1a") {
    body = `<rect x="-40" y="-13" width="80" height="26" class="act"/><g data-rod="cyl1a"><rect x="-34" y="-13" width="5" height="26" class="piston"/><path d="M-29,0H52" class="rod"/></g>`;
  } else if (k === "rot2a") {
    body = `<circle cx="0" cy="0" r="22" class="act"/><path d="M-18,0A18,18 0 0,1 18,0" class="sym" stroke-dasharray="3 2"/><g data-vane="rot2a"><line x1="0" y1="0" x2="-17" y2="0" class="rod"/><circle cx="0" cy="0" r="4" class="piston"/></g>${T(-26, 4, "0°", "p", "end")}${T(26, 4, "180°", "p", "start")}`;
  } else {
    // Venturi ejector 3V2 + pressure switch 3A + suction cup 3V4
    body = `<rect x="-36" y="-14" width="72" height="24" rx="3" class="act"/><path d="M-28,-2h18l8,4 8,-4h18" class="sym"/>`
      + `<path d="M0,10v16l-10,10h20l-10,-10" class="act"/>`
      + `<g data-vac="1"><circle cx="44" cy="-4" r="10" class="act"/><text x="44" y="-1" class="p" text-anchor="middle" data-vactxt="1">0</text></g>`;
  }
  const lab = a.title.split(":")[0];
  return `<g transform="translate(${x},${AY})" data-inst="${k === "cyl1a" ? "cyl_1a" : k === "rot2a" ? "rot_2a" : "vac_cup_3v4"}" class="pick">${body}${T(0, -34, a.tag, "g")}${T(0, 48, lab, "d")}</g>`;
}

export function createIso(container, { onPick } = {}) {
  const parts = [];
  // Supply: compressor, FRL 0Z1, manifold bus
  parts.push(`<g data-inst="frl_0z1" class="pick"><circle cx="42" cy="${VY + 64}" r="10" class="sym"/><path d="M38,${VY + 60}l8,4 -8,4z" fill="${C.sym}"/>`
    + `<rect x="78" y="${VY + 46}" width="84" height="36" rx="3" class="box"/>${T(120, VY + 62, "0Z1 FRL", "g")}${T(120, VY + 75, "6.0 bar", "d")}</g>`);
  parts.push(`<path data-line="T00" d="M52,${VY + 64}H78M162,${VY + 64}H${X0 + (VALVES.length - 1) * PITCH}" class="ln"/>`);
  parts.push(`<g data-inst="manifold_qm0" class="pick"><rect x="${X0 - 65}" y="${VY - 22}" width="${VALVES.length * PITCH + 10}" height="106" rx="4" class="mf"/>`
    + `${T(X0 - 56, VY + 98, "-QM0 ISO 15407-1 manifold (4 stations: 1V1, 2V1, 3V1 + blank)", "d", "start")}</g>`);

  VALVES.forEach((v, i) => {
    const x = X0 + i * PITCH;
    parts.push(`<g data-inst="${v.id}" class="pick">${valveSym(v, x)}${T(x, VY + 42, v.tag, "g")}${T(x, VY - 28, v.type === "D" ? "5/2 bistable" : "5/2-as-3/2", "d")}</g>`);
    parts.push(`<path d="M${x},${VY + 26}V${VY + 64}" class="ln" data-line="T00"/>`);

    const a = ACTUATORS[v.act];
    parts.push(actSym(v.act, a, x));

    if (v.out2) {
      parts.push(`<path data-line="${v.out2}" d="M${x - 10},${VY}V${AY + 66}H${x - 24}V${AY + 14}" class="ln"/>${T(x - 14, VY - 6, v.out2, "p", "end")}`);
    }
    if (v.out4) {
      parts.push(`<path data-line="${v.out4}" d="M${x + 10},${VY}V${AY + 56}H${x + 24}V${AY + 14}" class="ln"/>${T(x + 14, VY - 6, v.out4, "p", "start")}`);
    }

    const sens = Object.values(a.sensors);
    parts.push(`<g>${sens.map((s, j) => {
      const sym = s.split(" ")[0];
      return `<g data-sens="${sym}"><rect x="${x + 42}" y="${AY + 58 + j * 14}" width="10" height="8" class="sens"/></g>${T(x + 56, AY + 65 + j * 14, s, "p", "start")}`;
    }).join("")}</g>`);
  });

  container.innerHTML = `<svg xmlns="${NS}" viewBox="0 0 ${W} ${H}" width="100%" height="100%" class="iso" preserveAspectRatio="xMidYMid meet">
  <style>
    .iso text{font-family:system-ui,sans-serif;pointer-events:none}
    .iso .t{fill:${C.txt};font-size:11px}.iso .d{fill:${C.dim};font-size:10px}.iso .p{fill:${C.dim};font-size:8.5px}
    .iso .g{fill:#f1ebe5;font-size:11.5px;font-weight:600}
    .iso .sym{fill:none;stroke:${C.sym};stroke-width:1.3}
    .iso .sq{fill:#151210;stroke:#6b5d52;stroke-width:1.3}.iso .sq.on{fill:#3a2a1a;stroke:#f1ebe5}
    .iso .coil{fill:${C.off};stroke:${C.sym}}.iso .coil.on{fill:${C.coil}}
    .iso .act{fill:#1d1916;stroke:${C.sym};stroke-width:1.4}.iso .piston{fill:${C.sym}}.iso .rod{stroke:${C.sym};stroke-width:3}
    .iso .sens{fill:${C.off};stroke:${C.dim}}.iso .sens.on{fill:${C.on}}
    .iso .ln{fill:none;stroke:${C.vent};stroke-width:2}.iso .box{fill:#1d1916;stroke:${C.sym}}
    .iso .mf{fill:none;stroke:#6b5d52;stroke-dasharray:5 4}.iso .pick{cursor:pointer}
    .iso .hl{filter:drop-shadow(0 0 4px ${C.hi})}
  </style>
  <defs><marker id="ah" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L6,3L0,6z" fill="${C.sym}"/></marker></defs>
  <rect width="${W}" height="${H}" fill="#151210"/><g id="vp">${parts.join("")}</g></svg>`;

  const svg = container.querySelector("svg");
  const lines = [...svg.querySelectorAll("[data-line]")];
  const spools = [...svg.querySelectorAll(".spool")];
  const coils = [...svg.querySelectorAll("[data-coil]")];
  const sens = [...svg.querySelectorAll("[data-sens]")];
  const rods = [...svg.querySelectorAll("[data-rod]")];
  const vanes = [...svg.querySelectorAll("[data-vane]")];
  const vacTxt = svg.querySelector("[data-vactxt]");

  let vb = [0, 0, W, H];
  const apply = () => svg.setAttribute("viewBox", vb.map((n) => n.toFixed(1)).join(" "));
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect(), k = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const mx = vb[0] + (e.clientX - r.left) / r.width * vb[2];
    const my = vb[1] + (e.clientY - r.top) / r.height * vb[3];
    vb = [mx - (mx - vb[0]) * k, my - (my - vb[1]) * k, vb[2] * k, vb[3] * k];
    apply();
  }, { passive: false });

  let drag = null;
  svg.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, vb: vb.slice(), moved: false }; });
  svg.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const r = svg.getBoundingClientRect();
    const dx = (e.clientX - drag.x) / r.width * vb[2], dy = (e.clientY - drag.y) / r.height * vb[3];
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) drag.moved = true;
    vb = [drag.vb[0] - dx, drag.vb[1] - dy, vb[2], vb[3]];
    apply();
  });
  svg.addEventListener("pointerup", (e) => {
    const d = drag; drag = null;
    if (d && !d.moved) {
      const g = e.target.closest("[data-inst],[data-line]");
      if (g && onPick) onPick(g.dataset.inst || "line:" + g.dataset.line);
    }
  });

  return {
    fit() { vb = [0, 0, W, H]; apply(); },
    highlight(inst) {
      svg.querySelectorAll(".hl").forEach((el) => el.classList.remove("hl"));
      if (!inst) return;
      svg.querySelectorAll(`[data-inst="${inst}"]`).forEach((el) => el.classList.add("hl"));
    },
    update(st) {
      for (const l of lines) {
        const s = st.lines[l.dataset.line] || "vent";
        l.style.stroke = C[s] || C.vent;
        l.style.strokeWidth = s === "vent" ? 1.6 : 2.5;
      }
      for (const sp of spools) {
        const pos = st.spool[sp.dataset.v];
        const shift = pos === "a" ? 16 : -16;
        sp.setAttribute("transform", `translate(${shift},0)`);
        sp.querySelectorAll(".sq").forEach((q) => q.classList.toggle("on", q.dataset.sq === pos));
      }
      for (const c of coils) {
        c.querySelector("rect").classList.toggle("on", !!st.io[c.dataset.coil]);
      }
      for (const s of sens) {
        const key = s.dataset.sens === "3A" ? "VAC_OK" : s.dataset.sens;
        s.querySelector("rect").classList.toggle("on", !!st.io[key]);
      }
      for (const r of rods) {
        r.setAttribute("transform", `translate(${(st.cyl1a * 42).toFixed(1)},0)`);
      }
      for (const v of vanes) {
        v.setAttribute("transform", `rotate(${(st.rot2a * 180).toFixed(1)})`);
      }
      if (vacTxt) vacTxt.textContent = `${Math.round(st.vacKpa)}`;
    },
  };
}

export function pidSvg() {
  const di = PLC_IO.filter((r) => r.dir === "DI");
  const douts = PLC_IO.filter((r) => r.dir === "DO");
  const diRows = di.map((r, i) => `<rect x="40" y="${40 + i * 38}" width="210" height="28" rx="4" fill="#1d1916" stroke="#3a322c"/>
    <text x="50" y="${58 + i * 38}" fill="#4ade80" font-size="11" font-family="monospace">${r.addr}</text>
    <text x="95" y="${58 + i * 38}" fill="#ece6e1" font-size="11">${r.sym} (${r.iec})</text>
    <line x1="250" y1="${54 + i * 38}" x2="380" y2="${140 + i * 24}" stroke="#4ade80" stroke-width="1.2"/>`).join("");
  const doRows = douts.map((r, i) => `<rect x="750" y="${50 + i * 42}" width="230" height="28" rx="4" fill="#1d1916" stroke="#3a322c"/>
    <text x="760" y="${68 + i * 42}" fill="#facc15" font-size="11" font-family="monospace">${r.addr}</text>
    <text x="808" y="${68 + i * 42}" fill="#ece6e1" font-size="11">${r.sym} (${r.iec})</text>
    <line x1="620" y1="${150 + i * 24}" x2="750" y2="${64 + i * 42}" stroke="#facc15" stroke-width="1.2"/>`).join("");

  return `<svg xmlns="${NS}" viewBox="0 0 1040 420" width="100%" height="420">
    <rect width="1040" height="420" fill="#151210"/>
    ${diRows}
    <rect x="380" y="90" width="240" height="250" rx="8" fill="#1d1916" stroke="#f0a050" stroke-width="2"/>
    <text x="500" y="122" fill="#f0a050" font-size="15" font-weight="700" text-anchor="middle">Siemens S7-300 (-KF1)</text>
    <text x="500" y="144" fill="#b3a89f" font-size="11.5" text-anchor="middle">9 DI (I0.0–I1.0) · 8 DO (Q0.0–Q0.7)</text>
    <text x="500" y="172" fill="#ece6e1" font-size="11.5" text-anchor="middle">10-Step Sequence (S0–S9)</text>
    <text x="500" y="196" fill="#22d3ee" font-size="11" text-anchor="middle">6.0 bar FRL 0Z1 -> Manifold -QM0</text>
    <text x="500" y="216" fill="#22d3ee" font-size="11" text-anchor="middle">1V1 -> 1A (32x50) | 2V1 -> 2A (180°)</text>
    <text x="500" y="236" fill="#fb923c" font-size="11" text-anchor="middle">3V1 -> 3V2 Venturi -> 3V4 Cup (-75 kPa)</text>
    <text x="500" y="264" fill="#b3a89f" font-size="10.5" text-anchor="middle">24 V DC PSU (-TB1): 0.706 A / 2.5 A (28.2%)</text>
    <text x="500" y="320" fill="#4ade80" font-size="11" text-anchor="middle">Cycle: 2.15 s steady · 8 parts/mag</text>
    ${doRows}
  </svg>`;
}
