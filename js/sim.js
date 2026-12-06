// Discrete-time simulator for the FESTO MPS Distributing Station (MSD Experiment 5).
// Pure ES module: runs in both browser and Node.js tests.

export const FRAME_DT = 0.02;

const Y_PLATE = 0.025;
const MAG_X = -0.18;
const PICK_X = -0.095;
const ROT_X = 0.020;
const TRANS_X = 0.135;
const MAG_Z = -0.02;
const ARM_R = 0.115;
const PUCK_DZ = 0.0255;

export function simulate(runId = "nominal") {
  const frames = [];
  const events = [];

  let step = "S0";
  let fault = null;
  let stepTime = 0;
  let t = 0;

  let cyl1a = 0.0;     // 0 = retracted (PS1), 1 = extended (PS2)
  let rot2a = 0.0;     // 0 = 0 deg magazine (LS1), 1 = 180 deg transfer (LS2)
  let vacKpa = 0.0;    // 0 .. -75 kPa

  let spool = { v1: "b", v2: "b", v3: "b" }; // b = home/vented, a = active (1Y1 / 2Y1 / 3Y1)
  let coils = { "1Y1": false, "1Y2": true, "2Y1": false, "2Y2": true, "3Y1": false };

  let magCount = runId === "empty_mag" ? 0 : 8;
  let distributed = 0;
  let runLatch = true;
  let estopOk = true;

  // Track 8 physical workpieces: state = 'mag' | 'ejecting' | 'pick' | 'carried' | 'pedestal' | 'done'
  const pucks = Array.from({ length: 8 }, (_, i) => ({
    id: i,
    state: i < magCount ? "mag" : "done",
    magIdx: i,
    x: MAG_X,
    y: Y_PLATE + 0.006 + i * PUCK_DZ,
    z: MAG_Z,
  }));
  let activePuck = -1;
  let pedestalTimer = 0;

  const log = (msg, isFault = false) => events.push({ t: +t.toFixed(2), step, msg, isFault });
  const setStep = (next, msg) => {
    if (next !== step) {
      step = next;
      stepTime = 0;
      if (msg) log(msg, next === "FAULT");
    }
  };

  log("Cycle initialised in S0 (homing 1A & 2A)");

  const maxTime = runId === "nominal" ? 18.2 : runId === "empty_mag" ? 4.0 : 8.0;
  const totalSteps = Math.round(maxTime / FRAME_DT);

  for (let k = 0; k <= totalSteps; k++) {
    t = k * FRAME_DT;

    // E-stop injection in estop_mid
    if (runId === "estop_mid" && t >= 3.2 && estopOk) {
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

    // Clear pedestal puck briefly after placement
    if (pedestalTimer > 0) {
      pedestalTimer -= FRAME_DT;
      if (pedestalTimer <= 0) {
        for (const p of pucks) {
          if (p.state === "pedestal") p.state = "done";
        }
      }
    }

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
          // Select bottom puck in magazine
          activePuck = pucks.findIndex((p) => p.state === "mag" && p.magIdx === 0);
          if (activePuck >= 0) pucks[activePuck].state = "ejecting";
          setStep("S2", `Part #${distributed + 1}: ejecting from magazine (1Y1)`);
        }
      } else if (step === "S2") {
        coils["1Y1"] = true; coils["1Y2"] = false;
        if (ps2) {
          if (activePuck >= 0) pucks[activePuck].state = "pick";
          magCount = Math.max(0, magCount - 1);
          // Shift remaining magazine pucks down by 1 slot
          for (const p of pucks) {
            if (p.state === "mag") p.magIdx = Math.max(0, p.magIdx - 1);
          }
          setStep("S3", "Pusher extended (PS2) -> retract 1A (1Y2)");
        } else if (stepTime > 1.5) {
          fault = "Timeout in S2 waiting for PS2";
          setStep("FAULT", fault);
        }
      } else if (step === "S3") {
        coils["1Y1"] = false; coils["1Y2"] = true;
        if (ps1) {
          setStep("S4", "Pusher retracted (PS1) -> verify arm at 0° (LS1)");
        } else if (stepTime > 1.5) {
          fault = "Timeout in S3 waiting for PS1";
          setStep("FAULT", fault);
        }
      } else if (step === "S4") {
        coils["1Y2"] = false; coils["2Y2"] = true;
        if (ls1) {
          setStep("S5", "Arm at pick (LS1) -> vacuum grip ON (3Y1)");
        }
      } else if (step === "S5") {
        coils["2Y2"] = false; coils["3Y1"] = true;
        if (vacOk) {
          if (activePuck >= 0) pucks[activePuck].state = "carried";
          setStep("S6", "Vacuum confirmed (3A) -> swivel 180° (2Y1)");
        } else if (stepTime > 1.5) {
          fault = "Timeout in S5 waiting for VAC_OK (3A)";
          coils["3Y1"] = false;
          setStep("FAULT", fault);
        }
      } else if (step === "S6") {
        coils["2Y1"] = true; coils["2Y2"] = false;
        if (ls2) {
          setStep("S7", "Arm at transfer 180° (LS2) -> release vacuum");
        } else if (stepTime > 1.8) {
          fault = "Timeout in S6 waiting for LS2";
          setStep("FAULT", fault);
        }
      } else if (step === "S7") {
        coils["2Y1"] = false; coils["3Y1"] = false;
        if (!vacOk) {
          if (activePuck >= 0) {
            pucks[activePuck].state = "pedestal";
            pedestalTimer = 0.45;
            activePuck = -1;
          }
          setStep("S8", "Workpiece released -> return swivel arm to 0° (2Y2)");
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
    }

    // Valve spools (5/2 bistable hold state; 5/2-as-3/2 monostable spring returns)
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
      rot2a = Math.max(0, Math.min(1, rot2a + dir2a * (FRAME_DT / 0.45)));
    }

    // Vacuum dynamics (fault vacuum_leak on part 2)
    const leak = runId === "vacuum_leak" && distributed >= 1;
    if (spool.v3 === "a") {
      const targetVac = leak ? -18.0 : -75.0;
      vacKpa += (targetVac - vacKpa) * Math.min(1, FRAME_DT / 0.08);
    } else {
      vacKpa += (0.0 - vacKpa) * Math.min(1, FRAME_DT / 0.06);
    }

    // Update puck coordinates
    const theta = rot2a * Math.PI;
    for (const p of pucks) {
      if (p.state === "mag") {
        p.x = MAG_X;
        p.y = Y_PLATE + 0.006 + p.magIdx * PUCK_DZ;
        p.z = MAG_Z;
      } else if (p.state === "ejecting") {
        p.x = MAG_X + (PICK_X - MAG_X) * cyl1a;
        p.y = Y_PLATE + 0.006;
        p.z = MAG_Z;
      } else if (p.state === "pick") {
        p.x = PICK_X;
        p.y = Y_PLATE + 0.006;
        p.z = MAG_Z;
      } else if (p.state === "carried") {
        p.x = ROT_X - ARM_R * Math.cos(theta);
        p.y = Y_PLATE + 0.022 + 0.024 * Math.sin(theta);
        p.z = MAG_Z + ARM_R * Math.sin(theta);
      } else if (p.state === "pedestal") {
        p.x = TRANS_X;
        p.y = Y_PLATE + 0.046;
        p.z = MAG_Z;
      }
    }

    // Line states for 3D + ISO 1219 colouring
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
      rot2a: +rot2a.toFixed(3),
      vacKpa: +vacKpa.toFixed(1),
      spool: { ...spool },
      lines,
      lamps,
      io,
      pucks: pucks.map((p) => ({ state: p.state, x: +p.x.toFixed(4), y: +p.y.toFixed(4), z: +p.z.toFixed(4) })),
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
