// Unified Controller & Keyboard Input Manager
// Supports Retroid Pocket Duo built-in controls (Gamepad API + native Android hook)
// and desktop keyboard fallback.
export class InputController {
  constructor(callbacks) {
    this.cb = callbacks;
    this.keys = new Set();
    this.prevPadButtons = {};
    this.nativeAxisX = 0;
    this.nativeDpadLeft = false;
    this.nativeDpadRight = false;

    this._bindKeyboard();
    this._bindNativeAndroidHook();
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.cb.onUnlockAudio?.();
      const firstPress = !this.keys.has(e.code);
      this.keys.add(e.code);
      if (!firstPress) return;

      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        this.cb.onAction?.();
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        this.cb.onPause?.();
      } else if (e.code === 'KeyR') {
        this.cb.onRestart?.();
      } else if (e.code === 'KeyQ' || e.code === 'BracketLeft') {
        this.cb.onStageDelta?.(-1);
      } else if (e.code === 'KeyE' || e.code === 'BracketRight') {
        this.cb.onStageDelta?.(1);
      } else if (e.code === 'KeyM') {
        this.cb.onToggleMute?.();
      } else if (e.code === 'Digit1') {
        this.cb.onSetRes?.('360p');
      } else if (e.code === 'Digit2') {
        this.cb.onSetRes?.('540p');
      } else if (e.code === 'KeyF') {
        this.cb.onToggleFilter?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.nativeAxisX = 0;
      this.nativeDpadLeft = false;
      this.nativeDpadRight = false;
    });
  }

  _bindNativeAndroidHook() {
    // Called directly by Kotlin MainActivity on Retroid Pocket Duo for zero-latency hardware controls
    window.__duoNativeAxis = (x) => {
      const dead = 0.1;
      const val = Math.abs(x) < dead ? 0 : (x - Math.sign(x) * dead) / (1 - dead);
      this.nativeAxisX = Math.max(-1, Math.min(1, val));
    };
    window.__duoNativeDpad = (dir, down) => {
      if (dir === 'left') this.nativeDpadLeft = !!down;
      if (dir === 'right') this.nativeDpadRight = !!down;
    };
    window.__duoNativeButton = (btn) => {
      this.cb.onUnlockAudio?.();
      if (btn === 'action') this.cb.onAction?.();
      else if (btn === 'pause') this.cb.onPause?.();
      else if (btn === 'restart') this.cb.onRestart?.();
      else if (btn === 'prev') this.cb.onStageDelta?.(-1);
      else if (btn === 'next') this.cb.onStageDelta?.(1);
      else if (btn === 'res') this.cb.onToggleRes?.();
      else if (btn === 'filter') this.cb.onToggleFilter?.();
    };
  }

  poll() {
    let dir = 0;
    let source = 'KEYS';

    // Keyboard axis
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) dir -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) dir += 1;

    // Native Android forwarded stick / D-pad
    if (this.nativeDpadLeft) {
      dir = -1;
      source = 'GAMEPAD';
    } else if (this.nativeDpadRight) {
      dir = 1;
      source = 'GAMEPAD';
    } else if (Math.abs(this.nativeAxisX) > 0.05) {
      dir = this.nativeAxisX;
      source = 'GAMEPAD';
    }

    // HTML5 Gamepad API polling (works in Chrome on desktop & Retroid Pocket Duo)
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;

      const dead = 0.12;
      const ax0 = gp.axes[0] || 0;
      const ax2 = gp.axes[2] || 0; // Right stick optional
      const chosen = Math.abs(ax0) >= Math.abs(ax2) ? ax0 : ax2;
      if (Math.abs(chosen) > dead) {
        const shaped = ((Math.abs(chosen) - dead) / (1 - dead)) * Math.sign(chosen);
        // Subtle quadratic precision curve for fine Arkanoid paddle control
        dir = Math.sign(shaped) * (0.35 * Math.abs(shaped) + 0.65 * shaped * shaped);
        source = 'GAMEPAD';
      }

      if (gp.buttons[14]?.pressed) {
        dir = -1;
        source = 'GAMEPAD';
      } else if (gp.buttons[15]?.pressed) {
        dir = 1;
        source = 'GAMEPAD';
      }

      // Edge-triggered button actions
      const fireJustPressed = (idx) => {
        const key = `${gp.index}_${idx}`;
        const now = !!gp.buttons[idx]?.pressed;
        const was = !!this.prevPadButtons[key];
        this.prevPadButtons[key] = now;
        return now && !was;
      };

      const act =
        fireJustPressed(0) || // A / South
        fireJustPressed(1) || // B / East
        fireJustPressed(2) || // X / West
        fireJustPressed(3) || // Y / North
        fireJustPressed(7);   // R2 trigger
      if (act) {
        this.cb.onUnlockAudio?.();
        this.cb.onAction?.();
      }
      if (fireJustPressed(9)) this.cb.onPause?.();           // Start
      if (fireJustPressed(8)) this.cb.onRestart?.();         // Select
      if (fireJustPressed(4)) this.cb.onStageDelta?.(-1);    // L1
      if (fireJustPressed(5)) this.cb.onStageDelta?.(1);     // R1
      if (fireJustPressed(6)) this.cb.onToggleRes?.();       // L2 toggles SD 360p/540p
    }

    return { dir: Math.max(-1, Math.min(1, dir)), source };
  }
}
