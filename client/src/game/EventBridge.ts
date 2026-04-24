import type { AgentState } from '../types/agent';

/** All events that flow through the bridge, with their argument tuple types. */
export interface BridgeEventMap {
  'ws:connected': [];
  'ws:disconnected': [];
  /** Phaser receives the full agent list whenever React state changes. */
  'agents:updated': [agents: AgentState[]];
  /** Phaser → React: user clicked a building sprite. */
  'building:clicked': [id: string];
  /** Phaser → React: user clicked a hero (string) or the empty map (null). */
  'hero:clicked': [id: string | null];
  /** Phaser → React: VillageScene finished loading and is visible. */
  'village:ready': [];
  /** React → React / Phaser: open the tutorial overlay. */
  'tutorial:open': [];
  /** React → Phaser: which hero is currently selected (null = none). */
  'selection:changed': [id: string | null];
  /** React → Phaser: toggle night-time overlay. */
  'effect:night:toggle': [enabled: boolean];
  /** React → Phaser: toggle rain particles. */
  'effect:rain:toggle': [enabled: boolean];
  /** React → Phaser: pan camera to a specific hero. */
  'camera:follow': [agentId: string];
}

type EventKey = keyof BridgeEventMap;
type AnyListener = (...args: unknown[]) => void;

/** Events whose last payload is replayed to new subscribers (fixes React↔Phaser boot race). */
const STICKY_EVENTS = new Set<EventKey>(['ws:connected', 'ws:disconnected', 'agents:updated']);

class EventBridge {
  private listeners = new Map<string, Set<AnyListener>>();
  private lastArgs = new Map<string, unknown[]>();

  on<K extends EventKey>(event: K, fn: (...args: BridgeEventMap[K]) => void): void {
    let set = this.listeners.get(event);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as AnyListener);

    // Replay the last emit to late subscribers of sticky events.
    // Deferred via queueMicrotask so the replay fires AFTER the current call
    // stack (e.g. Phaser scene.create()) completes and the scene status is
    // set to RUNNING — preventing isActive() from returning false mid-create.
    if (STICKY_EVENTS.has(event)) {
      const last = this.lastArgs.get(event);
      if (last !== undefined) {
        const args = last;
        queueMicrotask(() => (fn as AnyListener)(...args));
      }
    }
  }

  off<K extends EventKey>(event: K, fn: (...args: BridgeEventMap[K]) => void): void {
    this.listeners.get(event)?.delete(fn as AnyListener);
  }

  emit<K extends EventKey>(event: K, ...args: BridgeEventMap[K]): void {
    if (STICKY_EVENTS.has(event)) {
      this.lastArgs.set(event, args as unknown[]);
    }
    const set = this.listeners.get(event);
    if (set !== undefined) {
      for (const fn of set) {
        fn(...(args as unknown[]));
      }
    }
  }
}

export const eventBridge = new EventBridge();
