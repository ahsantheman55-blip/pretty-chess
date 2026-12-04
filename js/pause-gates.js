// Pause gates: a data-driven registry of bracket sounds, one for each kind of pause.
// The gates live in data/pause-gates.json. This file only knows how to read them.
//
// Precedence, in order:
// 1. An enabled exception gate whose trigger matches wins, and the pause is removed.
// 2. Otherwise the enabled sound gate with the highest specificity plays.
// 3. A tie goes to the gate listed first in the file.
// If nothing matches, the caller keeps its plain timing.

import { Chess } from '../vendor/chess.js';

export const PAUSE_GATES_URL = new URL('../data/pause-gates.json', import.meta.url);

// Named rules for triggers too complex for the simple fact tests.
// A gate can say "rule": "name" in its trigger. Add new rules here.
export const RULES = {
  always: () => true,
};

export const DEFAULT_THRESHOLDS = {
  bigAdvantageCp: 300,
  swingCp: 200,
  mateWithin: 5,
  levelCp: 80,
  kingZonePressure: 3,
  materialLead: 5,
};

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Facts about the move just played. context may carry Stockfish evaluations
// (before and after, in the engine's { type, whiteCp } or { type, moves, winner }
// form) and the thresholds from the tension config.
export function moveFacts(move, ply, context = {}) {
  if (!move) return { ply };
  const fromRank = Number(move.from?.[1]);
  const toRank = Number(move.to?.[1]);
  const fromFile = (move.from || 'a').charCodeAt(0) - 96;
  const toFile = (move.to || 'a').charCodeAt(0) - 96;
  const rankDelta = toRank - fromRank;
  const fileDelta = toFile - fromFile;
  const san = move.san || '';
  const facts = {
    ply,
    color: move.color,
    piece: move.piece,
    captured: Boolean(move.captured),
    fromRank,
    toRank,
    rankDelta,
    rankDistance: Math.abs(rankDelta),
    fileDelta,
    fileDistance: Math.abs(fileDelta),
    pawnDoubleStep: move.piece === 'p' && Math.abs(rankDelta) === 2 && (fromRank === 2 || fromRank === 7),
    castle: san.startsWith('O-O'),
    check: san.includes('+') || san.includes('#'),
    pawnsBump: false,
    pawnsDiagonalTouch: false,
    majorPieceThreat: false,
    overconfidentVsPanic: false,
    mutualDeadlyAttacks: false,
    usedEngine: false,
  };
  if (!move.after) return facts;
  let board;
  try { board = new Chess(move.after); } catch { return facts; }
  Object.assign(facts, positionFacts(board, move, context));
  return facts;
}

function squareAt(file, rank) {
  if (file < 1 || file > 8 || rank < 1 || rank > 8) return null;
  return `${String.fromCharCode(96 + file)}${rank}`;
}

