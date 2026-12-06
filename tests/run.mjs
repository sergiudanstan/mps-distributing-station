import assert from "node:assert/strict";
import { simulate } from "../js/sim.js";

// 1. Nominal run: 8 workpieces distributed, no faults
const nom = simulate("nominal");
assert.equal(nom.meta.distributed, 8, "nominal should distribute 8 workpieces");
assert.equal(nom.meta.finalStep, "S9", "nominal should finish in S9");
assert.equal(nom.meta.fault, null, "nominal should have no fault");
console.log(`PASS nominal: ${nom.meta.distributed} distributed in ${nom.meta.duration}s`);

// 2. Empty magazine: waits in S1 with amber lamp ON
const empty = simulate("empty_mag");
assert.equal(empty.meta.distributed, 0);
assert.equal(empty.meta.finalStep, "S1");
assert.equal(empty.frames[empty.frames.length - 1].lamps.a, true, "amber lamp should be ON in empty_mag");
console.log("PASS empty_mag: waits in S1 with amber lamp");

// 3. Vacuum leak: part 1 succeeds, part 2 latches S5 timeout
const vac = simulate("vacuum_leak");
assert.equal(vac.meta.distributed, 1);
assert.equal(vac.meta.finalStep, "FAULT");
assert.match(vac.meta.fault, /S5/);
console.log(`PASS vacuum_leak: ${vac.meta.fault}`);

// 4. Swapped 1A tubes: latches S0 timeout
const swap = simulate("swap_1a");
assert.equal(swap.meta.finalStep, "FAULT");
assert.match(swap.meta.fault, /S0/);
console.log(`PASS swap_1a: ${swap.meta.fault}`);

// 5. E-stop mid-cycle: latches FAULT and drops all solenoids
const estop = simulate("estop_mid");
assert.equal(estop.meta.finalStep, "FAULT");
const lastIo = estop.frames[estop.frames.length - 1].io;
assert.equal(lastIo["1Y1"] || lastIo["1Y2"] || lastIo["2Y1"] || lastIo["2Y2"] || lastIo["3Y1"], false, "all solenoids must be OFF on E-stop");
console.log(`PASS estop_mid: ${estop.meta.fault}`);

console.log("ALL 5 SIMULATION CHECKS PASSED");
