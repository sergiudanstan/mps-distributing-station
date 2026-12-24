# MPS Distributing Station — FESTO MSD Exp 5 & FabKit pneumatics

[![CI](https://github.com/sergiudanstan/mps-distributing-station/actions/workflows/ci.yml/badge.svg)](https://github.com/sergiudanstan/mps-distributing-station/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/sergiudanstan/mps-distributing-station)](https://github.com/sergiudanstan/mps-distributing-station/releases)

**[Open the interactive simulator](https://sergiudanstan.github.io/mps-distributing-station/)** · [Quick start](#quick-start) · [Simulation runs](#runs) · [Credits and limits](#credits-and-limits)

Interactive browser demo of the **FESTO MPS Distributing Station** (Philadelphia University Mechatronics Systems Design Lab — Experiment 5) built with real **FabKit** 3D library components (`fabkit.dev/components`, `fabkit.dev/catalog`, and FabKit M1): a 8-workpiece **stacking magazine**, **pusher cylinder 1A** (ISO 15552 Ø32 × 50), **180° semi-rotary vane actuator 2A** carrying a **Venturi vacuum suction cup 3V4** (`3V2` ejector + `3A` vacuum switch), **ISO 15407-1 valve manifold (`-QM0`)** fed by a 6.0 bar FRL (`0Z1`), and **Siemens S7-300 PLC (`-KF1`)** with 17 digital I/O channels (`9 DI / 8 DO`).

**Live:** https://sergiudanstan.github.io/mps-distributing-station/

**Engineering Report PDF:** [`docs/FabKit_MPS_Distributing_machine_report.pdf`](./docs/FabKit_MPS_Distributing_machine_report.pdf)

## Quick start

Requires a browser with WebGL; no PLC or pneumatic hardware is required. Serve the existing static files locally:

```sh
python3 -m http.server 8799 --bind 127.0.0.1
```

Open [http://127.0.0.1:8799/](http://127.0.0.1:8799/) or use `Open demo.command` on macOS. Select the nominal run or a fault scenario and inspect the simulated I/O, pneumatic schematic and 3D motion.

## Architecture

```mermaid
flowchart LR
    A[Scenario input] --> B[Simulation state machine]
    B --> C[Simulated I/O and sequence]
    B --> D[Pneumatic diagram]
    B --> E[3D station viewer]
    F[Node.js deterministic tests] --> B
```

## Verification

```sh
npm test
```

The five deterministic tests cover nominal distribution, empty magazine, vacuum leak, swapped-tube fault and simulated E-stop. They validate model behavior only, not a physical emergency-stop circuit or controller.


## Runs

1. **Nominal** — distributes 8 cylindrical workpieces (`D40 × 25 mm`), 2.15 s steady-state cycle, 0 faults.
2. **Empty magazine** — `OPT_PART (I0.5)` is `FALSE`, station waits safely in `S1` with amber stack lamp ON.
3. **Vacuum leak on part 2** — part 1 succeeds; on part 2 vacuum stalls at `-18 kPa`, latching `Timeout in S5 waiting for VAC_OK (3A)` and venting `3V1`.
4. **Swapped tubes T01/T02 on 1A** — commanding retract (`1Y2`) drives `1A` forward, latching `Timeout in S0 (PS1=false, LS1=true)`.
5. **E-Stop mid-cycle** — `-SF1` pressed during `S6` transfer; all solenoids de-energise immediately and red lamp latches.

## Files

- `index.html`, `css/app.css` — layout, warm dark industrial theme, Air / Electrical / P&ID / Explode controls, timeline scrubber.
- `js/sim.js` — pure ES module discrete-time simulator (`FRAME_DT = 0.02 s`) for all 5 runs, pneumatic line states, and 8-puck kinematics.
- `js/data.js` — `1V1`, `2V1`, `3V1` valves, `17` Siemens S7-300 I/O tags (`I0.0–I1.0`, `Q0.0–Q0.7`), `S0–S9` steps, Structured Text listing, part metadata, and 6-question quiz.
- `js/iso.js` — interactive ISO 1219-1 pneumatic diagram (zoom/pan, live spools, coils, piston rod, rotary vane, vacuum gauge) + ISA 5.1 P&ID overview.
- `js/app.js` — Three.js 3D scene loader (`assets/station.glb` + `assets/ports.json`), articulated swivel pivot, dynamic vacuum tube `T06`, raycast click-to-inspect.
- `tools/build_station.py` — assembles `assets/station.glb` and `assets/ports.json` from FabKit library `.glb` parts.
- `tests/run.mjs` — Node.js verification suite covering all 5 simulation runs.

## FabKit catalogue parts used

| Part | Size / Variant | Standard | Source |
|---|---|---|---|
| ISO 15552 cylinder (`1A`) | `32_S50` | ISO 15552 | [catalogue](https://fabkit.dev/component.html?id=cylinder_iso15552&v=32_S50) |
| ISO 15407 valve manifold (`-QM0`) | `18_S4` | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_manifold_iso15407_v2&v=18_S4) |
| ISO 15407 5/2 bistable valve (`1V1`, `2V1`) | `18-D` | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-D) |
| ISO 15407 5/2 monostable valve (`3V1`) | `18-S` | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-S) |
| ISO 15407 blanking plate | `18` | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_blank_plate_v2&v=18) |
| FRL service unit (`0Z1`) | `G1-4` | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=frl_unit_v2&v=G1-4) |
| Flow control elbow | `G1-8-6` | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=flow_control_elbow_v2&v=G1-8-6) |
| Exhaust silencers (`3V3`, `-QM0`) | `G1-8`, `G1-4` | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=silencer_v2&v=G1-4) |
| Semi-rotary vane actuator (`2A`) | `small` | FabKit Catalog | [fabkit.dev/catalog](https://fabkit.dev/catalog) |
| Venturi vacuum ejector (`3V2`) | `small` | FabKit Catalog | [fabkit.dev/catalog](https://fabkit.dev/catalog) |
| Vacuum suction cup (`3V4`) | `small` (D30) | FabKit Catalog | [fabkit.dev/catalog](https://fabkit.dev/catalog) |
| Vacuum pressure switch (`3A`) | `small` | FabKit Catalog | [fabkit.dev/catalog](https://fabkit.dev/catalog) |
| Limit switches (`LS1`, `LS2`, `OPT`) | `small` / `default` | FabKit Catalog | [fabkit.dev/catalog](https://fabkit.dev/catalog) |
| Siemens S7-300 style PLC rack (`-KF1`) | `default` | IEC 61131-3 | [fabkit.dev/catalog](https://fabkit.dev/catalog) |

From FabKit M1: `profile_table_40`, `cylinder_foot_iso15552_32`, `reed_sensor_slot_v2`, `workpiece_puck_D40x25`, `psu_24v_2.5A`, `mcb_C6`, `terminal_strip_2x12`, `button_station_2`, `estop_station_1`, `stack_light_3`.

## Credits and limits

**Educational browser model only.** The simulated PLC listing, state machine, faults, emergency stop and cycle metrics are teaching examples, not verified machine-control software, safety functions, conformity assessment or commissioning instructions. Do not deploy the listing to a physical PLC based on this demo. All numerical results are simulation values.

FabKit M1 machine model and FabKit catalogue parts: © FabKit, https://fabkit.dev, CC BY 4.0. Reference experiment: Philadelphia University — Mechatronics Systems Design Lab, Experiment 5 (`MSD_Exp5.pdf`). Code in this repository: MIT.

Three.js vendor modules: copyright Three.js Authors; MIT (license header retained). FESTO, Siemens and FabKit names identify the reference components; this project is not a manufacturer endorsement.
