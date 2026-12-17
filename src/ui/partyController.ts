import {
  PARTY_MATCH_MS,
  applyPartyEvent,
  makeRoomCode,
  newPartyState,
  partyStandings,
  type InsectKind,
  type PartyEvent,
  type PartyMode,
  type PartyState,
  type PartyTeam,
} from '../engine/swarmParty';
import { LocalPartyRoom, type PartyRoom } from '../services/PartyRoom';
import { audioEngine } from '../services/AudioEngine';
import { sheetHead } from './art';

/** What the camera-mode screen offers the party: its sheet area and a way to start everyone's round. */
export interface PartyHost {
  setSheet(html: string): void;
  query<T extends HTMLElement = HTMLElement>(selector: string): T | null;
  /** Start this phone's round with the room's shared seed. */
  beginRound(seed: number): void;
  /** The party changed (new scores): refresh the scoreboard chip. */
  partyChanged(): void;
  /** The player left the party: back to the camera-mode intro. */
  leaveParty(): void;
}

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/**
 * Swarm Party, the screen side: create or join a room, the lobby (code, players, teams, start),
 * reporting kills and bites, the live scoreboard and the podium. Rules live in swarmParty.ts.
 */
export class PartyController {
  state: PartyState = newPartyState();
  readonly myId = Math.random().toString(36).slice(2, 10);
  private room: PartyRoom | null = null;
  private myName = 'Player';
  private myTeam: PartyTeam | null = null;
  private chosenMode: PartyMode = 'race';
  private roundStarted = false;

  constructor(private readonly host: PartyHost) {}

  get code(): string {
    return this.room?.code ?? '';
  }

  get isHost(): boolean {
    return Boolean(this.room?.isHost);
  }

  get inMatch(): boolean {
    return this.state.phase === 'playing';
  }

  /** Room time now (ms), on this phone's clock corrected by the room's offset. */
  private now(): number {
    return Date.now() + (this.room?.clockOffset ?? 0);
  }

  timeLeftMs(): number {
    return this.state.phase === 'playing' ? Math.max(0, this.state.endsAt - this.now()) : 0;
  }

  async create(name: string): Promise<void> {
    this.myName = name;
    this.room = await LocalPartyRoom.open(makeRoomCode(), true, (ev) => this.onEvent(ev));
    this.send({ type: 'join', id: this.myId, name, team: null, at: 0 });
  }

  /** Throws with a player-friendly message when no room with that code is open. */
  async join(code: string, name: string): Promise<void> {
    this.myName = name;
    this.room = await LocalPartyRoom.open(code.trim().toUpperCase(), false, (ev) => this.onEvent(ev));
    this.send({ type: 'join', id: this.myId, name, team: null, at: 0 });
  }

  reportKill(insect: InsectKind, points: number): void {
    if (this.inMatch) this.send({ type: 'kill', id: this.myId, insect, points, at: 0 });
  }

  reportBite(): void {
    if (this.inMatch) this.send({ type: 'bitten', id: this.myId, at: 0 });
  }

  close(): void {
    if (this.room) this.send({ type: 'leave', id: this.myId, at: 0 });
    this.room?.close();
    this.room = null;
  }

  private send(ev: PartyEvent): void {
    this.room?.send(ev);
  }

  private onEvent(ev: PartyEvent): void {
    this.state = applyPartyEvent(this.state, ev);
    if (ev.type === 'start' && !this.roundStarted) {
      this.roundStarted = true;
      audioEngine.playPowerUp('racket');
      this.host.beginRound(this.state.seed);
    }
    if (this.state.phase === 'lobby') this.renderLobby();
    this.host.partyChanged();
  }

  /** "1. Asha 1,200 · 2. You 900" for the HUD chip (top three). */
  scoreboardText(): string {
    const st = partyStandings(this.state);
    if (st.teams) return `Red ${st.teams.red.toLocaleString()} · Blue ${st.teams.blue.toLocaleString()}`;
    return st.players
      .slice(0, 3)
      .map((p, i) => `${i + 1}. ${p.id === this.myId ? 'You' : p.name} ${p.points.toLocaleString()}`)
      .join(' · ');
  }

  // ------------------------------------------------------------ sheets

