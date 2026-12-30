// 傳統雙打發球方計分（side-out scoring）純邏輯，瀏覽器與 Node 測試共用。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PickleballScore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function other(t) { return t === 'A' ? 'B' : 'A'; }
  function createGame(target, first) {
    return {
      target: target || 11, first: first || 'A',
      score: { A: 0, B: 0 }, serving: first || 'A', server: 2, // 開局只有一位發球員，直接二號
      opening: true, winner: null, sideChanged: false, history: []
    };
  }
  function callOf(g) {
    return g.score[g.serving] + '-' + g.score[other(g.serving)] + '-' + g.server;
  }
  function sideOf(g) { return g.score[g.serving] % 2 === 0 ? 'right' : 'left'; }
  function threshold(g) { return Math.floor(g.target / 2) + 1; }
  // 回傳事件物件供 UI 套用文字模板；不直接產生中文句子（文字在種子資料）。
  function rally(g, winnerTeam) {
    if (g.winner) return { type: 'finished', winner: g.winner };
    g.history.push(JSON.stringify({ score: g.score, serving: g.serving, server: g.server, opening: g.opening, winner: g.winner, sideChanged: g.sideChanged }));
    var ev = { winner: winnerTeam, servingBefore: g.serving, serverBefore: g.server, opening: g.opening };
    if (winnerTeam === g.serving) {
      g.score[winnerTeam] += 1;
      ev.type = 'point';
    } else if (g.server === 1) {
      g.server = 2; ev.type = 'second-server';
    } else {
      ev.type = g.opening ? 'side-out-opening' : 'side-out';
      g.serving = other(g.serving); g.server = 1;
    }
    g.opening = false;
    ev.a = g.score.A; ev.b = g.score.B; ev.serving = g.serving; ev.server = g.server;
    ev.side = sideOf(g); ev.call = callOf(g);
    var lead = Math.abs(g.score.A - g.score.B);
    var top = Math.max(g.score.A, g.score.B);
    if (top >= g.target && lead >= 2) {
      g.winner = g.score.A > g.score.B ? 'A' : 'B';
      ev.gameWinner = g.winner;
    } else if (top >= g.target) {
      ev.deuce = true; ev.lead = lead;
    }
    if (!g.sideChanged && top >= threshold(g)) {
      g.sideChanged = true; ev.sideChange = true; ev.threshold = threshold(g);
    }
    return ev;
  }
  function undo(g) {
    var prev = g.history.pop();
    if (!prev) return null;
    var s = JSON.parse(prev);
    g.score = s.score; g.serving = s.serving; g.server = s.server;
    g.opening = s.opening; g.winner = s.winner; g.sideChanged = s.sideChanged;
    return { a: g.score.A, b: g.score.B, serving: g.serving, server: g.server, call: callOf(g), side: sideOf(g) };
  }
  return { createGame: createGame, rally: rally, undo: undo, callOf: callOf, sideOf: sideOf, threshold: threshold, other: other };
});
