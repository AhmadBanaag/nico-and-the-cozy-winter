/**
 * Lightweight pub/sub EventBus so 2D gameplay, 3D Night, and UI overlays
 * communicate without importing each other directly.
 *
 * Key gameplay -> UI events:
 *  - 'hud2d:day'       { day: number, timeText?: string }
 *  - 'hud2d:goal'      { text: string, current?: number, target?: number, glitchText?: string }
 *  - 'hud2d:inventory' { slots: Array<{ id: string, label: string, icon?: string, count?: number } | null>, activeIndex?: number }
 *  - 'hud2d:prompt'    { visible: boolean, key?: string, text?: string, glitched?: boolean }
 *  - 'hud2d:dialogue'  { visible: boolean, speaker?: string, text?: string, glitched?: boolean }
 *  - 'game:pause'      { paused: boolean }
 *  - 'game:phase'      { phase: 'menu' | 'playing2d' | 'playing3d' }
 *  - 'settings:changed' { settings: object }
 */
class EventBus {
  constructor() {
    this._listeners = new Map();
  }

  on(event, handler) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  once(event, handler) {
    const off = this.on(event, (payload) => {
      off();
      handler(payload);
    });
    return off;
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (set) {
      set.delete(handler);
      if (set.size === 0) this._listeners.delete(event);
    }
  }

  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const handler of [...set]) {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[EventBus] Error in listener for "${event}":`, err);
      }
    }
  }
}

export const eventBus = new EventBus();
