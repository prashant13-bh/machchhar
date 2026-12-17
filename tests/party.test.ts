import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INSECT_POINTS,
  MAX_COMBO_MULTIPLIER,
  PARTY_BITE_PENALTY,
  PARTY_MATCH_MS,
  PARTY_MAX_KILLS_PER_SEC,
  applyPartyEvent,
  makeRoomCode,
  partyStandings,
  replayPartyEvents,
  seededRandom,
  type PartyEvent,
} from '../src/engine/swarmParty';

const join = (id: string, team: 'red' | 'blue' | null = null): PartyEvent => ({ type: 'join', id, name: id, team, at: 0 });

test('Swarm Party race: insects score, bites cost points, cheats and spam are ignored, the match ends on time', () => {
  let s = replayPartyEvents([join('asha'), join('ravi'), { type: 'start', mode: 'race', seed: 42, durationMs: PARTY_MATCH_MS, at: 1000 }]);
  assert.equal(s.phase, 'playing');
  assert.equal(s.seed, 42, 'every phone gets the same seed, so the same swarm');
  s = applyPartyEvent(s, { type: 'kill', id: 'asha', insect: 'fly', points: INSECT_POINTS.fly, at: 2000 });
  s = applyPartyEvent(s, { type: 'kill', id: 'asha', insect: 'boss', points: INSECT_POINTS.boss * 2, at: 3000 });
  s = applyPartyEvent(s, { type: 'kill', id: 'ravi', insect: 'moth', points: INSECT_POINTS.moth, at: 3000 });
  assert.equal(s.players.asha.points, INSECT_POINTS.fly + INSECT_POINTS.boss * 2);
  assert.equal(s.players.asha.kills, 2);

  const tooMany = applyPartyEvent(s, { type: 'kill', id: 'ravi', insect: 'moth', points: INSECT_POINTS.moth * MAX_COMBO_MULTIPLIER + 1, at: 5000 });
  assert.equal(tooMany, s, 'more points than an insect can be worth is rejected');
  // A Zap Bomb can kill several at once, but not more than the per-second limit.
  let burst = s;
  for (let i = 0; i < PARTY_MAX_KILLS_PER_SEC; i++) burst = applyPartyEvent(burst, { type: 'kill', id: 'ravi', insect: 'normal', points: 100, at: 4000 });
  assert.equal(burst.players.ravi.kills, s.players.ravi.kills + PARTY_MAX_KILLS_PER_SEC, 'a burst is allowed up to the limit (the earlier kill is a full second ago)');
  const tooMany2 = applyPartyEvent(burst, { type: 'kill', id: 'ravi', insect: 'normal', points: 100, at: 4000 });
  assert.equal(tooMany2, burst, 'more kills in one second than the limit are rejected');
  assert.equal(applyPartyEvent(s, { type: 'kill', id: 'ghost', insect: 'normal', points: 100, at: 6000 }), s, 'unknown players score nothing');

  s = applyPartyEvent(s, { type: 'bitten', id: 'ravi', at: 7000 });
  assert.equal(s.players.ravi.points, Math.max(0, INSECT_POINTS.moth - PARTY_BITE_PENALTY), 'bites cost points, never below zero');

  const late = applyPartyEvent(s, { type: 'kill', id: 'ravi', insect: 'boss', points: 600, at: 1000 + PARTY_MATCH_MS });
  assert.equal(late.phase, 'ended');
  assert.equal(late.players.ravi.points, s.players.ravi.points, 'nothing counts after the end');
  const st = partyStandings(late);
  assert.equal(st.winner, 'asha');
  assert.deepEqual(st.players.map((p) => p.id), ['asha', 'ravi']);
});

test('Swarm Party teams: team totals decide; same log gives the same result on every phone', () => {
  const events: PartyEvent[] = [
    join('r1', 'red'),
    join('r2', 'red'),
    join('b1', 'blue'),
    { type: 'start', mode: 'teams', seed: 7, durationMs: PARTY_MATCH_MS, at: 0 },
    { type: 'kill', id: 'r1', insect: 'normal', points: 100, at: 500 },
    { type: 'kill', id: 'r2', insect: 'cockroach', points: 250, at: 600 },
    { type: 'kill', id: 'b1', insect: 'tank', points: 400, at: 700 },
  ];
  const s = replayPartyEvents(events);
  const st = partyStandings(s);
  assert.deepEqual(st.teams, { red: 350, blue: 400 });
  assert.equal(st.winner, 'blue');
  assert.deepEqual(replayPartyEvents(events), s);
  assert.equal(applyPartyEvent(s, { type: 'start', mode: 'race', seed: 1, durationMs: 1, at: 900 }), s, 'a running match cannot restart');
});

test('Swarm Party seeds and codes: same seed, same swarm; readable room codes', () => {
  const a = seededRandom(1234);
  const b = seededRandom(1234);
  const c = seededRandom(99);
  const seqA = Array.from({ length: 50 }, a);
  assert.deepEqual(seqA, Array.from({ length: 50 }, b), 'same seed, same numbers');
  assert.notDeepEqual(seqA, Array.from({ length: 50 }, c));
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
  for (let k = 0; k < 200; k++) assert.match(makeRoomCode(), /^[A-HJ-NP-Z]{4}$/);
});
