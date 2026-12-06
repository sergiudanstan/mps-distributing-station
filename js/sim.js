// Discrete-time simulator for the FESTO MPS Distributing Station (MSD Experiment 5).
// Pure ES module: runs in both browser and Node.js tests.

export const FRAME_DT = 0.02;

const Y_PLATE = 0.025;
const Y_PICK = Y_PLATE + 0.026; // 0.051 (puck top = 0.076)
const MAG_X = -0.220;
const PICK_X = -0.135;
const ROT_X = -0.020;
const TRANS_X = 0.095;
const MAG_Z = 0.025;
const ARM_R = 0.115;
const PUCK_H = 0.025;
const PUCK_DZ = 0.0255;
const CUP_REST_Y = 0.086;

const CHUTE_Z0 = MAG_Z; // 0.025
const CHUTE_Z1 = 0.305;
const CHUTE_Y0 = Y_PLATE + 0.028; // 0.053
const CHUTE_SLOPE = (7.0 * Math.PI) / 180.0;
const G = 9.81;

const ease = (u) => u * u * (3 - 2 * u);
const chuteY = (z) => CHUTE_Y0 - (z - CHUTE_Z0) * Math.sin(CHUTE_SLOPE);

export function simulate(runId = "nominal") {
  const frames = [];
  const events = [];

  let step = "S0";
  let fault = null;
  let stepTime = 0;
  let t = 0;

  let cyl1a = 0.0;   // 0 = retracted (PS1), 1 = extended (PS2)
  let rot2a = 0.0;   // 0 = 0 deg magazine (LS1), 1 = 180 deg transfer (LS2)
  let cupZ = 0.0;    // vertical compliant stroke of 3V4 (-0.010 pick .. +0.004 lifted)
  let vacKpa = 0.0;  // 0 .. -75 kPa

  let spool = { v1: "b", v2: "b", v3: "b" };
  let coils = { "1Y1": false, "1Y2": true, "2Y1": false, "2Y2": true, "3Y1": false };

  let magCount = runId === "empty_mag" ? 0 : 8;
  let distributed = 0;
  let runLatch = true;
  let estopOk = true;
  let stackDropped = true;

  // 8 physical workpieces
  const pucks = Array.from({ length: 8 }, (_, i) => ({
    id: i,
    state: i < magCount ? "mag" : "done",
    magIdx: i,
    x: MAG_X,
    y: Y_PICK + i * PUCK_DZ,
    z: MAG_Z,
    vy: 0,
    vz: 0,
    rotX: 0,
  }));
  let activePuck = -1;

  const log = (msg, isFault = false) => events.push({ t: +t.toFixed(2), step, msg, isFault });
  const setStep = (next, msg) => {
    if (next !== step) {
      step = next;
      stepTime = 0;
      if (msg) log(msg, next === "FAULT");
    }
  };

  log("Cycle initialised in S0 (homing 1A & 2A)");

  const maxTime = runId === "nominal" ? 22.0 : runId === "empty_mag" ? 4.0 : 8.5;
  const totalSteps = Math.round(maxTime / FRAME_DT);

  for (let k = 0; k <= totalSteps; k++) {
    t = k * FRAME_DT;

    // E-stop injection during part 2 mid-swivel transfer
    if (runId === "estop_mid" && t >= 3.85 && estopOk) {
      estopOk = false;
      fault = "E-Stop (-SF1) pressed during S6 transfer";
      coils = { "1Y1": false, "1Y2": false, "2Y1": false, "2Y2": false, "3Y1": false };
      spool.v3 = "b";
      setStep("FAULT", fault);
    }

    // Sensors
    const ps1 = cyl1a <= 0.03;
    const ps2 = cyl1a >= 0.97;
    const ls1 = rot2a <= 0.03;
    const ls2 = rot2a >= 0.97;
    const optPart = magCount > 0;
    const vacOk = vacKpa <= -50.0;

    // Compliant suction cup vertical target
    let cupTarget = 0.0;
    if (step === "S5") {
      if (activePuck >= 0 && pucks[activePuck].state === "carried") cupTarget = 0.004;
      else cupTarget = -0.010;
    } else if (step === "S6") {
      cupTarget = 0.004;
    } else if (step === "S7") {
      cupTarget = activePuck >= 0 ? -0.002 : 0.002;
    } else {
      cupTarget = 0.0;
    }
    const cupRate = 0.14; // m/s vertical compliance speed
    const dCup = cupTarget - cupZ;
    if (Math.abs(dCup) <= cupRate * FRAME_DT) cupZ = cupTarget;
    else cupZ += Math.sign(dCup) * cupRate * FRAME_DT;

    // PLC state machine
    if (step !== "FAULT") {
      if (step === "S0") {
        coils["1Y1"] = false; coils["1Y2"] = true;
        coils["2Y1"] = false; coils["2Y2"] = true;
        coils["3Y1"] = false;
        if (ps1 && ls1 && stepTime >= 0.08) {
          setStep("S1", "Home confirmed (PS1 & LS1) -> S1");
        } else if (stepTime > 1.5) {
          fault = `Timeout in S0 (PS1=${ps1}, LS1=${ls1})`;
          setStep("FAULT", fault);
        }
      } else if (step === "S1") {
        coils["1Y1"] = false; coils["1Y2"] = false;
        coils["2Y1"] = false; coils["2Y2"] = false;
        coils["3Y1"] = false;
        if (runLatch && optPart) {
          activePuck = pucks.findIndex((p) => p.state === "mag" && p.magIdx === 0);
          if (activePuck >= 0) pucks[activePuck].state = "ejecting";
          stackDropped = false;
          setStep("S2", `Part #${distributed + 1}: ejecting from magazine (1Y1)`);
        }
      } else if (step === "S2") {
        coils["1Y1"] = true; coils["1Y2"] = false;
        if (ps2) {
          if (activePuck >= 0) pucks[activePuck].state = "pick";
          magCount = Math.max(0, magCount - 1);
          setStep("S3", "Pusher extended (PS2) -> retract 1A (1Y2)");
        } else if (stepTime > 1.5) {
          fault = "Timeout in S2 waiting for PS2";
          setStep("FAULT", fault);
        }
      } else if (step === "S3") {
        coils["1Y1"] = false; coils["1Y2"] = true;
        // Release remaining stack to drop by gravity once pusher clears magazine bore
        if (!stackDropped && cyl1a < 0.35) {
          stackDropped = true;
          for (const p of pucks) {
            if (p.state === "mag") p.magIdx = Math.max(0, p.magIdx - 1);
          }
        }
        if (ps1) {
          setStep("S4", "Pusher retracted (PS1) -> verify arm at 0° (LS1)");
        } else if (stepTime > 1.5) {
          fault = "Timeout in S3 waiting for PS1";
          setStep("FAULT", fault);
        }
      } else if (step === "S4") {
        coils["1Y2"] = false; coils["2Y2"] = true;
        if (ls1) {
          setStep("S5", "Arm at pick (LS1) -> lower cup & vacuum grip ON (3Y1)");
        }
      } else if (step === "S5") {
        coils["2Y2"] = false;
        // Energise vacuum once cup seals against workpiece top
        if (cupZ <= -0.0085) coils["3Y1"] = true;
        if (vacOk && activePuck >= 0 && pucks[activePuck].state === "pick") {
          pucks[activePuck].state = "carried";
        }
        if (vacOk && activePuck >= 0 && pucks[activePuck].state === "carried" && cupZ >= 0.003) {
          setStep("S6", "Vacuum confirmed (3A) & lifted -> swivel 180° (2Y1)");
        } else if (stepTime > 1.6) {
          fault = "Timeout in S5 waiting for VAC_OK (3A)";
          coils["3Y1"] = false;
          setStep("FAULT", fault);
        }
      } else if (step === "S6") {
        coils["2Y1"] = true; coils["2Y2"] = false;
        if (ls2) {
          setStep("S7", "Arm over output chute 180° (LS2) -> lower & vent vacuum");
        } else if (stepTime > 1.8) {
          fault = "Timeout in S6 waiting for LS2";
          setStep("FAULT", fault);
        }
      } else if (step === "S7") {
        coils["2Y1"] = false;
        // Vent vacuum once lowered to drop height (6 mm above chute)
        if (cupZ <= -0.001) coils["3Y1"] = false;
        // Release puck to gravity drop once vacuum decays above -25 kPa
        if (activePuck >= 0 && !coils["3Y1"] && vacKpa > -25.0) {
          const p = pucks[activePuck];
          p.state = "falling";
          p.vy = 0;
          p.vz = 0;
          activePuck = -1;
        }
        if (!vacOk && activePuck < 0 && cupZ >= 0.001) {
          setStep("S8", "Workpiece dropped onto output chute -> return arm to 0° (2Y2)");
        }
      } else if (step === "S8") {
        coils["2Y2"] = true; coils["2Y1"] = false;
        if (ls1) {
          distributed += 1;
          coils["2Y2"] = false;
          if (magCount === 0 && runId === "nominal") {
            setStep("S9", `Batch complete: ${distributed} workpieces distributed`);
          } else {
            setStep("S1", `Cycle complete (${distributed} distributed)`);
          }
        }
      } else if (step === "S9") {
        coils["2Y2"] = false;
      }
    } else if (activePuck >= 0 && pucks[activePuck].state === "carried" && vacKpa > -25.0) {
      // E-stop vacuum loss while carrying puck mid-arc: puck drops under gravity
      const p = pucks[activePuck];
      p.state = "falling";
      p.vy = 0;
      p.vz = 0;
      activePuck = -1;
    }

    // Valve spools
    if (coils["1Y1"] && !coils["1Y2"]) spool.v1 = "a";
    else if (coils["1Y2"] && !coils["1Y1"]) spool.v1 = "b";

    if (coils["2Y1"] && !coils["2Y2"]) spool.v2 = "a";
    else if (coils["2Y2"] && !coils["2Y1"]) spool.v2 = "b";

    spool.v3 = coils["3Y1"] ? "a" : "b";

    // Actuator dynamics
    const dir1a = spool.v1 === "a" ? 1 : -1;
    const effDir1a = runId === "swap_1a" ? -dir1a : dir1a;
    if (step !== "FAULT" || runId !== "estop_mid") {
      cyl1a = Math.max(0, Math.min(1, cyl1a + effDir1a * (FRAME_DT / 0.28)));
    }

    const dir2a = spool.v2 === "a" ? 1 : -1;
    if (step !== "FAULT" || runId !== "estop_mid") {
      rot2a = Math.max(0, Math.min(1, rot2a + dir2a * (FRAME_DT / 0.50)));
    }

    // Vacuum dynamics
    const leak = runId === "vacuum_leak" && distributed >= 1;
    if (spool.v3 === "a") {
      const targetVac = leak ? -18.0 : -75.0;
      vacKpa += (targetVac - vacKpa) * Math.min(1, FRAME_DT / 0.08);
    } else {
      vacKpa += (0.0 - vacKpa) * Math.min(1, FRAME_DT / 0.05);
    }

    // Update all 8 workpieces
    const rotEased = ease(rot2a);
    const theta = rotEased * Math.PI;
    const cupLipY = CUP_REST_Y + cupZ;

    // Maintain chute queue order (front-most puck first)
    const chutePucks = pucks.filter((p) => p.state === "chute").sort((a, b) => b.z - a.z);
    if (chutePucks.length > 6) {
      // Oldest puck exits front handover lip cleanly
      chutePucks[0].state = "done";
      chutePucks.shift();
    }

    for (const p of pucks) {
      if (p.state === "mag") {
        p.x = MAG_X;
        p.z = MAG_Z;
        p.rotX = 0;
        const targetY = Y_PICK + p.magIdx * PUCK_DZ;
        if (p.y > targetY + 0.0002) {
          p.vy -= G * FRAME_DT;
          p.y = Math.max(targetY, p.y + p.vy * FRAME_DT);
          if (p.y <= targetY) p.vy = 0;
        } else {
          p.y = targetY;
          p.vy = 0;
        }
      } else if (p.state === "ejecting") {
        p.x = MAG_X + (PICK_X - MAG_X) * ease(cyl1a);
        p.y = Y_PICK;
        p.z = MAG_Z;
        p.rotX = 0;
      } else if (p.state === "pick") {
        p.x = PICK_X;
        p.y = Y_PICK;
        p.z = MAG_Z;
        p.rotX = 0;
      } else if (p.state === "carried") {
        p.x = ROT_X - ARM_R * Math.cos(theta);
        p.y = cupLipY - PUCK_H;
        p.z = MAG_Z + ARM_R * Math.sin(theta);
        p.rotX = 0;
      } else if (p.state === "falling") {
        p.vy -= G * FRAME_DT;
        p.y += p.vy * FRAME_DT;
        const overChute = Math.abs(p.x - TRANS_X) < 0.025 && p.z >= CHUTE_Z0 - 0.02 && p.z <= CHUTE_Z1 + 0.02;
        const floorY = overChute ? chuteY(p.z) : Y_PLATE;
        if (p.y <= floorY) {
          p.y = floorY;
          p.vy = 0;
          if (overChute) {
            p.state = "chute";
            p.rotX = CHUTE_SLOPE;
            p.vz = 0.06;
          } else {
            p.state = "dropped";
            p.rotX = 0;
          }
        }
      }
    }

    // Slide pucks down inclined chute with gentle queue spacing (42 mm center-to-center)
    const activeChute = pucks.filter((p) => p.state === "chute").sort((a, b) => b.z - a.z);
    const accelChute = G * (Math.sin(CHUTE_SLOPE) - 0.035 * Math.cos(CHUTE_SLOPE));
    for (let i = 0; i < activeChute.length; i++) {
      const p = activeChute[i];
      const maxZ = i === 0 ? CHUTE_Z1 - 0.002 : activeChute[i - 1].z - 0.042;
      if (p.z < maxZ - 0.0005) {
        p.vz = Math.min(0.42, p.vz + accelChute * FRAME_DT);
        p.z = Math.min(maxZ, p.z + p.vz * FRAME_DT);
        if (p.z >= maxZ) p.vz = 0;
      } else {
        p.z = maxZ;
        p.vz = 0;
      }
      p.x = TRANS_X;
      p.y = chuteY(p.z);
      p.rotX = CHUTE_SLOPE;
    }

    // Line states
    const lines = {
      T00: estopOk ? "air" : "vent",
      T01: !estopOk ? "vent" : spool.v1 === "b" ? "air" : "exh",
      T02: !estopOk ? "vent" : spool.v1 === "a" ? "air" : "exh",
      T03: !estopOk ? "vent" : spool.v2 === "b" ? "air" : "exh",
      T04: !estopOk ? "vent" : spool.v2 === "a" ? "air" : "exh",
      T05: !estopOk ? "vent" : spool.v3 === "a" ? "air" : "vent",
      T06: vacKpa <= -20 ? "blow" : "vent",
      T07: vacKpa <= -20 ? "blow" : "vent",
    };

    const lamps = {
      g: step !== "FAULT" && step !== "S1" && step !== "S9",
      a: step === "S1" && !optPart,
      r: step === "FAULT",
    };

    const io = {
      PS1: cyl1a <= 0.03,
      PS2: cyl1a >= 0.97,
      LS1: rot2a <= 0.03,
      LS2: rot2a >= 0.97,
      VAC_OK: vacKpa <= -50.0,
      OPT_PART: magCount > 0,
      START: runLatch,
      STOP: true,
      ESTOP_OK: estopOk,
      "1Y1": coils["1Y1"],
      "1Y2": coils["1Y2"],
      "2Y1": coils["2Y1"],
      "2Y2": coils["2Y2"],
      "3Y1": coils["3Y1"],
      LAMP_RUN: lamps.g,
      LAMP_WAIT: lamps.a,
      LAMP_FLT: lamps.r,
    };

    frames.push({
      t: +t.toFixed(2),
      step,
      fault,
      distributed,
      magCount,
      cyl1a: +cyl1a.toFixed(3),
      rot2a: +rotEased.toFixed(3),
      cupZ: +cupZ.toFixed(4),
      vacKpa: +vacKpa.toFixed(1),
      spool: { ...spool },
      lines,
      lamps,
      io,
      pucks: pucks.map((p) => ({
        state: p.state,
        x: +p.x.toFixed(4),
        y: +p.y.toFixed(4),
        z: +p.z.toFixed(4),
        rotX: +p.rotX.toFixed(4),
      })),
    });

    stepTime += FRAME_DT;
  }

  const last = frames[frames.length - 1];
  return {
    frames,
    events,
    meta: {
      runId,
      duration: last.t,
      distributed: last.distributed,
      finalStep: last.step,
      fault: last.fault,
    },
  };
}
