// FESTO MPS Distributing Station (MSD Experiment 5) — Three.js 3D viewer + live ISO 1219 + S7-300 PLC simulator.
import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { GLTFLoader } from "three/addons/GLTFLoader.js";
import { PLC_IO, STEPS, PLC_PROGRAM, RUNS, PARTS, QUIZ } from "./data.js";
import { simulate, FRAME_DT } from "./sim.js";
import { createIso, pidSvg } from "./iso.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const COL = {
  air: 0x22d3ee,
  exh: 0xc084fc,
  vent: 0x3b6ea5,
  blow: 0xfb923c,
  sig: 0x4ade80,
  p24: 0xfacc15,
  cable: 0x242830,
};

const S = {
  run: RUNS[0].id,
  frames: [],
  events: [],
  meta: null,
  t: 0,
  playing: true,
  speed: 1,
  air: true,
  elec: false,
  explode: 0,
  sel: null,
  quiz: 0,
  quizDone: new Set(),
  ports: null,
  instGroups: new Map(),
  pickMeshes: [],
  tubes: {},
  cables: [],
  t06Mesh: null,
  swivelPivot: null,
  cupSlide: null,
  pusherRod: null,
  pucks: [],
  lampMeshes: {},
};

// ------------------------------------------------------------------------------------------------ Three.js setup
const canvas = $("c3d");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xfff5ec, 0x2c241e, 1.35));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(1.8, 3.4, 2.4);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xdbeafe, 0.85);
fill.position.set(-2.2, 1.6, -1.8);
scene.add(fill);
scene.add(new THREE.GridHelper(3.0, 30, 0x3a322c, 0x27211d));

const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 30);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.screenSpacePanning = true;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

new ResizeObserver(() => {
  const r = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / Math.max(1, r.height);
  camera.updateProjectionMatrix();
}).observe(canvas.parentElement);

function makeTubeMesh(pts, radius, colorHex) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, 28, radius, 10, false);
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.38, metalness: 0.1 });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);
  return mesh;
}

const PRESETS = {
  overview: { label: "Overview", pos: [0.58, 0.62, 0.96], target: [0.02, 0.06, 0.02] },
  mag: { label: "Magazine & 1A", pos: [-0.32, 0.34, 0.42], target: [-0.26, 0.09, 0.02] },
  changer: { label: "Changer & Chute", pos: [0.06, 0.32, 0.44], target: [0.02, 0.08, 0.08] },
  valves: { label: "Valves & FRL", pos: [-0.30, 0.34, 0.04], target: [-0.26, 0.07, -0.125] },
  plc: { label: "PLC & Panel", pos: [0.68, 0.40, 0.46], target: [0.40, 0.07, 0.02] },
  top: { label: "Top", pos: [0.0, 1.18, 0.02], target: [0.0, 0.05, 0.02] },
};

function setPreset(id) {
  const p = PRESETS[id] || PRESETS.overview;
  camera.position.set(...p.pos);
  controls.target.set(...p.target);
  controls.update();
}

