export type TelemetryEventName =
  | 'level_start'
  | 'level_clear'
  | 'level_fail'
  | 'ad_shown'
  | 'share_card'
  | 'challenge_accepted'
  | 'challenge_won'
  | 'daily_raid_clear'
  | 'city_selected'
  | 'hud_layout_saved'
  | 'first_open'
  | 'tutorial_step'
  | 'first_win'
  | 'ar_start'
  | 'ar_end';

export interface TelemetryEvent {
  name: TelemetryEventName;
  ts: number;
  params: Record<string, string | number | boolean>;
}

const TELEMETRY_KEY = 'machchhar_telemetry_v1';
const MAX_QUEUED_EVENTS = 60;

class TelemetryService {
  log(name: TelemetryEventName, params: Record<string, string | number | boolean> = {}): void {
    const ev: TelemetryEvent = { name, ts: Date.now(), params };
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(TELEMETRY_KEY) : null;
      const list = raw ? (JSON.parse(raw) as TelemetryEvent[]) : [];
      if (Array.isArray(list)) {
        list.push(ev);
        while (list.length > MAX_QUEUED_EVENTS) list.shift();
        localStorage.setItem(TELEMETRY_KEY, JSON.stringify(list));
      }
    } catch {
      // Ignore storage errors inside restricted contexts
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('machchhar:analytics', { detail: ev }));
      } catch {
        // Ignore in headless/node test environments
      }
    }
  }

  getRecentEvents(): TelemetryEvent[] {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(TELEMETRY_KEY) : null;
      const list = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(list) ? (list as TelemetryEvent[]) : [];
    } catch {
      return [];
    }
  }
}

export const telemetry = new TelemetryService();
