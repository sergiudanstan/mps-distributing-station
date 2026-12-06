// FESTO MPS Distributing Station (MSD Experiment 5) — engineering data, I/O, valves, sequence, parts & quiz.

export const VALVES = [
  { id: "v1", tag: "1V1 (-QM1)", name: "5/2 bistable solenoid valve (Pusher 1A)", type: "D", coils: { c14: "1Y1", c12: "1Y2" }, out4: "T02", out2: "T01", act: "cyl1a" },
  { id: "v2", tag: "2V1 (-QM2)", name: "5/2 bistable solenoid valve (Rotary 2A)", type: "D", coils: { c14: "2Y1", c12: "2Y2" }, out4: "T04", out2: "T03", act: "rot2a" },
  { id: "v3", tag: "3V1 (-QM3)", name: "5/2-as-3/2 monostable valve (Vacuum 3V2)", type: "F", coils: { c14: "3Y1", c12: "" }, out4: "T05", out2: "", act: "vac3v4" },
];

export const ACTUATORS = {
  cyl1a: {
    tag: "1A (-MM1)",
    title: "Pusher cylinder: ISO 15552 Ø32 × 50 mm",
    sensors: { ret: "PS1 (I0.0)", ext: "PS2 (I0.1)" },
  },
  rot2a: {
    tag: "2A (-MM2)",
    title: "Semi-rotary vane actuator: 180° swivel arm",
    sensors: { pick: "LS1 (I0.2)", trans: "LS2 (I0.3)" },
  },
  vac3v4: {
    tag: "3V2 / 3V4",
    title: "Venturi vacuum ejector + D30 suction cup",
    sensors: { vac: "3A (I0.4)" },
  },
};

export const PLC_IO = [
  { sym: "PS1", dir: "DI", addr: "I0.0", iec: "-BG1", msd: "1B1", desc: "Pusher 1A retracted (home)" },
  { sym: "PS2", dir: "DI", addr: "I0.1", iec: "-BG2", msd: "1B2", desc: "Pusher 1A extended (eject)" },
  { sym: "LS1", dir: "DI", addr: "I0.2", iec: "-BG3", msd: "2B1", desc: "Swivel arm at magazine (0°)" },
  { sym: "LS2", dir: "DI", addr: "I0.3", iec: "-BG4", msd: "2B2", desc: "Swivel arm at transfer (180°)" },
  { sym: "VAC_OK", dir: "DI", addr: "I0.4", iec: "-BP1", msd: "3A", desc: "Vacuum switch (<= -50 kPa)" },
  { sym: "OPT_PART", dir: "DI", addr: "I0.5", iec: "-BG5", msd: "B4", desc: "Workpiece present in magazine" },
  { sym: "START", dir: "DI", addr: "I0.6", iec: "-SF2.1", msd: "S1", desc: "Start cycle pushbutton (NO)" },
  { sym: "STOP", dir: "DI", addr: "I0.7", iec: "-SF2.2", msd: "S2", desc: "Stop cycle pushbutton (NC)" },
  { sym: "ESTOP_OK", dir: "DI", addr: "I1.0", iec: "-SF1", msd: "E-STOP", desc: "Emergency stop healthy (NC)" },
  { sym: "1Y1", dir: "DO", addr: "Q0.0", iec: "-QM1.14", msd: "1Y1", desc: "1A extend (push workpiece)" },
  { sym: "1Y2", dir: "DO", addr: "Q0.1", iec: "-QM1.12", msd: "1Y2", desc: "1A retract" },
  { sym: "2Y1", dir: "DO", addr: "Q0.2", iec: "-QM2.14", msd: "2Y1", desc: "2A swivel to transfer (180°)" },
  { sym: "2Y2", dir: "DO", addr: "Q0.3", iec: "-QM2.12", msd: "2Y2", desc: "2A swivel to magazine (0°)" },
  { sym: "3Y1", dir: "DO", addr: "Q0.4", iec: "-QM3.14", msd: "3Y1", desc: "Vacuum ejector 3V2 ON" },
  { sym: "LAMP_RUN", dir: "DO", addr: "Q0.5", iec: "-PF1.G", msd: "H1", desc: "Stack light green (running)" },
  { sym: "LAMP_WAIT", dir: "DO", addr: "Q0.6", iec: "-PF1.A", msd: "H2", desc: "Stack light amber (mag empty)" },
  { sym: "LAMP_FLT", dir: "DO", addr: "Q0.7", iec: "-PF1.R", msd: "H3", desc: "Stack light red (fault / E-stop)" },
];

