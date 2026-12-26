/* Run: node tests/engine.test.js */
'use strict';
const assert = require('node:assert');
const E = require('../game/engine.js');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; console.log('ok -', msg); };

/* order generation bounds */
for (const seed of ['a', 'demo-42', '12345']) {
  const orders = E.generateOrders(seed);
  ok(orders.length === 30, `30 orders for seed ${seed}`);
  ok(orders.every(o => o.size >= 1 && o.size <= 5), 'sizes in 1..5');
  ok(orders.every(o => o.ceiling >= 8 && o.ceiling <= 28), 'ceilings in 8..28');
  ok(orders.every(o => o.cost === o.size * 3), 'cost = 3/unit');
}

/* determinism: same seed + bots = identical log + hash */
const d1 = E.runDuel(E.fighter('taktik'), E.fighter('zufall'), 'demo-42');
const d2 = E.runDuel(E.fighter('taktik'), E.fighter('zufall'), 'demo-42');
ok(JSON.stringify(d1) === JSON.stringify(d2), 'same seed twice = identical duel log');
ok(d1.hash === d2.hash && /^[0-9a-f]{16}$/.test(d1.hash), 'identical 16-hex hash: ' + d1.hash);
const d3 = E.runDuel(E.fighter('taktik'), E.fighter('zufall'), 'demo-43');
ok(d3.hash !== d1.hash, 'different seed = different hash');

/* validity rules */
const order = { size: 2, ceiling: 20, cost: 6 };
ok(E.validateBid(null, order, 24).pass, 'null = pass');
ok(!E.validateBid(6, order, 24).valid, 'bid == cost invalid');
ok(!E.validateBid(5, order, 24).valid, 'bid below cost invalid');
ok(!E.validateBid(21, order, 24).valid, 'bid above ceiling invalid');
ok(E.validateBid(20, order, 24).valid, 'bid == ceiling valid');
ok(E.validateBid(7, order, 24).valid, 'bid cost+1 valid');
ok(!E.validateBid(10, order, 1).valid, 'insufficient capacity invalid');
ok(!E.validateBid(10.5, order, 24).valid, 'non-integer invalid');
ok(!E.validateBid('10', order, 24).valid, 'string bid invalid');

/* tie -> seat priority; seat swap makes mirror match a draw */
const mirror = E.runDuel(E.fighter('sprint'), E.fighter('sprint'), 'mirror-1');
ok(mirror.result === 'draw' && mirror.totals[0] === mirror.totals[1],
   `mirror match draws ${mirror.totals.join('-')} (seat priority cancels over swap)`);
const tieLeg = E.runLeg([{ index: 0, size: 1, ceiling: 20, cost: 3 }],
  E.customFighter('X', () => 10), E.customFighter('Y', () => 10), 't', 0);
ok(tieLeg.entries[0].winnerSeat === 0, 'equal bids -> seat 0 wins');

/* capacity + profit accounting across a full duel */
for (const leg of d1.legs) {
  let cap = [24, 24], score = [0, 0];
  for (const e of leg.entries) {
    if (e.winnerSeat >= 0) {
      cap[e.winnerSeat] -= e.size;
      score[e.winnerSeat] += e.bids[e.winnerSeat] - e.cost;
      ok(e.profit === e.bids[e.winnerSeat] - e.cost, 'profit = bid - cost');
    }
    assert.deepStrictEqual(e.capacityAfter, cap);
    assert.deepStrictEqual(e.scoreAfter, score);
    ok(cap[0] >= 0 && cap[1] >= 0, 'capacity never negative');
  }
}
ok(d1.totals[0] === d1.legs[0].score[0] + d1.legs[1].score[1], 'total A = leg1 seat0 + leg2 seat1');
ok(d1.totals[1] === d1.legs[0].score[1] + d1.legs[1].score[0], 'total B = leg1 seat1 + leg2 seat0');

/* pass / invalid / exhausted bots never crash the engine */
const chaos = E.runDuel(
  E.customFighter('Passer', () => null),
  E.customFighter('Broken', () => 9999), 'chaos-1');
ok(chaos.totals[0] === 0 && chaos.totals[1] === 0 && chaos.result === 'draw',
   'pass vs invalid bid = 0-0 draw, all orders unfilled');
const thrower = E.runDuel(E.customFighter('Boom', () => { throw new Error('x'); }),
  E.fighter('sprint'), 'chaos-2');
ok(thrower.totals[0] === 0, 'throwing bot treated as pass');

/* import validation */
ok(E.validateLog(d1).ok, 'own exported log validates');
const tampered = JSON.parse(JSON.stringify(d1)); tampered.totals[0] += 5;
ok(!E.validateLog(tampered).ok, 'tampered totals rejected');
const tampered2 = JSON.parse(JSON.stringify(d1)); tampered2.legs[0].entries[0].profit += 1;
ok(!E.validateLog(tampered2).ok, 'tampered entry rejected (totals/hash)');
ok(!E.validateLog({ format: 'nope' }).ok, 'wrong format rejected');
ok(!E.validateLog(null).ok, 'null rejected');

/* leaderboard + version comparison shapes */
const rr = E.roundRobin('arena-1', 5);
ok(rr.rows.length === 5 && rr.rows.every(r => r.played === 40),
   'round-robin: 5 bots x 40 duels (pairs x both seats x 5 seeds)');
ok(rr.rows.every(r => r.points === r.won * 3 + r.drawn), 'league points = 3W + 1D');
const cmp = E.compareVersions('taktik', 'v1', 'v2', ['sprint', 'marge', 'sniper'], 'cmp-1', 5);
ok(cmp.perOpponent.length === 3 && cmp.changed.length > 0,
   `version compare: 3 opponents, ${cmp.changed.length} changed orders listed`);

console.log(`\nAll ${n} checks passed.`);
