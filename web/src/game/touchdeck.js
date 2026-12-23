import { BOTTOM_DECK_RES } from './constants.js';

// Exact 640 x 480 (4:3) glossy Wii-era Touch Deck for the Retroid Pocket Duo bottom screen.
// Scales cleanly at exact 2x integer upscale to 1280 x 960!
export class TouchDeck {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.canvas.width = BOTTOM_DECK_RES.width;
    this.canvas.height = BOTTOM_DECK_RES.height;
    this.cb = callbacks;

    this.touchMode = 'ABS'; // 'ABS' (1:1 absolute) | 'REL' (relative drag)
    this.resLabel = '360p ×3';
    this.filterMode = 'pixelated';
    this.muted = false;

    this.activePadPointerId = null;
    this.lastPadX = 0;
    this.touchCursor = { active: false, x: 320, y: 240, pulse: 0 };
    this.ripples = [];
    this.pressedBtn = null;

    // Interactive layout regions in logical 640 x 480 space
    this.padRect = { x: 24, y: 112, w: 592, h: 252, r: 26 };

    this.buttons = [
      { id: 'prev', label: '◀ STG', x: 24, y: 382, w: 72, h: 42 },
      { id: 'next', label: 'STG ▶', x: 102, y: 382, w: 72, h: 42 },
      { id: 'action', label: 'LAUNCH', x: 186, y: 378, w: 268, h: 50, primary: true },
      { id: 'pause', label: 'PAUSE', x: 466, y: 382, w: 72, h: 42 },
      { id: 'restart', label: 'RETRY', x: 544, y: 382, w: 72, h: 42 },

      // Compact bottom system bar toggles
      { id: 'padMode', label: 'PAD: ABS', x: 24, y: 438, w: 132, h: 28, small: true },
      { id: 'res', label: 'TOP: 360p ×3', x: 166, y: 438, w: 146, h: 28, small: true },
      { id: 'filter', label: 'SCALE: INT', x: 322, y: 438, w: 138, h: 28, small: true },
      { id: 'mute', label: 'SFX: ON', x: 470, y: 438, w: 94, h: 28, small: true },
    ];