// ------------------------------------------------------------------------------------------------ Load GLB & build scene
async function init() {
  const loader = new GLTFLoader();
  const [gltf, ports] = await Promise.all([
    loader.loadAsync("./assets/station.glb", (e) => {
      if (e.total) $("loading").textContent = `Loading model ... ${Math.round((100 * e.loaded) / e.total)} %`;
    }),
    fetch("./assets/ports.json").then((r) => r.json()),
  ]);
  S.ports = ports;
  scene.add(gltf.scene);

  // Group meshes by instance tag prefix (`inst__geom`)
  const toGroup = [];
  gltf.scene.traverse((obj) => {
    if (obj.isMesh && obj.name.includes("__")) toGroup.push(obj);
  });

  for (const m of toGroup) {
    const inst = m.name.split("__")[0];
    let grp = S.instGroups.get(inst);
    if (!grp) {
      grp = new THREE.Group();
      grp.name = inst;
      gltf.scene.add(grp);
      S.instGroups.set(inst, grp);
    }
    grp.attach(m);
    m.userData.inst = inst;
    S.pickMeshes.push(m);
  }

  // Record base centroids for explode slider
  for (const [inst, grp] of S.instGroups) {
    const box = new THREE.Box3().setFromObject(grp);
    grp.userData.centroid = box.getCenter(new THREE.Vector3());
    grp.userData.basePos = grp.position.clone();
  }

  // Articulated swivel pivot at (ROT_X, ARM_Y, MAG_Z)
  const L = ports.layout;
  S.swivelPivot = new THREE.Group();
  S.swivelPivot.position.set(L.ROT_X, L.ARM_Y, L.MAG_Z);
  scene.add(S.swivelPivot);

  const shaftGrp = S.instGroups.get("rot_2a_shaft");
  const armGrp = S.instGroups.get("swivel_arm");
  if (shaftGrp) S.swivelPivot.attach(shaftGrp);
  if (armGrp) S.swivelPivot.attach(armGrp);

  // Compliant vertical slide group for suction cup 3V4 inside swivelPivot
  S.cupSlide = new THREE.Group();
  S.swivelPivot.add(S.cupSlide);
  const cupGrp = S.instGroups.get("vac_cup_3v4");
  if (cupGrp) S.cupSlide.attach(cupGrp);

  // Pusher 1A moving chrome rod + machined pusher shoe
  S.pusherRod = new THREE.Group();
  const rodGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.090, 16);
  rodGeo.rotateZ(Math.PI / 2);
  const rodMesh = new THREE.Mesh(rodGeo, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.16 }));
  const shoeMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.008, 0.020, 0.028),
    new THREE.MeshStandardMaterial({ color: 0x3b424d, metalness: 0.7, roughness: 0.35 })
  );
  shoeMesh.position.set(0.045, 0.005, 0);
  S.pusherRod.add(rodMesh, shoeMesh);
  S.pusherRod.position.set(L.CYL_X + 0.162, L.CYL_Y, L.MAG_Z);
  scene.add(S.pusherRod);

  // 8 animated workpiece pucks cloned from puck_proto
  const proto = S.instGroups.get("puck_proto");
  if (proto) {
    proto.visible = false;
    for (let i = 0; i < 8; i++) {
      const clone = proto.clone(true);
      clone.visible = true;
      clone.traverse((c) => { if (c.isMesh) c.userData.inst = "mag"; });
      scene.add(clone);
      S.pucks.push(clone);
    }
  }

  // 3D stack light indicator rings centered on stack_pf1
  const makeLamp = (yOff, hex) => {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(0.017, 0.017, 0.022, 20),
      new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.1, transparent: true, opacity: 0.85 })
    );
    m.position.set(L.STACK_X, yOff, L.STACK_Z);
    scene.add(m);
    return m;
  };
  S.lampMeshes = {
    g: makeLamp(0.115, 0x4ade80),
    a: makeLamp(0.145, 0xfbbf24),
    r: makeLamp(0.175, 0xff5c5c),
  };

  // Static pneumatic tubes (T00..T05, T07) + electrical cables
  for (const [id, pts] of Object.entries(ports.tubes)) {
    if (id === "T06_start") continue;
    S.tubes[id] = makeTubeMesh(pts, 0.0028, COL.vent);
    S.tubes[id].userData.inst = "line:" + id;
    S.pickMeshes.push(S.tubes[id]);
  }
  for (const pts of Object.values(ports.cables)) {
    S.cables.push(makeTubeMesh(pts, 0.0026, COL.cable));
  }

  // Dynamic vacuum tube T06 (from vac_tblock collet -> moving suction cup top blue collet)
  S.t06Mesh = makeTubeMesh(
    [ports.tubes.T06_start, [L.ROT_X + 0.04, L.ARM_Y + 0.07, L.MAG_Z - 0.05], [L.PICK_X, L.CUP_REST_Y + 0.068, L.MAG_Z]],
    0.0024,
    COL.vent
  );
  S.t06Mesh.userData.inst = "line:T06";
  S.pickMeshes.push(S.t06Mesh);

  // ISO 1219 & P&ID
  S.iso = createIso($("iso"), { onPick: (inst) => selectPart(inst) });
  $("pidBody").innerHTML = pidSvg();

  setupUI();
  setPreset("overview");
  loadRun(RUNS[0].id);
  $("loading").classList.add("hidden");
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------------------------------------ UI & Interaction
function setupUI() {
  const runSel = $("runSel");
  runSel.innerHTML = RUNS.map((r) => `<option value="${r.id}">${esc(r.label)}</option>`).join("");
  runSel.addEventListener("change", () => loadRun(runSel.value));

  $("presets").innerHTML = Object.entries(PRESETS).map(([k, v]) => `<button data-p="${k}">${esc(v.label)}</button>`).join("");
  $("presets").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-p]");
    if (b) setPreset(b.dataset.p);
  });

  $("tAir").classList.toggle("on", S.air);
  $("tAir").addEventListener("click", () => { S.air = !S.air; $("tAir").classList.toggle("on", S.air); });
  $("tElec").addEventListener("click", () => { S.elec = !S.elec; $("tElec").classList.toggle("on", S.elec); });
  $("tPid").addEventListener("click", () => {
    $("pid").classList.toggle("hidden");
    $("tPid").classList.toggle("on", !$("pid").classList.contains("hidden"));
  });
  $("pidClose").addEventListener("click", () => { $("pid").classList.add("hidden"); $("tPid").classList.remove("on"); });

  const skipExplode = new Set(["table", "mps_plate", "swivel_arm", "vac_cup_3v4", "rot_2a_shaft"]);
  $("explode").addEventListener("input", (e) => {
    S.explode = parseFloat(e.target.value);
    for (const [inst, grp] of S.instGroups) {
      if (skipExplode.has(inst)) continue;
      const dir = grp.userData.centroid.clone().setY(Math.max(0.05, grp.userData.centroid.y)).normalize();
      grp.position.copy(grp.userData.basePos).addScaledVector(dir, S.explode * 0.16);
    }
  });

  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (!b) return;
    $("tabs").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x.id === "tab-" + b.dataset.tab));
  });

  $("isoFit").addEventListener("click", () => S.iso.fit());
  $("isoBig").addEventListener("click", () => $("dock").classList.toggle("big"));

  $("play").addEventListener("click", () => togglePlay());
  $("nextStep").addEventListener("click", () => jumpNextStep());
  $("speed").addEventListener("change", (e) => { S.speed = parseFloat(e.target.value); });
  $("scrub").addEventListener("input", (e) => {
    S.playing = false;
    $("play").textContent = "Play";
    S.t = (parseFloat(e.target.value) / 1000) * S.meta.duration;
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" && e.target.tagName !== "INPUT" && e.target.tagName !== "SELECT") {
      e.preventDefault();
      togglePlay();
    }
  });

  // 3D raycast click-to-inspect
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let downPt = null;
  canvas.addEventListener("pointerdown", (e) => { downPt = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointerup", (e) => {
    if (!downPt || Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 5) return;
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hits = ray.intersectObjects(S.pickMeshes, false);
    if (hits.length) selectPart(hits[0].object.userData.inst);
  });

  renderQuiz();
}

