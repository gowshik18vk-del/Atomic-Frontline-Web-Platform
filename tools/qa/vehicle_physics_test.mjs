import assert from 'node:assert/strict';
import { constrainTireForces } from '../../src/game/VehiclePhysics.js';

const out = {};
assert.equal(constrainTireForces(3, 4, 2, out), out, 'reuse the caller-provided result object');
assert.ok(Math.abs(Math.hypot(out.longitudinal, out.lateral) - 2) < 1e-10, 'combined force stays inside the tire friction circle');
assert.ok(Math.abs(out.longitudinal - 1.2) < 1e-10, 'longitudinal force keeps its direction');
assert.ok(Math.abs(out.lateral - 1.6) < 1e-10, 'lateral force keeps its direction');

constrainTireForces(0.3, 0.4, 2, out);
assert.equal(out.longitudinal, 0.3, 'forces below the limit are unchanged');
assert.equal(out.lateral, 0.4, 'forces below the limit are unchanged');

constrainTireForces(3, 4, 0, out);
assert.deepEqual(out, { longitudinal: 0, lateral: 0 }, 'zero normal load produces no tire force');

constrainTireForces(Number.NaN, 4, 2, out);
assert.deepEqual(out, { longitudinal: 0, lateral: 2 }, 'invalid force input cannot escape the grip limit');

console.log('PASS surface-aware combined-slip tire force tests');
