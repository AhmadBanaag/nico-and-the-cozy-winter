/**
 * Shared Mobile / Touch Device Detection & Virtual Input Bridge.
 *
 * Auto-detects touch/mobile browsers (coarse pointer, touch points, or mobile UA),
 * and also supports `?mobile=1` in the URL for quick desktop previewing.
 * Desktop browsers remain 100% unaffected.
 */
class MobileInput {
  constructor() {
    const params = new URLSearchParams(window.location.search);
    const forced = params.get('mobile') === '1';
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile/i.test(
      navigator.userAgent || '',
    );
    const smallTouch = (navigator.maxTouchPoints || 0) > 0 && window.innerWidth <= 1024;

    this.isMobile = Boolean(forced || coarse || uaMobile || smallTouch);

    // Normalized analog joystick vector (-1..1): +X = right, +Y = down (screen space)
    this.moveX = 0;
    this.moveY = 0;

    // Holdable mobile action flags
    this.run = false;

    // Accumulated 3D camera touch-look delta
    this._lookDx = 0;
    this._lookDy = 0;
  }

  setMove(x, y) {
    this.moveX = Math.max(-1, Math.min(1, x));
    this.moveY = Math.max(-1, Math.min(1, y));
  }

  addLookDelta(dx, dy) {
    this._lookDx += dx;
    this._lookDy += dy;
  }

  consumeLookDelta() {
    const dx = this._lookDx;
    const dy = this._lookDy;
    this._lookDx = 0;
    this._lookDy = 0;
    return { dx, dy };
  }

  pressKey(code) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
  }

  releaseKey(code) {
    window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }));
  }

  tapKey(code) {
    this.pressKey(code);
    window.setTimeout(() => this.releaseKey(code), 65);
  }

  reset() {
    this.moveX = 0;
    this.moveY = 0;
    this.run = false;
    this._lookDx = 0;
    this._lookDy = 0;
  }
}

export const mobileInput = new MobileInput();