function togglePlay() {
  S.playing = !S.playing;
  $("play").textContent = S.playing ? "Pause" : "Play";
}

function jumpNextStep() {
  const curIdx = Math.min(S.frames.length - 1, Math.floor(S.t / FRAME_DT));
  const curStep = S.frames[curIdx].step;
  for (let i = curIdx + 1; i < S.frames.length; i++) {
    if (S.frames[i].step !== curStep) {
      S.t = S.frames[i].t;
      S.playing = false;
      $("play").textContent = "Play";
      return;
    }
  }
  S.t = 0;
}

function loadRun(runId) {
  S.run = runId;
  const res = simulate(runId);
  S.frames = res.frames;
  S.events = res.events;
  S.meta = res.meta;
  S.t = 0;
  S.playing = true;
  $("play").textContent = "Pause";
  renderRunLog();
  renderIO();
  renderPLC();
  renderSeq();
}

function selectPart(inst) {
  if (!inst) return;
  const map = { valve_1v1: "v1", valve_2v1: "v2", valve_3v1: "v3" };
  const key = map[inst] || inst;
  S.sel = key;
  S.iso?.highlight(key);

  let p = PARTS[key];
  if (!p && key.startsWith("line:")) {
    const tid = key.slice(5);
    p = { tag: tid, title: `Pneumatic Tube ${tid}`, std: "PUN-6x1 Blue", desc: "Compressed air or vacuum line routed between manifold -QM0 and field actuator.", url: "https://fabkit.dev" };
  }
  if (!p) p = { tag: key, title: key, std: "FabKit M1 / MPS", desc: "Station subassembly component.", url: "https://fabkit.dev" };

  $("tab-part").innerHTML = `
    <h3>${esc(p.title)}</h3>
    <div class="kv">
      <div class="k">Tag</div><div class="tag">${esc(p.tag)}</div>
      <div class="k">Standard</div><div>${esc(p.std)}</div>
      <div class="k">Source</div><div><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url)}</a></div>
    </div>
    <p>${esc(p.desc)}</p>
    <h4>Active run summary</h4>
    <div class="kv">
      <div class="k">Distributed</div><div>${S.meta.distributed} / 8 workpieces</div>
      <div class="k">Duration</div><div>${S.meta.duration.toFixed(2)} s</div>
      <div class="k">Final state</div><div>${esc(S.meta.finalStep)}</div>
    </div>`;
  $("tabs").querySelector('[data-tab="part"]').click();
}

