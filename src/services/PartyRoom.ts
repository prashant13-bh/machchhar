import type { PartyEvent } from '../engine/swarmParty';

/**
 * A Swarm Party room: delivers the same ordered list of match events to every player.
 *
 * The room's host (the phone that created it) puts events in order and stamps each with its own
 * clock, so cooldowns, mosquito time and the end of the match are judged the same on every phone
 * even when their clocks disagree. Only small numeric events travel; never camera images.
 *
 * LocalPartyRoom connects tabs of the same browser (BroadcastChannel): for testing a full match on
 * one computer. The online version (Firebase) will implement the same interface.
 */
export interface PartyRoom {
  readonly code: string;
  readonly isHost: boolean;
  /** Room clock minus this phone's clock (ms), from the latest event. */
  readonly clockOffset: number;
  send(ev: PartyEvent): void;
  close(): void;
}

type Msg =
  | { k: 'hello'; from: string }
  | { k: 'host'; from: string }
  | { k: 'propose'; from: string; ev: PartyEvent }
  | { k: 'event'; seq: number; ev: PartyEvent }
  | { k: 'sync'; from: string }
  | { k: 'log'; to: string; events: PartyEvent[] };

export class LocalPartyRoom implements PartyRoom {
  private channel: BroadcastChannel;
  private readonly me = Math.random().toString(36).slice(2, 10);
  private log: PartyEvent[] = [];
  private applied = 0;
  private host = false;
  private offset = 0;

  private constructor(
    readonly code: string,
    private readonly onEvent: (ev: PartyEvent) => void
  ) {
    this.channel = new BroadcastChannel(`machchhar-party-${code}`);
    this.channel.onmessage = (e: MessageEvent<Msg>) => this.receive(e.data);
  }

  get isHost(): boolean {
    return this.host;
  }

  get clockOffset(): number {
    return this.offset;
  }

  /** Opens room `code`. `create` makes this tab the host; joining fails if no host answers. */
  static async open(code: string, create: boolean, onEvent: (ev: PartyEvent) => void): Promise<LocalPartyRoom> {
    const room = new LocalPartyRoom(code, onEvent);
    if (create) {
      room.host = true;
      return room;
    }
    const hostSeen = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), 1200);
      room.waitForHost = () => {
        clearTimeout(timer);
        resolve(true);
      };
      room.post({ k: 'hello', from: room.me });
    });
    if (!hostSeen) {
      room.close();
      throw new Error('No room with that code is open.');
    }
    room.post({ k: 'sync', from: room.me });
    return room;
  }

  private waitForHost: (() => void) | null = null;

  send(ev: PartyEvent): void {
    if (this.host) this.sequence(ev);
    else this.post({ k: 'propose', from: this.me, ev });
  }

  close(): void {
    this.channel.close();
  }

  private post(m: Msg): void {
    try {
      this.channel.postMessage(m);
    } catch {
      // Channel closed.
    }
  }

  /** Host only: stamp with the host clock, add to the log, deliver everywhere (here included). */
  private sequence(ev: PartyEvent): void {
    const stamped = { ...ev, at: Date.now() } as PartyEvent;
    this.log.push(stamped);
    const seq = this.log.length;
    this.post({ k: 'event', seq, ev: stamped });
    this.deliver(seq, stamped);
  }

  private deliver(seq: number, ev: PartyEvent): void {
    if (seq !== this.applied + 1) return; // already seen, or a gap (the full log fills it)
    this.applied = seq;
    this.offset = ev.at - Date.now();
    this.onEvent(ev);
  }

  private receive(m: Msg): void {
    if (this.host) {
      if (m.k === 'hello') this.post({ k: 'host', from: this.me });
      else if (m.k === 'propose') this.sequence(m.ev);
      else if (m.k === 'sync') this.post({ k: 'log', to: m.from, events: this.log });
      return;
    }
    if (m.k === 'host') this.waitForHost?.();
    else if (m.k === 'event') this.deliver(m.seq, m.ev);
    else if (m.k === 'log' && m.to === this.me) m.events.forEach((ev, i) => this.deliver(i + 1, ev));
  }
}
