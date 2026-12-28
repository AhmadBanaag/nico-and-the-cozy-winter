import { audioManager } from '../core/AudioManager.js';
import { SNOWFLAKE_SVG } from './icons.js';

/**
 * Manages the Phase 6 Ending presentation screens:
 *  - Bad (Lost): Pure black screen + 3 unanswered wooden door knocks (runs right after 3D JumpscareSequence)
 *  - Neutral (Warm): Cozy fire return -> Day 1 loop (still sets two bowls)
 *  - True (Goodbye): Golden sunrise over pines -> Stalker shrinks -> Goodbye, Wren
 */
export class EndingOverlay {
  constructor(mountEl) {
    this._root = document.createElement('div');
    this._root.className = 'ending-layer';
    this._root.setAttribute('aria-label', 'Ending Presentation');

    this._root.innerHTML = `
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

    this._blackoutEl = this._root.querySelector('[data-blackout]');
    this._blackoutTextEl = this._root.querySelector('[data-blackout-text]');
    this._epilogueEl = this._root.querySelector('[data-epilogue]');
    this._titleEl = this._root.querySelector('[data-epilogue-title]');
    this._linesEl = this._root.querySelector('[data-epilogue-lines]');
    this._actionsEl = this._root.querySelector('[data-epilogue-actions]');

    this._timers = [];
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
    this._blackoutEl.classList.remove('is-active');
    this._blackoutTextEl.textContent = '';
    this._epilogueEl.className = 'epilogue-screen';
    this._actionsEl.innerHTML = '';
  }

  /**
   * Bad Ending Blackout (follows the sudden 3D JumpscareSequence):
   * Pure black silence -> 3 slow unanswered wooden door knocks synchronized
   * with progressive text -> 3 full seconds of lingering dread before returning to forest.
   */
  playBadEndingBlackout({ onKnocks, onComplete }) {
    this.clear();
    this._root.classList.add('is-visible');
    this._blackoutEl.classList.add('is-active');
    this._blackoutTextEl.textContent = '';

    // 3 knocks spaced at 0.00s, 0.78s, 1.56s starting at 850ms
    this._delay(850, () => {
      onKnocks?.();
      this._blackoutTextEl.textContent = 'Knock...';
    });

    this._delay(850 + 780, () => {
      this._blackoutTextEl.textContent = 'Knock...  knock...';
    });

    this._delay(850 + 1560, () => {
      this._blackoutTextEl.textContent = 'Knock...  knock...  knock...';
    });

    // Hold for 3 full seconds after the final knock before returning to the forest
    this._delay(850 + 1560 + 3000, () => {
      this.clear();
      onComplete?.();
    });
  }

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
