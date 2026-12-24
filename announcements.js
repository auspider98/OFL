/**
 * ============================================================
 *  ANNOUNCEMENTS.JS — PUBLIC RENDERER (v2)
 *
 *  Reads announcements from ofl-data.js (OFL_DATA.announcements),
 *  picks the ones live on this page, and shows them: one pop-up
 *  (Dispatch), one Ribbon and one Marquee at a time, highest
 *  priority first.
 *
 *  Templates fill themselves in from the league data (team, logo,
 *  owner, record, points, awards, weeks). Notice is free-form and
 *  keeps the old look (letterhead, watermark, rich text).
 *
 *  Never reads the browser's own copy of the data, so every visitor
 *  sees the same thing. Inside the editor's Preview it uses the
 *  editor's unexported announcements.
 *
 *  Editor: ofl-data.html → Announcements. It uses window.OFL_ANN
 *  (below) for its live preview, so what you see there is this code.
 *  Styles: style.css (search: ANNOUNCEMENTS).
 * ============================================================
 */

(function () {
  'use strict';

  var SESSION_KEY = 'ofc_ann_dismissed_session'; // comma-separated dismissed ids
  var PERM_KEY    = 'ofc_ann_dismissed_perm';    // comma-separated dismissed ids
  var DATA = null;                               // league data in use for the current call

  /* ══════════════════════════════════════════════════════
     SMALL HELPERS
  ══════════════════════════════════════════════════════ */
  function find(list, fn) { list = list || []; for (var i = 0; i < list.length; i++) if (fn(list[i], i)) return list[i]; return null; }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function has(v) { return v !== undefined && v !== null && String(v).trim() !== '' && String(v) !== '0'; }
  function pts(v) { return num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // League culture: 'bama' is never capitalized, even inside uppercase labels
  function txt(s) {
    return esc(s).replace(/bama/gi, function () { return '<span class="ofl-lc">bama</span>'; });
  }
  function plain(s) { return String(s == null ? '' : s).replace(/bama/gi, 'bama'); }
  function fill(s, ctx) {
    return String(s == null ? '' : s).replace(/\{(\w+)\}/g, function (m, k) { return ctx[k] != null && ctx[k] !== '' ? String(ctx[k]) : m; });
  }

  /* ── Colors ── */
  function hexRgb(h) {
    h = String(h || '').trim().replace('#', '');
    if (h.length === 3) h = h.replace(/(.)/g, '$1$1');
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbHex(c) { return '#' + c.map(function (v) { return ('0' + Math.round(Math.max(0, Math.min(255, v))).toString(16)).slice(-2); }).join(''); }
  function mix(c, t, a) { return [c[0] + (t[0] - c[0]) * a, c[1] + (t[1] - c[1]) * a, c[2] + (t[2] - c[2]) * a]; }
  function lum(c) {
    var a = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  // Lighten a team color until it reads on the dark panel (#0d0d0d)
  function readable(hex, min) {
    var c = hexRgb(hex) || [136, 136, 136], bg = [13, 13, 13];
    for (var i = 0; i < 12 && contrast(c, bg) < (min || 4.5); i++) c = mix(c, [255, 255, 255], 0.14);
    return rgbHex(c);
  }
  function rgba(hex, a) { var c = hexRgb(hex) || [136, 136, 136]; return 'rgba(' + c.join(',') + ',' + a + ')'; }
  var LEAGUE_COLOR = { OFC: '#c9a84c', BRC: '#6f9be0' };
  function theme(c1, c2, lg) {
    var base = (lg && (hexRgb(lg.accentColor) ? lg.accentColor : LEAGUE_COLOR[lg.name])) || '#c9a84c';
    var p = hexRgb(c1) ? c1 : base;
    var s = hexRgb(c2) ? c2 : '#e8e8e8';
    return { c1: p, c1t: readable(p, 4.5), glow: rgba(p, 0.4), c2: readable(s, 3) };
  }

  /* ══════════════════════════════════════════════════════
     LEAGUE DATA
  ══════════════════════════════════════════════════════ */
  function data() { return DATA || window.OFL_DATA || {}; }
  function leagueById(id) { return find(data().leagueData, function (l) { return l.id === id; }); }
  function member(id) { return find(data().masterRoster, function (m) { return m.id === id; }); }
  function currentSeason(lg) {
    var ss = (lg && lg.seasons) || [];
    var cur = find(ss, function (s) { return s.id === lg.currentSeasonId; });
    if (cur) return cur;
    return ss.slice().sort(function (a, b) { return num(b.year) - num(a.year); })[0] || null;
  }
  function seasonFor(lg, sid) {
    if (!lg) return null;
    if (sid && sid !== 'auto') return find(lg.seasons, function (s) { return s.id === sid; });
    return currentSeason(lg);
  }
  function teamInfo(lg, ssn, mid) {
    var r = find(ssn && ssn.roster, function (x) { return x.memberId === mid; }) || {};
    var st = find(ssn && ssn.standings, function (x) { return x.memberId === mid; }) || {};
    var m = member(mid) || {};
    var name = r.teamName || st.teamName || st.bracketName || st.team || '';
    var lgE = find(m.leagues, function (l) { return l.leagueKey === lg.name || l.leagueName === lg.name; });
    var teams = (lgE && lgE.teams) || [];
    var t = name ? find(teams, function (x) { return x.name === name; }) : null;
    var colored = (t && t.primaryColor) ? t : teams.slice().reverse().filter(function (x) { return x.primaryColor; })[0];
    return {
      id: mid,
      team: name || r.ownerName || m.name || '',
      owner: r.ownerName || st.owner || m.name || '',
      logo: r.logo || (t && t.logo) || (teams[0] && teams[0].logo) || m.mugshot || '',
      c1: (colored && colored.primaryColor) || '',
      c2: (colored && colored.secondaryColor) || ''
    };
  }
  function standingsRow(ssn, mid) { return find(ssn.standings, function (x) { return x.memberId === mid; }); }
  function regWeeks(ssn) { return parseInt(ssn.regularSeasonWeeks, 10) || 15; }
  function weeksSorted(ssn) { return (ssn.weeks || []).slice().sort(function (a, b) { return (a.weekNumber || 0) - (b.weekNumber || 0); }); }
  function regDone(ssn) {
    if (ssn.isFinal === true) return true;          // a finished season finished its regular season (older ones have no weeks saved)
    var reg = regWeeks(ssn);
    var rw = weeksSorted(ssn).filter(function (w) { return (w.weekNumber || 0) <= reg; });
    return rw.length >= reg && rw.every(function (w) { return w.isComplete; });
  }
  function weeksDoneCount(ssn) { return (ssn.weeks || []).filter(function (w) { return w.isComplete; }).length; }
  /* Playoff weeks in the same shape as a regular week (league.html draws them the same way), plus
     po: 1 = Semifinals week, 2 = Finals week. Built from season.playoffs; a week counts as created
     once it's added in the Playoffs tab, and complete once its Week Complete switch is on. */
  var PO_WEEK_NAMES = ['', 'Semifinals', 'Finals Week'];
  function lastRegWeek(ssn) {   // finished seasons without a setting: the weeks on file
    var reg = parseInt(ssn.regularSeasonWeeks, 10) || 0;
    if (!reg && ssn.isFinal === true) (ssn.weeks || []).forEach(function (w) { reg = Math.max(reg, w.weekNumber || 0); });
    return reg || 15;
  }
  function playoffWeeks(ssn) {
    if (!ssn) return [];
    var po = ssn.playoffs || {}, pw = ssn.playoffWeeks || {}, done = ssn.playoffRoundsComplete || {};
    return [1, 2].map(function (stage) {
      var key = stage === 1 ? 'semis' : 'finals', games = [];
      ['semis', 'finals', 'consolation'].forEach(function (k) {
        if (!Array.isArray(po[k])) return;
        po[k].forEach(function (g) {
          if (!g || (!g.gameType && !g.homeMemberId && !g.awayMemberId)) return;   // blank placeholder
          if ((k === 'semis' || g.gameType === 'Consolation Semifinal' ? 1 : 2) !== stage) return;
          games.push({
            home: { memberId: g.homeMemberId || '', ownerName: g.homeOwnerName || '', teamName: g.homeTeamName || '', score: g.homeScore, projected: g.homeProjected },
            away: { memberId: g.awayMemberId || '', ownerName: g.awayOwnerName || '', teamName: g.awayTeamName || '', score: g.awayScore, projected: g.awayProjected },
            gameType: g.gameType || (k === 'semis' ? 'Semifinal' : k === 'finals' ? 'Championship' : ''), badge: g.badge
          });
        });
      });
      if (!pw[key] && !games.length) return null;
      return { weekNumber: lastRegWeek(ssn) + stage, isComplete: ssn.isFinal === true || !!done[key], highScorer: (pw[key] || {}).highScorer || {}, games: games, po: stage };
    }).filter(Boolean);
  }
  // Regular weeks, then any playoff weeks
  function allWeeks(ssn) {
    if (!ssn) return [];
    var po = playoffWeeks(ssn), reg = lastRegWeek(ssn);
    return weeksSorted(ssn).filter(function (w) { return !po.length || (w.weekNumber || 0) <= reg; }).concat(po);
  }
  // 'Week 9', or the round for a playoff week: 'Semifinals', 'Finals Week'
  function weekLabel(ssn, n) {
    var st = (parseInt(n, 10) || 0) - lastRegWeek(ssn || {});
    return playoffWeeks(ssn).length && PO_WEEK_NAMES[st] && st > 0 ? PO_WEEK_NAMES[st] : 'Week ' + n;
  }
  // "When week n is created": nothing comes after Finals Week, so the step after it is Season Complete
  function afterFinals(ssn, n) { return playoffWeeks(ssn).length > 0 && num(n) > lastRegWeek(ssn) + 2; }
  function weekCreated(ssn, n) { return afterFinals(ssn, n) ? ssn.isFinal === true : !!weekByNum(ssn, n); }
  function latestCompleteWeek(ssn) { var w = allWeeks(ssn).filter(function (x) { return x.isComplete; }); return w[w.length - 1] || null; }
  function openWeek(ssn) {
    var po = playoffWeeks(ssn).filter(function (w) { return (w.games || []).length; });
    if (po.length) return find(po, function (w) { return !w.isComplete; });   // the first playoff week still to play
    var ws = weeksSorted(ssn), last = ws[ws.length - 1];
    return last && !last.isComplete && (last.games || []).length ? last : null;
  }
  /* BRC rounds: complete only once you switch on Round Complete for it
     (season.brcRoundsComplete), counted in order from the Round of 64 */
  var BRC_ROUNDS = [['R64', 'Round of 64'], ['R32', 'Round of 32'], ['S16', 'Sweet 16'], ['E8', 'Elite 8'], ['F4', 'Final Four'], ['Final', 'Championship']];
  function brcRoundsDone(ssn) {
    var done = (ssn && ssn.brcRoundsComplete) || {}, out = [];
    for (var r = 0; r < BRC_ROUNDS.length; r++) { if (!done[BRC_ROUNDS[r][0]]) break; out.push(r); }
    return out;
  }
  function maxWeek(ssn) { return allWeeks(ssn).reduce(function (m, w) { return Math.max(m, w.weekNumber || 0); }, 0); }
  function weekByNum(ssn, n) { return find(allWeeks(ssn), function (w) { return String(w.weekNumber) === String(n); }); }

  // memberId → { w, l, ties, pf, pa, high } from a list of weeks (completed ones only)
  function tally(wkList) {
    var t = {};
    (wkList || []).filter(function (w) { return w.isComplete; }).forEach(function (wk) {
      (wk.games || []).forEach(function (g) {
        var hid = g.home && g.home.memberId, aid = g.away && g.away.memberId;
        var hs = num(g.home && g.home.score), as_ = num(g.away && g.away.score);
        if (!hid || !aid || (!hs && !as_)) return;
        [[hid, hs, as_], [aid, as_, hs]].forEach(function (s) {
          var r = t[s[0]] || (t[s[0]] = { w: 0, l: 0, ties: 0, pf: 0, pa: 0, high: 0 });
          r.pf += s[1]; r.pa += s[2];
          if (s[1] > r.high) r.high = s[1];
          if (s[1] > s[2]) r.w++; else if (s[1] < s[2]) r.l++; else r.ties++;
        });
      });
    });
    return t;
  }
  function recStr(r) { return r ? r.w + '-' + r.l + (r.ties ? '-' + r.ties : '') : ''; }

  /* ── Matchup of the Week pick: mirrors league.html ──
     Manual override (season.motwOverrides[week] = "idA|idB"), else most
     combined wins entering the week, tie-broken by the best power rank.
     Week 1 falls back to the closest projected spread. */
  function weeklyPowerRanks(weeks, standings) {
    weeks = (weeks || []).filter(function (w) { return w.isComplete; });
    var members = (standings || []).map(function (r) { return r.memberId; }).filter(Boolean);
    var ranks = {}, hist = {};
    members.forEach(function (m) { ranks[m] = []; hist[m] = []; });
    if (!weeks.length || !members.length) return ranks;
    function score(sc) {
      if (!sc.length) return 0;
      var avg = sc.reduce(function (s, v) { return s + v; }, 0) / sc.length;
      var w = [0.5, 0.3, 0.2], rec = sc.slice(-3).reverse(), w3 = 0, ws = 0;
      rec.forEach(function (s, i) { var wi = w[i] || 0.1; w3 += s * wi; ws += wi; });
      return (avg * 0.6) + ((ws > 0 ? w3 / ws : avg) * 0.4);
    }
    weeks.slice().sort(function (a, b) { return (a.weekNumber || 0) - (b.weekNumber || 0); }).forEach(function (wk) {
      (wk.games || []).forEach(function (g) {
        var h = g.home && g.home.memberId, a = g.away && g.away.memberId;
        if (h && hist[h]) hist[h].push(num(g.home.score));
        if (a && hist[a]) hist[a].push(num(g.away.score));
      });
      var sc = {};
      members.forEach(function (m) { sc[m] = score(hist[m]); });
      members.slice().sort(function (x, y) { return sc[y] - sc[x]; }).forEach(function (m, i) { ranks[m].push(i + 1); });
    });
    return ranks;
  }
  function motwPick(ssn, wk) {
    var games = (wk && wk.games) || [];
    if (!games.length) return -1;
    if (wk.po) {   // playoffs: the first semifinal, or the Championship
      for (var pi = 0; pi < games.length; pi++) if (games[pi].gameType === (wk.po === 1 ? 'Semifinal' : 'Championship')) return pi;
      return -1;
    }
    var wkNum = wk.weekNumber || 0, idx = -1;
    var ov = ((ssn.motwOverrides || {})[String(wkNum)] || '').split('|');
    if (ov[0]) {
      games.forEach(function (g, i) {
        var h = g.home && g.home.memberId, a = g.away && g.away.memberId;
        if (idx === -1 && h && a && ((h === ov[0] && a === ov[1]) || (h === ov[1] && a === ov[0]))) idx = i;
      });
      if (idx > -1) return idx;
    }
    var prior = (ssn.weeks || []).filter(function (w) { return w.isComplete && (w.weekNumber || 0) < wkNum; });
    if (prior.length) {
      var t = tally(prior), hist = weeklyPowerRanks(prior, ssn.standings), ranks = {}, best = null;
      Object.keys(hist).forEach(function (m) { if (hist[m].length) ranks[m] = hist[m][hist[m].length - 1]; });
      games.forEach(function (g, i) {
        var h = g.home && g.home.memberId, a = g.away && g.away.memberId;
        if (!h || !a) return;
        var wins = ((t[h] || {}).w || 0) + ((t[a] || {}).w || 0);
        var top = Math.min(ranks[h] || 99, ranks[a] || 99);
        if (!best || wins > best.wins || (wins === best.wins && top < best.rank)) best = { i: i, wins: wins, rank: top };
      });
      return best ? best.i : -1;
    }
    var closest = null;
    games.forEach(function (g, i) {
      var hp = parseFloat(g.home && g.home.projected), ap = parseFloat(g.away && g.away.projected);
      if (!isFinite(hp) || !isFinite(ap)) return;
      var d = Math.abs(hp - ap);
      if (!closest || d < closest.d) closest = { i: i, d: d };
    });
    return closest ? closest.i : -1;
  }
  var MOTW_BADGES = {
    upset: ['Upset Alert', 'Upset', '#d27474'], nail: ['Nail-Biter', 'Instant Classic', '#e6e1d3'],
    bubble: ['Bubble Battle', 'Bubble Battle', '#a58bd0'], rivalry: ['Rivalry', 'Rivalry', '#7a9ccc'],
    shootout: ['Shootout', 'Shootout', '#d98a52'], rock: ['Rock Fight', 'Rock Fight', '#a3a862'],
    blowout: ['Blowout Alert', 'Blowout', '#a0a0a0'], basement: ['Basement Bash', 'Basement Bash', '#5fa8a0']
  };
  function motwBadge(ssn, wk) {
    var ch = wk.po ? ((wk.games || [])[motwPick(ssn, wk)] || {}).badge : (ssn.motwBadges || {})[String(wk.weekNumber || '')];   // playoffs: saved on the game
    if (!ch || ch === 'none') return null;
    if (typeof ch === 'object') {
      var lbl = String(ch.label || '').trim();
      return lbl ? { label: lbl, color: (MOTW_BADGES[ch.color] || MOTW_BADGES.rivalry)[2] } : null;
    }
    var b = MOTW_BADGES[ch];
    return b ? { label: b[wk.isComplete ? 1 : 0], color: b[2] } : null;
  }

  /* ══════════════════════════════════════════════════════
     TEMPLATES (shared with the editor)
     parts: what each card can show. Every part has an on/off
     toggle in the editor; def is its starting value.
  ══════════════════════════════════════════════════════ */
  function P(key, label, def, sports) { return { key: key, label: label, def: def !== false, sports: sports || null }; }
  var F = ['football'], M = ['madness'];
  var TEMPLATES = {
    champion: {
      label: 'Champion', sports: ['football', 'madness'], event: true,
      blurb: 'The league champion, once the season is marked complete.',
      parts: [P('logo', 'Team logo'), P('owner', 'Owner name'), P('record', 'Record', true, F), P('seed', 'Playoff seed', true, F),
        P('titleScore', 'Title game score', true, F), P('points', 'Total points', true, M), P('picks', 'Correct picks', true, M),
        P('picked', 'Picked champion', true, M), P('note', 'Your note'), P('button', 'Button'), P('confetti', 'Confetti'), P('glow', 'Team-color glow')],
      entry: 'scale-in', idle: 'shimmer', priority: 4, days: 7, homeToo: true
    },
    regChamp: {
      label: 'Regular Season Champion', sports: F, event: true,
      blurb: 'Best record once every regular-season week is marked complete.',
      parts: [P('logo', 'Team logo'), P('owner', 'Owner name'), P('record', 'Record'), P('pf', 'Points for'), P('pa', 'Points against', false),
        P('seed', 'Playoff seed'), P('note', 'Your note'), P('button', 'Button'), P('confetti', 'Confetti'), P('glow', 'Team-color glow')],
      entry: 'scale-in', idle: 'shimmer', priority: 4, days: 3, homeToo: true
    },
    award: {
      label: 'Award Winner', sports: ['football', 'madness'], event: true,
      blurb: 'A season award and its winner, once the season is marked complete.',
      parts: [P('awardImage', 'Award image'), P('logo', 'Team logo instead of award image', false), P('owner', 'Owner name'),
        P('detail', 'Award detail (score, record…)'), P('note', 'Your note'), P('button', 'Button'), P('confetti', 'Confetti', false), P('glow', 'Glow')],
      entry: 'fade-up', idle: 'none', priority: 3, days: 3
    },
    recap: {
      label: 'Week Recap', sports: F, event: true, stale: true,
      blurb: 'The latest completed week: top score, top player, closest game, blowout, Matchup of the Week.',
      parts: [P('logo', 'Top scorer’s logo'), P('topTeam', 'Top score'), P('topPlayer', 'Top player'), P('closest', 'Closest game'),
        P('blowout', 'Biggest blowout'), P('motw', 'Matchup of the Week result'), P('note', 'Your note'), P('button', 'Button (Gazette)'), P('glow', 'Glow', false)],
      entry: 'fade-up', idle: 'none', priority: 2, days: 0
    },
    motw: {
      label: 'Matchup of the Week', sports: F, event: true, stale: true,
      blurb: 'This week’s featured game, before it’s played.',
      parts: [P('logos', 'Team logos'), P('owners', 'Owner names'), P('records', 'Records'), P('badge', 'Badge'), P('note', 'Your note'), P('button', 'Button')],
      entry: 'fade-up', idle: 'none', priority: 2, days: 0
    },
    roundLeader: {
      label: 'Round Leader', sports: M, event: true, stale: true,
      blurb: 'Who leads the BRC after a round, once you turn on Round Complete for it.',
      parts: [P('logo', 'Leader\u2019s logo'), P('owner', 'Owner name'), P('points', 'Total points'), P('lead', 'Lead over 2nd'),
        P('picks', 'Correct picks'), P('top3', 'Top 3 list'), P('note', 'Your note'), P('button', 'Button'), P('confetti', 'Confetti', false), P('glow', 'Glow')],
      entry: 'fade-up', idle: 'none', priority: 3, days: 0
    },
    countdown: {
      label: 'Countdown', sports: null, event: false,
      blurb: 'A live countdown to a date: draft night, kickoff, tip-off.',
      parts: [P('leagueLogo', 'League logo'), P('countdown', 'Countdown clock'), P('note', 'Your note'), P('button', 'Button', false), P('glow', 'Glow')],
      entry: 'fade-up', idle: 'pulse', priority: 3, days: 0
    },
    notice: {
      label: 'Notice', sports: null, event: false,
      blurb: 'Free-form message with rich text, letterhead and watermark.',
      parts: [P('letterhead', 'Letterhead image'), P('watermark', 'Watermark image'), P('button', 'Button', false)],
      entry: 'fade-up', idle: 'none', priority: 3, days: 0
    }
  };
  var ORDER = ['champion', 'regChamp', 'award', 'recap', 'motw', 'roundLeader', 'countdown', 'notice'];

  function partOn(ann, key) {
    if (ann.show && ann.show[key] !== undefined) return !!ann.show[key];
    var T = TEMPLATES[ann.template], p = T && find(T.parts, function (x) { return x.key === key; });
    return p ? p.def : true;
  }
  function partsFor(tpl, sport) {
    var T = TEMPLATES[tpl];
    return T ? T.parts.filter(function (p) { return !p.sports || !sport || p.sports.indexOf(sport) !== -1; }) : [];
  }
  function leaguePageKey(lg) { return 'league-' + String((lg && lg.name) || '').toLowerCase(); }
  function pageOptions() {
    var out = [{ key: 'home', label: 'Home page' }];
    (data().leagueData || []).forEach(function (lg) { out.push({ key: leaguePageKey(lg), label: (lg.name || 'League') + ' league page' }); });
    return out;
  }
  function defaultPages(tpl, lg) {
    var T = TEMPLATES[tpl] || {};
    if (!lg) return ['home'];
    return T.homeToo ? [leaguePageKey(lg), 'home'] : [leaguePageKey(lg)];
  }
  function newId() { return 'ann_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6); }
  function newItem(tpl, lgId) {
    var T = TEMPLATES[tpl] || TEMPLATES.notice;
    var lg = lgId ? leagueById(lgId) : null;
    return {
      id: newId(), template: tpl, active: false, source: 'manual', createdAt: new Date().toISOString(),
      leagueId: lg ? lg.id : '', seasonId: 'auto', memberId: 'auto', week: 'auto', round: 'auto', awardKey: '', countdownTo: '',
      startOnWeek: '', endOnWeek: '', eyebrowLogo: false, eyebrowLogoWhich: 'primary', eyebrowLogoSize: 42,
      heroLogoWhich: 'primary', heroLogoSize: 96,
      eyebrow: '', kicker: '', headline: '', sub: '', note: '', buttonLabel: '', buttonHref: '',
      title: '', body: '', letterheadUrl: '', letterheadHeight: '', watermarkUrl: '', watermarkOpacity: 0.07,
      show: {}, style: 'dispatch', position: 'top', ribbonLayout: 'float',
      marqueeLabel: '', showMarqueeLabel: true, marqueeLabelColor: '', marqueeSpeed: 'medium',
      pages: defaultPages(tpl, lg), startDate: '', endDate: '', endWhenStale: !!T.stale, priority: T.priority || 3,
      dismissBehavior: 'session', showDismiss: true, autoDismiss: false, autoDismissSecs: 10,
      entryAnimation: T.entry || 'fade-up', idleAnimation: T.idle || 'none'
    };
  }
  // Old announcements-admin.html items → Notice
  function migrateLegacy(o) {
    var it = newItem('notice', '');
    Object.keys(o || {}).forEach(function (k) { it[k] = o[k]; });
    it.template = 'notice';
    if (!it.id) it.id = newId();
    var op = parseFloat(it.watermarkOpacity);
    it.watermarkOpacity = isFinite(op) ? (op > 1 ? Math.min(op, 100) / 100 : op) : 0.07;
    if (!Array.isArray(it.pages)) it.pages = [];
    it.show = it.show || {};
    if (it.letterheadUrl) it.show.letterhead = true;
    if (it.watermarkUrl) it.show.watermark = true;
    it.source = 'imported';
    return it;
  }

  /* ══════════════════════════════════════════════════════
     RESOLVE: announcement + data → what to draw
     Returns { ok: true, vm } or { ok: false, why }.
  ══════════════════════════════════════════════════════ */
  // code: 'wait' = not yet (data not there yet), 'over' = it has run its course
  function no(why, code) { return { ok: false, why: why, code: code || '' }; }

  function base(ann, lg, ssn, info, extra) {
    var ctx = {
      league: lg ? lg.name : '', year: ssn ? ssn.year : '', team: info ? info.team : '', owner: info ? info.owner : ''
    };
    Object.keys(extra || {}).forEach(function (k) { ctx[k] = extra[k]; });
    return { template: ann.template, ctx: ctx, theme: theme(info && info.c1, info && info.c2, lg),
      eyebrow: '', kicker: '', headline: '', sub: '', hero: null, stats: [], lines: [], rows: [],
      countdown: null, note: '', button: null, confetti: false, glow: false, ribbon: { title: '', body: '' } };
  }
  function finish(ann, vm, d) {
    var c = vm.ctx;
    vm.eyebrow  = fill(has(ann.eyebrow) ? ann.eyebrow : 'Commissioner\u2019s Office', c);
    vm.eyebrowLogo = eyebrowLogo(ann, d.lg);
    vm.kicker   = fill(has(ann.kicker) ? ann.kicker : d.kicker || '', c);
    vm.headline = fill(has(ann.headline) ? ann.headline : d.headline || '', c);
    vm.sub      = fill(has(ann.sub) ? ann.sub : d.sub || '', c);
    vm.note     = partOn(ann, 'note') ? fill(ann.note || '', c) : '';
    if (partOn(ann, 'button')) {
      var label = fill(has(ann.buttonLabel) ? ann.buttonLabel : (d.button && d.button.label) || '', c);
      var href  = has(ann.buttonHref) ? ann.buttonHref : (d.button && d.button.href) || '';
      if (label && href) vm.button = { label: label, href: href };
    }
    vm.confetti = partOn(ann, 'confetti') && !!find(TEMPLATES[ann.template].parts, function (p) { return p.key === 'confetti'; });
    vm.glow = partOn(ann, 'glow') && !!find(TEMPLATES[ann.template].parts, function (p) { return p.key === 'glow'; });
    vm.ribbon = {
      title: vm.kicker || vm.headline,
      body: d.ribbonBody != null ? d.ribbonBody : (vm.kicker ? vm.headline : '') + (vm.sub ? (vm.headline ? ' \u00b7 ' : '') + vm.sub : '')
    };
    vm.text = [vm.ribbon.title, vm.ribbon.body].filter(Boolean).join(' \u00b7 ');
    return { ok: true, vm: vm };
  }
  // which: 'primary' (League Info › Primary Logo) or 'alt' (Alternate Logo, falls back to Primary)
  function leagueLogo(lg, which) {
    if (!lg) return '';
    if (which === 'alt' && lg.logoAlt) return lg.logoAlt;
    return lg.logo || lg.heroTitleImage || '';
  }
  function clampPx(v, d, lo, hi) { var n = num(v) || d; return Math.max(lo, Math.min(hi, n)); }
  function eyebrowLogo(ann, lg) {
    var src = ann.eyebrowLogo ? leagueLogo(lg, ann.eyebrowLogoWhich) : '';
    return src ? { src: src, alt: lg.name || 'League', h: clampPx(ann.eyebrowLogoSize, 42, 20, 140) } : null;
  }
  function logoHero(ann, info, key) {
    if (!partOn(ann, key || 'logo') || !info) return null;
    return { type: 'logo', src: info.logo || '', init: initials(info.team || info.owner), alt: info.team || '' };
  }
  function initials(s) { return String(s || '?').split(/\s+/).filter(Boolean).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase(); }
  function pickMid(ann) { return ann.memberId && ann.memberId !== 'auto' ? ann.memberId : ''; }
  function stat(list, on, v, l) { if (on && has(v)) list.push({ v: String(v), l: l }); }

  var R = {};

  R.champion = function (ann, lg, ssn) {
    if (ssn.isFinal !== true) return no(ssn.year + ' isn\u2019t marked complete yet, so there\u2019s no champion. It shows once the season is final.', 'wait');
    var mid = pickMid(ann) || ssn.championMemberId || '';
    if (!mid && !ssn.championTeamName) return no('No champion is saved for ' + ssn.year + '.');
    var info = mid ? teamInfo(lg, ssn, mid) : { team: '', owner: '' };
    if (!pickMid(ann)) { info.team = info.team || ssn.championTeamName || ''; info.owner = info.owner || ssn.championName || ''; }
    var vm = base(ann, lg, ssn, info), foot = lg.sport === 'football';
    var row = standingsRow(ssn, mid) || {};
    vm.hero = logoHero(ann, info);
    if (foot) {
      stat(vm.stats, partOn(ann, 'record'), ssn.record || row.record, 'Record');
      stat(vm.stats, partOn(ann, 'seed'), has(ssn.seed) ? '#' + String(ssn.seed).replace('#', '') : '', 'Playoff seed');
      if (partOn(ann, 'titleScore') && has(ssn.championshipScore)) vm.lines.push('Title game: ' + ssn.championshipScore);
    } else {
      stat(vm.stats, partOn(ann, 'points'), row.totalPoints, 'Total points');
      stat(vm.stats, partOn(ann, 'picks'), row.correctPicks, 'Correct picks');
      if (partOn(ann, 'picked') && has(row.predictedChampion)) vm.lines.push('Picked ' + row.predictedChampion + ' to win it all');
    }
    if (!partOn(ann, 'owner')) vm.ctx.owner = '';
    return finish(ann, vm, {
      lg: lg, kicker: '{year} {league} Champions', headline: '{team}', sub: partOn(ann, 'owner') ? '{owner}' : '',
      button: mid ? (foot ? { label: 'View team', href: 'team.html?id=' + encodeURIComponent(mid) } : { label: 'View playa', href: 'playa.html?id=' + encodeURIComponent(mid) })
                  : { label: 'View league', href: 'league.html?league=' + encodeURIComponent(lg.name) }
    });
  };

  R.regChamp = function (ann, lg, ssn) {
    if (!regDone(ssn)) {
      var done = weeksDoneCount(ssn), reg = regWeeks(ssn);
      return no('The ' + ssn.year + ' regular season isn\u2019t complete yet (' + Math.min(done, reg) + ' of ' + reg + ' weeks marked complete). It shows once every regular-season week is complete.', 'wait');
    }
    var reg2 = regWeeks(ssn);
    var t = tally((ssn.weeks || []).filter(function (w) { return (w.weekNumber || 0) <= reg2; }));
    var rows = (ssn.standings || []).slice().sort(function (a, b) { return (num(a.rank) || 99) - (num(b.rank) || 99); });
    var mid = pickMid(ann) || ((ssn.stats || {}).regularSeasonChamp || {}).memberId || (rows[0] && num(rows[0].rank) ? rows[0].memberId : '');
    if (!mid) {
      var best = null;
      Object.keys(t).forEach(function (m) {
        var r = t[m], key = r.w + r.ties / 2;
        if (!best || key > best.k || (key === best.k && r.pf > best.pf)) best = { m: m, k: key, pf: r.pf };
      });
      mid = best ? best.m : '';
    }
    if (!mid) return no('No team found for ' + ssn.year + '.');
    var info = teamInfo(lg, ssn, mid), row = standingsRow(ssn, mid) || {}, tr = t[mid];
    var vm = base(ann, lg, ssn, info);
    vm.hero = logoHero(ann, info);
    stat(vm.stats, partOn(ann, 'record'), row.record || recStr(tr), 'Record');
    stat(vm.stats, partOn(ann, 'pf'), has(row.pointsFor) ? pts(row.pointsFor) : (tr ? pts(tr.pf) : ''), 'Points for');
    stat(vm.stats, partOn(ann, 'pa'), has(row.pointsAgainst) ? pts(row.pointsAgainst) : (tr ? pts(tr.pa) : ''), 'Points against');
    stat(vm.stats, partOn(ann, 'seed'), num(row.rank) ? '#' + num(row.rank) : '#1', 'Playoff seed');
    vm.ctx.record = row.record || recStr(tr);
    return finish(ann, vm, {
      lg: lg, kicker: '{year} {league} Regular Season Champions', headline: '{team}', sub: partOn(ann, 'owner') ? '{owner}' : '',
      button: { label: 'View standings', href: 'league.html?league=' + encodeURIComponent(lg.name) }
    });
  };

  function awardList(lg) {
    var out = [];
    Object.keys(lg.awards || {}).forEach(function (k) { if (lg.awards[k]) out.push({ key: k, label: lg.awards[k], image: (lg.awardImages || {})[k] || '' }); });
    (lg.customAwards || []).forEach(function (a) { if (a && a.id) out.push({ key: 'custom:' + a.id, label: a.label || 'Custom award', image: a.image || '', desc: a.description || '' }); });
    return out;
  }
  function statDetail(s) {
    if (!s) return '';
    var wk = num(s.week) ? ' \u00b7 Week ' + num(s.week) : '';
    if (has(s.record)) return 'Record ' + s.record;
    if (num(s.points)) return (s.playerName ? s.playerName + ' \u00b7 ' : '') + pts(s.points) + ' pts' + wk;
    if (num(s.score)) return pts(s.score) + ' pts' + wk;
    if (num(s.total)) return (s.playerName ? s.playerName + ' \u00b7 ' : '') + pts(s.total) + ' total';
    if (num(s.margin)) return 'Won by ' + pts(s.margin) + (s.opponent ? ' over ' + s.opponent : '') + wk;
    if (has(s.value)) return String(s.value);
    return '';
  }
  function awardWinner(lg, ssn, key) {
    if (key.indexOf('custom:') === 0) {
      var id = key.slice(7), cs = find(ssn.customStats, function (x) { return x && x.customAwardId === id; }) || {};
      return { mid: cs.memberId || '', team: cs.teamName || '', owner: cs.ownerName || '', detail: has(cs.value) ? String(cs.value) : '' };
    }
    var s = (ssn.stats || {})[key] || {};
    return { mid: s.memberId || '', team: s.teamName || s.team || '', owner: s.ownerName || '', detail: statDetail(s) };
  }
  R.award = function (ann, lg, ssn) {
    var key = ann.awardKey || '';
    var aw = find(awardList(lg), function (a) { return a.key === key; });
    if (!aw) return no('Pick an award.');
    var manual = pickMid(ann);
    if (!manual && ssn.isFinal !== true) return no(ssn.year + ' isn\u2019t marked complete yet, so awards aren\u2019t final. It shows once the season is final (or pick the winner yourself).', 'wait');
    var w = awardWinner(lg, ssn, key);
    var mid = manual || w.mid;
    if (!mid && !w.owner) return no('No winner is saved for ' + aw.label + ' in ' + ssn.year + ' (Season Awards). Pick the winner here or save it there.');
    var info = mid ? teamInfo(lg, ssn, mid) : { team: w.team, owner: w.owner };
    if (!manual) { info.team = info.team || w.team; info.owner = info.owner || w.owner; }
    var vm = base(ann, lg, ssn, info, { award: aw.label });
    if (partOn(ann, 'logo')) vm.hero = logoHero(ann, info);
    else if (partOn(ann, 'awardImage') && aw.image) vm.hero = { type: 'award', src: aw.image, alt: aw.label };
    if (partOn(ann, 'detail')) {
      if (!manual && w.detail) vm.lines.push(w.detail);
      if (aw.desc) vm.lines.push(aw.desc);
    }
    return finish(ann, vm, {
      lg: lg, kicker: '{year} {league} \u00b7 {award}', headline: '{team}', sub: partOn(ann, 'owner') ? '{owner}' : '',
      button: { label: 'Trophy case', href: 'trophy-case.html' },
      ribbonBody: info.team + (partOn(ann, 'owner') && info.owner ? ' \u00b7 ' + info.owner : '')
    });
  };

  function sides(g, lg, ssn) {
    var h = g.home || {}, a = g.away || {};
    return {
      h: { id: h.memberId, team: h.teamName || (h.memberId ? teamInfo(lg, ssn, h.memberId).team : ''), s: num(h.score) },
      a: { id: a.memberId, team: a.teamName || (a.memberId ? teamInfo(lg, ssn, a.memberId).team : ''), s: num(a.score) }
    };
  }
  R.recap = function (ann, lg, ssn) {
    var wk = ann.week && ann.week !== 'auto' ? weekByNum(ssn, ann.week) : latestCompleteWeek(ssn);
    if (!wk) return no(ann.week && ann.week !== 'auto' ? weekLabel(ssn, ann.week) + ' isn\u2019t in the ' + ssn.year + ' data.' : 'No week of ' + ssn.year + ' is marked complete yet.', 'wait');
    if (!wk.isComplete) return no(weekLabel(ssn, wk.weekNumber) + ' isn\u2019t marked complete yet. Recaps use completed weeks only.', 'wait');
    if (ann.endWhenStale && ann.week && ann.week !== 'auto') {
      var later = allWeeks(ssn).some(function (w) { return w.isComplete && (w.weekNumber || 0) > (wk.weekNumber || 0); });
      if (later) return no('A newer week is complete, so this recap has ended.', 'over');
      if (wk.po === 2 && ssn.isFinal === true) return no('The season is complete, so this recap has ended.', 'over');   // no week comes after the finals
    }
    var games = (wk.games || []).map(function (g) { return sides(g, lg, ssn); }).filter(function (x) { return x.h.id && x.a.id && (x.h.s || x.a.s); });
    if (!games.length) return no(weekLabel(ssn, wk.weekNumber) + ' has no scores.');
    var top = null, close = null, blow = null;
    games.forEach(function (x) {
      [x.h, x.a].forEach(function (s) { if (!top || s.s > top.s) top = s; });
      var m = Math.abs(x.h.s - x.a.s);
      if (!close || m < close.m) close = { m: m, x: x };
      if (!blow || m > blow.m) blow = { m: m, x: x };
    });
    function wl(x) { return x.h.s >= x.a.s ? [x.h, x.a] : [x.a, x.h]; }
    var info = teamInfo(lg, ssn, top.id);
    var vm = base(ann, lg, ssn, info, { week: wk.weekNumber });
    vm.hero = logoHero(ann, info);
    if (partOn(ann, 'topTeam')) vm.rows.push({ k: 'Top score', v: top.team, s: pts(top.s) });
    var hs = wk.highScorer;
    if (partOn(ann, 'topPlayer') && hs && hs.playerName) vm.rows.push({ k: 'Top player', v: hs.playerName, s: pts(hs.points) + (hs.teamName ? ' \u00b7 ' + hs.teamName : '') });
    if (partOn(ann, 'closest') && close) { var c = wl(close.x); vm.rows.push({ k: 'Closest game', v: c[0].team + ' over ' + c[1].team, s: 'by ' + pts(close.m) }); }
    if (partOn(ann, 'blowout') && blow && blow.x !== close.x) { var b = wl(blow.x); vm.rows.push({ k: 'Biggest blowout', v: b[0].team + ' over ' + b[1].team, s: 'by ' + pts(blow.m) }); }
    if (partOn(ann, 'motw') && wk.po) {   // playoffs: both semifinals, or the Championship
      (wk.games || []).forEach(function (pg) {
        if (pg.gameType !== (wk.po === 1 ? 'Semifinal' : 'Championship')) return;
        var px = sides(pg, lg, ssn);
        if (!px.h.id || !px.a.id || (!px.h.s && !px.a.s)) return;
        var pr = wl(px);
        vm.rows.push({ k: pg.gameType, v: pr[0].team + ' over ' + pr[1].team, s: pts(pr[0].s) + ' \u2013 ' + pts(pr[1].s) });
      });
    } else if (partOn(ann, 'motw')) {
      var i = motwPick(ssn, wk), g = i > -1 ? wk.games[i] : null;
      if (g) { var mx = wl(sides(g, lg, ssn)); vm.rows.push({ k: 'Matchup of the Week', v: mx[0].team + ' over ' + mx[1].team, s: pts(mx[0].s) + ' \u2013 ' + pts(mx[1].s) }); }
    }
    return finish(ann, vm, {
      lg: lg, kicker: '{league} \u00b7 {year} Season', headline: wk.po ? PO_WEEK_NAMES[wk.po] + ' Recap' : 'Week {week} Recap', sub: '',
      button: { label: 'Read the Gazette', href: 'gazette.html?league=' + String(lg.name).toLowerCase() + '&season=' + encodeURIComponent(ssn.year) + '&week=' + (wk.po ? ['', 'semis', 'final'][wk.po] : wk.weekNumber) },
      ribbonBody: top.team + ' led with ' + pts(top.s)
    });
  };

  R.motw = function (ann, lg, ssn) {
    var wk = ann.week && ann.week !== 'auto' ? weekByNum(ssn, ann.week) : openWeek(ssn);
    if (!wk) return no(ann.week && ann.week !== 'auto' ? weekLabel(ssn, ann.week) + ' isn\u2019t in the ' + ssn.year + ' data.' : 'No open week with matchups yet. Add next week\u2019s games first.', 'wait');
    if (wk.isComplete && (ann.endWhenStale || !ann.week || ann.week === 'auto')) return no(weekLabel(ssn, wk.weekNumber) + (wk.po === 1 ? ' are' : ' is') + ' complete, so its matchup preview has ended.', 'over');
    var i = motwPick(ssn, wk), g = i > -1 ? wk.games[i] : null;
    if (!g || !g.home || !g.away || !g.home.memberId || !g.away.memberId) return no(wk.po ? 'The ' + (wk.po === 1 ? 'semifinal' : 'Championship') + ' teams aren\u2019t set yet.' : 'Couldn\u2019t pick a Matchup of the Week for week ' + wk.weekNumber + '.');
    var prior = (ssn.weeks || []).filter(function (w) { return w.isComplete && (w.weekNumber || 0) < (wk.weekNumber || 0) && (!wk.po || (w.weekNumber || 0) <= lastRegWeek(ssn)); });
    var t = tally(prior);   // playoffs: the regular-season record
    var A = teamInfo(lg, ssn, g.home.memberId), B = teamInfo(lg, ssn, g.away.memberId);
    A.rec = recStr(t[A.id] || { w: 0, l: 0, ties: 0 }); B.rec = recStr(t[B.id] || { w: 0, l: 0, ties: 0 });
    var vm = base(ann, lg, ssn, A, { week: wk.weekNumber, teamA: A.team, teamB: B.team });
    vm.theme = theme(A.c1, B.c1, lg);
    vm.theme.c2b = readable(hexRgb(B.c1) ? B.c1 : '#e8e8e8', 4.5);
    var badge = partOn(ann, 'badge') ? motwBadge(ssn, wk) : null;
    vm.hero = { type: 'vs', logos: partOn(ann, 'logos'), owners: partOn(ann, 'owners'), records: partOn(ann, 'records'),
      a: { src: A.logo, init: initials(A.team), team: A.team, owner: A.owner, rec: A.rec, c: readable(A.c1 || '#888888', 3) },
      b: { src: B.logo, init: initials(B.team), team: B.team, owner: B.owner, rec: B.rec, c: readable(B.c1 || '#888888', 3) },
      badge: badge };
    var rec = partOn(ann, 'records');
    // Semifinals week has two featured games: the first is drawn large, the other is listed under it
    var others = wk.po === 1 ? wk.games.filter(function (x, xi) { return xi !== i && x.gameType === 'Semifinal' && x.home.memberId && x.away.memberId; }).map(function (x) {
      return teamInfo(lg, ssn, x.home.memberId).team + ' vs ' + teamInfo(lg, ssn, x.away.memberId).team;
    }) : [];
    others.forEach(function (o) { vm.rows.push({ k: 'Other semifinal', v: o }); });
    return finish(ann, vm, {
      lg: lg, kicker: wk.po === 2 ? '{year} {league} Championship' : wk.po ? 'Semifinals \u00b7 Matchup of the Week' : 'Week {week} \u00b7 Matchup of the Week', headline: '', sub: '',
      button: { label: 'See the matchup', href: 'league.html?league=' + encodeURIComponent(lg.name) },
      ribbonBody: A.team + (rec ? ' (' + A.rec + ')' : '') + ' vs ' + B.team + (rec ? ' (' + B.rec + ')' : '') + (badge ? ' \u00b7 ' + badge.label : '') + others.map(function (o) { return ' \u00b7 ' + o; }).join('')
    });
  };

  R.roundLeader = function (ann, lg, ssn) {
    var done = brcRoundsDone(ssn);
    if (!done.length) return no('No ' + ssn.year + ' round has Round Complete turned on yet (BRC season \u203a Standings).', 'wait');
    var r = ann.round && ann.round !== 'auto' ? parseInt(ann.round, 10) : done[done.length - 1];
    if (!isFinite(r) || r < 0 || r > 5) return no('Pick a round.');
    if (done.indexOf(r) === -1) return no('The ' + BRC_ROUNDS[r][1] + ' doesn\u2019t have Round Complete turned on yet.', 'wait');
    if (ann.endWhenStale && ann.round && ann.round !== 'auto' && done[done.length - 1] > r) return no('A later round is complete, so this has ended.', 'over');
    var rows = (ssn.standings || []).filter(function (x) { return x.memberId; }).map(function (x) {
      var p = 0, k = 0;
      for (var i = 0; i <= r; i++) { p += num((x.pointsByRound || [])[i]); k += num((x.picksByRound || [])[i]); }
      return { mid: x.memberId, pts: p, picks: k };
    }).sort(function (a, b) { return b.pts - a.pts; });
    if (!rows.length || !rows[0].pts) return no('No points saved through the ' + BRC_ROUNDS[r][1] + ' yet.', 'wait');
    var top = rows[0], second = rows[1], tied = second && second.pts === top.pts;
    var info = teamInfo(lg, ssn, top.mid);
    var vm = base(ann, lg, ssn, info, { round: BRC_ROUNDS[r][1] });
    vm.hero = logoHero(ann, info);
    stat(vm.stats, partOn(ann, 'points'), String(top.pts), 'Points');
    stat(vm.stats, partOn(ann, 'lead'), !second ? '' : tied ? 'Tied' : '+' + (top.pts - second.pts), 'Lead');
    stat(vm.stats, partOn(ann, 'picks'), String(top.picks), 'Correct picks');
    if (partOn(ann, 'top3')) {
      ['1st', '2nd', '3rd'].forEach(function (place, i) {
        var x = rows[i];
        if (x) vm.rows.push({ k: place, v: teamInfo(lg, ssn, x.mid).team, s: x.pts + ' pts' });
      });
    }
    return finish(ann, vm, {
      lg: lg, kicker: '{league} \u00b7 ' + (tied ? 'Tied for the lead after the {round}' : 'Leader after the {round}'), headline: '{team}', sub: partOn(ann, 'owner') ? '{owner}' : '',
      button: { label: 'See standings', href: 'league.html?league=' + encodeURIComponent(lg.name) },
      ribbonBody: info.team + ' \u00b7 ' + top.pts + ' pts' + (second && !tied ? ' (+' + (top.pts - second.pts) + ')' : '')
    });
  };

  function countParts(to) {
    var ms = Math.max(0, to - Date.now()), s = Math.floor(ms / 1000);
    return { done: ms <= 0, d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 };
  }
  function countText(to) {
    var c = countParts(to);
    if (c.done) return 'It\u2019s time';
    return (c.d ? c.d + 'd ' : '') + c.h + 'h ' + c.m + 'm';
  }
  R.countdown = function (ann, lg) {
    var to = ann.countdownTo ? new Date(ann.countdownTo).getTime() : NaN;
    if (!isFinite(to)) return no('Pick the date and time to count down to.');
    var ssn = lg ? currentSeason(lg) : null;
    var vm = base(ann, lg, ssn, null);
    var logo = leagueLogo(lg, ann.heroLogoWhich || 'primary');
    if (partOn(ann, 'leagueLogo') && logo) vm.hero = { type: 'league', src: logo, alt: lg.name, h: clampPx(ann.heroLogoSize, 96, 40, 220) };
    if (partOn(ann, 'countdown')) vm.countdown = { to: to };
    return finish(ann, vm, {
      lg: lg, kicker: lg ? '{league}' : '', headline: 'Coming up', sub: '',
      ribbonBody: countText(to)
    });
  };

  function resolveNotice(ann, lg) {
    var vm = base(ann, lg, null, null);
    vm.legacy = true;
    vm.eyebrow = has(ann.eyebrow) ? ann.eyebrow : 'Commissioner\u2019s Office';
    vm.eyebrowLogo = eyebrowLogo(ann, lg);
    vm.headline = ann.title || '';
    vm.bodyHtml = ann.body || '';
    vm.letterhead = partOn(ann, 'letterhead') && ann.letterheadUrl ? { src: ann.letterheadUrl, h: parseInt(ann.letterheadHeight, 10) || 0 } : null;
    vm.watermark = partOn(ann, 'watermark') && ann.watermarkUrl ? { src: ann.watermarkUrl, o: ann.watermarkOpacity != null ? Math.min(1, num(ann.watermarkOpacity) > 1 ? num(ann.watermarkOpacity) / 100 : num(ann.watermarkOpacity)) : 0.07 } : null;
    if (partOn(ann, 'button') && has(ann.buttonLabel) && has(ann.buttonHref)) vm.button = { label: ann.buttonLabel, href: ann.buttonHref };
    var d = document.createElement('div');
    d.innerHTML = vm.bodyHtml;
    vm.ribbon = { title: vm.headline, body: '' , bodyHtml: vm.bodyHtml };
    vm.text = (vm.headline ? vm.headline + ((d.textContent || '').trim() ? ' \u00b7 ' : '') : '') + (d.textContent || '').trim();
    return { ok: true, vm: vm };
  }

  function resolve(ann, dataOverride) {
    var prev = DATA;
    DATA = dataOverride || null;
    try {
      var T = TEMPLATES[ann && ann.template];
      if (!T) return no('Unknown template.');
      var lg = ann.leagueId ? leagueById(ann.leagueId) : null;
      // "When a week is created" start and end (OFC): waits for / ends at that week in the data
      if (lg && lg.sport === 'football' && (num(ann.startOnWeek) || num(ann.endOnWeek))) {
        var ws = seasonFor(lg, ann.seasonId);
        if (num(ann.startOnWeek) && !weekCreated(ws || {}, num(ann.startOnWeek))) return no(afterFinals(ws, num(ann.startOnWeek)) ? 'Waits until the season is complete.' : 'Waits until ' + weekLabel(ws, num(ann.startOnWeek)).replace(/^Semifinals$/, 'Semifinals week') + ' is created.', 'wait');
        if (num(ann.endOnWeek) && weekCreated(ws || {}, num(ann.endOnWeek))) return no(afterFinals(ws, num(ann.endOnWeek)) ? 'Ended when the season was completed.' : 'Ended when ' + weekLabel(ws, num(ann.endOnWeek)).replace(/^Semifinals$/, 'Semifinals week') + ' was created.', 'over');
      }
      if (ann.template === 'notice') return resolveNotice(ann, lg);
      if (ann.template === 'countdown') return R.countdown(ann, lg);
      if (!lg) return no('Pick a league.');
      if (T.sports && T.sports.indexOf(lg.sport) === -1) return no(T.label + ' isn\u2019t available for ' + lg.name + '.');
      var ssn = seasonFor(lg, ann.seasonId);
      if (!ssn) return no('That season isn\u2019t in the data.');
      return R[ann.template](ann, lg, ssn);
    } catch (e) {
      return no('Couldn\u2019t build this announcement (' + e.message + ').');
    } finally {
      DATA = prev;
    }
  }

  /* ══════════════════════════════════════════════════════
     WHEN AND WHERE
  ══════════════════════════════════════════════════════ */
  function when(v) { var t = v ? new Date(v).getTime() : NaN; return isFinite(t) ? t : null; }
  // 'draft' | 'scheduled' | 'live' | 'ended'
  function status(ann, now) {
    now = now || Date.now();
    if (!ann.active) return 'draft';
    var s = when(ann.startDate), e = when(ann.endDate);
    if (e !== null && now > e) return 'ended';
    if (s !== null && now < s) return 'scheduled';
    return 'live';
  }
  // status() plus the data: waiting for data counts as scheduled, run its course as ended
  function statusFor(ann, d, now) {
    var st = status(ann, now);
    if (st !== 'live' && st !== 'scheduled') return st;
    var r = resolve(ann, d);
    if (!r.ok && r.code === 'wait') return 'scheduled';
    if (!r.ok && r.code === 'over') return 'ended';
    return st;
  }
  function currentPageKey() {
    var file = window.location.pathname.split('/').pop().toLowerCase().replace('.html', '');
    if (file === 'index' || file === '') return 'home';
    if (file === 'league') {
      var m = window.location.search.match(/[?&]league=([^&]+)/i);
      return 'league-' + (m ? decodeURIComponent(m[1]).toLowerCase() : 'ofc');
    }
    return file;
  }
  function onPage(ann, key) {
    return !Array.isArray(ann.pages) || !ann.pages.length || ann.pages.indexOf(key) !== -1;
  }
  function list(src) {
    if (src && Array.isArray(src.items)) return src.items;
    return Array.isArray(src) ? src : [];
  }
  function siteItems() {
    if (window.OFL_PREVIEW) {
      try {
        var p = JSON.parse(localStorage.getItem('ofl_preview_data') || 'null');
        if (p && p.announcements) return list(p.announcements);
      } catch (e) { /* fall through */ }
    }
    return list(window.OFL_DATA && window.OFL_DATA.announcements);
  }

  /* ── Dismiss state (ignored inside Preview) ── */
  function readIds(store, key) { try { return (store.getItem(key) || '').split(',').filter(Boolean); } catch (e) { return []; } }
  function isDismissed(ann) {
    if (window.OFL_PREVIEW) return false;
    if (ann.dismissBehavior === 'session') return readIds(sessionStorage, SESSION_KEY).indexOf(ann.id) !== -1;
    if (ann.dismissBehavior === 'permanent') return readIds(localStorage, PERM_KEY).indexOf(ann.id) !== -1;
    return false;
  }
  function markDismissed(ann, ctx) {
    if (ctx.preview || window.OFL_PREVIEW) return;
    try {
      var store = ann.dismissBehavior === 'session' ? sessionStorage : ann.dismissBehavior === 'permanent' ? localStorage : null;
      var key = ann.dismissBehavior === 'session' ? SESSION_KEY : PERM_KEY;
      if (!store) return;
      var ids = readIds(store, key);
      if (ids.indexOf(ann.id) === -1) ids.push(ann.id);
      store.setItem(key, ids.join(','));
    } catch (e) { /* storage blocked */ }
  }

  /* ══════════════════════════════════════════════════════
     DRAWING
     ctx: { mount, preview, compact, onClose }
  ══════════════════════════════════════════════════════ */
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  // A league logo that won't load turns back into the text label
  function labelFallbacks(root) {
    root.querySelectorAll('img[data-ann-lbl]').forEach(function (img) {
      img.addEventListener('error', function () {
        var p = img.parentNode;
        if (!p) return;
        p.classList.remove('ann-eyebrow--logo');
        p.innerHTML = txt(p.getAttribute('data-ann-alt') || 'Commissioner\u2019s Office');
      });
    });
  }
  function imgFallbacks(root) {
    labelFallbacks(root);
    root.querySelectorAll('img[data-ann-img]').forEach(function (img) {
      img.addEventListener('error', function () { var p = img.parentNode; if (p) p.classList.add('is-noimg'); img.remove(); });
    });
  }
  function disc(src, init, alt) {
    return '<span class="ann-disc' + (src ? ' has-img' : '') + '">' + '<span class="ann-disc-init" aria-hidden="true">' + txt(init || '?') + '</span>' +
      (src ? '<img data-ann-img src="' + esc(src) + '" alt="' + esc(alt || '') + '" />' : '') + '</span>';
  }
  function heroHtml(vm) {
    var h = vm.hero;
    if (!h) return '';
    if (h.type === 'logo') {
      return '<div class="ann-hero' + (vm.glow ? ' has-glow' : '') + '">' + (vm.glow ? '<span class="ann-hero-glow" aria-hidden="true"></span>' : '') + disc(h.src, h.init, h.alt) + '</div>';
    }
    if (h.type === 'award') return '<div class="ann-award' + (vm.glow ? ' has-glow' : '') + '">' + (vm.glow ? '<span class="ann-hero-glow" aria-hidden="true"></span>' : '') + '<img data-ann-img src="' + esc(h.src) + '" alt="' + esc(h.alt) + '" /></div>';
    if (h.type === 'league') return '<div class="ann-league' + (vm.glow ? ' has-glow' : '') + '" style="--ann-hero-h:' + (h.h || 96) + 'px">' + (vm.glow ? '<span class="ann-hero-glow" aria-hidden="true"></span>' : '') + '<img data-ann-img src="' + esc(h.src) + '" alt="' + esc(h.alt) + '" /></div>';
    if (h.type === 'vs') {
      var side = function (s) {
        return '<div class="ann-vs-side" style="--ann-side:' + esc(s.c) + '">' + (h.logos ? disc(s.src, s.init, s.team) : '') +
          '<span class="ann-vs-team">' + txt(s.team) + '</span>' +
          (h.owners && s.owner ? '<span class="ann-vs-owner">' + txt(s.owner) + '</span>' : '') +
          (h.records ? '<span class="ann-vs-rec">' + txt(s.rec) + '</span>' : '') + '</div>';
      };
      return '<div class="ann-vs">' + side(h.a) + '<span class="ann-vs-x" aria-hidden="true">vs</span>' + side(h.b) + '</div>' +
        (h.badge ? '<span class="ann-badge" style="--ann-badge:' + esc(h.badge.color) + '">' + txt(h.badge.label) + '</span>' : '');
    }
    return '';
  }
  function countHtml(to) {
    var c = countParts(to);
    if (c.done) return '<div class="ann-count is-done"><span class="ann-count-done">It\u2019s time</span></div>';
    function u(n, l) { return '<span class="ann-count-u"><b>' + n + '</b><i>' + l + '</i></span>'; }
    return '<div class="ann-count" role="timer" aria-label="' + esc(countText(to)) + ' to go">' +
      u(c.d, c.d === 1 ? 'day' : 'days') + u(c.h, 'hrs') + u(('0' + c.m).slice(-2), 'min') + u(('0' + c.s).slice(-2), 'sec') + '</div>';
  }
  function cardHtml(vm) {
    var h = '';
    if (vm.confetti) { h += '<div class="ann-confetti" aria-hidden="true">'; for (var i = 0; i < 12; i++) h += '<i></i>'; h += '</div>'; }
    h += vm.eyebrowLogo
      ? '<p class="ann-eyebrow ann-eyebrow--logo" style="--ann-lbl-h:' + vm.eyebrowLogo.h + 'px" data-ann-alt="' + esc(vm.eyebrow) + '"><img data-ann-lbl src="' + esc(vm.eyebrowLogo.src) + '" alt="' + esc(vm.eyebrowLogo.alt) + '" /></p>'
      : '<p class="ann-eyebrow">' + txt(vm.eyebrow) + '</p>';
    h += heroHtml(vm);
    if (vm.kicker) h += '<p class="ann-kicker">' + txt(vm.kicker) + '</p>';
    if (vm.headline) h += '<h2 class="ann-headline">' + txt(vm.headline) + '</h2>';
    if (vm.sub) h += '<p class="ann-sub">' + txt(vm.sub) + '</p>';
    if (vm.stats.length || vm.rows.length || vm.lines.length || vm.countdown) h += '<div class="ann-rule" aria-hidden="true"></div>';
    if (vm.stats.length) {
      h += '<div class="ann-stats ann-stats--' + vm.stats.length + '">' + vm.stats.map(function (s) {
        return '<div class="ann-stat"><span class="ann-stat-v">' + txt(s.v) + '</span><span class="ann-stat-l">' + txt(s.l) + '</span></div>';
      }).join('') + '</div>';
    }
    if (vm.rows.length) {
      h += '<ul class="ann-rows">' + vm.rows.map(function (r) {
        return '<li><span class="ann-row-k">' + txt(r.k) + '</span><span class="ann-row-v">' + txt(r.v) + '</span>' + (r.s ? '<span class="ann-row-s">' + txt(r.s) + '</span>' : '') + '</li>';
      }).join('') + '</ul>';
    }
    vm.lines.forEach(function (l) { h += '<p class="ann-line">' + txt(l) + '</p>'; });
    if (vm.countdown) h += '<div class="ann-count-wrap" data-ann-count="' + vm.countdown.to + '">' + countHtml(vm.countdown.to) + '</div>';
    if (vm.note) h += '<p class="ann-note">' + txt(vm.note).replace(/\n/g, '<br>') + '</p>';
    if (vm.button) h += '<a class="ann-cta" href="' + esc(vm.button.href) + '">' + txt(vm.button.label) + '</a>';
    return h;
  }
  function themeVars(node, t) {
    node.style.setProperty('--ann-c1', t.c1);
    node.style.setProperty('--ann-c1t', t.c1t);
    node.style.setProperty('--ann-glow', t.glow);
    node.style.setProperty('--ann-c2', t.c2);
  }
  function tickers(root, ctx) {
    var boxes = root.querySelectorAll('[data-ann-count]');
    if (!boxes.length) return;
    var iv = setInterval(function () {
      if (!root.isConnected) { clearInterval(iv); return; }
      boxes.forEach(function (b) { b.innerHTML = countHtml(parseInt(b.getAttribute('data-ann-count'), 10)); });
    }, 1000);
    ctx.timers.push(iv);
  }
  function applyIdle(node, idle) { if (idle && idle !== 'none') node.classList.add('ann-idle-' + idle); }
  function dismissBtn(onClick) {
    var b = el('button', 'ann-dismiss', '&#x2715;');
    b.type = 'button';
    b.setAttribute('aria-label', 'Dismiss announcement');
    b.addEventListener('click', onClick);
    return b;
  }

  /* ── Dispatch (pop-up) ── */
  function drawDispatch(ann, vm, ctx) {
    var backdrop = el('div', 'ann-backdrop');
    var panel = el('div', 'ann-dispatch ann-entry-' + (ann.entryAnimation || 'fade-up'));
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', vm.kicker || vm.headline || 'Commissioner Announcement');
    if (ctx.compact) panel.classList.add('ann-compact');
    if (vm.legacy) {
      if (vm.watermark) {
        var wm = el('div', 'ann-watermark');
        wm.style.backgroundImage = 'url("' + vm.watermark.src.replace(/"/g, '%22') + '")';
        wm.style.opacity = vm.watermark.o;
        panel.appendChild(wm);
      }
      if (vm.letterhead) {
        var lh = el('img', 'ann-letterhead');
        lh.src = vm.letterhead.src; lh.alt = ''; lh.setAttribute('aria-hidden', 'true');
        if (vm.letterhead.h) lh.style.height = vm.letterhead.h + 'px';
        panel.appendChild(lh);
      }
      var eb = el('p', 'ann-eyebrow ann-eyebrow-dispatch' + (vm.eyebrowLogo ? ' ann-eyebrow--logo' : ''), vm.eyebrowLogo
        ? '<img data-ann-lbl src="' + esc(vm.eyebrowLogo.src) + '" alt="' + esc(vm.eyebrowLogo.alt) + '" />' : txt(vm.eyebrow));
      if (vm.eyebrowLogo) { eb.setAttribute('data-ann-alt', vm.eyebrow); eb.style.setProperty('--ann-lbl-h', vm.eyebrowLogo.h + 'px'); }
      panel.appendChild(eb);
      panel.appendChild(el('h2', 'ann-title', txt(vm.headline)));
      panel.appendChild(el('div', 'ann-divider'));
      panel.appendChild(el('div', 'ann-body', vm.bodyHtml));
      if (vm.button) panel.appendChild(el('a', 'ann-cta ann-cta--legacy', txt(vm.button.label))).setAttribute('href', vm.button.href);
      labelFallbacks(panel);
    } else {
      panel.classList.add('ann-card', 'ann-card--' + vm.template);
      themeVars(panel, vm.theme);
      panel.innerHTML = cardHtml(vm);
      imgFallbacks(panel);
    }
    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      markDismissed(ann, ctx);
      panel.classList.add('ann-dismissing');
      backdrop.classList.remove('ann-visible');
      setTimeout(function () { if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); if (ctx.onClose) ctx.onClose(); }, 500);
    }
    if (ann.showDismiss !== false) panel.insertBefore(dismissBtn(close), panel.firstChild);
    applyIdle(panel, ann.idleAnimation);
    backdrop.appendChild(panel);
    ctx.mount.appendChild(backdrop);
    tickers(panel, ctx);
    ctx.timers.push(setTimeout(function () { backdrop.classList.add('ann-visible'); panel.classList.add('ann-visible'); }, 80));
    panel.addEventListener('click', function (e) { e.stopPropagation(); });
    backdrop.addEventListener('click', close);
    if (ann.autoDismiss && ann.autoDismissSecs > 0) {
      var left = parseInt(ann.autoDismissSecs, 10);
      var timer = el('p', 'ann-timer', 'Closing in ' + left + 's');
      panel.appendChild(timer);
      var iv = setInterval(function () {
        if (closed) { clearInterval(iv); return; }
        left--;
        if (left <= 0) { clearInterval(iv); close(); } else timer.textContent = 'Closing in ' + left + 's';
      }, 1000);
      ctx.timers.push(iv);
    }
    return backdrop;
  }

  function barClose(node, ann, ctx, dur, after) {
    var done = false;
    return function () {
      if (done) return;
      done = true;
      markDismissed(ann, ctx);
      node.classList.add('ann-dismissing');
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); if (after) after(); if (ctx.onClose) ctx.onClose(); }, dur);
    };
  }

  /* ── Ribbon (banner) ── */
  function drawRibbon(ann, vm, ctx) {
    var position = ann.position || 'top';
    var ribbon = el('div', 'ann-ribbon ann-entry-' + (ann.entryAnimation || 'slide-down'));
    ribbon.classList.add(position === 'bottom' ? 'ann-ribbon-bottom' : (ann.ribbonLayout === 'push' ? 'ann-ribbon-push' : 'ann-ribbon-float'));
    if (!vm.legacy) { ribbon.classList.add('ann-ribbon--card'); themeVars(ribbon, vm.theme); }
    var inner = el('div', 'ann-ribbon-inner');
    inner.appendChild(el('span', 'ann-ribbon-title', txt(vm.ribbon.title || '')));
    var bodyHtml = vm.legacy ? (vm.ribbon.bodyHtml || '') : txt(vm.ribbon.body || '');
    inner.appendChild(el('span', 'ann-ribbon-sep', vm.ribbon.title && bodyHtml ? ' \u00b7 ' : ''));
    inner.appendChild(el('span', 'ann-ribbon-body', bodyHtml));
    if (vm.button) {
      var a = el('a', 'ann-ribbon-cta', txt(vm.button.label) + ' &#x2197;');
      a.href = vm.button.href;
      inner.appendChild(a);
    }
    ribbon.appendChild(inner);
    var push = !ctx.preview && position === 'top' && ann.ribbonLayout === 'push';
    var close = barClose(ribbon, ann, ctx, 400, function () {
      if (!push) return;
      document.body.style.transition = 'padding-top 0.4s ease';
      document.body.style.paddingTop = '';
      setTimeout(function () { document.body.style.transition = ''; }, 450);
    });
    if (ann.showDismiss !== false) ribbon.appendChild(dismissBtn(close));
    applyIdle(ribbon, ann.idleAnimation);
    ctx.mount.appendChild(ribbon);
    ctx.timers.push(setTimeout(function () {
      ribbon.classList.add('ann-visible');
      if (push) {
        document.body.style.transition = 'padding-top 0.4s ease';
        document.body.style.paddingTop = ribbon.offsetHeight + 'px';
      }
    }, 80));
    if (ann.autoDismiss && ann.autoDismissSecs > 0) ctx.timers.push(setTimeout(close, ann.autoDismissSecs * 1000));
    return ribbon;
  }

  /* ── Marquee (ticker) ── */
  function drawMarquee(ann, vm, ctx) {
    var bar = el('div', 'ann-marquee ann-entry-' + (ann.entryAnimation || 'slide-up'));
    if ((ann.position || 'bottom') === 'top') bar.classList.add('ann-marquee-top');
    if (!vm.legacy) themeVars(bar, vm.theme);
    if (ann.showMarqueeLabel !== false) {
      var label = el('span', 'ann-marquee-label', txt((ann.marqueeLabel && ann.marqueeLabel.trim()) || 'COMMISSIONER'));
      var lc = (ann.marqueeLabelColor || '').trim();
      if (lc) label.style.background = lc;
      else if (!vm.legacy) label.style.color = vm.theme.c1t;
      bar.appendChild(label);
    }
    var track = el('div', 'ann-marquee-track');
    var text = plain(vm.text || '');
    var unit = text + '  \u00b7  ', padded = '';
    for (var i = 0; i < 10; i++) padded += unit;
    var rate = { slow: 1, medium: 3, fast: 5, 'very-fast': 7 }[ann.marqueeSpeed] || 3;
    var inner = el('div', 'ann-marquee-inner');
    inner.style.setProperty('--marquee-duration', Math.max(8, Math.round(text.length / rate)) + 's');
    inner.textContent = padded;
    track.appendChild(inner);
    if (vm.button) {
      track.style.cursor = 'pointer';
      track.addEventListener('click', function () { window.location.href = vm.button.href; });
      track.setAttribute('title', vm.button.label);
    }
    bar.appendChild(track);
    var close = barClose(bar, ann, ctx, 400);
    if (ann.showDismiss !== false) bar.appendChild(dismissBtn(close));
    applyIdle(bar, ann.idleAnimation);
    ctx.mount.appendChild(bar);
    ctx.timers.push(setTimeout(function () { bar.classList.add('ann-visible'); }, 80));
    if (ann.autoDismiss && ann.autoDismissSecs > 0) ctx.timers.push(setTimeout(close, ann.autoDismissSecs * 1000));
    return bar;
  }

  function draw(ann, vm, ctx) {
    ctx.timers = ctx.timers || [];
    if (ann.style === 'ribbon') return drawRibbon(ann, vm, ctx);
    if (ann.style === 'marquee') return drawMarquee(ann, vm, ctx);
    return drawDispatch(ann, vm, ctx);
  }

  /* Editor preview: draw into `mount` (a box with transform, so the
     pop-up's fixed layers stay inside it). Returns a cleanup function. */
  function preview(mount, ann, opts) {
    opts = opts || {};
    mount.innerHTML = '';
    var res = resolve(ann, opts.data);
    var ctx = { mount: mount, preview: true, compact: !!opts.compact, timers: [], onClose: opts.onClose };
    if (!res.ok) {
      mount.appendChild(el('div', 'ann-pv-why', txt(res.why)));
      return function () {};
    }
    draw(ann, res.vm, ctx);
    return function () { ctx.timers.forEach(function (t) { clearTimeout(t); clearInterval(t); }); mount.innerHTML = ''; };
  }

  /* ══════════════════════════════════════════════════════
     BOOT (site pages)
     One pop-up, one ribbon and one marquee at most, each the
     highest-priority live one for this page.
  ══════════════════════════════════════════════════════ */
  function pickLive(items, key, now) {
    var live = items.filter(function (a) { return status(a, now) === 'live' && onPage(a, key) && !isDismissed(a); })
      .map(function (a) { return { a: a, r: resolve(a) }; })
      .filter(function (x) { return x.r.ok; });
    live.sort(function (x, y) {
      var p = (num(y.a.priority) || 3) - (num(x.a.priority) || 3);
      if (p) return p;
      return (when(y.a.startDate) || 0) - (when(x.a.startDate) || 0);
    });
    var out = {}, picked = [];
    live.forEach(function (x) {
      var st = x.a.style === 'ribbon' || x.a.style === 'marquee' ? x.a.style : 'dispatch';
      if (!out[st]) { out[st] = true; picked.push(x); }
    });
    return picked;
  }
  function boot() {
    if (window.OFL_ANN_NO_BOOT) return;
    var picked = pickLive(siteItems(), currentPageKey(), Date.now());
    if (!picked.length) return;
    // Wait for the page's own entrance animation (~1.4s)
    setTimeout(function () {
      var compact = window.innerWidth <= 600;
      picked.forEach(function (x) { draw(x.a, x.r.vm, { mount: document.body, preview: false, compact: compact, timers: [] }); });
    }, 1400);
  }

  window.OFL_ANN = {
    version: 2,
    TEMPLATES: TEMPLATES, ORDER: ORDER, MOTW_BADGES: MOTW_BADGES,
    resolve: resolve, preview: preview, status: status, statusFor: statusFor, pickLive: pickLive,
    BRC_ROUNDS: BRC_ROUNDS, brcRoundsDone: brcRoundsDone, maxWeek: maxWeek, leagueLogo: leagueLogo,
    newItem: function (tpl, lgId, d) { var prev = DATA; DATA = d || null; try { return newItem(tpl, lgId); } finally { DATA = prev; } },
    newId: newId, migrateLegacy: migrateLegacy, partOn: partOn, partsFor: partsFor,
    pageOptions: function (d) { var prev = DATA; DATA = d || null; try { return pageOptions(); } finally { DATA = prev; } },
    defaultPages: defaultPages, leaguePageKey: leaguePageKey, awardList: awardList,
    // data helpers (the editor's event checks use the same rules)
    currentSeason: currentSeason, regDone: regDone, regWeeks: regWeeks, latestCompleteWeek: latestCompleteWeek,
    openWeek: openWeek, allWeeks: allWeeks, weekLabel: weekLabel, afterFinals: afterFinals, awardWinner: awardWinner,
    teamInfo: function (lg, ssn, mid, d) { var prev = DATA; DATA = d || null; try { return teamInfo(lg, ssn, mid); } finally { DATA = prev; } }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