export const IO_NAMES = PLC_IO.map((r) => r.sym);

export const STEPS = [
  { id: "S0", name: "Homing / init", desc: "Retract 1A (1Y2), swivel 2A to magazine 0° (2Y2), vent 3V1; wait for PS1 & LS1." },
  { id: "S1", name: "Wait for start & workpiece", desc: "Wait for START (I0.6) and OPT_PART (I0.5). Amber lamp ON if magazine empty." },
  { id: "S2", name: "Push workpiece out (1Y1)", desc: "Energise 1Y1 (Q0.0) to extend cylinder 1A until PS2 (I0.1)." },
  { id: "S3", name: "Retract pusher (1Y2)", desc: "Energise 1Y2 (Q0.1) to retract 1A back to PS1 (I0.0)." },
  { id: "S4", name: "Swivel to magazine pick (2Y2)", desc: "Confirm swivel arm at magazine 0° (LS1) over ejected workpiece." },
  { id: "S5", name: "Vacuum grip ON (3Y1)", desc: "Energise 3Y1 (Q0.4) -> Venturi 3V2 evacuates cup 3V4 until VAC_OK (3A <= -50 kPa)." },
  { id: "S6", name: "Swivel to transfer 180° (2Y1)", desc: "Energise 2Y1 (Q0.2) to swing workpiece 180° to transfer pedestal until LS2 (I0.3)." },
  { id: "S7", name: "Release vacuum (3Y1 OFF)", desc: "De-energise 3Y1 (Q0.4) to vent cup 3V4 until VAC_OK drops." },
  { id: "S8", name: "Return swivel to 0° (2Y2)", desc: "Energise 2Y2 (Q0.3) to return empty arm to magazine (LS1) and increment count." },
  { id: "S9", name: "Batch complete / idle", desc: "Magazine empty after 8 workpieces distributed; return to S1." },
  { id: "FAULT", name: "Fault / E-stop latched", desc: "All solenoids de-energised; red stack light ON." },
];

export const PLC_PROGRAM = [
  { step: "S0", code: "S0: 1Y2 := TRUE; 2Y2 := TRUE; 3Y1 := FALSE; // Home 1A & 2A" },
  { step: "S0", code: "    IF PS1 AND LS1 THEN step := S1; END_IF;" },
  { step: "S1", code: "S1: LAMP_WAIT := NOT OPT_PART;             // Amber if empty" },
  { step: "S1", code: "    IF RUN_LATCH AND OPT_PART THEN step := S2; END_IF;" },
  { step: "S2", code: "S2: 1Y1 := TRUE; 1Y2 := FALSE;             // Push puck out" },
  { step: "S2", code: "    IF PS2 THEN step := S3; END_IF;" },
  { step: "S3", code: "S3: 1Y1 := FALSE; 1Y2 := TRUE;             // Retract 1A" },
  { step: "S3", code: "    IF PS1 THEN step := S4; END_IF;" },
  { step: "S4", code: "S4: 2Y2 := TRUE;                           // Arm at 0 deg" },
  { step: "S4", code: "    IF LS1 THEN step := S5; END_IF;" },
  { step: "S5", code: "S5: 3Y1 := TRUE;                           // Venturi 3V2 ON" },
  { step: "S5", code: "    IF VAC_OK THEN step := S6; END_IF;" },
  { step: "S6", code: "S6: 2Y1 := TRUE; 2Y2 := FALSE;             // Swivel 180 deg" },
  { step: "S6", code: "    IF LS2 THEN step := S7; END_IF;" },
  { step: "S7", code: "S7: 3Y1 := FALSE;                          // Vent cup 3V4" },
  { step: "S7", code: "    IF NOT VAC_OK THEN step := S8; END_IF;" },
  { step: "S8", code: "S8: 2Y2 := TRUE; 2Y1 := FALSE;             // Return to 0 deg" },
  { step: "S8", code: "    IF LS1 THEN count := count + 1; step := S1; END_IF;" },
  { step: "FAULT", code: "FAULT: 1Y1:=0; 1Y2:=0; 2Y1:=0; 2Y2:=0; 3Y1:=0; LAMP_FLT:=1;" },
];

