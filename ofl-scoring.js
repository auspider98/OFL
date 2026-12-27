/**
 * ============================================================
 *  OFL-SCORING.JS — "How We Score" pop-up for the league pages
 *  OFC: the scoring list and an unofficial points calculator.
 *  BRC: points per round and the tiebreaker.
 *
 *  Reference only. Nothing here changes or feeds games, records or
 *  standings, and calculator entries are never saved.
 *
 *  Where the numbers come from (edited in ofl-data.html → League Settings → Scoring):
 *    league.scoring = { year: '2026', points: { passYds: 25, passTD: 4, … } }   OFC
 *    league.scoring = { year: '2026', tiebreaker: '…' }                         BRC
 *  Until a league has saved its own, the defaults below are used.
 *  A blank point value = not scored, so it's hidden from the list and the calculator.
 *  BRC points per round come from the season (season.pointsStructure).
 *
 *  Load after ofl-data.js:
 *    <script src="ofl-scoring.js"></script>
 *  Open with OFL_SCORING.open(league, season).
 *  Used by: league.html, ofl-data.html (field list and defaults only)
 * ============================================================
 */
(function () {
  'use strict';

  var DEFAULT_YEAR = '2026';   // the season the defaults below were checked for
  var DEFAULT_TIEBREAKER = 'Closest to the final score of the championship game.';

  /* Every stat. yards: true = the value is "yards for 1 point"; everything else is points each.
     def = Yahoo's default. */
  var GROUPS = [
    { key: 'pass', label: 'Passing', stats: [
      { key: 'passYds', label: 'Passing yards', unit: 'passing yard', yards: true, def: 25 },
      { key: 'passTD',  label: 'Passing TD', def: 4 },
      { key: 'passInt', label: 'Interception thrown', def: -1 } ] },
    { key: 'rush', label: 'Rushing', stats: [
      { key: 'rushYds', label: 'Rushing yards', unit: 'rushing yard', yards: true, def: 10 },
      { key: 'rushTD',  label: 'Rushing TD', def: 6 } ] },
    { key: 'rec', label: 'Receiving', stats: [
      { key: 'rec',    label: 'Reception', def: 0.5 },
      { key: 'recYds', label: 'Receiving yards', unit: 'receiving yard', yards: true, def: 10 },
      { key: 'recTD',  label: 'Receiving TD', def: 6 } ] },
    { key: 'kick', label: 'Kicking', stats: [
      { key: 'fg0',  label: 'Field goal, 0\u201319 yards', def: 3 },
      { key: 'fg20', label: 'Field goal, 20\u201329 yards', def: 3 },
      { key: 'fg30', label: 'Field goal, 30\u201339 yards', def: 3 },
      { key: 'fg40', label: 'Field goal, 40\u201349 yards', def: 4 },
      { key: 'fg50', label: 'Field goal, 50+ yards', def: 5 },
      { key: 'xp',   label: 'Extra point', def: 1 } ] },
    { key: 'def', label: 'Defense', stats: [
      { key: 'sack',    label: 'Sack', def: 1 },
      { key: 'defInt',  label: 'Interception', def: 2 },
      { key: 'fumRec',  label: 'Fumble recovery', def: 2 },
      { key: 'defTD',   label: 'Defensive TD', def: 6 },
      { key: 'safety',  label: 'Safety', def: 2 },
      { key: 'block',   label: 'Blocked kick', def: 2 },
      { key: 'defRet',  label: 'Kickoff or punt return TD', def: 6 },
      { key: 'pa0',  label: 'Shutout', pa: [0, 0], def: 10 },
      { key: 'pa1',  label: '1\u20136 points allowed', pa: [1, 6], def: 7 },
      { key: 'pa7',  label: '7\u201313 points allowed', pa: [7, 13], def: 4 },
      { key: 'pa14', label: '14\u201320 points allowed', pa: [14, 20], def: 1 },
      { key: 'pa21', label: '21\u201327 points allowed', pa: [21, 27], def: 0 },
      { key: 'pa28', label: '28\u201334 points allowed', pa: [28, 34], def: -1 },
      { key: 'pa35', label: '35+ points allowed', pa: [35, Infinity], def: -4 } ] },
    { key: 'misc', label: 'Misc', stats: [
      { key: 'retTD',    label: 'Return TD', def: 6 },
      { key: 'fumRetTD', label: 'Offensive fumble return TD', def: 6 },
      { key: 'twoPt',    label: '2-point conversion', def: 2 },
      { key: 'fumLost',  label: 'Fumble lost', def: -2 } ] }
  ];
  var STATS = {};
  GROUPS.forEach(function (g) { g.stats.forEach(function (s) { STATS[s.key] = s; }); });

  /* Calculator: which stats each position shows. 'pa' = the one Points allowed box. */
  var POSITIONS = [
    { key: 'QB',   label: 'QB',       stats: ['passYds', 'passTD', 'passInt', 'rushYds', 'rushTD', 'rec', 'recYds', 'recTD', 'twoPt', 'fumRetTD', 'fumLost'] },
    { key: 'FLEX', label: 'RB/WR/TE', stats: ['rushYds', 'rushTD', 'rec', 'recYds', 'recTD', 'passYds', 'passTD', 'passInt', 'retTD', 'twoPt', 'fumRetTD', 'fumLost'] },
    { key: 'K',    label: 'K',        stats: ['fg0', 'fg20', 'fg30', 'fg40', 'fg50', 'xp'] },
    { key: 'DEF',  label: 'DEF',      stats: ['pa', 'sack', 'defInt', 'fumRec', 'defTD', 'safety', 'block', 'defRet'] }
  ];
  var CALC_LABEL = { rec: 'Receptions', passTD: 'Passing TDs', passInt: 'Interceptions thrown', rushTD: 'Rushing TDs', recTD: 'Receiving TDs',
    twoPt: '2-point conversions', fumLost: 'Fumbles lost', retTD: 'Return TDs', fumRetTD: 'Offensive fumble return TDs', xp: 'Extra points',
    fg0: 'FGs, 0\u201319 yards', fg20: 'FGs, 20\u201329 yards', fg30: 'FGs, 30\u201339 yards', fg40: 'FGs, 40\u201349 yards', fg50: 'FGs, 50+ yards',
    sack: 'Sacks', defInt: 'Interceptions', fumRec: 'Fumble recoveries', defTD: 'Defensive TDs', safety: 'Safeties', block: 'Blocked kicks', defRet: 'Kickoff or punt return TDs' };

  var BRC_ROUNDS = [['Round of 64', 32], ['Round of 32', 16], ['Sweet 16', 8], ['Elite Eight', 4], ['Final Four', 2], ['Championship', 1]];

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  // A usable number, or null when blank or not a number
  function val(v) { if (v === '' || v == null) return null; var n = Number(v); return isFinite(n) ? n : null; }
  function round2(n) { return Math.round((n + (n < 0 ? -1e-9 : 1e-9)) * 100) / 100; }
  function minus(s) { return String(s).replace('-', '\u2212'); }
  function ptsTxt(n) { return minus(n) + (Math.abs(n) === 1 ? ' pt' : ' pts'); }

  /* ── Rules for a league ── */
  function defaults() { var o = {}; Object.keys(STATS).forEach(function (k) { o[k] = STATS[k].def; }); return o; }
  function pointsOf(league) {
    var p = league && league.scoring && league.scoring.points, out = {};
    if (!p || typeof p !== 'object') return defaults();
    Object.keys(STATS).forEach(function (k) {
      var n = val(p[k]);
      out[k] = STATS[k].yards && n !== null && n <= 0 ? null : n;   // yards for 1 point has to be above zero
    });
    return out;
  }
  function yearOf(league) { return String((league && league.scoring && league.scoring.year) || DEFAULT_YEAR); }
  function tiebreakerOf(league) {
    var s = league && league.scoring;
    return s && typeof s.tiebreaker === 'string' ? s.tiebreaker.trim() : DEFAULT_TIEBREAKER;
  }
  function has(league) { return !!league && (league.sport === 'football' || league.sport === 'madness'); }

  /* Points for a stat line: { total, lines: { key: points } }. Blank entries are skipped. */
  function calc(points, entries) {
    var total = 0, lines = {};
    Object.keys(entries || {}).forEach(function (k) {
      var n = val(entries[k]);
      if (n === null) return;
      var pts = null;
      if (k === 'pa') {
        Object.keys(STATS).forEach(function (s) {
          var r = STATS[s].pa;
          if (r && n >= r[0] && n <= r[1]) pts = points[s] === null ? 0 : points[s];
        });
      } else if (STATS[k] && points[k] !== null && points[k] !== undefined) {
        pts = STATS[k].yards ? n / points[k] : n * points[k];
      }
      if (pts === null) return;
      lines[k] = round2(pts);
      total += pts;
    });
    return { total: round2(total), lines: lines };
  }

  /* ── Styles (added once, the first time it's needed) ── */
  var CSS =
    '.fp-btn{display:inline-flex;align-items:center;gap:.5rem;font-family:var(--font-body,sans-serif);font-size:.68rem;font-weight:600;letter-spacing:.25em;text-transform:uppercase;color:var(--accent,#e8e8e8);background:none;border:1px solid rgba(232,232,232,.3);padding:.55em 1.4em;cursor:pointer;transition:background .2s,border-color .2s}' +
    '.fp-btn:hover{background:rgba(232,232,232,.08);border-color:rgba(232,232,232,.6)}' +
    '.fp-q{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin:-6px 0 -6px .5em;padding:0;vertical-align:middle;position:relative;font:700 .72rem/1 var(--font-body,sans-serif);letter-spacing:0;color:var(--accent,#e8e8e8);background:rgba(0,0,0,.35);border:1px solid rgba(232,232,232,.35);border-radius:50%;cursor:pointer}' +
    '.fp-q::after{content:"";position:absolute;inset:-10px}' +
    '.fp-q:hover{border-color:var(--accent,#e8e8e8)}' +
    '.fp-back{position:fixed;inset:0;z-index:9200;display:flex;align-items:center;justify-content:center;padding:1rem;background:rgba(0,0,0,.78);overscroll-behavior:contain}' +
    '.fp-box{position:relative;display:flex;flex-direction:column;width:100%;max-width:520px;max-height:min(88vh,760px);max-height:min(88dvh,760px);background:#0c0c0c;border:1px solid rgba(232,232,232,.18);color:var(--accent,#e8e8e8);font-family:var(--font-body,sans-serif);box-shadow:0 20px 60px rgba(0,0,0,.7);animation:fpIn .22s ease}' +
    '@keyframes fpIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}' +
    '.fp-head{padding:1.4rem 3.4rem .9rem 1.4rem}' +
    '.fp-kick{font-size:.62rem;letter-spacing:.28em;text-transform:uppercase;color:#a0a0a0}' +
    '.fp-title{font-family:var(--font-display,serif);font-weight:400;font-size:2rem;line-height:1.05;margin:.3rem 0 .25rem;color:var(--accent,#e8e8e8)}' +
    '.fp-sub{font-size:.88rem;color:#a8a8a8;margin:0}' +
    '.fp-x{position:absolute;top:.5rem;right:.5rem;width:44px;height:44px;font-size:1.1rem;color:var(--accent,#e8e8e8);background:none;border:0;cursor:pointer}' +
    '.fp-tabs{display:flex;padding:0 1.4rem;border-bottom:1px solid rgba(232,232,232,.14)}' +
    '.fp-tab{flex:1;min-height:44px;font:600 .72rem/1.2 var(--font-body,sans-serif);letter-spacing:.14em;text-transform:uppercase;color:#a0a0a0;background:none;border:0;border-bottom:2px solid transparent;cursor:pointer}' +
    '.fp-tab[aria-selected="true"]{color:var(--accent,#e8e8e8);border-bottom-color:var(--accent,#e8e8e8)}' +
    '.fp-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:1rem 1.4rem 1.2rem}' +
    '.fp-pills{display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem;margin-bottom:.8rem}' +
    '.fp-pills--4{grid-template-columns:repeat(4,1fr)}' +
    '.fp-pill{min-height:40px;padding:.2rem .3rem;font:600 .74rem/1.1 var(--font-body,sans-serif);letter-spacing:.06em;color:#b4b4b4;background:none;border:1px solid rgba(232,232,232,.18);cursor:pointer}' +
    '.fp-pill[aria-pressed="true"]{color:#0c0c0c;background:var(--accent,#e8e8e8);border-color:var(--accent,#e8e8e8)}' +
    '.fp-row{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:42px;padding:.45rem 0;border-bottom:1px solid rgba(232,232,232,.08);font-size:.95rem}' +
    '.fp-row small{display:block;font-size:.76rem;color:#a0a0a0;margin-top:.1rem}' +
    '.fp-pts{flex:none;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums lining-nums}' +
    '.fp-pts.neg{color:#f08a8a}' +
    '.fp-pts.off{color:#6f6f6f;font-weight:400}' +
    '.fp-calc label{flex:1;min-width:0}' +
    '.fp-in{flex:none;width:76px;min-height:40px;padding:.3rem .5rem;font:600 1rem/1 var(--font-body,sans-serif);text-align:center;color:var(--accent,#e8e8e8);background:#161616;border:1px solid rgba(232,232,232,.25);border-radius:0;-moz-appearance:textfield;appearance:textfield}' +
    '.fp-in::-webkit-inner-spin-button,.fp-in::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}' +
    '.fp-calc .fp-pts{width:4.6rem;text-align:right}' +
    '.fp-total{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.7rem 1.4rem;border-top:1px solid rgba(232,232,232,.18);background:#121212}' +
    '.fp-total b{font-family:var(--font-display,serif);font-weight:600;font-size:2rem;line-height:1;font-variant-numeric:tabular-nums lining-nums}' +
    '.fp-total span{font-size:.7rem;letter-spacing:.2em;text-transform:uppercase;color:#a0a0a0}' +
    '.fp-clear{min-height:40px;padding:0 1rem;font:600 .72rem/1 var(--font-body,sans-serif);letter-spacing:.12em;text-transform:uppercase;color:var(--accent,#e8e8e8);background:none;border:1px solid rgba(232,232,232,.3);cursor:pointer}' +
    '.fp-note{margin:.9rem 0 0;font-size:.82rem;line-height:1.5;color:#a8a8a8}' +
    '.fp-link{display:inline-block;margin-top:.9rem;padding:.4rem 0;font-size:.88rem;color:var(--accent,#e8e8e8);text-decoration:underline;text-underline-offset:3px}' +
    '.fp-h{margin:1.2rem 0 .3rem;font-size:.66rem;font-weight:600;letter-spacing:.24em;text-transform:uppercase;color:#a0a0a0}' +
    '.fp-back button:focus-visible,.fp-back a:focus-visible,.fp-back input:focus-visible,.fp-btn:focus-visible,.fp-q:focus-visible{outline:2px solid #e8c864;outline-offset:2px}' +
    '@media (max-width:480px){.fp-back{padding:.5rem}.fp-head{padding:1.1rem 3.2rem .8rem 1rem}.fp-tabs{padding:0 1rem}.fp-body{padding:.9rem 1rem 1.1rem}.fp-total{padding:.6rem 1rem}}' +
    '@media (prefers-reduced-motion:reduce){.fp-box{animation:none}}';
  function styles() {
    if (document.getElementById('fpStyles')) return;
    var st = document.createElement('style');
    st.id = 'fpStyles'; st.textContent = CSS;
    document.head.appendChild(st);
  }

  /* Buttons for a page to place. Both open the pop-up through bind(). */
  function buttonHtml() { styles(); return '<button type="button" class="fp-btn" data-fp-open aria-haspopup="dialog">How We Score</button>'; }
  function helpHtml() { styles(); return '<button type="button" class="fp-q" data-fp-open aria-haspopup="dialog" aria-label="How we score" title="How we score">?</button>'; }
  function bind(root, league, season) {
    root.querySelectorAll('[data-fp-open]').forEach(function (b) {
      b.addEventListener('click', function () { open(league, season); });
    });
  }

  /* ── The pop-up ── */
  function open(league, season) {
    if (!has(league) || document.querySelector('.fp-back')) return;
    styles();
    var ofc = league.sport === 'football';
    var points = ofc ? pointsOf(league) : null;
    var groups = ofc ? GROUPS.filter(function (g) { return g.stats.some(function (s) { return points[s.key] !== null; }); }) : [];
    var state = { tab: 'list', group: groups[0] ? groups[0].key : '', pos: 'QB', entries: {} };
    POSITIONS.forEach(function (p) { state.entries[p.key] = {}; });
    var opener = document.activeElement, bodyOverflow = document.body.style.overflow;

    var back = document.createElement('div');
    back.className = 'fp-back';
    back.innerHTML =
      '<div class="fp-box" role="dialog" aria-modal="true" aria-labelledby="fpTitle">' +
        '<div class="fp-head">' +
          '<div class="fp-kick">' + esc((league.name || '') + ' Scoring \u00b7 ' + yearOf(league)) + '</div>' +
          '<h2 class="fp-title" id="fpTitle">The Fine Print</h2>' +
          '<p class="fp-sub">' + (ofc ? 'Read this before you text the commissioner.' : 'Read this before you blame your bracket.') + '</p>' +
        '</div>' +
        '<button type="button" class="fp-x" data-fp-close aria-label="Close">\u2715</button>' +
        (ofc && groups.length ? '<div class="fp-tabs" role="tablist">' +
          '<button type="button" class="fp-tab" role="tab" id="fpTabList" aria-controls="fpBody" data-fp-tab="list">Scoring</button>' +
          '<button type="button" class="fp-tab" role="tab" id="fpTabCalc" aria-controls="fpBody" data-fp-tab="calc">Show Your Work</button>' +
        '</div>' : '') +
        '<div class="fp-body" id="fpBody"' + (ofc && groups.length ? ' role="tabpanel"' : '') + '></div>' +
        '<div class="fp-total" hidden><div><span>Total</span><br><b aria-live="polite">0.00</b></div><button type="button" class="fp-clear">Clear</button></div>' +
      '</div>';
    var body = back.querySelector('.fp-body'), foot = back.querySelector('.fp-total');

    function listHtml() {
      var g = groups.filter(function (x) { return x.key === state.group; })[0];
      if (!g) return '<p class="fp-note">No scoring has been entered yet.</p>';
      var url = String((season && season.showYahooLink && season.yahooUrl) || '').trim();
      return '<div class="fp-pills">' + groups.map(function (x) {
          return '<button type="button" class="fp-pill" data-fp-group="' + x.key + '" aria-pressed="' + (x === g) + '">' + x.label + '</button>';
        }).join('') + '</div>' +
        g.stats.filter(function (s) { return points[s.key] !== null; }).map(function (s) {
          var v = points[s.key];
          return '<div class="fp-row"><div>' + (s.yards ? 'Every ' + (v === 1 ? '' : v + ' ') + s.unit + (v === 1 ? '' : 's') : esc(s.label)) + '</div>' +
            '<div class="fp-pts' + (!s.yards && v < 0 ? ' neg' : '') + '">' + ptsTxt(s.yards ? 1 : v) + '</div></div>';
        }).join('') +
        (g.stats.some(function (s) { return s.yards && points[s.key] !== null; }) ? '<p class="fp-note">Every yard counts, so partial points add up.</p>' : '') +
        (/^https?:\/\//i.test(url) ? '<a class="fp-link" href="' + esc(url) + '" target="_blank" rel="noopener">See it on Yahoo \u2197</a>' : '');
    }

    function calcHtml() {
      var pos = POSITIONS.filter(function (p) { return p.key === state.pos; })[0], vals = state.entries[state.pos];
      return '<div class="fp-pills fp-pills--4">' + POSITIONS.map(function (p) {
          return '<button type="button" class="fp-pill" data-fp-pos="' + p.key + '" aria-pressed="' + (p === pos) + '">' + p.label + '</button>';
        }).join('') + '</div>' +
        '<div class="fp-calc">' + pos.stats.filter(function (k) {
          return k === 'pa' ? Object.keys(STATS).some(function (s) { return STATS[s].pa && points[s] !== null; }) : points[k] !== null;
        }).map(function (k) {
          var s = STATS[k];
          return '<div class="fp-row"><label for="fp_' + k + '">' + esc(k === 'pa' ? 'Points allowed' : s.yards ? s.label : CALC_LABEL[k]) +
              (k === 'pa' ? '<small>Enter 0 for a shutout</small>' : '') + '</label>' +
            '<input class="fp-in" id="fp_' + k + '" data-fp-stat="' + k + '" type="number" step="1"' + (s && s.yards ? '' : ' min="0" inputmode="numeric"') +
              ' autocomplete="off" value="' + esc(vals[k] == null ? '' : vals[k]) + '" />' +
            '<div class="fp-pts off" data-fp-line="' + k + '">\u2013</div></div>';
        }).join('') + '</div>' +
        '<p class="fp-note">Unofficial. Got a complaint? Take it up with Yahoo.</p>';
    }

    function brcHtml() {
      var ps = season && Array.isArray(season.pointsStructure) && season.pointsStructure.length === 6 ? season.pointsStructure : [1, 2, 4, 8, 16, 32];
      var sum = 0, tb = tiebreakerOf(league);
      var rows = BRC_ROUNDS.map(function (r, i) {
        var v = val(ps[i]) || 0; sum += v * r[1];
        return '<div class="fp-row"><div>' + r[0] + '<small>' + r[1] + (r[1] === 1 ? ' game' : ' games') + '</small></div><div class="fp-pts">' + ptsTxt(v) + '</div></div>';
      }).join('');
      return '<div class="fp-h" style="margin-top:0">Points per correct pick</div>' + rows +
        '<div class="fp-row"><div>Perfect bracket<small>The most you can score</small></div><div class="fp-pts">' + ptsTxt(val(season && season.maxPoints) || sum) + '</div></div>' +
        (tb ? '<div class="fp-h">Tiebreaker</div><p class="fp-note" style="margin-top:.2rem;font-size:.95rem;color:inherit">' + esc(tb) + '</p>' : '');
    }

    function update() {
      var res = calc(points, state.entries[state.pos]);
      body.querySelectorAll('[data-fp-line]').forEach(function (el) {
        var v = res.lines[el.getAttribute('data-fp-line')];
        el.textContent = v === undefined ? '\u2013' : ptsTxt(v);
        el.className = 'fp-pts' + (v === undefined ? ' off' : v < 0 ? ' neg' : '');
      });
      foot.querySelector('b').textContent = minus(res.total.toFixed(2));
    }
    function draw() {
      var isCalc = ofc && state.tab === 'calc';
      body.innerHTML = !ofc ? brcHtml() : isCalc ? calcHtml() : listHtml();
      foot.hidden = !isCalc;
      foot.style.display = isCalc ? '' : 'none';
      back.querySelectorAll('.fp-tab').forEach(function (t) {
        var on = t.getAttribute('data-fp-tab') === state.tab;
        t.setAttribute('aria-selected', on);
        if (on) body.setAttribute('aria-labelledby', t.id);
      });
      if (isCalc) update();
    }
    // Redraw, then put keyboard focus back on the button that was pressed
    function redraw(sel) { draw(); var b = back.querySelector(sel); if (b) b.focus({ preventScroll: true }); }

    function close() {
      document.removeEventListener('keydown', onKey, true);
      back.remove();
      document.body.style.overflow = bodyOverflow;
      if (opener && opener.focus) opener.focus({ preventScroll: true });
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      var f = Array.prototype.filter.call(back.querySelectorAll('button, a[href], input'), function (x) { return x.offsetParent !== null; });
      var first = f[0], last = f[f.length - 1];
      if (!back.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    // Close on the dark background only when the press started there (not when a text selection ends there)
    var downOnBack = false;
    back.addEventListener('pointerdown', function (e) { downOnBack = e.target === back; });
    back.addEventListener('click', function (e) {
      if (e.target === back) { if (downOnBack) close(); return; }
      var t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-fp-close')) { close(); return; }
      var v;
      if ((v = t.getAttribute('data-fp-tab')))   { state.tab = v; redraw('[data-fp-tab="' + v + '"]'); body.scrollTop = 0; }
      else if ((v = t.getAttribute('data-fp-group'))) { state.group = v; redraw('[data-fp-group="' + v + '"]'); }
      else if ((v = t.getAttribute('data-fp-pos')))   { state.pos = v; redraw('[data-fp-pos="' + v + '"]'); }
      else if (t.classList.contains('fp-clear'))      { state.entries[state.pos] = {}; draw(); }
    });
    back.addEventListener('input', function (e) {
      var k = e.target.getAttribute && e.target.getAttribute('data-fp-stat');
      if (!k) return;
      state.entries[state.pos][k] = e.target.value;
      update();
    });

    draw();
    document.body.appendChild(back);
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey, true);
    back.querySelector('.fp-x').focus({ preventScroll: true });
  }

  window.OFL_SCORING = {
    GROUPS: GROUPS, STATS: STATS, DEFAULT_YEAR: DEFAULT_YEAR, DEFAULT_TIEBREAKER: DEFAULT_TIEBREAKER,
    defaults: defaults, pointsOf: pointsOf, yearOf: yearOf, tiebreakerOf: tiebreakerOf, has: has, calc: calc,
    buttonHtml: buttonHtml, helpHtml: helpHtml, bind: bind, open: open
  };
})();
