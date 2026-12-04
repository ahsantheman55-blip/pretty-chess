import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import {
  allowAutoLostDrum,
  clockTempo,
  clockVoice,
  needsAttackCadence,
  createPlayer,
  lostDrumPlan,
  militaryEvents,
  militaryTempo,
  patternForMove,
  planEndSeconds,
  squareDrumPlan,
} from '../js/audio.js';

function mockContext() {
  const oscs = [];
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    destination: {},
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() { osc.started = true; },
        stop() { osc.stopped = true; if (osc.onended) osc.onended(); },
        disconnect() { osc.disconnected = true; },
        onended: null,
      };
      oscs.push(osc);
      return osc;
    },
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
          linearRampToValueAtTime() {},
          cancelScheduledValues() {},
        },
        connect() {},
        disconnect() {},
      };
    },
    createStereoPanner() {
      return { pan: { value: 0 }, connect() {}, disconnect() {} };
    },
    createBuffer(_channels, length) {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
    createBiquadFilter() {
      return { type: 'lowpass', frequency: { value: 1000 }, Q: { value: 1 }, connect() {}, disconnect() {} };
    },
    createBufferSource() {
      const source = {
        buffer: null,
        connect() {},
        start() { source.started = true; },
        stop() { source.stopped = true; if (source.onended) source.onended(); },
        disconnect() {},
        onended: null,
      };
      oscs.push(source);
      return source;
    },
    oscs,
  };
  return ctx;
}

test('every square is a rank drum then a file drum', () => {
  for (const file of 'abcdefgh') {
    for (let rank = 1; rank <= 8; rank += 1) {
      const plan = squareDrumPlan(`${file}${rank}`);
      assert.equal(plan[0].role, 'rank');
      assert.equal(plan[1].role, 'file');
      assert.equal(plan[0].step, rank);
      assert.equal(plan[1].step, file.charCodeAt(0) - 96);
      assert.ok(plan[0].at < plan[1].at);
      assert.ok(plan[0].duration > plan[1].duration);
      assert.ok(plan[0].frequency < plan[1].frequency);
    }
  }
});

test('the lost drum is about two seconds and is rate limited', () => {
  const end = planEndSeconds(lostDrumPlan());
  assert.ok(end >= 1.8 && end <= 2.4, String(end));
  assert.equal(allowAutoLostDrum({ enabled: false, ply: 30, lastPly: null }), false);
  assert.equal(allowAutoLostDrum({ enabled: true, ply: 10, lastPly: null }), true);
  assert.equal(allowAutoLostDrum({ enabled: true, ply: 25, lastPly: 10 }), false);
  assert.equal(allowAutoLostDrum({ enabled: true, ply: 30, lastPly: 10 }), true);
});

test('tempo clocks map danger to a faster tick and stay inside a small range', () => {
  const calm = clockTempo({ quiet: true, ahead: false, hanging: false, evalAgainst: false, urge: false });
  const danger = clockTempo({ hanging: true, evalAgainst: false, quiet: false, ahead: false, urge: false });
  const urge = clockTempo({ urge: true, hanging: false, evalAgainst: false, quiet: false, ahead: false });
  assert.ok(danger < calm);
  assert.ok(urge < calm);
  for (const interval of [calm, danger, urge]) {
    assert.ok(interval >= 280 && interval <= 900);
  }
  assert.ok(clockVoice('w').frequency > clockVoice('b').frequency);
  assert.ok(clockVoice('w').pan < 0 && clockVoice('b').pan > 0);
  const quietMoves = [{ san: 'Nf3', from: 'g1', to: 'f3', color: 'w', piece: 'n' }, { san: 'Be2', from: 'f1', to: 'e2', color: 'w', piece: 'b' }];
  assert.equal(needsAttackCadence({ recentMoves: quietMoves, engineAttacks: true }), true);
  assert.equal(needsAttackCadence({ recentMoves: [{ san: 'Nxe5', from: 'f3', to: 'e5', color: 'w', piece: 'n', captured: 'p' }], engineAttacks: true }), false);
  assert.equal(needsAttackCadence({ recentMoves: quietMoves, engineAttacks: false }), false);
  assert.equal(clockTempo({ urge: true, hanging: false, evalAgainst: false, quiet: false, ahead: false }) < calm, true);
});

test('military patterns match the move and finish within 1.2 seconds', () => {
  const chess = new Chess();
  const quiet = chess.move('e4');
  assert.equal(patternForMove(quiet), 'flam');
  chess.move('e5');
  const developing = chess.move('Nf3');
  assert.equal(patternForMove(developing), 'paradiddle');
  const capture = new Chess('4k3/8/5p2/8/6N1/8/8/4K3 w - - 0 12').move('Nxf6');
  assert.equal(patternForMove(capture), 'press');
  const mate = new Chess();
  mate.move('e4'); mate.move('e5'); mate.move('Qh5'); mate.move('Nc6'); mate.move('Bc4'); mate.move('Nf6');
  const finish = mate.move('Qxf7');
  assert.equal(patternForMove(finish), 'cadence');
  const castle = new Chess();
  castle.move('e4'); castle.move('e5'); castle.move('Nf3'); castle.move('Nc6'); castle.move('Bc4'); castle.move('Bc5');
  assert.equal(patternForMove(castle.move('O-O')), 'march');
  const promotion = new Chess('8/P1k5/8/8/8/8/8/4K3 w - - 0 20').move('a8=Q');
  assert.equal(patternForMove(promotion), 'ruff');
  const plainCapture = new Chess('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1').move('exd5');
  assert.equal(patternForMove(plainCapture), 'roll');
  assert.equal(patternForMove({ san: 'Ke2', from: 'e1', to: 'e2', color: 'w', piece: 'k' }, { gameOver: true }), 'cadence');
  const steady = militaryTempo({ swing: false, hanging: false });
  const tense = militaryTempo({ swing: true, hanging: true });
  assert.equal(steady.tempo, 1);
  assert.ok(tense.tempo > steady.tempo && tense.tempo <= 1.25);
  assert.ok(tense.gain <= 1.25);
  const paradiddle = militaryEvents('paradiddle');
  assert.deepEqual(paradiddle.map((hit) => (hit.pan > 0 ? 'R' : 'L')), ['R', 'L', 'R', 'R']);
  for (const kind of ['paradiddle', 'flam', 'roll', 'press', 'march', 'ruff', 'cadence']) {
    const events = militaryEvents(kind, steady.tempo);
    assert.ok(planEndSeconds(events) <= 1.2, `${kind} ${planEndSeconds(events)}`);
  }
});

test('military drums are off until the switch is turned on', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="military-switch"[^>]*aria-checked="false"/);
});

test('players do not leave oscillators running', () => {
  const ctx = mockContext();
  const player = createPlayer(ctx);
  player.playSquare('a1');
  player.playMilitary('paradiddle');
  player.startTicks({ intervalMs: 400, frequency: 700, pan: -0.2 });
  assert.ok(ctx.oscs.length > 0);
  player.stopAll();
  assert.equal(player.active(), 0);
  assert.equal(player.ticking(), false);
  assert.ok(ctx.oscs.every((node) => node.stopped));
});
