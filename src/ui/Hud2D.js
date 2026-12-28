import { eventBus } from '../core/EventBus.js';
import { uiState } from '../core/UIStateManager.js';
import { HUD_SNOWFLAKE_SVG, LOG_ICON_SVG } from './icons.js';

const ICON_MAP = {
  firewood: LOG_ICON_SVG,
  mitten: '🧤',
  soup: '🍲',
  ornament: '🎄',
};

/**
 * Modular 2D Cozy HUD Shell (Days 1–4).
 * Subscribes exclusively to EventBus messages so Team Member 1's 2D gameplay
 * can drive Day/Time, Current Goal, Inventory, and Friendly Prompts cleanly.
 */
export class Hud2D {
  constructor(mountEl) {
    this._root = document.createElement('div');
    this._root.className = 'hud-2d';
    this._root.setAttribute('aria-label', 'Game HUD');

    this._root.innerHTML = `
      <!-- Top-Left: Day & Time -->
      <div class="hud-box hud-2d__day">
        ${HUD_SNOWFLAKE_SVG}
        <div class="hud-2d__day-meta">
          <span class="hud-2d__day-label" data-hud-day>Day 1</span>
          <span class="hud-2d__time-label" data-hud-time>7:15 PM</span>
        </div>
      </div>

      <!-- Top-Right: Current Goal -->
      <div class="hud-box hud-2d__goal">
        <div class="hud-2d__goal-heading">Current Goal:</div>
        <div class="hud-2d__goal-text">
          <span class="hud-2d__goal-diamond" aria-hidden="true">◆</span>
          <span data-hud-goal>Gather firewood (0 / 5)</span>
        </div>
      </div>

      <!-- Bottom-Left: 5-Slot Inventory Bar -->
      <div class="hud-box hud-2d__inventory" data-hud-inventory aria-label="Inventory"></div>

      <!-- Bottom-Center: Friendly Interaction Prompt -->
      <div class="hud-box hud-2d__prompt" data-hud-prompt aria-live="polite">
        <span class="hud-2d__prompt-key" data-hud-prompt-key>E</span>
        <span class="hud-2d__prompt-text" data-hud-prompt-text>Interact</span>
      </div>

      <!-- Bottom-Right: Unobtrusive Pause Trigger -->
      <button type="button" class="hud-box hud-2d__pause-hint" data-hud-pause>
        Esc · Pause
      </button>
    `;

    mountEl.appendChild(this._root);

    this._dayEl = this._root.querySelector('[data-hud-day]');
    this._timeEl = this._root.querySelector('[data-hud-time]');
    this._goalEl = this._root.querySelector('[data-hud-goal]');
    this._invEl = this._root.querySelector('[data-hud-inventory]');
    this._promptEl = this._root.querySelector('[data-hud-prompt]');
    this._promptKeyEl = this._root.querySelector('[data-hud-prompt-key]');
    this._promptTextEl = this._root.querySelector('[data-hud-prompt-text]');

    this._root.querySelector('[data-hud-pause]').addEventListener('click', () => {
      uiState.pauseGame();
    });

    this._renderInventory([{ id: 'firewood', label: 'Firewood', count: 0 }, null, null, null, null], 0);
    this._subscribeEvents();
  }

  _subscribeEvents() {
    eventBus.on('hud2d:day', ({ day, timeText }) => {
      if (day !== undefined) this._dayEl.textContent = `Day ${day}`;
      if (timeText !== undefined) this._timeEl.textContent = timeText;
    });

    eventBus.on('hud2d:goal', ({ text, current, target, glitched = false }) => {
      const progress =
        typeof current === 'number' && typeof target === 'number'
          ? ` (${current} / ${target})`
          : '';
      this._goalEl.textContent = `${text}${progress}`;
      this._goalEl.classList.toggle('is-glitched', Boolean(glitched));
    });

    eventBus.on('hud2d:inventory', ({ slots = [], activeIndex = 0 }) => {
      this._renderInventory(slots, activeIndex);
    });

    eventBus.on('hud2d:prompt', ({ visible, key = 'E', text = '', glitched = false }) => {
      this._promptKeyEl.textContent = key;
      this._promptTextEl.textContent = text;
      this._promptTextEl.classList.toggle('is-glitched', Boolean(glitched));
      this._promptEl.classList.toggle('is-shown', Boolean(visible));
    });
  }

  _renderInventory(slots, activeIndex) {
    const normalized = Array.from({ length: 5 }, (_, i) => slots[i] || null);
    this._invEl.innerHTML = normalized
      .map((item, idx) => {
        const activeClass = idx === activeIndex ? ' is-active' : '';
        if (!item) {
          return `<div class="hud-slot${activeClass}" aria-label="Empty slot"></div>`;
        }
        const iconHtml = ICON_MAP[item.id] || item.icon || '•';
        const countHtml =
          typeof item.count === 'number'
            ? `<span class="hud-slot__count">${item.count}</span>`
            : '';
        return `
          <div class="hud-slot${activeClass}" title="${item.label || item.id}" aria-label="${item.label || item.id}">
            ${iconHtml}
            ${countHtml}
          </div>
        `;
      })
      .join('');
  }

  setVisible(visible) {
    this._root.classList.toggle('is-visible', visible);
  }
}