function renderIO() {
  const di = PLC_IO.filter((r) => r.dir === "DI");
  const douts = PLC_IO.filter((r) => r.dir === "DO");
  const mk = (r, cls) => `<div class="io ${cls}" data-io="${r.sym}" title="${esc(r.desc)}"><span>${esc(r.sym)}</span><span class="a">${esc(r.addr)}</span></div>`;
  $("tab-io").innerHTML = `
    <h4>Digital Inputs (9 DI: I0.0–I1.0)</h4>
    <div class="iogrid">${di.map((r) => mk(r, "")).join("")}</div>
    <h4>Digital Outputs (8 DO: Q0.0–Q0.7)</h4>
    <div class="iogrid">${douts.map((r) => mk(r, "out")).join("")}</div>`;
}

function renderPLC() {
  $("tab-plc").innerHTML = `
    <h4>Siemens S7-300 Structured Text (10-Step Sequence)</h4>
    <div class="prog" id="plcProg">${PLC_PROGRAM.map((l) => `<div data-step="${l.step}">${esc(l.code)}</div>`).join("")}</div>`;
}

function renderSeq() {
  $("tab-seq").innerHTML = `
    <table class="seq" id="seqTab">${STEPS.map((s) => `<tr data-step="${s.id}"><td class="tag">${esc(s.id)}</td><td><b>${esc(s.name)}</b><br><span class="dim">${esc(s.desc)}</span></td></tr>`).join("")}</table>`;
}

