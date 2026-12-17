/**
 * Swarm Party: friends in the same room each hold their phone and shoot the SAME swarm of
 * mosquitoes and insects (same insects, same moments, from one shared seed). Players never shoot
 * each other: they race for points, or play in two teams.
 *
 * The match is an ordered event log, applied the same way on every phone, so the live scoreboard
 * agrees everywhere without a game server. Pure rules, unit-tested.
 */

export type InsectKind = 'normal' | 'singer' | 'tank' | 'boss' | 'fly' | 'moth' | 'cockroach';

/** Points for one kill before the combo multiplier (the AR engine uses the same table). */
export const INSECT_POINTS: Record<InsectKind, number> = {
  normal: 100,
  singer: 150,
  tank: 200,
  boss: 600,
  fly: 120,
  moth: 80,
  cockroach: 250,
};
/** Highest combo multiplier a kill can carry (see computeComboMultiplier). */
export const MAX_COMBO_MULTIPLIER = 5;
/** More kills than this from one player inside one second are not possible (a Zap Bomb can hit several at once). */
export const PARTY_MAX_KILLS_PER_SEC = 10;
export const PARTY_BITE_PENALTY = 100;
export const PARTY_MATCH_MS = 60_000;

export type PartyMode = 'race' | 'teams';
export type PartyTeam = 'red' | 'blue';

export interface PartyPlayer {
  id: string;
  name: string;
  team: PartyTeam | null;
  points: number;
  kills: number;
  bites: number;
  /** Times of this player's latest kills (at most PARTY_MAX_KILLS_PER_SEC), for the rate limit. */
  recentKills: number[];
}

export type PartyEvent =
  | { type: 'join'; id: string; name: string; team: PartyTeam | null; at: number }
  | { type: 'leave'; id: string; at: number }
  | { type: 'start'; mode: PartyMode; seed: number; durationMs: number; at: number }
  | { type: 'kill'; id: string; insect: InsectKind; points: number; at: number }
  | { type: 'bitten'; id: string; at: number };

export interface PartyState {
  mode: PartyMode;
  phase: 'lobby' | 'playing' | 'ended';
  seed: number;
  startedAt: number;
  endsAt: number;
  players: Record<string, PartyPlayer>;
}

export function newPartyState(): PartyState {
  return { mode: 'race', phase: 'lobby', seed: 0, startedAt: 0, endsAt: 0, players: {} };
}

/** Applies one event; returns the new state (input unchanged). Invalid events change nothing. */
export function applyPartyEvent(state: PartyState, ev: PartyEvent): PartyState {
  // Time runs out even when the event itself is rejected.
  const base: PartyState = state.phase === 'playing' && ev.at >= state.endsAt ? { ...state, phase: 'ended' } : state;
  const s: PartyState = { ...base, players: { ...base.players } };
  switch (ev.type) {
    case 'join': {
      const p = s.players[ev.id];
      s.players[ev.id] = p
        ? { ...p, name: ev.name.slice(0, 16) || p.name, team: ev.team }
        : { id: ev.id, name: ev.name.slice(0, 16) || 'Player', team: ev.team, points: 0, kills: 0, bites: 0, recentKills: [] };
      return s;
    }
    case 'leave':
      delete s.players[ev.id];
      return s;
    case 'start': {
      if (s.phase !== 'lobby') return base;
      s.mode = ev.mode;
      s.seed = ev.seed;
      s.phase = 'playing';
      s.startedAt = ev.at;
      s.endsAt = ev.at + ev.durationMs;
      for (const id of Object.keys(s.players)) {
        s.players[id] = { ...s.players[id], points: 0, kills: 0, bites: 0, recentKills: [] };
      }
      return s;
    }
    case 'kill': {
      const p = s.players[ev.id];
      const max = (INSECT_POINTS[ev.insect] ?? 0) * MAX_COMBO_MULTIPLIER;
      if (s.phase !== 'playing' || !p || ev.points <= 0 || ev.points > max) return base;
      const recent = p.recentKills.filter((at) => ev.at - at < 1000);
      if (recent.length >= PARTY_MAX_KILLS_PER_SEC) return base;
      s.players[ev.id] = { ...p, points: p.points + Math.round(ev.points), kills: p.kills + 1, recentKills: [...recent, ev.at] };
      return s;
    }
    case 'bitten': {
      const p = s.players[ev.id];
      if (s.phase !== 'playing' || !p) return base;
      s.players[ev.id] = { ...p, bites: p.bites + 1, points: Math.max(0, p.points - PARTY_BITE_PENALTY) };
      return s;
    }
  }
}

export function replayPartyEvents(events: readonly PartyEvent[]): PartyState {
  return events.reduce(applyPartyEvent, newPartyState());
}

export interface PartyStandings {
  players: PartyPlayer[];
  teams: { red: number; blue: number } | null;
  /** Player id (race) or team (teams); null for a tie. */
  winner: string | null;
}

export function partyStandings(state: PartyState): PartyStandings {
  const players = Object.values(state.players).sort((a, b) => b.points - a.points || b.kills - a.kills || a.bites - b.bites);
  if (state.mode === 'teams') {
    const teams = { red: 0, blue: 0 };
    for (const p of players) if (p.team) teams[p.team] += p.points;
    return { players, teams, winner: teams.red === teams.blue ? null : teams.red > teams.blue ? 'red' : 'blue' };
  }
  const [a, b] = players;
  const tie = Boolean(a && b && a.points === b.points && a.kills === b.kills);
  return { players, teams: null, winner: a && !tie ? a.id : null };
}

/** Four easy-to-say letters (no look-alike I/O). */
export function makeRoomCode(rand: () => number = Math.random): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 4 }, () => letters[Math.floor(rand() * letters.length)]).join('');
}

/** Small fast seeded random generator: the same seed gives every phone the same swarm. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