export const RUNS = [
  { id: "nominal", label: "Nominal — 8 workpieces (2.15 s/cycle)" },
  { id: "empty_mag", label: "Empty magazine — waits in S1 (amber)" },
  { id: "vacuum_leak", label: "Fault: vacuum leak on part 2 (S5 timeout)" },
  { id: "swap_1a", label: "Fault: swapped tubes T01/T02 on 1A (S0 timeout)" },
  { id: "estop_mid", label: "Fault: E-Stop pressed during transfer (S6)" },
];

export const PARTS = {
  table: { tag: "=A0", title: "40x40 T-slot Machine Table", std: "FabKit M1", desc: "1.2 × 0.8 m aluminium profile workstation frame supporting the MPS plate and control rail.", url: "https://fabkit.dev" },
  mps_plate: { tag: "=A1", title: "FESTO MPS Slotted Profile Plate", std: "700 × 350 × 25 mm", desc: "Anodised aluminium T-slot plate (50 mm pitch) carrying all pneumatic modules.", url: "https://fabkit.dev" },
  mag: { tag: "-WG1", title: "Stacking Magazine (8× D40×25)", std: "FESTO MPS", desc: "Gravity-fed acrylic magazine holding up to 8 cylindrical workpieces (D40 × 25 mm, POM/Alu).", url: "https://fabkit.dev" },
  cyl_1a: { tag: "1A (-MM1)", title: "ISO 15552 Pusher Cylinder Ø32 × 50", std: "ISO 15552", desc: "Double-acting pneumatic cylinder ejecting the bottom workpiece from the stacking magazine. 482 N extend at 6 bar.", url: "https://fabkit.dev/component.html?id=cylinder_iso15552&v=32_S50" },
  ps1: { tag: "PS1 (-BG1)", title: "Reed Slot Sensor (1A Retracted)", std: "T-PNP-M8", desc: "24 V DC PNP magnetic cylinder switch wired to S7-300 DI I0.0.", url: "https://fabkit.dev" },
  ps2: { tag: "PS2 (-BG2)", title: "Reed Slot Sensor (1A Extended)", std: "T-PNP-M8", desc: "24 V DC PNP magnetic cylinder switch wired to S7-300 DI I0.1.", url: "https://fabkit.dev" },
  rot_2a: { tag: "2A (-MM2)", title: "Semi-Rotary Vane Actuator 180°", std: "FabKit Catalog", desc: "Pneumatic 180° rotary actuator driving the changer swivel arm between magazine (0°) and transfer pedestal (180°).", url: "https://fabkit.dev/catalog" },
  swivel_arm: { tag: "-MA1", title: "Changer Swivel Arm (R = 115 mm)", std: "FESTO MPS", desc: "Aluminium swivel arm carrying suction cup 3V4 along a 180° arc from magazine pick to downstream pedestal.", url: "https://fabkit.dev" },
  vac_cup_3v4: { tag: "3V4", title: "Vacuum Suction Cup Ø30 mm", std: "FabKit Catalog", desc: "NBR bellows suction cup rated for 49.5 N holding force at -70 kPa (safety factor 59× vs 0.83 N puck).", url: "https://fabkit.dev/catalog" },
  vac_ejector_3v2: { tag: "3V2", title: "Venturi Vacuum Generator", std: "FabKit Catalog", desc: "Compressed-air Venturi ejector generating -75 kPa vacuum on 3V4 when valve 3V1 (3Y1) is energised.", url: "https://fabkit.dev/catalog" },
  vac_switch_3a: { tag: "3A (-BP1)", title: "Vacuum Pressure Switch", std: "FabKit Catalog", desc: "Switches ON at <= -50 kPa (hysteresis 8 kPa) to confirm workpiece grip on S7-300 DI I0.4.", url: "https://fabkit.dev/catalog" },
  vac_silencer_3v3: { tag: "3V3", title: "Exhaust Silencer G1/8", std: "ISO 228-1", desc: "Sintered bronze silencer on Venturi ejector exhaust port.", url: "https://fabkit.dev/component.html?id=silencer_v2&v=G1-8" },
  ls1: { tag: "LS1 (-BG3)", title: "End-Position Switch (0° Magazine)", std: "FabKit Catalog", desc: "Detects swivel arm at 0° magazine pick position (S7-300 DI I0.2).", url: "https://fabkit.dev/catalog" },
  ls2: { tag: "LS2 (-BG4)", title: "End-Position Switch (180° Transfer)", std: "FabKit Catalog", desc: "Detects swivel arm at 180° downstream transfer position (S7-300 DI I0.3).", url: "https://fabkit.dev/catalog" },
  opt_part: { tag: "OPT (-BG5)", title: "Optical Through-Beam Part Sensor", std: "FabKit Catalog", desc: "Detects workpiece presence at bottom of stacking magazine (S7-300 DI I0.5).", url: "https://fabkit.dev/catalog" },
  transfer_pedestal: { tag: "-WG2", title: "Downstream Transfer Pedestal", std: "FESTO MPS", desc: "Handover nest at 180° for the next MPS station (Testing / Processing).", url: "https://fabkit.dev" },
  chute_out: { tag: "-WG2", title: "Inclined Downstream Output Chute (7°)", std: "FESTO MPS", desc: "280 mm anodised aluminium gravity chute with blue guide rails and rubber end-stop queuing up to 6 distributed workpieces.", url: "https://fabkit.dev" },
  vac_tblock: { tag: "-QM4.T", title: "Machined Aluminium Vacuum T-Manifold", std: "ISO 228-1 G1/8", desc: "Distributes Venturi vacuum from 3V2 to pressure switch 3A (top port) and dynamic suction hose T06 (front port).", url: "https://fabkit.dev" },
  cable_duct: { tag: "-WK1", title: "Slotted PVC Wiring Duct", std: "DIN EN 50085", desc: "Routes multipole valve and sensor cables cleanly from the MPS plate to the S7-300 PLC rack.", url: "https://fabkit.dev" },
  din_plc: { tag: "-XD0", title: "Grounded PLC DIN Rail Stand (TS35)", std: "IEC 60715", desc: "Dual-post anodised rail stand carrying the Siemens S7-300 style PLC rack (-KF1).", url: "https://fabkit.dev" },
  rot_2a_shaft: { tag: "2A (-MM2)", title: "Semi-Rotary Actuator Output Shaft & Cam", std: "FabKit RAV 20", desc: "180° cushioned vane output shaft driving the changer swivel arm.", url: "https://fabkit.dev/catalog" },
  frl_0z1: { tag: "0Z1", title: "FRL Service Unit G1/4 (6.0 bar)", std: "ISO 228-1", desc: "Filter-regulator-lubricator with pressure gauge supplying regulated 6.0 bar air to manifold -QM0.", url: "https://fabkit.dev/component.html?id=frl_unit_v2&v=G1-4" },
  manifold_qm0: { tag: "-QM0", title: "ISO 15407-1 Valve Manifold (4-station)", std: "ISO 15407-1", desc: "4-station sub-base manifold carrying 1V1, 2V1, 3V1 and 1 blanking plate.", url: "https://fabkit.dev/component.html?id=valve_manifold_iso15407_v2&v=18_S4" },
  v1: { tag: "1V1 (-QM1)", title: "5/2 Bistable Solenoid Valve", std: "ISO 15407-1 18-D", desc: "Drives pusher cylinder 1A via coils 1Y1 (extend) and 1Y2 (retract).", url: "https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-D" },
  v2: { tag: "2V1 (-QM2)", title: "5/2 Bistable Solenoid Valve", std: "ISO 15407-1 18-D", desc: "Drives 180° rotary actuator 2A via coils 2Y1 (transfer) and 2Y2 (magazine).", url: "https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-D" },
  v3: { tag: "3V1 (-QM3)", title: "5/2-as-3/2 Monostable Valve", std: "ISO 15407-1 18-S", desc: "Spring-return solenoid valve supplying Venturi ejector 3V2 when coil 3Y1 is ON.", url: "https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-S" },
  plc_kf1: { tag: "-KF1", title: "Siemens S7-300 Style PLC Rack", std: "IEC 61131-3", desc: "16 DI / 16 DO rack running the 10-step MPS Distributing sequence (9 DI, 8 DO used).", url: "https://fabkit.dev/catalog" },
  psu_tb1: { tag: "-TB1", title: "24 V DC Power Supply (2.5 A)", std: "FabKit M1", desc: "Supplies 24 V DC control power; steady load 0.706 A (28.2% of capacity).", url: "https://fabkit.dev" },
  buttons_sf2: { tag: "-SF2", title: "START / STOP Operator Box", std: "FabKit M1", desc: "Start (I0.6 NO) and Stop (I0.7 NC) pushbuttons on table front.", url: "https://fabkit.dev" },
  estop_sf1: { tag: "-SF1", title: "Emergency Stop Mushroom Button", std: "ISO 13850", desc: "NC E-stop contact (I1.0); cuts solenoid outputs immediately on trip.", url: "https://fabkit.dev" },
  stack_pf1: { tag: "-PF1", title: "3-Colour Signal Tower", std: "FabKit M1", desc: "Green = Running (Q0.5), Amber = Magazine Empty (Q0.6), Red = Fault/E-Stop (Q0.7).", url: "https://fabkit.dev" },
};

