/* BotArena engine — pure, deterministic, no DOM, no network.
   Classic script for file:// use; also require()-able in Node for tests. */
(function (global) {
  'use strict';

  var ORDERS_PER_DUEL = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;
  var MIN_SIZE = 1, MAX_SIZE = 5;
  var MIN_CEILING = 8, MAX_CEILING = 28;

  /* ---------- seeded PRNG (mulberry32) ---------- */
  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    str = String(str);
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(seedInt) {
    var a = seedInt >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rngFor(seed, salt) { return mulberry32(hashSeed(String(seed) + '::' + salt)); }

  /* ---------- order sequence ---------- */
  function generateOrders(seed) {
    var rng = rngFor(seed, 'orders');
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      var size = MIN_SIZE + Math.floor(rng() * (MAX_SIZE - MIN_SIZE + 1));
      var ceiling = MIN_CEILING + Math.floor(rng() * (MAX_CEILING - MIN_CEILING + 1));
      orders.push({ index: i, size: size, ceiling: ceiling, cost: size * COST_PER_UNIT });
    }
    return orders;
  }

  /* ---------- bid validity ----------
     Valid iff: integer, > cost (3/unit), <= ceiling, capacity >= size.
     Returns {valid, reason}. A pass is bid === null. */
  function validateBid(bid, order, capacityLeft) {
    if (bid === null || bid === undefined) return { valid: false, pass: true, reason: 'pass' };
    if (typeof bid !== 'number' || !isFinite(bid) || Math.floor(bid) !== bid)
      return { valid: false, pass: false, reason: 'not an integer bid' };
    if (capacityLeft < order.size)
      return { valid: false, pass: false, reason: 'not enough capacity (' + capacityLeft + ' < ' + order.size + ')' };
    if (bid <= order.cost)
      return { valid: false, pass: false, reason: 'bid ' + bid + ' not above cost ' + order.cost };
    if (bid > order.ceiling)
      return { valid: false, pass: false, reason: 'bid ' + bid + ' above ceiling ' + order.ceiling };
    return { valid: true, pass: false, reason: 'valid' };
  }

  /* ---------- built-in bots ----------
     Interface: bid(state) -> integer bid | null (pass).
     state = { orderIndex, ordersLeft, size, ceiling, cost, costPerUnit,
               capacityLeft, seat, leg, rng }
     rng is a seeded PRNG stream unique to this bot+leg: use it (never
     Math.random) and your bot stays deterministic. */
  function canBid(s) { return s.capacityLeft >= s.size && s.ceiling > s.cost; }

  var BOTS = [
    {
      id: 'sprint', name: 'Sprint', tagline: 'Low bids, maximum volume',
      blurb: 'Bids barely above cost on everything it can carry. Wins almost every contested order, earns little per win, and burns its 24 capacity early — the tail of the order book goes to whoever waited.',
      versions: {
        v1: { note: 'small orders (size ≤ 3), cost + 20% of margin', bid: function (s) {
          if (!canBid(s) || s.size > 3) return null;
          return Math.min(s.ceiling, s.cost + Math.max(1, Math.round((s.ceiling - s.cost) * 0.2)));
        } },
        v2: { note: 'cost + 2, skips size-5 orders', bid: function (s) {
          if (!canBid(s) || s.size >= 5) return null;
          return Math.min(s.ceiling, s.cost + 2);
        } }
      }
    },
    {
      id: 'marge', name: 'Marge', tagline: 'Margin or nothing',
      blurb: 'Only plays when the ceiling leaves real margin, then bids close to the ceiling. Loses most contests, but every win pays.',
      versions: {
        v1: { note: 'plays only if ceiling − cost ≥ 12, bids ceiling − 1', bid: function (s) {
          if (!canBid(s) || s.ceiling - s.cost < 12) return null;
          return s.ceiling - 1;
        } },
        v2: { note: 'plays if ceiling − cost ≥ 5, bids ceiling − 4', bid: function (s) {
          if (!canBid(s) || s.ceiling - s.cost < 5) return null;
          return Math.max(s.cost + 1, s.ceiling - 4);
        } }
      }
    },
    {
      id: 'taktik', name: 'Taktik', tagline: 'Reads capacity vs. orders left',
      blurb: 'Compares remaining capacity with orders left: hoards capacity when it is scarce relative to the orders still coming, dumps it cheap near the end.',
      versions: {
        v1: { note: 'scarcity-aware markup, endgame dump', bid: function (s) {
          if (!canBid(s)) return null;
          var margin = s.ceiling - s.cost;
          var scarcity = s.capacityLeft / Math.max(1, s.ordersLeft); // capacity per remaining order
          if (s.ordersLeft <= 4 && s.capacityLeft >= s.size)
            return Math.min(s.ceiling, s.cost + Math.max(1, Math.round(margin * 0.3))); // dump
          if (scarcity < 1.2 && margin / s.size < 4) return null;               // hoard for fat orders
          var markup = Math.max(2, Math.round(margin * (scarcity < 1.2 ? 0.7 : 0.5)));
          return Math.min(s.ceiling, s.cost + markup);
        } },
        v2: { note: 'tighter hoarding, greedier markup', bid: function (s) {
          if (!canBid(s)) return null;
          var margin = s.ceiling - s.cost;
          var scarcity = s.capacityLeft / Math.max(1, s.ordersLeft);
          if (s.ordersLeft <= 3 && s.capacityLeft >= s.size) return s.cost + 1;
          if (scarcity < 1.1 && margin < 8) return null;
          var markup = scarcity < 1.1 ? Math.max(3, Math.round(margin * 0.6))
                     : Math.max(1, Math.round(margin * 0.4));
          return Math.min(s.ceiling, s.cost + markup);
        } }
      }
    },
    {
      id: 'zufall', name: 'Zufall-fix', tagline: 'Seeded chaos, fully replayable',
      blurb: 'Bids a seeded-random valid price or passes. Looks reckless, but the seed fixes every throw — replay it and it throws identically.',
      versions: {
        v1: { note: 'skips thin orders, seeded bid across lower 60% of margin', bid: function (s) {
          if (!canBid(s) || (s.ceiling - s.cost) / s.size < 3) return null;
          if (s.rng() < 0.05) return null;
          return s.cost + 1 + Math.floor(s.rng() * Math.max(1, Math.floor((s.ceiling - s.cost) * 0.6)));
        } },
        v2: { note: '10% pass, bids in lower half', bid: function (s) {
          if (!canBid(s)) return null;
          if (s.rng() < 0.1) return null;
          var span = Math.max(1, Math.floor((s.ceiling - s.cost) / 2));
          return s.cost + 1 + Math.floor(s.rng() * span);
        } }
      }
    },
    {
      id: 'sniper', name: 'Sniper', tagline: 'Waits for the fat orders',
      blurb: 'Ignores small orders, strikes only on size ≥ 4 or fat margins. Saves all 24 capacity for orders worth carrying.',
      versions: {
        v1: { note: 'size ≥ 4 or margin ≥ 12, bids cost + 45% of margin', bid: function (s) {
          if (!canBid(s)) return null;
          if (s.size < 4 && s.ceiling - s.cost < 12) return null;
          return Math.min(s.ceiling, s.cost + Math.max(2, Math.round((s.ceiling - s.cost) * 0.45)));
        } },
        v2: { note: 'size ≥ 3 and margin ≥ 6, bids cost + 35% of margin', bid: function (s) {
          if (!canBid(s)) return null;
          if (s.size < 3 || s.ceiling - s.cost < 6) return null;
          return Math.min(s.ceiling, s.cost + Math.max(2, Math.round((s.ceiling - s.cost) * 0.35)));
        } }
      }
    }
  ];

  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return null;
  }
  /* A "fighter" is {botId, version, name, bid} — built-in or custom. */
  function fighter(botId, version) {
    var bot = botById(botId);
    if (!bot) throw new Error('unknown bot: ' + botId);
    version = version || 'v1';
    if (!bot.versions[version]) throw new Error('unknown version ' + version + ' for ' + botId);
    return { botId: botId, version: version, name: bot.name + ' ' + version, bid: bot.versions[version].bid };
  }
  function customFighter(name, bidFn) {
    if (typeof bidFn !== 'function') throw new Error('custom bot needs a bid function');
    return { botId: 'custom', version: '-', name: name || 'Custom', bid: bidFn };
  }

  /* ---------- one leg: 30 orders, fixed seats ---------- */
  function runLeg(orders, seat0, seat1, seed, legIndex) {
    var fighters = [seat0, seat1];
    var capacity = [START_CAPACITY, START_CAPACITY];
    var score = [0, 0];
    var rngs = fighters.map(function (f, seat) {
      return rngFor(seed, 'bot:' + f.botId + ':' + f.version + ':leg' + legIndex + ':seat' + seat);
    });
    var entries = orders.map(function (order, i) {
      var bids = [], checks = [];
      for (var seat = 0; seat < 2; seat++) {
        var state = {
          orderIndex: i, ordersLeft: ORDERS_PER_DUEL - i,
          size: order.size, ceiling: order.ceiling,
          cost: order.cost, costPerUnit: COST_PER_UNIT,
          capacityLeft: capacity[seat], seat: seat, leg: legIndex,
          rng: rngs[seat]
        };
        var bid;
        try { bid = fighters[seat].bid(state); } catch (e) { bid = null; }
        bids.push(bid === undefined ? null : bid);
        checks.push(validateBid(bids[seat], order, capacity[seat]));
      }
      var winner = -1, why;
      if (checks[0].valid && checks[1].valid) {
        if (bids[0] < bids[1]) { winner = 0; why = 'lower bid (' + bids[0] + ' < ' + bids[1] + ')'; }
        else if (bids[1] < bids[0]) { winner = 1; why = 'lower bid (' + bids[1] + ' < ' + bids[0] + ')'; }
        else { winner = 0; why = 'equal bids (' + bids[0] + ') — seat priority to seat 0'; }
      } else if (checks[0].valid) { winner = 0; why = 'only valid bid'; }
      else if (checks[1].valid) { winner = 1; why = 'only valid bid'; }
      else why = 'no valid bid — order unfilled';

      var profit = 0;
      if (winner >= 0) {
        profit = bids[winner] - order.cost;
        capacity[winner] -= order.size;
        score[winner] += profit;
      }
      return {
        leg: legIndex, orderIndex: i, size: order.size, ceiling: order.ceiling, cost: order.cost,
        bids: bids.slice(),
        bidNotes: [checks[0].reason, checks[1].reason],
        winnerSeat: winner, why: why, profit: profit,
        capacityAfter: capacity.slice(), scoreAfter: score.slice()
      };
    });
    return { entries: entries, score: score, capacityLeft: capacity };
  }

  /* ---------- a duel: same 30 orders twice, seats swapped ---------- */
  function runDuel(fighterA, fighterB, seed) {
    seed = String(seed);
    var orders = generateOrders(seed);
    var leg1 = runLeg(orders, fighterA, fighterB, seed, 0); // A seat 0
    var leg2 = runLeg(orders, fighterB, fighterA, seed, 1); // B seat 0
    var totalA = leg1.score[0] + leg2.score[1];
    var totalB = leg1.score[1] + leg2.score[0];
    var log = {
      format: 'botarena-duel/1',
      seed: seed,
      bots: [
        { botId: fighterA.botId, version: fighterA.version, name: fighterA.name },
        { botId: fighterB.botId, version: fighterB.version, name: fighterB.name }
      ],
      orders: orders,
      legs: [leg1, leg2],
      totals: [totalA, totalB],
      result: totalA > totalB ? 'A' : totalB > totalA ? 'B' : 'draw'
    };
    log.hash = duelHash(log);
    return log;
  }

  /* Canonical hash of everything that defines the duel outcome. */
  function duelHash(log) {
    var parts = [log.seed, log.bots[0].botId + '@' + log.bots[0].version,
                 log.bots[1].botId + '@' + log.bots[1].version];
    log.legs.forEach(function (leg) {
      leg.entries.forEach(function (e) {
        parts.push(e.size + '/' + e.ceiling + ':' + e.bids[0] + ',' + e.bids[1] +
                   '>' + e.winnerSeat + '+' + e.profit);
      });
    });
    parts.push(log.totals[0] + '-' + log.totals[1]);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57, s = parts.join('|');
    for (var i = 0; i < s.length; i++) {
      var ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ('0000000' + (h2 >>> 0).toString(16)).slice(-8) + ('0000000' + (h1 >>> 0).toString(16)).slice(-8);
  }

  /* ---------- import validation ---------- */
  function validateLog(obj) {
    var errors = [];
    if (!obj || typeof obj !== 'object') return { ok: false, errors: ['not a JSON object'] };
    if (obj.format !== 'botarena-duel/1') errors.push('format must be "botarena-duel/1"');
    if (typeof obj.seed !== 'string' || !obj.seed) errors.push('seed missing');
    if (!Array.isArray(obj.bots) || obj.bots.length !== 2) errors.push('bots must list exactly 2 bots');
    if (!Array.isArray(obj.orders) || obj.orders.length !== ORDERS_PER_DUEL)
      errors.push('orders must contain exactly ' + ORDERS_PER_DUEL + ' orders');
    else obj.orders.forEach(function (o, i) {
      if (!(o.size >= MIN_SIZE && o.size <= MAX_SIZE)) errors.push('order ' + i + ': size out of range');
      if (!(o.ceiling >= MIN_CEILING && o.ceiling <= MAX_CEILING)) errors.push('order ' + i + ': ceiling out of range');
    });
    if (!Array.isArray(obj.legs) || obj.legs.length !== 2) errors.push('legs must contain exactly 2 legs');
    else obj.legs.forEach(function (leg, li) {
      if (!leg || !Array.isArray(leg.entries) || leg.entries.length !== ORDERS_PER_DUEL)
        errors.push('leg ' + li + ': must contain ' + ORDERS_PER_DUEL + ' entries');
    });
    if (!Array.isArray(obj.totals) || obj.totals.length !== 2) errors.push('totals must be [A, B]');
    if (errors.length) return { ok: false, errors: errors };
    /* Re-derive totals + hash from entries; reject tampered/inconsistent logs. */
    var totals = [0, 0];
    obj.legs.forEach(function (leg, li) {
      leg.entries.forEach(function (e) {
        if (e.winnerSeat === 0 || e.winnerSeat === 1) {
          var botIdx = li === 0 ? e.winnerSeat : 1 - e.winnerSeat;
          totals[botIdx] += e.profit || 0;
        }
      });
    });
    if (totals[0] !== obj.totals[0] || totals[1] !== obj.totals[1])
      errors.push('totals do not match entries (recomputed ' + totals.join('-') + ')');
    if (obj.hash && duelHash(obj) !== obj.hash)
      errors.push('hash mismatch — log was altered after the duel');
    return { ok: errors.length === 0, errors: errors };
  }

  /* ---------- round-robin leaderboard ---------- */
  function roundRobin(baseSeed, seedsPerPair) {
    seedsPerPair = seedsPerPair || 5;
    var table = {};
    BOTS.forEach(function (b) {
      table[b.id] = { botId: b.id, name: b.name, played: 0, won: 0, drawn: 0, lost: 0,
                      points: 0, scoreFor: 0, scoreAgainst: 0 };
    });
    var duels = [];
    for (var i = 0; i < BOTS.length; i++) for (var j = i + 1; j < BOTS.length; j++) {
      for (var s = 0; s < seedsPerPair; s++) {
        var seed = String(baseSeed) + '-' + s;
        /* both seat assignments, as specified */
        [[BOTS[i].id, BOTS[j].id], [BOTS[j].id, BOTS[i].id]].forEach(function (pair) {
          var log = runDuel(fighter(pair[0]), fighter(pair[1]), seed);
          duels.push(log);
          var ra = table[pair[0]], rb = table[pair[1]];
          ra.played++; rb.played++;
          ra.scoreFor += log.totals[0]; ra.scoreAgainst += log.totals[1];
          rb.scoreFor += log.totals[1]; rb.scoreAgainst += log.totals[0];
          if (log.result === 'A') { ra.won++; rb.lost++; ra.points += 3; }
          else if (log.result === 'B') { rb.won++; ra.lost++; rb.points += 3; }
          else { ra.drawn++; rb.drawn++; ra.points += 1; rb.points += 1; }
        });
      }
    }
    var rows = Object.keys(table).map(function (k) {
      var r = table[k];
      r.avgScore = r.played ? Math.round((r.scoreFor / r.played) * 10) / 10 : 0;
      return r;
    }).sort(function (a, b) {
      return b.points - a.points || b.avgScore - a.avgScore || a.name.localeCompare(b.name);
    });
    return { rows: rows, duels: duels };
  }

  /* ---------- version comparison ---------- */
  function compareVersions(botId, versionX, versionY, opponentIds, baseSeed, seedCount) {
    seedCount = seedCount || 5;
    var perOpponent = [], changed = [];
    var totalX = 0, totalY = 0, winsX = 0, winsY = 0, drawsX = 0, drawsY = 0;
    opponentIds.forEach(function (oppId) {
      var row = { opponent: botById(oppId).name, scoreX: 0, scoreY: 0, oppVsX: 0, oppVsY: 0 };
      for (var s = 0; s < seedCount; s++) {
        var seed = String(baseSeed) + '-' + s;
        var dx = runDuel(fighter(botId, versionX), fighter(oppId), seed);
        var dy = runDuel(fighter(botId, versionY), fighter(oppId), seed);
        row.scoreX += dx.totals[0]; row.oppVsX += dx.totals[1];
        row.scoreY += dy.totals[0]; row.oppVsY += dy.totals[1];
        if (dx.result === 'A') winsX++; else if (dx.result === 'draw') drawsX++;
        if (dy.result === 'A') winsY++; else if (dy.result === 'draw') drawsY++;
        for (var leg = 0; leg < 2; leg++) for (var k = 0; k < ORDERS_PER_DUEL; k++) {
          var ex = dx.legs[leg].entries[k], ey = dy.legs[leg].entries[k];
          /* outcome from the compared bot's perspective */
          var seatX = leg === 0 ? 0 : 1;
          var outX = ex.winnerSeat === seatX ? '+' + ex.profit : ex.winnerSeat === -1 ? 'unfilled' : 'lost';
          var outY = ey.winnerSeat === seatX ? '+' + ey.profit : ey.winnerSeat === -1 ? 'unfilled' : 'lost';
          if (outX !== outY || ex.bids[seatX] !== ey.bids[seatX]) {
            changed.push({ opponent: row.opponent, seed: seed, leg: leg + 1, order: k + 1,
              size: ex.size, ceiling: ex.ceiling,
              bidX: ex.bids[seatX], bidY: ey.bids[seatX], outcomeX: outX, outcomeY: outY });
          }
        }
      }
      totalX += row.scoreX; totalY += row.scoreY;
      perOpponent.push(row);
    });
    return { botId: botId, versionX: versionX, versionY: versionY,
             perOpponent: perOpponent, totalX: totalX, totalY: totalY,
             winsX: winsX, winsY: winsY, drawsX: drawsX, drawsY: drawsY, changed: changed };
  }

  var api = {
    ORDERS_PER_DUEL: ORDERS_PER_DUEL, START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT, BOTS: BOTS, botById: botById,
    fighter: fighter, customFighter: customFighter,
    generateOrders: generateOrders, validateBid: validateBid,
    runLeg: runLeg, runDuel: runDuel, duelHash: duelHash,
    validateLog: validateLog, roundRobin: roundRobin, compareVersions: compareVersions,
    rngFor: rngFor
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BotArena = api;
})(typeof window !== 'undefined' ? window : globalThis);
