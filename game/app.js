/* BotArena UI — classic script, file:// safe, no network. */
(function () {
  'use strict';
  var E = window.BotArena;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  /* ---------- pickers ---------- */
  function fighterOptions(sel, withVersions) {
    sel.innerHTML = E.BOTS.map(function (b) {
      if (!withVersions) return '<option value="' + b.id + '">' + b.name + '</option>';
      return Object.keys(b.versions).map(function (v) {
        return '<option value="' + b.id + ':' + v + '">' + b.name + ' ' + v + '</option>';
      }).join('');
    }).join('');
  }
  ['arena-a', 'arena-b', 'replay-a', 'replay-b'].forEach(function (id) { fighterOptions($(id), true); });
  ['ver-bot', 'ver-opp1', 'ver-opp2', 'ver-opp3'].forEach(function (id) { fighterOptions($(id), false); });
  function parseFighter(v) { var p = v.split(':'); return E.fighter(p[0], p[1] || 'v1'); }
  function botMeta(fighterRef) { return E.botById(fighterRef.botId) || { tagline: '', blurb: '' }; }

  /* ---------- shared duel board ----------
     step = number of revealed orders, 0..60 (30 per leg). */
  function entryAt(log, step) { // step 1..60 -> entry
    var leg = step <= 30 ? 0 : 1;
    return log.legs[leg].entries[(step - 1) % 30];
  }
  function stateAt(log, step) {
    /* scores/capacity in A/B perspective after `step` revealed orders */
    var score = [0, 0], cap = [E.START_CAPACITY, E.START_CAPACITY];
    for (var s = 1; s <= step; s++) {
      var e = entryAt(log, s);
      if (e.winnerSeat !== -1) score[e.leg === 0 ? e.winnerSeat : 1 - e.winnerSeat] += e.profit;
      var aSeat = e.leg === 0 ? 0 : 1;
      cap[0] = e.capacityAfter[aSeat];
      cap[1] = e.capacityAfter[1 - aSeat];
    }
    return { score: score, cap: cap };
  }

  function bidBox(log, step, botIdx) {
    if (step === 0) return '<div class="bidbox"><div class="blabel">sealed bid</div>' +
      '<div class="bvalue">?</div><div class="bnote">press play or step</div></div>';
    var e = entryAt(log, step);
    var seat = e.leg === 0 ? botIdx : 1 - botIdx;
    var bid = e.bids[seat], note = e.bidNotes[seat];
    var won = e.winnerSeat === seat, lost = e.winnerSeat !== -1 && !won;
    var label = bid === null ? 'PASS' : bid;
    var sub = won ? 'wins · profit +' + e.profit : note === 'valid' ? 'valid, but beaten' : note;
    return '<div class="bidbox reveal' + (won ? ' won' : lost ? ' lost' : '') + '">' +
      '<div class="blabel">bid · seat ' + seat + '</div><div class="bvalue">' + label + '</div>' +
      '<div class="bnote">' + esc(sub) + '</div></div>';
  }

  function strip(log, step) {
    var html = '';
    for (var leg = 0; leg < 2; leg++) {
      html += '<div class="strip-label">Leg ' + (leg + 1) + ' — ' +
        esc(log.bots[leg === 0 ? 0 : 1].name) + ' has seat priority</div><div class="strip">';
      for (var i = 0; i < 30; i++) {
        var s = leg * 30 + i + 1, cls = 'cell';
        if (s <= step) {
          var e = log.legs[leg].entries[i];
          if (e.winnerSeat === -1) cls += ' none';
          else cls += (leg === 0 ? e.winnerSeat : 1 - e.winnerSeat) === 0 ? ' a' : ' b';
        }
        if (s === step) cls += ' now';
        html += '<div class="' + cls + '" title="Leg ' + (leg + 1) + ' order ' + (i + 1) + '"></div>';
      }
      html += '</div>';
    }
    return html;
  }

  function renderBoard(el, log, step) {
    var st = stateAt(log, step);
    var cur = step === 0 ? log.legs[0].entries[0] : entryAt(log, step);
    var leg = step === 0 ? 0 : cur.leg;
    var winnerBot = cur.winnerSeat === -1 ? -1 : (cur.leg === 0 ? cur.winnerSeat : 1 - cur.winnerSeat);
    function fighterCard(idx, cls) {
      var meta = botMeta(log.bots[idx]);
      var seat = leg === 0 ? idx : 1 - idx;
      return '<div class="fighter ' + cls + (step > 0 && winnerBot === idx ? ' winner' : '') + '">' +
        '<div class="fname">' + esc(log.bots[idx].name) + '</div>' +
        '<div class="tag">' + esc(meta.tagline) + ' · seat ' + seat + (seat === 0 ? ' (tie priority)' : '') + '</div>' +
        '<div class="score">' + st.score[idx] + ' <small>pts total</small></div>' +
        '<div class="caplabel"><span>capacity left</span><span>' + st.cap[idx] + ' / ' + E.START_CAPACITY + '</span></div>' +
        '<div class="capbar"><div class="capfill" style="width:' + (st.cap[idx] / E.START_CAPACITY * 100) + '%"></div></div>' +
        bidBox(log, step, idx) + '</div>';
    }
    var verdict = '';
    if (step > 0) {
      verdict = cur.winnerSeat === -1
        ? 'Order unfilled — ' + esc(cur.why) + '.'
        : '<b>' + esc(log.bots[winnerBot].name) + '</b> takes order ' + (cur.orderIndex + 1) +
          ' — ' + esc(cur.why) + ' · <span class="profit">+' + cur.profit + ' pts</span>';
    } else verdict = 'Bids are sealed. Step forward to reveal order 1.';
    var finalBanner = '';
    if (step === 60) {
      finalBanner = '<div class="finalbanner">' + (log.result === 'draw'
        ? '🤝 Draw — ' + log.totals[0] + ' : ' + log.totals[1]
        : '🏆 ' + esc(log.bots[log.result === 'A' ? 0 : 1].name) + ' wins the duel ' +
          log.totals[0] + ' : ' + log.totals[1]) + '</div>';
    }
    el.innerHTML =
      '<div class="meta-line">' +
      '<span class="chip">seed <b>' + esc(log.seed) + '</b></span>' +
      '<span class="chip">duel hash <span class="hash">' + log.hash + '</span></span>' +
      '<span class="chip">leg <b>' + (leg + 1) + ' / 2</b></span>' +
      '<span class="chip">order <b>' + (step === 0 ? 0 : cur.orderIndex + 1) + ' / 30</b></span>' +
      '<span class="chip">step <b>' + step + ' / 60</b></span></div>' +
      '<div class="board">' + fighterCard(0, 'a') +
      '<div class="ordercard"><div class="onum">Delivery order · leg ' + (leg + 1) +
      ' · #' + (cur.orderIndex + 1) + '</div>' +
      '<div class="size">' + '▦'.repeat(cur.size) + '</div>' +
      '<div class="nums"><div><b>' + cur.size + '</b><span>units</span></div>' +
      '<div><b>' + cur.ceiling + '</b><span>ceiling</span></div>' +
      '<div><b>' + cur.cost + '</b><span>cost</span></div></div>' +
      '<p class="muted">Valid bid: ' + (cur.cost + 1) + '–' + cur.ceiling +
      (cur.ceiling <= cur.cost ? ' — <b>none exists</b>, ceiling at/below cost' : '') + '</p></div>' +
      fighterCard(1, 'b') + '</div>' +
      '<div class="verdict">' + verdict + '</div>' + finalBanner + strip(log, step);
  }

  function renderLog(el, log, step) {
    var rows = '';
    for (var s = step; s >= 1; s--) {
      var e = entryAt(log, s);
      var aSeat = e.leg === 0 ? 0 : 1;
      var winnerBot = e.winnerSeat === -1 ? -1 : (e.leg === 0 ? e.winnerSeat : 1 - e.winnerSeat);
      rows += '<tr class="' + (winnerBot === 0 ? 'win-a' : winnerBot === 1 ? 'win-b' : '') + '">' +
        '<td>L' + (e.leg + 1) + ' #' + (e.orderIndex + 1) + '</td>' +
        '<td class="num">' + e.size + 'u · ≤' + e.ceiling + '</td>' +
        '<td class="num">' + (e.bids[aSeat] === null ? 'pass' : e.bids[aSeat]) + '</td>' +
        '<td class="num">' + (e.bids[1 - aSeat] === null ? 'pass' : e.bids[1 - aSeat]) + '</td>' +
        '<td class="who">' + (winnerBot === -1 ? 'unfilled' : esc(log.bots[winnerBot].name)) + '</td>' +
        '<td class="num">' + (e.winnerSeat === -1 ? '—' : '+' + e.profit) + '</td>' +
        '<td class="muted">' + esc(e.why) + '</td></tr>';
    }
    el.innerHTML = step === 0 ? '<p class="muted">No orders revealed yet.</p>' :
      '<table><thead><tr><th>Order</th><th class="num">Size · ceiling</th>' +
      '<th class="num">' + esc(log.bots[0].name) + ' bid</th>' +
      '<th class="num">' + esc(log.bots[1].name) + ' bid</th>' +
      '<th>Winner</th><th class="num">Profit</th><th>Why</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  /* ---------- arena ---------- */
  var arena = { log: null, step: 0, timer: null };
  function arenaRender() {
    renderBoard($('arena-board'), arena.log, arena.step);
    renderLog($('arena-log'), arena.log, arena.step);
    $('arena-log-meta').textContent = '— seed ' + arena.log.seed + ' · hash ' + arena.log.hash;
    $('arena-play').textContent = arena.timer ? '⏸ Pause' : (arena.step >= 60 ? '↺ Replay' : '▶ Play');
  }
  function arenaNew(keepStep) {
    arenaStop();
    arena.log = E.runDuel(parseFighter($('arena-a').value), parseFighter($('arena-b').value),
                          $('arena-seed').value.trim() || 'demo-42');
    if (!keepStep) arena.step = 0;
    arenaRender();
  }
  function arenaStop() { if (arena.timer) { clearInterval(arena.timer); arena.timer = null; } }
  $('arena-new').onclick = function () { arenaNew(false); };
  $('arena-step').onclick = function () { arenaStop(); arena.step = Math.min(60, arena.step + 1); arenaRender(); };
  $('arena-back').onclick = function () { arenaStop(); arena.step = Math.max(0, arena.step - 1); arenaRender(); };
  $('arena-play').onclick = function () {
    if (arena.timer) { arenaStop(); arenaRender(); return; }
    if (arena.step >= 60) arena.step = 0;
    arena.timer = setInterval(function () {
      arena.step++;
      if (arena.step >= 60) arenaStop();
      arenaRender();
    }, Number($('arena-speed').value));
    arenaRender();
  };
  $('arena-speed').onchange = function () { if (arena.timer) { $('arena-play').click(); $('arena-play').click(); } };

  /* ---------- replay ---------- */
  var replay = { log: null, step: 0 };
  function replayRender() {
    renderBoard($('replay-board'), replay.log, replay.step);
    $('replay-slider').value = replay.step;
    var log = replay.log, step = replay.step;
    if (step === 0) {
      $('replay-why').innerHTML = '<p>Seed <b>' + esc(log.seed) + '</b> · hash <code>' + log.hash +
        '</code>. Step forward — every order is re-derived from the seed, nothing is stored.</p>';
      return;
    }
    var e = entryAt(log, step);
    var lines = [0, 1].map(function (idx) {
      var seat = e.leg === 0 ? idx : 1 - idx;
      var bid = e.bids[seat];
      return '<li><b>' + esc(log.bots[idx].name) + '</b> (seat ' + seat + ') bid ' +
        (bid === null ? '<b>pass</b>' : '<b>' + bid + '</b>') + ' — ' + esc(e.bidNotes[seat]) +
        '; capacity after: ' + e.capacityAfter[seat] + ', leg score: ' + e.scoreAfter[seat] + '.</li>';
    }).join('');
    var winnerBot = e.winnerSeat === -1 ? -1 : (e.leg === 0 ? e.winnerSeat : 1 - e.winnerSeat);
    $('replay-why').innerHTML =
      '<p>Leg ' + (e.leg + 1) + ', order ' + (e.orderIndex + 1) + ': ' + e.size + ' units, ceiling ' +
      e.ceiling + ', cost ' + e.cost + '.</p><ul>' + lines + '</ul><p>' +
      (winnerBot === -1 ? 'Nobody could take it: ' + esc(e.why) + '.'
        : '<b>' + esc(log.bots[winnerBot].name) + '</b> won because ' + esc(e.why) +
          ', earning ' + e.bids[e.winnerSeat] + ' − ' + e.cost + ' = <b>+' + e.profit + ' pts</b> ' +
          'and spending ' + e.size + ' capacity.') + '</p>' +
      (step === 60 ? '<p><b>Final:</b> ' + log.totals[0] + ' : ' + log.totals[1] + ' — ' +
        (log.result === 'draw' ? 'draw.' : esc(log.bots[log.result === 'A' ? 0 : 1].name) + ' wins.') +
        ' Hash <code>' + log.hash + '</code> matches seed <b>' + esc(log.seed) + '</b>.</p>' : '');
  }
  function replayOpen(log, step) {
    replay.log = log || E.runDuel(parseFighter($('replay-a').value), parseFighter($('replay-b').value),
                                  $('replay-seed').value.trim() || 'demo-42');
    replay.step = step || 0;
    replayRender();
  }
  $('replay-open').onclick = function () { replayOpen(null, 0); };
  $('replay-prev').onclick = function () { replay.step = Math.max(0, replay.step - 1); replayRender(); };
  $('replay-next').onclick = function () { replay.step = Math.min(60, replay.step + 1); replayRender(); };
  $('replay-slider').oninput = function () { replay.step = Number(this.value); replayRender(); };

  /* ---------- leaderboard ---------- */
  function botCards(el) {
    el.innerHTML = E.BOTS.map(function (b) {
      return '<div class="botcard"><h3>' + b.name + '</h3><div class="tag">' + esc(b.tagline) + '</div>' +
        '<p>' + esc(b.blurb) + '</p><p>v1: ' + esc(b.versions.v1.note) + '<br>v2: ' +
        esc(b.versions.v2.note) + '</p></div>';
    }).join('');
  }
  function runLeaderboard() {
    var base = $('lb-seed').value.trim() || 'arena-1';
    var per = Number($('lb-count').value);
    var rr = E.roundRobin(base, per);
    $('lb-meta').textContent = rr.duels.length + ' duels · every pair, both seat assignments, ' +
      per + ' seeds each (base "' + base + '") · 3 pts win / 1 draw';
    $('lb-table').innerHTML = '<table><thead><tr><th>#</th><th>Bot</th><th class="num">Played</th>' +
      '<th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">Points</th>' +
      '<th class="num">Avg score</th><th class="num">For–against</th></tr></thead><tbody>' +
      rr.rows.map(function (r, i) {
        return '<tr><td class="' + (i === 0 ? 'rank1' : '') + '">' + (i === 0 ? '🥇' : i + 1) + '</td>' +
          '<td><b>' + r.name + '</b> <span class="muted">' + esc(E.botById(r.botId).tagline) + '</span></td>' +
          '<td class="num">' + r.played + '</td><td class="num">' + r.won + '</td>' +
          '<td class="num">' + r.drawn + '</td><td class="num">' + r.lost + '</td>' +
          '<td class="num"><b>' + r.points + '</b></td><td class="num">' + r.avgScore + '</td>' +
          '<td class="num">' + r.scoreFor + '–' + r.scoreAgainst + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="muted">Average score and league points can disagree: a bot that wins cheap ' +
      '(Sprint) collects points without points-per-duel, and a margin bot can top the scoring ' +
      'chart while losing close duels. Both numbers are shown so neither tells the story alone.</p>';
  }
  $('lb-run').onclick = runLeaderboard;

  /* ---------- version comparison ---------- */
  function runVersions() {
    var botId = $('ver-bot').value, vx = $('ver-x').value, vy = $('ver-y').value;
    var opps = [$('ver-opp1').value, $('ver-opp2').value, $('ver-opp3').value];
    var base = $('ver-seed').value.trim() || 'cmp-1', count = Number($('ver-count').value);
    var c = E.compareVersions(botId, vx, vy, opps, base, count);
    var name = E.botById(botId).name, delta = c.totalY - c.totalX;
    var shown = c.changed.slice(0, 40);
    $('ver-result').innerHTML =
      '<div class="card"><div class="big-diff">' +
      '<div class="side"><span class="muted">' + name + ' ' + vx + ' — total score</span><b>' + c.totalX +
      '</b><span class="muted">' + c.winsX + ' wins · ' + c.drawsX + ' draws</span></div>' +
      '<div class="delta" style="color:' + (delta >= 0 ? 'var(--good)' : 'var(--bad)') + '">' + (delta >= 0 ? '+' : '') + delta + '<br><span class="muted" style="font-size:13px">' +
      vy + ' vs ' + vx + '</span></div>' +
      '<div class="side"><span class="muted">' + name + ' ' + vy + ' — total score</span><b>' + c.totalY +
      '</b><span class="muted">' + c.winsY + ' wins · ' + c.drawsY + ' draws</span></div></div>' +
      '<p class="muted">Same 3 opponents, same ' + count + ' seeds each (' + (count * 3) +
      ' duels per version, base seed "' + esc(base) + '"). ' + c.changed.length +
      ' individual orders changed bid or outcome between versions.</p>' +
      '<table><thead><tr><th>Opponent</th><th class="num">' + vx + ' scored</th>' +
      '<th class="num">opp. vs ' + vx + '</th><th class="num">' + vy + ' scored</th>' +
      '<th class="num">opp. vs ' + vy + '</th><th class="num">Δ scored</th></tr></thead><tbody>' +
      c.perOpponent.map(function (r) {
        return '<tr><td><b>' + r.opponent + '</b></td><td class="num">' + r.scoreX + '</td>' +
          '<td class="num">' + r.oppVsX + '</td><td class="num">' + r.scoreY + '</td>' +
          '<td class="num">' + r.oppVsY + '</td><td class="num">' +
          (r.scoreY - r.scoreX >= 0 ? '+' : '') + (r.scoreY - r.scoreX) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="card"><h2>Orders where the result changed <span class="muted">(first ' +
      shown.length + ' of ' + c.changed.length + ')</span></h2><div class="logwrap">' +
      '<table><thead><tr><th>Opponent</th><th>Seed</th><th>Leg · order</th><th class="num">Size · ceiling</th>' +
      '<th class="num">' + vx + ' bid → outcome</th><th class="num">' + vy + ' bid → outcome</th></tr></thead><tbody>' +
      shown.map(function (ch) {
        return '<tr><td>' + ch.opponent + '</td><td>' + esc(ch.seed) + '</td>' +
          '<td>L' + ch.leg + ' #' + ch.order + '</td>' +
          '<td class="num">' + ch.size + 'u · ≤' + ch.ceiling + '</td>' +
          '<td class="num">' + (ch.bidX === null ? 'pass' : ch.bidX) + ' → ' + ch.outcomeX + '</td>' +
          '<td class="num">' + (ch.bidY === null ? 'pass' : ch.bidY) + ' → ' + ch.outcomeY + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  $('ver-run').onclick = runVersions;

  /* ---------- developer: export / import ---------- */
  function devMsg(text, ok) {
    var m = $('dev-msg'); m.textContent = text; m.className = 'msg ' + (ok ? 'ok' : 'err');
  }
  $('dev-export').onclick = function () {
    $('dev-json').value = JSON.stringify(arena.log, null, 2);
    devMsg('Exported arena duel — seed ' + arena.log.seed + ', hash ' + arena.log.hash + '.', true);
  };
  $('dev-download').onclick = function () {
    var blob = new Blob([JSON.stringify(arena.log, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'botarena-' + arena.log.seed + '-' + arena.log.hash + '.json';
    a.click(); URL.revokeObjectURL(a.href);
  };
  function importText(text) {
    var obj;
    try { obj = JSON.parse(text); } catch (e) { devMsg('Import failed: not valid JSON (' + e.message + ')', false); return; }
    var v = E.validateLog(obj);
    if (!v.ok) { devMsg('Import rejected: ' + v.errors.join('; '), false); return; }
    devMsg('Import OK — seed ' + obj.seed + ', hash ' + obj.hash + ', totals ' +
      obj.totals.join(' : ') + '. Loaded into Replay.', true);
    replayOpen(obj, 60);
    switchScreen('replay');
  }
  $('dev-import').onclick = function () { importText($('dev-json').value); };
  $('dev-file').onchange = function () {
    var f = this.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = function () { $('dev-json').value = r.result; importText(r.result); };
    r.readAsText(f);
  };

  /* ---------- tabs + deep links ---------- */
  function switchScreen(name) {
    document.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.screen === name);
    });
    document.querySelectorAll('.screen').forEach(function (s) {
      s.classList.toggle('active', s.id === 'screen-' + name);
    });
  }
  document.querySelectorAll('.tab').forEach(function (t) {
    t.onclick = function () { switchScreen(t.dataset.screen); };
  });

  var q = new URLSearchParams(location.search);
  function setFighter(selId, val, fallback) {
    var sel = $(selId);
    var v = val && val.indexOf(':') === -1 ? val + ':v1' : val;
    sel.value = v && Array.prototype.some.call(sel.options, function (o) { return o.value === v; }) ? v : fallback;
  }
  setFighter('arena-a', q.get('a'), 'taktik:v1');
  setFighter('arena-b', q.get('b'), 'marge:v1');
  setFighter('replay-a', q.get('a'), 'taktik:v1');
  setFighter('replay-b', q.get('b'), 'marge:v1');
  if (q.get('seed')) { $('arena-seed').value = q.get('seed'); $('replay-seed').value = q.get('seed'); }
  $('ver-bot').value = 'taktik';
  $('ver-opp1').value = 'sprint'; $('ver-opp2').value = 'marge'; $('ver-opp3').value = 'sniper';

  arenaNew(false);
  var stepParam = Math.max(0, Math.min(60, Number(q.get('step') || 0)));
  if (stepParam) { arena.step = stepParam; arenaRender(); }
  replayOpen(null, stepParam);
  botCards($('lb-bots'));
  runLeaderboard();
  runVersions();
  var screen = q.get('screen');
  if (screen && $('screen-' + screen)) switchScreen(screen);
})();