export const QUIZ = [
  { q: "Which PLC output energises the Venturi vacuum generator 3V2 to grip a workpiece?", opts: ["1Y1 (Q0.0)", "2Y1 (Q0.2)", "3Y1 (Q0.4)", "2Y2 (Q0.3)"], ans: 2, why: "Solenoid 3Y1 (Q0.4) shifts monostable valve 3V1, supplying compressed air to Venturi ejector 3V2." },
  { q: "Why are 1V1 and 2V1 5/2 bistable (double-solenoid) valves instead of monostable?", opts: ["They hold last position if power drops momentarily", "They generate vacuum", "They regulate pressure to 6 bar", "They count workpieces"], ans: 0, why: "Double-solenoid bistable valves keep their spool state until the opposite coil is pulsed." },
  { q: "What happens in Step S1 if OPT_PART (I0.5) is FALSE?", opts: ["Cylinder 1A extends anyway", "Station waits in S1 with amber lamp Q0.6 ON", "E-stop latches", "2A spins continuously"], ans: 1, why: "With an empty magazine, the PLC waits safely in S1 and lights the amber stack lamp (LAMP_WAIT)." },
  { q: "What vacuum threshold does switch 3A (I0.4) require to confirm grip?", opts: ["+6.0 bar", "0 kPa", "<= -50 kPa", "-5 kPa"], ans: 2, why: "Vacuum switch 3A triggers VAC_OK (I0.4) once cup pressure drops to -50 kPa or below." },
  { q: "If tubes T01 and T02 on cylinder 1A are accidentally swapped, what occurs?", opts: ["1A drives the wrong way and S0 times out waiting for PS1", "Vacuum increases", "2A rotates 360°", "Nothing changes"], ans: 0, why: "Commanding retract (1Y2) drives 1A forward into PS2 instead of PS1, latching a timeout fault in S0." },
  { q: "How many Siemens S7-300 digital I/O channels does the Distributing Station use?", opts: ["4 DI / 4 DO", "9 DI / 8 DO (17 total)", "16 DI / 16 DO", "2 DI / 2 DO"], ans: 1, why: "9 digital inputs (I0.0–I1.0) and 8 digital outputs (Q0.0–Q0.7) are mapped in MSD Experiment 5." },
];