function renderQuiz() {
  const q = QUIZ[S.quiz];
  $("tab-quiz").innerHTML = `
    <div class="dim">Question ${S.quiz + 1} / ${QUIZ.length} (${S.quizDone.size} solved)</div>
    <div class="quizq ${S.quizDone.has(S.quiz) ? "ok" : ""}">
      <b>${esc(q.q)}</b>
      <div style="margin-top:8px;display:flex;flex-direction:column;gap:5px;">
        ${q.opts.map((o, i) => `<button class="qopt" data-i="${i}">${esc(o)}</button>`).join("")}
      </div>
      <div id="qWhy" class="dim" style="margin-top:8px;"></div>
    </div>
    <div class="quizbtns">
      <button id="qPrev">Prev</button>
      <button id="qNext">Next</button>
    </div>`;
  $("tab-quiz").querySelectorAll(".qopt").forEach((b) => {
    b.addEventListener("click", () => {
      const idx = parseInt(b.dataset.i, 10);
      if (idx === q.ans) {
        S.quizDone.add(S.quiz);
        $("qWhy").innerHTML = `<span style="color:var(--sig)">Correct!</span> ${esc(q.why)}`;
      } else {
        $("qWhy").innerHTML = `<span style="color:var(--red)">Not quite.</span> ${esc(q.why)}`;
      }
    });
  });
  $("qPrev").addEventListener("click", () => { S.quiz = (S.quiz - 1 + QUIZ.length) % QUIZ.length; renderQuiz(); });
  $("qNext").addEventListener("click", () => { S.quiz = (S.quiz + 1) % QUIZ.length; renderQuiz(); });
}

function renderRunLog() {
  $("tab-run").innerHTML = `<div class="events" id="evList">${S.events.map((e) => `<div data-t="${e.t}" class="${e.isFault ? "fault" : ""}"><span class="t">${e.t.toFixed(2)}s</span>[${esc(e.step)}] ${esc(e.msg)}</div>`).join("")}</div>`;
  $("evList").addEventListener("click", (e) => {
    const row = e.target.closest("[data-t]");
    if (row) { S.t = parseFloat(row.dataset.t); S.playing = false; $("play").textContent = "Play"; }
  });
}

// ------------------------------------------------------------------------------------------------ Animation loop
let lastNow = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;

  if (S.playing && S.meta) {
    S.t += dt * S.speed;
    if (S.t > S.meta.duration) S.t = 0;
  }

  const idx = Math.min(S.frames.length - 1, Math.max(0, Math.floor(S.t / FRAME_DT)));
  const f = S.frames[idx];
  if (f) applyFrame(f);

  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