  renderLobby(note = ''): void {
    const players = Object.values(this.state.players);
    const teams = this.chosenMode === 'teams';
    const list = players
      .map((p) => {
        const you = p.id === this.myId;
        const team = teams ? `<span class="party-team party-team--${p.team ?? 'none'}">${p.team === 'red' ? 'Red' : p.team === 'blue' ? 'Blue' : 'No team yet'}</span>` : '';
        return `<li><span>${esc(p.name)}${you ? ' (you)' : ''}</span>${team}</li>`;
      })
      .join('');
    this.host.setSheet(`
      <div class="card ui-sheet ui-lobby--ar ar-sheet">
        ${sheetHead('camera', `<p class="ui-sheet-kicker">Swarm Party</p><h2 class="ui-sheet-title">Room <span class="party-code">${esc(this.code)}</span></h2>`)}
        <p class="ui-sheet-sub">Friends join with this code. Everyone shoots the same swarm for ${PARTY_MATCH_MS / 1000} seconds: most points wins.</p>
        ${this.isHost ? `
          <div class="ui-seg ar-modes" role="radiogroup" aria-label="Party game">
            <button type="button" role="radio" data-party-mode="race" aria-checked="${!teams}">Race</button>
            <button type="button" role="radio" data-party-mode="teams" aria-checked="${teams}">Teams</button>
          </div>` : ''}
        ${teams ? `
          <div class="ui-seg ar-modes" role="radiogroup" aria-label="Your team">
            <button type="button" role="radio" data-party-team="red" aria-checked="${this.myTeam === 'red'}">Red team</button>
            <button type="button" role="radio" data-party-team="blue" aria-checked="${this.myTeam === 'blue'}">Blue team</button>
          </div>` : ''}
        <ul class="party-players" aria-label="Players">${list}</ul>
        ${note ? `<p class="ui-result-next">${esc(note)}</p>` : ''}
        <div class="ui-result-actions">
          ${this.isHost
            ? `<button class="ui-btn ui-btn--ar ui-btn--play" type="button" data-party="start">Start the match</button>`
            : `<p class="ui-sheet-sub">Waiting for the host to start…</p>`}
        </div>
        <div class="ui-lobby-secondary">
          <button class="ui-textbtn ui-textbtn--quit" type="button" data-party="leave">Leave room</button>
        </div>
      </div>
    `);
    this.host.query('[data-party="start"]')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      if (this.chosenMode === 'teams' && players.some((p) => !p.team)) {
        this.renderLobby('Everyone needs to pick a team first.');
        return;
      }
      this.send({ type: 'start', mode: this.chosenMode, seed: Math.floor(Math.random() * 2 ** 31), durationMs: PARTY_MATCH_MS, at: 0 });
    });
    this.host.query('[data-party="leave"]')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.close();
      this.host.leaveParty();
    });
    document.querySelectorAll<HTMLButtonElement>('[data-party-mode]').forEach((b) =>
      b.addEventListener('click', () => {
        this.chosenMode = b.dataset.partyMode === 'teams' ? 'teams' : 'race';
        this.renderLobby();
      })
    );
    document.querySelectorAll<HTMLButtonElement>('[data-party-team]').forEach((b) =>
      b.addEventListener('click', () => {
        this.myTeam = b.dataset.partyTeam === 'blue' ? 'blue' : 'red';
        this.send({ type: 'join', id: this.myId, name: this.myName, team: this.myTeam, at: 0 });
      })
    );
  }

  /** Podium for the whole room. */
  resultsHtml(final: boolean): string {
    const st = partyStandings(this.state);
    const rows = st.players
      .map(
        (p, i) =>
          `<li class="${p.id === this.myId ? 'is-you' : ''}"><span class="party-rank">${i + 1}</span><span>${esc(p.name)}${p.id === this.myId ? ' (you)' : ''}${p.team ? ` · ${p.team === 'red' ? 'Red' : 'Blue'}` : ''}</span><strong>${p.points.toLocaleString()}</strong><small>${p.kills} insects</small></li>`
      )
      .join('');
    const me = this.state.players[this.myId];
    const title = st.teams
      ? st.winner
        ? `${st.winner === 'red' ? 'Red' : 'Blue'} team wins!`
        : 'A draw!'
      : st.winner === this.myId
        ? 'You win the party!'
        : st.winner
          ? `${esc(this.state.players[st.winner]?.name ?? 'Someone')} wins!`
          : 'A tie at the top!';
    return `
      <div class="card ui-sheet ui-result ui-lobby--ar ar-sheet">
        ${sheetHead('trophy', `<p class="ui-sheet-kicker">${final ? 'Party over' : 'Your round is over'}</p><h2 class="ui-sheet-title">${final ? title : 'Waiting for the others…'}</h2>`)}
        ${st.teams ? `<p class="ui-result-rank">Red <strong>${st.teams.red.toLocaleString()}</strong> · Blue <strong>${st.teams.blue.toLocaleString()}</strong></p>` : ''}
        <ol class="party-podium">${rows}</ol>
        ${me && !final ? `<p class="ui-sheet-sub">You scored ${me.points.toLocaleString()}. Results are final when the timer runs out.</p>` : ''}
        <div class="ui-lobby-secondary">
          <button class="ui-textbtn" type="button" data-party="done">Back to camera mode</button>
        </div>
      </div>
    `;
  }
}