    this._bindEvents();
  }

  setSettings({ resLabel, filterMode, muted, touchMode }) {
    if (resLabel) this.resLabel = resLabel;
    if (filterMode) this.filterMode = filterMode;
    if (typeof muted === 'boolean') this.muted = muted;
    if (touchMode) this.touchMode = touchMode;
  }

  setFilterMode(mode) {
    this.filterMode = mode;
    this.canvas.style.imageRendering = mode === 'pixelated' ? 'pixelated' : 'auto';
  }

  _toLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 320, y: 240 };
    return {
      x: ((clientX - rect.left) / rect.width) * 640,
      y: ((clientY - rect.top) / rect.height) * 480,
    };
  }

  _inRect(pt, r) {
    return pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h;
  }

  _hitButton(pt) {
    for (const b of this.buttons) {
      if (this._inRect(pt, b)) return b;
    }
    return null;
  }

  _bindEvents() {
    this.canvas.style.touchAction = 'none';

    this.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.canvas.setPointerCapture?.(e.pointerId);
      const pt = this._toLogical(e.clientX, e.clientY);
      this.cb.onUnlockAudio?.();

      const btn = this._hitButton(pt);
      if (btn) {
        this.pressedBtn = btn.id;
        this.ripples.push({ x: pt.x, y: pt.y, life: 0.35, maxLife: 0.35 });
        this._handleButton(btn.id);
        return;
      }

      if (this._inRect(pt, this.padRect)) {
        this.activePadPointerId = e.pointerId;
        this.lastPadX = pt.x;
        this.touchCursor.active = true;
        this.touchCursor.x = pt.x;
        this.touchCursor.y = pt.y;
        this.ripples.push({ x: pt.x, y: pt.y, life: 0.4, maxLife: 0.4 });
        if (this.touchMode === 'ABS') {
          const norm = this._normX(pt.x);
          this.cb.onTouchAbs?.(norm, true);
        }
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activePadPointerId) return;
      e.preventDefault();
      const pt = this._toLogical(e.clientX, e.clientY);
      const dx = pt.x - this.lastPadX;
      this.lastPadX = pt.x;
      this.touchCursor.x = Math.max(this.padRect.x + 12, Math.min(this.padRect.x + this.padRect.w - 12, pt.x));
      this.touchCursor.y = Math.max(this.padRect.y + 12, Math.min(this.padRect.y + this.padRect.h - 12, pt.y));

      if (this.touchMode === 'ABS') {
        this.cb.onTouchAbs?.(this._normX(pt.x), true);
      } else {
        // Slight sensitivity boost in relative trackpad mode for crisp flick-to-corner saves
        const usableW = this.padRect.w - 56;
        this.cb.onTouchRel?.((dx / usableW) * 1.28);
      }
    });

    const release = (e) => {
      if (this.pressedBtn) this.pressedBtn = null;
      if (e.pointerId === this.activePadPointerId) {
        this.activePadPointerId = null;
        this.touchCursor.active = false;
        this.cb.onTouchRelease?.();
      }
    };

    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
    this.canvas.addEventListener('pointerleave', release);
  }

  _normX(lx) {
    const padMargin = 34;
    const innerX = this.padRect.x + padMargin;
    const innerW = this.padRect.w - padMargin * 2;
    return Math.max(0, Math.min(1, (lx - innerX) / innerW));
  }

  _handleButton(id) {
    switch (id) {
      case 'action':
        this.cb.onAction?.();
        break;
      case 'prev':
        this.cb.onStageDelta?.(-1);
        break;
      case 'next':
        this.cb.onStageDelta?.(1);
        break;
      case 'pause':
        this.cb.onPause?.();
        break;
      case 'restart':
        this.cb.onRestart?.();
        break;
      case 'padMode':
        this.touchMode = this.touchMode === 'ABS' ? 'REL' : 'ABS';
        this.cb.onTogglePadMode?.(this.touchMode);
        break;
      case 'res':
        this.cb.onToggleRes?.();
        break;
      case 'filter':
        this.filterMode = this.filterMode === 'pixelated' ? 'smooth' : 'pixelated';
        this.setFilterMode(this.filterMode);
        this.cb.onToggleFilter?.(this.filterMode);
        break;
      case 'mute':
        this.muted = !this.muted;
        this.cb.onToggleMute?.(this.muted);
        break;
      default:
        break;
    }
  }

  render(hud, dt = 0.016) {
    const ctx = this.ctx;
    const w = 640;
    const h = 480;
    this.touchCursor.pulse += dt * 4.5;

    // Bright pearlescent Wii-era silver/sky deck background
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#eef6fd');
    bg.addColorStop(0.55, '#e2eef8');
    bg.addColorStop(1, '#d3e3f2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle gloss stripe curve
    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, 72);
    ctx.quadraticCurveTo(w * 0.5, 112, 0, 72);
    ctx.closePath();
    ctx.fill();

    // --- TOP TELEMETRY STRIP ---
    this._drawCard(ctx, 24, 16, 186, 52, '#ffffff');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#5c7e9e';
    ctx.font = '800 10px system-ui, -apple-system, sans-serif';
    ctx.fillText('SCORE', 38, 24);
    ctx.fillStyle = '#0d5399';
    ctx.font = '900 22px system-ui, -apple-system, sans-serif';
    ctx.fillText((hud.score ?? 0).toLocaleString(), 38, 36);

    // High score badge
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7395b4';
    ctx.font = '800 9px system-ui, -apple-system, sans-serif';
    ctx.fillText(`BEST ${(hud.highScore ?? 0).toLocaleString()}`, 196, 25);

    // Stage + Bricks card
    this._drawCard(ctx, 222, 16, 212, 52, '#ffffff');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5c7e9e';
    ctx.font = '800 10px system-ui, -apple-system, sans-serif';
    ctx.fillText(`STAGE ${(hud.stageIndex ?? 0) + 1} / ${hud.stageCount ?? 8}`, 236, 24);
    ctx.fillStyle = '#157ad6';
    ctx.font = '900 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(hud.stageName ?? 'SUNNY COURT', 236, 40);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#3b6a94';
    ctx.font = '800 11px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${hud.bricksLeft ?? 0} LEFT`, 420, 44);

    // Lives card (glossy sphere orbs)
    this._drawCard(ctx, 446, 16, 170, 52, '#ffffff');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5c7e9e';
    ctx.font = '800 10px system-ui, -apple-system, sans-serif';
    ctx.fillText('LIVES', 460, 24);
    const maxDraw = Math.max(3, hud.lives ?? 3);
    for (let i = 0; i < Math.min(5, maxDraw); i++) {
      const lx = 468 + i * 26;
      const ly = 50;
      const alive = i < (hud.lives ?? 0);
      ctx.beginPath();
      ctx.arc(lx, ly, 9, 0, Math.PI * 2);
      if (alive) {
        const og = ctx.createRadialGradient(lx - 3, ly - 3, 1, lx, ly, 9);
        og.addColorStop(0, '#ffffff');
        og.addColorStop(0.45, '#4fc3ff');
        og.addColorStop(1, '#106ec7');
        ctx.fillStyle = og;
      } else {
        ctx.fillStyle = '#d3e1ee';
      }
      ctx.fill();
    }

    // --- ACTIVE POWER-UP TIMER PILLS ROW ---
    const effects = hud.effects || [];
    if (effects.length === 0) {
      ctx.fillStyle = '#7593af';
      ctx.font = '700 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NO ACTIVE PICKUPS  ·  BREAK BRICKS FOR 3D CAPSULES', 320, 91);
    } else {
      const pillW = 94;
      const gap = 8;
      const totalW = effects.length * pillW + (effects.length - 1) * gap;
      let startX = (w - totalW) * 0.5;
      effects.forEach((ef) => {
        this._drawCard(ctx, startX, 78, pillW, 24, '#ffffff', 12);
        // Progress fill
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(startX + 2, 80, (pillW - 4) * ef.ratio, 20, 10);
        ctx.fillStyle = ef.color;
        ctx.globalAlpha = 0.25;
        ctx.fill();
        ctx.restore();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = ef.color;
        ctx.font = '900 11px system-ui, -apple-system, sans-serif';
        ctx.fillText(ef.code, startX + 10, 90);
        ctx.fillStyle = '#184d80';
        ctx.font = '800 11px system-ui, -apple-system, sans-serif';
        ctx.fillText(`${ef.id}`, startX + 25, 90);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#4e7396';
        ctx.fillText(`${ef.rem}s`, startX + pillW - 9, 90);
        startX += pillW + gap;
      });
    }

    // --- GIANT PRECISION TOUCHPAD ZONE ---
    const pr = this.padRect;
    // Recessed glossy glass pad surface
    const padGrad = ctx.createLinearGradient(0, pr.y, 0, pr.y + pr.h);
    padGrad.addColorStop(0, '#f7fbff');
    padGrad.addColorStop(0.5, '#e8f4fc');
    padGrad.addColorStop(1, '#d8ebf8');
    ctx.beginPath();
    ctx.roundRect(pr.x, pr.y, pr.w, pr.h, pr.r);
    ctx.fillStyle = padGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = this.touchCursor.active ? '#2ba8ff' : '#ffffff';
    ctx.stroke();

    // Inner subtle groove border
    ctx.beginPath();
    ctx.roundRect(pr.x + 6, pr.y + 6, pr.w - 12, pr.h - 12, pr.r - 5);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(72, 134, 189, 0.2)';
    ctx.stroke();

    // Precision tick ruler across center rail
    const railY = pr.y + pr.h * 0.56;
    ctx.strokeStyle = 'rgba(42, 130, 204, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pr.x + 30, railY);
    ctx.lineTo(pr.x + pr.w - 30, railY);
    ctx.stroke();

    for (let i = 0; i <= 16; i++) {
      const tx = pr.x + 34 + (i / 16) * (pr.w - 68);
      const tall = i % 4 === 0 ? 16 : 8;
      ctx.beginPath();
      ctx.moveTo(tx, railY - tall);
      ctx.lineTo(tx, railY + tall);
      ctx.lineWidth = i === 8 ? 3 : 1.5;
      ctx.strokeStyle = i === 8 ? 'rgba(32, 148, 243, 0.55)' : 'rgba(62, 130, 189, 0.24)';
      ctx.stroke();
    }

    // Hint label inside pad top
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(48, 108, 160, 0.55)';
    ctx.font = '800 11px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      this.touchMode === 'ABS'
        ? 'PRECISION TOUCHPAD  ·  SLIDE ANYWHERE FOR 1:1 PADDLE'
        : 'RELATIVE TRACKPAD  ·  DRAG LEFT / RIGHT',
      320,
      pr.y + 24
    );

    // Dual-screen live utility: incoming ball return chevron!
    if (hud.incomingBallX !== null && hud.incomingBallX !== undefined && hud.mode === 'playing') {
      const bx = pr.x + 34 + hud.incomingBallX * (pr.w - 68);
      ctx.save();
      ctx.fillStyle = hud.fireActive ? '#ff6338' : '#269fff';
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(bx, pr.y + pr.h - 24);
      ctx.lineTo(bx - 10, pr.y + pr.h - 40);
      ctx.lineTo(bx + 10, pr.y + pr.h - 40);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Dual-screen live utility: falling capsule warning pips!
    (hud.capsules || []).forEach((c) => {
      const cx = pr.x + 34 + c.x * (pr.w - 68);
      const cy = pr.y + 42 + c.progress * (railY - pr.y - 54);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.fillStyle = c.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.code, cx, cy + 0.5);
      ctx.restore();
    });

    // Live 1:1 Ghost Paddle on the touchpad rail!
    const pxSpan = Math.max(54, (hud.paddleW ?? 0.15) * (pr.w - 68));
    const travelW = pr.w - 68 - pxSpan;
    const paddleCenterX = pr.x + 34 + pxSpan * 0.5 + (hud.paddleX ?? 0.5) * travelW;
    const paddleColor = hud.laserActive
      ? '#4e7bff'
      : hud.catchActive
      ? '#ffb020'
      : hud.fireActive
      ? '#ff6338'
      : '#1ea3ff';

    ctx.save();
    ctx.shadowColor = 'rgba(18, 92, 168, 0.28)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.roundRect(paddleCenterX - pxSpan * 0.5, railY - 17, pxSpan, 34, 17);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = paddleColor;
    ctx.stroke();
    ctx.restore();

    // Inner paddle visor bar
    ctx.beginPath();
    ctx.roundRect(paddleCenterX - pxSpan * 0.36, railY - 6, pxSpan * 0.72, 12, 6);
    ctx.fillStyle = paddleColor;
    ctx.fill();

    // Touch ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.life -= dt;
      if (rp.life <= 0) {
        this.ripples.splice(i, 1);
        continue;
      }
      const p = 1 - rp.life / rp.maxLife;
      ctx.save();
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, 12 + p * 44, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(30, 163, 255, ${(1 - p) * 0.7})`;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }

    // Active Wii-style pointer glow
    if (this.touchCursor.active) {
      const r = 16 + Math.sin(this.touchCursor.pulse) * 2.5;
      ctx.beginPath();
      ctx.arc(this.touchCursor.x, this.touchCursor.y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(40, 172, 255, 0.22)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#1ea3ff';
      ctx.stroke();
    }

    // --- TACTILE ACTION BUTTONS ---
    for (const b of this.buttons) {
      const pressed = this.pressedBtn === b.id;
      let label = b.label;
      let bgFill = '#ffffff';
      let fg = '#16528a';

      if (b.id === 'action') {
        if (hud.mode === 'title') {
          label = 'START GAME';
          bgFill = '#1e9dff';
          fg = '#ffffff';
        } else if (hud.mode === 'paused') {
          label = 'RESUME';
          bgFill = '#1e9dff';
          fg = '#ffffff';
        } else if (hud.mode === 'gameOver' || hud.mode === 'victory') {
          label = 'PLAY AGAIN';
          bgFill = '#1e9dff';
          fg = '#ffffff';
        } else if (hud.laserActive) {
          label = 'FIRE LASER';
          bgFill = '#4e7bff';
          fg = '#ffffff';
        } else if (hud.hasDockedBall) {
          label = 'LAUNCH BALL';
          bgFill = '#1ca8ff';
          fg = '#ffffff';
        } else {
          label = 'BALL IN PLAY';
          bgFill = '#e9f2fa';
          fg = '#6f8ea9';
        }
      } else if (b.id === 'padMode') {
        label = `PAD: ${this.touchMode}`;
      } else if (b.id === 'res') {
        label = `TOP: ${this.resLabel}`;
      } else if (b.id === 'filter') {
        label = `SCALE: ${this.filterMode === 'pixelated' ? 'INT' : 'BLR'}`;
      } else if (b.id === 'mute') {
        label = this.muted ? 'SFX: OFF' : 'SFX: ON';
      }

      const by = pressed ? b.y + 2 : b.y;
      this._drawCard(ctx, b.x, by, b.w, b.h, bgFill, b.small ? 14 : 22, !pressed);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = b.primary
        ? '900 17px system-ui, -apple-system, sans-serif'
        : b.small
        ? '800 10px system-ui, -apple-system, sans-serif'
        : '800 12px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, b.x + b.w * 0.5, by + b.h * 0.51);
    }

    // Input Source indicator badge (bottom-right)
    const badgeX = 570;
    const badgeY = 438;
    this._drawCard(ctx, badgeX, badgeY, 46, 28, '#1d8ce0', 14, false);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const src = hud.inputSource === 'GAMEPAD' ? 'PAD' : hud.inputSource === 'KEYS' ? 'KEY' : 'TCH';
    ctx.fillText(src, badgeX + 23, badgeY + 14.5);
  }

  _drawCard(ctx, x, y, w, h, fill, radius = 16, shadow = true) {
    ctx.save();
    if (shadow) {
      ctx.shadowColor = 'rgba(20, 68, 118, 0.14)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 3;
    }
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.stroke();
  }
}