function applyFrame(f) {
  const L = S.ports.layout;

  // Kinematics: cushioned 180 deg swivel + compliant vertical suction cup stroke + 1A pusher rod
  if (S.swivelPivot) S.swivelPivot.rotation.y = f.rot2a * Math.PI;
  if (S.cupSlide) S.cupSlide.position.y = f.cupZ;
  if (S.pusherRod) S.pusherRod.position.x = L.CYL_X + 0.162 + f.cyl1a * 0.068;

  // Workpieces (including gravity drop & 7 deg chute tilt)
  for (let i = 0; i < S.pucks.length; i++) {
    const p = f.pucks[i];
    const m = S.pucks[i];
    if (!p || !m) continue;
    m.visible = p.state !== "done";
    m.position.set(p.x, p.y, p.z);
    m.rotation.set(p.rotX || 0, 0, 0);
  }

  // Dynamic vacuum tube T06 from vac_tblock front collet -> moving suction cup top blue collet
  if (S.t06Mesh) {
    const theta = f.rot2a * Math.PI;
    const cupX = L.ROT_X - L.ARM_R * Math.cos(theta);
    const cupZ = L.MAG_Z + L.ARM_R * Math.sin(theta);
    const cupTopY = L.CUP_REST_Y + 0.068 + f.cupZ;
    const start = S.ports.tubes.T06_start;
    const pts = [
      start,
      [start[0], start[1] + 0.045, start[2] + 0.035],
      [(start[0] + cupX) * 0.5, L.ARM_Y + 0.088, (start[2] + cupZ) * 0.5 - 0.015],
      [cupX, cupTopY + 0.025, cupZ],
      [cupX, cupTopY, cupZ],
    ];
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    S.t06Mesh.geometry.dispose();
    S.t06Mesh.geometry = new THREE.TubeGeometry(curve, 24, 0.0024, 8, false);
    const st = f.lines.T06;
    S.t06Mesh.material.color.setHex(S.air ? (COL[st] || COL.vent) : COL.vent);
    S.t06Mesh.material.emissive.setHex(S.air && st === "blow" ? COL.blow : 0x000000);
    S.t06Mesh.material.emissiveIntensity = 0.65;
  }

  // Static pneumatic tubes colouring
  for (const [id, mesh] of Object.entries(S.tubes)) {
    const st = f.lines[id] || "vent";
    const col = S.air ? (COL[st] || COL.vent) : COL.vent;
    mesh.material.color.setHex(col);
    mesh.material.emissive.setHex(S.air && st !== "vent" ? col : 0x000000);
    mesh.material.emissiveIntensity = st === "air" ? 0.55 : st === "blow" ? 0.65 : 0.25;
  }

  // Cables colouring
  for (const mesh of S.cables) {
    mesh.material.color.setHex(S.elec ? COL.p24 : COL.cable);
    mesh.material.emissive.setHex(S.elec ? COL.p24 : 0x000000);
    mesh.material.emissiveIntensity = S.elec ? 0.35 : 0;
  }

  // 3D stack light
  for (const k of ["g", "a", "r"]) {
    if (S.lampMeshes[k]) S.lampMeshes[k].material.emissiveIntensity = f.lamps[k] ? 1.5 : 0.05;
  }

  // Banner & HUD & Timeline
  const stepObj = STEPS.find((s) => s.id === f.step) || STEPS[0];
  $("bannerLabel").textContent = f.step;
  $("bannerLabel").className = f.fault ? "pill fault" : "pill";
  $("bannerText").textContent = f.fault ? f.fault : stepObj.desc;
  $("time").textContent = `${f.t.toFixed(2)} s`;
  $("stepName").textContent = `${f.step} · ${stepObj.name}`;
  $("scrub").value = Math.round((f.t / Math.max(0.01, S.meta.duration)) * 1000);

  $("hud").innerHTML = `
    <div><span class="lamp g ${f.lamps.g ? "on" : ""}"></span><span class="lamp a ${f.lamps.a ? "on" : ""}"></span><span class="lamp r ${f.lamps.r ? "on" : ""}"></span>
    <b>${esc(f.step)}</b> · Mag: <b>${f.magCount}</b> · Out: <b>${f.distributed}</b></div>
    <div class="dim" style="margin-top:3px;">1A: ${(f.cyl1a * 50).toFixed(0)} mm · 2A: ${(f.rot2a * 180).toFixed(0)}° · 3A: ${f.vacKpa.toFixed(0)} kPa</div>`;

  // Update ISO 1219 diagram, I/O grid, PLC highlight, Sequence table, Run log
  S.iso?.update(f);
  document.querySelectorAll("#tab-io [data-io]").forEach((el) => el.classList.toggle("on", !!f.io[el.dataset.io]));
  document.querySelectorAll("#plcProg [data-step]").forEach((el) => {
    el.classList.toggle("cur", el.dataset.step === f.step);
    el.classList.toggle("err", f.step === "FAULT" && el.dataset.step === "FAULT");
  });
  document.querySelectorAll("#seqTab tr[data-step]").forEach((el) => el.classList.toggle("cur", el.dataset.step === f.step));
  document.querySelectorAll("#evList [data-t]").forEach((el) => el.classList.toggle("past", parseFloat(el.dataset.t) <= f.t));
}

init().catch((err) => {
  $("loading").textContent = `Failed to load station: ${err.message}`;
  console.error(err);
});
