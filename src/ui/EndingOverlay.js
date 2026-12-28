import { audioManager } from '../core/AudioManager.js';
import { SNOWFLAKE_SVG } from './icons.js';

/**
 * Manages the Phase 6 Jumpscare Lunge (uncanny realistic face flash) and
 * all 3 GDD Ending presentation screens:
 *  - Bad (Lost): Realistic jumpscare flash -> Blackout + 3 unanswered door knocks -> Forest Reset
 *  - Neutral (Warm): Cozy fire return -> Day 1 loop (still sets two bowls)
 *  - True (Goodbye): Golden sunrise over pines -> Stalker shrinks -> Goodbye, Wren
 */
export class EndingOverlay {
  constructor(mountEl) {
    this._root = document.createElement('div');
    this._root.className = 'ending-layer';
    this._root.setAttribute('aria-label', 'Ending Presentation');

    this._root.innerHTML = `
      <div class="jumpscare-flash" data-jumpscare></div>
      <div class="blackout-screen" data-blackout>
        <div class="blackout-text" data-blackout-text></div>
      </div>
      <div class="epilogue-screen" data-epilogue>
        <h2 class="epilogue-title" data-epilogue-title></h2>
        <div class="epilogue-lines" data-epilogue-lines></div>
        <div class="epilogue-actions" data-epilogue-actions></div>
      </div>
    `;

    mountEl.appendChild(this._root);

    this._jumpscareEl = this._root.querySelector('[data-jumpscare]');
    this._blackoutEl = this._root.querySelector('[data-blackout]');
    this._blackoutTextEl = this._root.querySelector('[data-blackout-text]');
    this._epilogueEl = this._root.querySelector('[data-epilogue]');
    this._titleEl = this._root.querySelector('[data-epilogue-title]');
    this._linesEl = this._root.querySelector('[data-epilogue-lines]');
    this._actionsEl = this._root.querySelector('[data-epilogue-actions]');

    this._timers = [];

    // Preload uncanny realistic jumpscare visual so it flashes instantaneously on capture
    const preload = new Image();
    preload.src = '/assets/ui/stalker-jumpscare.jpg';
  }

  _delay(ms, fn) {
    const id = window.setTimeout(fn, ms);
    this._timers.push(id);
    return id;
  }

  clear() {
    for (const id of this._timers) window.clearTimeout(id);
    this._timers = [];
    this._root.classList.remove('is-visible');
    this._jumpscareEl.classList.remove('is-active');
    this._blackoutEl.classList.remove('is-active');
    this._blackoutTextEl.textContent = '';
    this._epilogueEl.className = 'epilogue-screen';
    this._actionsEl.innerHTML = '';
  }

  /**
   * Bad Ending (Lost): Uncanny realistic jumpscare flash -> Black screen + 3 unanswered knocks -> Reset.
   */
  playBadEnding({ onKnocks, onComplete }) {
    this.clear();
    this._root.classList.add('is-visible');
    this._jumpscareEl.classList.add('is-active');

    // 0.85s uncanny realistic lunge flash -> snap to pure black
    this._delay(850, () => {
      this._jumpscareEl.classList.remove('is-active');
      this._blackoutEl.classList.add('is-active');
      this._blackoutTextEl.textContent = '';

      // Pause in dead silence, then 3 unanswered wooden door knocks
      this._delay(600, () => {
        onKnocks?.();
        this._blackoutTextEl.textContent = 'Knock...  knock...  knock...';
      });

      this._delay(2800, () => {
        this.clear();
        onComplete?.();
      });
    });
  }

  /**
   * Neutral Ending (Warm) — 0 to 3 memory items.
   */
  showNeutralEnding({ onRestartDay, onMainMenu }) {
    this.clear();
    this._root.classList.add('is-visible');
    this._epilogueEl.className = 'epilogue-screen epilogue-screen--neutral is-active';
    this._titleEl.textContent = 'ENDING: WARM';
    this._linesEl.innerHTML =
      'Nico lights the fire and it is Day 1 again.<br /><br />Everything is cozy and safe... yet he still sets out two bowls.';

    this._renderButtons([
      { label: 'PLAY AGAIN', action: () => { this.clear(); onRestartDay?.(); } },
      { label: 'MAIN MENU', action: () => { this.clear(); onMainMenu?.(); } },
    ]);
  }

  /**
   * True Ending (Goodbye) — All 4 memory items recovered.
   */
  showTrueEnding({ onMainMenu }) {
    this.clear();
    this._root.classList.add('is-visible');
    this._epilogueEl.className = 'epilogue-screen epilogue-screen--true is-active';
    this._titleEl.textContent = 'TRUE ENDING: GOODBYE';
    this._linesEl.innerHTML =
      "Wren's room opens. Nico sets her things beside the fire and opens the front door.<br /><br />As the snow stops and morning reaches the pines, the creature shrinks into a small figure holding one red mitten.<br /><br />Goodbye, Wren.";

    this._renderButtons([
      { label: 'MAIN MENU', action: () => { this.clear(); onMainMenu?.(); } },
    ]);
  }

  _renderButtons(buttons) {
    this._actionsEl.innerHTML = '';
    for (const def of buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wood-btn wood-btn--compact';
      btn.innerHTML = `${SNOWFLAKE_SVG}<span>${def.label}</span>${SNOWFLAKE_SVG}`;
      btn.addEventListener('mouseenter', () => audioManager.playHover());
      btn.addEventListener('click', () => {
        audioManager.playClick();
        def.action();
      });
      this._actionsEl.appendChild(btn);
    }
  }
}