function positionFacts(board, move, { evaluation = null, previousEvaluation = null, thresholds = {} } = {}) {
  const limits = { ...DEFAULT_THRESHOLDS, ...thresholds };
  const mover = move.color;
  const enemy = mover === 'w' ? 'b' : 'w';
  const forward = mover === 'w' ? 1 : -1;
  const file = move.to.charCodeAt(0) - 96;
  const rank = Number(move.to[1]);
  const out = {};

  // Two pawns bump: the pawn just moved now stands head-on against an enemy pawn.
  if (move.piece === 'p') {
    const ahead = squareAt(file, rank + forward);
    const piece = ahead && board.get(ahead);
    out.pawnsBump = Boolean(piece && piece.type === 'p' && piece.color === enemy);
    // Diagonal touch: an enemy pawn on a diagonal in front, so either pawn could capture.
    out.pawnsDiagonalTouch = [-1, 1].some((step) => {
      const diagonal = squareAt(file + step, rank + forward);
      const there = diagonal && board.get(diagonal);
      return Boolean(there && there.type === 'p' && there.color === enemy);
    });
  }

  // The piece just moved now attacks an enemy queen or rook.
  out.majorPieceThreat = board.board().flat().some((cell) => cell && cell.color === enemy
    && (cell.type === 'q' || cell.type === 'r') && board.attackers(cell.square, mover).includes(move.to));

  const material = { w: 0, b: 0 };
  for (const cell of board.board().flat()) if (cell) material[cell.color] += VALUE[cell.type];
  const pressure = { w: kingZonePressure(board, 'w'), b: kingZonePressure(board, 'b') };
  const deadly = { w: pressure.w >= limits.kingZonePressure, b: pressure.b >= limits.kingZonePressure };

  if (evaluation && (evaluation.type === 'cp' || evaluation.type === 'mate')) {
    out.usedEngine = true;
    const cp = toCp(evaluation);
    const before = previousEvaluation ? toCp(previousEvaluation) : null;
    const swing = before == null ? 0 : Math.abs(cp - before);
    const shortMate = evaluation.type === 'mate' && evaluation.moves <= limits.mateWithin;
    const leader = cp >= 0 ? 'w' : 'b';
    const loser = leader === 'w' ? 'b' : 'w';
    out.overconfidentVsPanic = Math.abs(cp) >= limits.bigAdvantageCp
      && (shortMate || swing >= limits.swingCp || deadly[leader] || board.inCheck() && board.turn() === loser);
    out.mutualDeadlyAttacks = Math.abs(cp) <= limits.levelCp && deadly.w && deadly.b;
  } else {
    // No engine: material lead plus a check or king pressure on the side behind,
    // and for mutual attacks, level material with pressure on both kings.
    const lead = material.w - material.b;
    const leader = lead >= 0 ? 'w' : 'b';
    const loser = leader === 'w' ? 'b' : 'w';
    out.overconfidentVsPanic = Math.abs(lead) >= limits.materialLead
      && ((board.inCheck() && board.turn() === loser) || deadly[leader]);
    out.mutualDeadlyAttacks = Math.abs(lead) <= 1 && deadly.w && deadly.b;
  }
  return out;
}

function toCp(evaluation) {
  if (evaluation.type === 'mate') return evaluation.winner === 'w' ? 10000 : -10000;
  return Number(evaluation.whiteCp) || 0;
}

// How many squares around the enemy king does side attack?
export function kingZonePressure(board, side) {
  const enemy = side === 'w' ? 'b' : 'w';
  const king = board.board().flat().find((cell) => cell && cell.type === 'k' && cell.color === enemy);
  if (!king) return 0;
  const kf = king.square.charCodeAt(0) - 96;
  const kr = Number(king.square[1]);
  let count = 0;
  for (let df = -1; df <= 1; df += 1) {
    for (let dr = -1; dr <= 1; dr += 1) {
      const square = squareAt(kf + df, kr + dr);
      if (square && board.attackers(square, side).length) count += 1;
    }
  }
  return count;
}

// ---------------------------------------------------------------------------
// The tension scale: Ahsan's calibration timings.
// ---------------------------------------------------------------------------

export function tensionCurve(tension) {
  const points = [tension.floor, ...(tension.anchors || []), tension.ceiling]
    .filter(Boolean)
    .map((point) => [point.tension, point.seconds])
    .sort((a, b) => a[0] - b[0]);
  return points;
}

export function tensionSeconds(value, tension) {
  const points = tensionCurve(tension);
  const t = Math.max(0, Math.min(1, Number(value) || 0));
  if (t <= points[0][0]) return points[0][1];
  for (let index = 1; index < points.length; index += 1) {
    const [t1, s1] = points[index];
    const [t0, s0] = points[index - 1];
    if (t <= t1) return t1 === t0 ? s1 : s0 + ((t - t0) / (t1 - t0)) * (s1 - s0);
  }
  return points.at(-1)[1];
}

export function gateTension(gate, tension) {
  const anchor = (tension?.anchors || []).find((item) => item.gate === gate.id);
  if (anchor) return anchor.tension;
  return Number.isFinite(gate.tension) ? gate.tension : null;
}

// Pause length for a gate: from the tension scale when the gate has a tension,
// otherwise its own durationMs.
export function gateDurationMs(gate, tension, scale = 1) {
  const value = tension ? gateTension(gate, tension) : null;
  const ms = value == null ? (gate.durationMs || 0) : Math.round(tensionSeconds(value, tension) * 1000);
  if (gate.kind === 'sound' && gate.trigger?.event === 'move-gap') {
    return Math.round(ms * Math.max(0.2, Math.min(3, Number(scale) || 1)));
  }
  return ms;
}

function testCondition(condition, facts) {
  const value = facts[condition.fact];
  if ('equals' in condition && value !== condition.equals) return false;
  if ('not' in condition && value === condition.not) return false;
  if ('in' in condition && !condition.in.includes(value)) return false;
  if ('min' in condition && !(value >= condition.min)) return false;
  if ('max' in condition && !(value <= condition.max)) return false;
  return true;
}

export function triggerMatches(trigger, event) {
  if (!trigger || !event) return false;
  if (trigger.event && trigger.event !== event.type) return false;
  const facts = event.facts || {};
  if (trigger.all && !trigger.all.every((condition) => testCondition(condition, facts))) return false;
  if (trigger.any && !trigger.any.some((condition) => testCondition(condition, facts))) return false;
  if (trigger.rule) {
    const rule = RULES[trigger.rule];
    if (!rule || !rule(event)) return false;
  }
  return true;
}

export function validateGates(data) {
  const problems = [];
  const seen = new Set();
  for (const gate of data?.gates || []) {
    if (!gate.id) problems.push('A gate has no id.');
    if (seen.has(gate.id)) problems.push(`Duplicate gate id ${gate.id}.`);
    seen.add(gate.id);
    if (!gate.name) problems.push(`${gate.id} has no name.`);
    if (!gate.trigger?.event) problems.push(`${gate.id} has no trigger event.`);
    if (typeof gate.enabled !== 'boolean') problems.push(`${gate.id} has no enabled flag.`);
    if (!Number.isFinite(gate.durationMs)) problems.push(`${gate.id} has no duration.`);
    if (gate.kind === 'sound' && gate.trigger?.event === 'move-gap' && !(gate.durationMs > 0) && gateTension(gate, data.tension) == null) {
      problems.push(`${gate.id} has neither a duration nor a tension.`);
    }
    if (gate.kind === 'sound' && !gate.sound?.layers?.length) problems.push(`${gate.id} has no sound recipe.`);
    if (gate.trigger?.rule && !RULES[gate.trigger.rule]) problems.push(`${gate.id} uses an unknown rule.`);
  }
  return problems;
}

// Returns { gate, pause, sound } or null.
export function chooseGate(gates, event, { disabled = new Set() } = {}) {
  const matching = (gates || []).filter((gate) => gate.enabled && !disabled.has(gate.id) && triggerMatches(gate.trigger, event));
  const exception = matching
    .filter((gate) => gate.kind === 'exception')
    .sort((a, b) => (b.specificity || 0) - (a.specificity || 0))[0];
  if (exception) return { gate: exception, pause: false, sound: null };
  let best = null;
  for (const gate of matching) {
    if (gate.kind !== 'sound') continue;
    if (!best || (gate.specificity || 0) > (best.specificity || 0)) best = gate;
  }
  if (!best) return null;
  return { gate: best, pause: true, sound: best.sound };
}

export function moveGapEvent(move, ply, context = {}) {
  return { type: 'move-gap', move, facts: moveFacts(move, ply, context) };
}

export function gateById(gates, id) {
  return (gates || []).find((gate) => gate.id === id) || null;
}

export async function loadPauseGates(fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(PAUSE_GATES_URL);
  if (!response.ok) throw new Error('Could not fetch the pause gates.');
  const data = await response.json();
  return { gates: data.gates || [], tension: data.tension || null };
}
