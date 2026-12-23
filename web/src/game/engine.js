import { ARENA, BRICK_COLORS, BALL, GAME, GRID, LASER, PADDLE } from './constants.js';
import { POWERUPS, rollRandomPowerup } from './powerups.js';
import { STAGES } from './stages.js';

const HIGH_SCORE_KEY = 'duo_breaker_high_score_v1';

export class DuoBreakerEngine {
  constructor() {
    this.events = [];
    this.mode = 'title'; // 'title' | 'playing' | 'paused' | 'stageClear' | 'gameOver' | 'victory'
    this.stageIndex = 0;
    this.score = 0;
    this.highScore = this._loadHighScore();
    this.lives = GAME.startingLives;
    this.combo = 0;
    this.comboTimer = 0;
    this.elapsed = 0;
    this.hitstop = 0;
    this.stageClearTimer = 0;
    this.shake = 0;

    // Entities
    this.bricks = [];
    this.balls = [];
    this.capsules = [];
    this.lasers = [];
    this.nextId = 1;

    // Paddle state
    this.paddle = {
      x: 0,
      targetX: 0,
      vx: 0,
      width: PADDLE.baseWidth,
      targetWidth: PADDLE.baseWidth,
      flash: 0,
    };

    // Active timed power-up effects (seconds remaining)
    this.effects = {
      WIDE: 0,
      SLIM: 0,
      LASER: 0,
      CATCH: 0,
      FIRE: 0,
      SLOW: 0,
    };
    this.laserCooldown = 0;

    // Input state
    this.input = {
      moveDir: 0,            // -1..1 from gamepad/keyboard
      touchActive: false,
      touchNormX: 0.5,       // 0..1 when in absolute touch mode
      inputSource: 'TOUCH',  // 'TOUCH' | 'GAMEPAD' | 'KEYS'
    };

    this.loadStage(0, { keepScore: false, toTitle: true });
  }

  _loadHighScore() {
    try {
      const v = Number(localStorage.getItem(HIGH_SCORE_KEY) || 0);
      return Number.isFinite(v) && v >= 0 ? v : 0;
    } catch {
      return 0;
    }
  }

  _saveHighScore() {
    if (this.score > this.highScore) {
      this.highScore = this.score;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      } catch {
        // ignore storage restrictions
      }
    }
  }

  emit(type, payload = {}) {
    this.events.push({ type, ...payload });
  }

  drainEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  get currentStage() {
    return STAGES[this.stageIndex];
  }

  get remainingBreakable() {
    let n = 0;
    for (const b of this.bricks) {
      if (b.alive && !b.indestructible) n++;
    }
    return n;
  }

  get hasDockedBall() {
    return this.balls.some((b) => b.docked);
  }

  get paddleLimitX() {
    return ARENA.halfW - this.paddle.width * 0.5 - 0.1;
  }

  setInputSource(src) {
    if (src && this.input.inputSource !== src) {
      this.input.inputSource = src;
    }
  }

  // Absolute touchpad coordinate (0 = left edge of arena, 1 = right edge)
  setTouchTargetNormalized(normX, isDown = true) {
    const clamped = Math.max(0, Math.min(1, normX));
    this.input.touchNormX = clamped;
    this.input.touchActive = isDown;
    if (isDown) {
      this.setInputSource('TOUCH');
      const lim = this.paddleLimitX;
      this.paddle.targetX = (clamped * 2 - 1) * lim;
    }
  }

  // Relative touchpad delta (-1..1 fraction of arena width)
  nudgePaddleNormalized(deltaNorm) {
    this.setInputSource('TOUCH');
    const lim = this.paddleLimitX;
    this.paddle.targetX = Math.max(-lim, Math.min(lim, this.paddle.targetX + deltaNorm * (lim * 2)));
  }

  setMoveAxis(dir, source = 'GAMEPAD') {
    this.input.moveDir = Math.max(-1, Math.min(1, dir));
    if (Math.abs(dir) > 0.08) {
      this.setInputSource(source);
    }
  }

  startGame(stageIdx = 0) {
    this.score = 0;
    this.lives = GAME.startingLives;
    this.loadStage(stageIdx, { keepScore: true, toTitle: false });
    this.emit('uiClick');
  }

  selectStage(stageIdx) {
    const wrapped = ((stageIdx % STAGES.length) + STAGES.length) % STAGES.length;
    this.loadStage(wrapped, { keepScore: this.mode === 'playing', toTitle: false });
    this.emit('uiClick');
  }

  restartStage() {
    if (this.mode === 'gameOver' || this.mode === 'victory') {
      this.startGame(0);
      return;
    }
    this.lives = Math.max(1, this.lives);
    this.loadStage(this.stageIndex, { keepScore: true, toTitle: false });
    this.emit('uiClick');
  }

  togglePause() {
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.emit('uiClick');
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      this.emit('uiClick');
    }
  }

  loadStage(index, { keepScore = true, toTitle = false } = {}) {
    this.stageIndex = Math.max(0, Math.min(STAGES.length - 1, index));
    if (!keepScore) {
      this.score = 0;
      this.lives = GAME.startingLives;
    }

    this.combo = 0;
    this.comboTimer = 0;
    this.capsules = [];
    this.lasers = [];
    this.hitstop = 0;
    this.shake = 0;
    this.stageClearTimer = 0;

    // Reset transient effects between stages
    Object.keys(this.effects).forEach((k) => {
      this.effects[k] = 0;
    });
    this.paddle.x = 0;
    this.paddle.targetX = 0;
    this.paddle.vx = 0;
    this.paddle.width = PADDLE.baseWidth;
    this.paddle.targetWidth = PADDLE.baseWidth;
    this.paddle.flash = 0;

    // Build bricks centered in arena
    this.bricks = [];
    const stage = STAGES[this.stageIndex];
    const totalW = GRID.cols * GRID.brickW + (GRID.cols - 1) * GRID.gapX;
    const startX = -totalW * 0.5 + GRID.brickW * 0.5;

    for (let r = 0; r < GRID.rows; r++) {
      const rowStr = stage.grid[r] || '';
      for (let c = 0; c < GRID.cols; c++) {
        const ch = rowStr[c] || '.';
        if (ch === '.' || !BRICK_COLORS[ch]) continue;
        const spec = BRICK_COLORS[ch];
        this.bricks.push({
          id: this.nextId++,
          row: r,
          col: c,
          type: ch,
          x: startX + c * (GRID.brickW + GRID.gapX),
          z: GRID.startZ + r * (GRID.brickD + GRID.gapZ),
          w: GRID.brickW,
          d: GRID.brickD,
          hp: spec.hp,
          maxHp: spec.hp,
          score: spec.score,
          indestructible: !!spec.indestructible,
          explosive: !!spec.explosive,
          metallic: !!spec.metallic,
          alive: true,
          hitFlash: 0,
        });
      }
    }

    this._spawnDockedBall();
    this.mode = toTitle ? 'title' : 'playing';
    this.emit('stageLoaded', { stageIndex: this.stageIndex, stage });
  }

  _spawnDockedBall() {
    this.balls = [
      {
        id: this.nextId++,
        x: this.paddle.x,
        z: ARENA.paddleZ - PADDLE.depth * 0.5 - BALL.radius - 0.08,
        vx: 0,
        vz: 0,
        speed: BALL.baseSpeed,
        docked: true,
        dockOffset: 0,
        trail: [],
      },
    ];
  }

  // Primary action button: Start game, advance stage, launch docked ball, or fire laser!
  triggerAction() {
    if (this.mode === 'title') {
      this.startGame(this.stageIndex);
      return;
    }
    if (this.mode === 'paused') {
      this.togglePause();
      return;
    }
    if (this.mode === 'stageClear') {
      this._advanceNextStage();
      return;
    }
    if (this.mode === 'gameOver' || this.mode === 'victory') {
      this.startGame(0);
      return;
    }

    let acted = false;
    // Launch any docked balls first
    for (const ball of this.balls) {
      if (ball.docked) {
        ball.docked = false;
        const steer = Math.max(-0.65, Math.min(0.65, ball.dockOffset / (this.paddle.width * 0.5)));
        const angle = steer * 0.65 + (Math.random() - 0.5) * 0.08;
        const spd = this._effectiveBallSpeed(ball);
        ball.vx = Math.sin(angle) * spd;
        ball.vz = -Math.cos(angle) * spd;
        acted = true;
      }
    }
    if (acted) {
      this.emit('launch');
    }

    // Fire lasers if active!
    if (this.effects.LASER > 0 && this.laserCooldown <= 0) {
      const gunOffset = this.paddle.width * 0.38;
      this.lasers.push(
        { id: this.nextId++, x: this.paddle.x - gunOffset, z: ARENA.paddleZ - PADDLE.depth * 0.55, alive: true },
        { id: this.nextId++, x: this.paddle.x + gunOffset, z: ARENA.paddleZ - PADDLE.depth * 0.55, alive: true }
      );
      this.laserCooldown = LASER.cooldown;
      this.paddle.flash = 0.25;
      this.emit('laser');
    }
  }

  _advanceNextStage() {
    if (this.stageIndex + 1 < STAGES.length) {
      this.loadStage(this.stageIndex + 1, { keepScore: true, toTitle: false });
    } else {
      this.mode = 'victory';
      this._saveHighScore();
      this.emit('victory');
    }
  }

  _effectiveBallSpeed(ball) {
    const mult = this.effects.SLOW > 0 ? BALL.slowMultiplier : 1.0;
    return Math.max(BALL.minSpeed, Math.min(BALL.maxSpeed, ball.speed)) * mult;
  }

  _normalizeBallSpeed(ball) {
    if (ball.docked) return;
    const len = Math.hypot(ball.vx, ball.vz) || 1;
    let nx = ball.vx / len;
    let nz = ball.vz / len;

    // Prevent frustrating near-horizontal infinite loops
    if (Math.abs(nz) < BALL.minNormalZ) {
      const signZ = nz >= 0 ? 1 : -1;
      nz = signZ * BALL.minNormalZ;
      nx = (nx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0.01, 1 - nz * nz));
    }

    const target = this._effectiveBallSpeed(ball);
    ball.vx = nx * target;
    ball.vz = nz * target;
  }

  step(dt) {
    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 3.8);
    this.paddle.flash = Math.max(0, this.paddle.flash - dt * 2.5);

    // Decay brick hit flashes even during hitstop/stageClear
    for (const b of this.bricks) {
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 6);
    }

    if (this.mode === 'title') {
      // Gentle attract paddle sway on title screen
      this.paddle.targetX = Math.sin(this.elapsed * 0.9) * 2.4;
      this.paddle.x += (this.paddle.targetX - this.paddle.x) * Math.min(1, dt * 6);
      this._updateDockedBalls();
      return;
    }

    if (this.mode === 'stageClear') {
      this.stageClearTimer -= dt;
      if (this.stageClearTimer <= 0) {
        this._advanceNextStage();
      }
      return;
    }

    if (this.mode !== 'playing') return;

    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return;
    }

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // Timed power-up countdowns
    let widthGoal = PADDLE.baseWidth;
    for (const key of Object.keys(this.effects)) {
      if (this.effects[key] > 0) {
        this.effects[key] = Math.max(0, this.effects[key] - dt);
      }
    }
    if (this.effects.WIDE > 0) widthGoal = PADDLE.wideWidth;
    else if (this.effects.SLIM > 0) widthGoal = PADDLE.slimWidth;

    this.paddle.targetWidth = widthGoal;
    this.paddle.width += (this.paddle.targetWidth - this.paddle.width) * Math.min(1, dt * 10);

    if (this.laserCooldown > 0) this.laserCooldown = Math.max(0, this.laserCooldown - dt);

    // Paddle movement: controller velocity OR snappy touch target
    const prevX = this.paddle.x;
    const lim = this.paddleLimitX;
    if (Math.abs(this.input.moveDir) > 0.04) {
      this.paddle.targetX += this.input.moveDir * PADDLE.controllerSpeed * dt;
    }
    this.paddle.targetX = Math.max(-lim, Math.min(lim, this.paddle.targetX));
    this.paddle.x += (this.paddle.targetX - this.paddle.x) * Math.min(1, dt * PADDLE.touchSmoothRate);
    this.paddle.x = Math.max(-lim, Math.min(lim, this.paddle.x));
    this.paddle.vx = (this.paddle.x - prevX) / Math.max(0.0001, dt);

    this._updateDockedBalls();
    this._updateBalls(dt);
    this._updateLasers(dt);
    this._updateCapsules(dt);

    // Check stage clear
    if (this.remainingBreakable === 0) {
      this.mode = 'stageClear';
      this.stageClearTimer = 2.1;
      const bonus = 500 + this.stageIndex * 150 + this.lives * 100;
      this.score += bonus;
      this._saveHighScore();
      this.emit('stageClear', { bonus, stageName: this.currentStage.name });
    }
  }

  _updateDockedBalls() {
    for (const ball of this.balls) {
      if (!ball.docked) continue;
      const maxOff = this.paddle.width * 0.42;
      ball.dockOffset = Math.max(-maxOff, Math.min(maxOff, ball.dockOffset));
      ball.x = this.paddle.x + ball.dockOffset;
      ball.z = ARENA.paddleZ - PADDLE.depth * 0.5 - BALL.radius - 0.06;
    }
  }

  _updateBalls(dt) {
    const aliveBalls = [];
    for (const ball of this.balls) {
      if (ball.docked) {
        aliveBalls.push(ball);
        continue;
      }

      this._normalizeBallSpeed(ball);
      ball.x += ball.vx * dt;
      ball.z += ball.vz * dt;

      // Motion ribbon trail
      ball.trail.unshift({ x: ball.x, z: ball.z });
      if (ball.trail.length > 9) ball.trail.pop();

      // Side walls
      const minX = -ARENA.halfW + BALL.radius;
      const maxX = ARENA.halfW - BALL.radius;
      if (ball.x < minX) {
        ball.x = minX;
        ball.vx = Math.abs(ball.vx);
        this.emit('wallHit', { x: ball.x, z: ball.z });
      } else if (ball.x > maxX) {
        ball.x = maxX;
        ball.vx = -Math.abs(ball.vx);
        this.emit('wallHit', { x: ball.x, z: ball.z });
      }

      // Far top wall
      const minZ = ARENA.topZ + BALL.radius;
      if (ball.z < minZ) {
        ball.z = minZ;
        ball.vz = Math.abs(ball.vz);
        this.emit('wallHit', { x: ball.x, z: ball.z });
      }

      // Paddle collision (only when traveling downward)
      if (ball.vz > 0) {
        const halfP = this.paddle.width * 0.5;
        const pTop = ARENA.paddleZ - PADDLE.depth * 0.5;
        const pBot = ARENA.paddleZ + PADDLE.depth * 0.5;
        if (
          ball.z + BALL.radius >= pTop &&
          ball.z - BALL.radius <= pBot &&
          ball.x >= this.paddle.x - halfP - BALL.radius * 0.7 &&
          ball.x <= this.paddle.x + halfP + BALL.radius * 0.7
        ) {
          ball.z = pTop - BALL.radius - 0.01;
          const offset = ball.x - this.paddle.x;
          const normOff = Math.max(-1, Math.min(1, offset / Math.max(0.4, halfP)));

          // Reset combo on paddle bounce like classic arcade scoring
          this.combo = 0;
          this.paddle.flash = 0.65;

          if (this.effects.CATCH > 0 && !this.hasDockedBall) {
            ball.docked = true;
            ball.dockOffset = offset;
            ball.vx = 0;
            ball.vz = 0;
            ball.trail = [];
            this.emit('paddleHit', { x: ball.x, z: pTop, caught: true });
          } else {
            const angle = normOff * PADDLE.maxBounceAngle;
            const spd = this._effectiveBallSpeed(ball);
            let vx = Math.sin(angle) * spd + this.paddle.vx * PADDLE.velocityInfluence;
            let vz = -Math.cos(angle) * spd;
            const len = Math.hypot(vx, vz) || 1;
            ball.vx = (vx / len) * spd;
            ball.vz = (vz / len) * spd;
            this._normalizeBallSpeed(ball);
            this.emit('paddleHit', { x: ball.x, z: pTop, caught: false });
          }
        }
      }

      // Brick collisions
      this._collideBallWithBricks(ball);

      // Out of bounds bottom
      if (ball.z > ARENA.killZ) {
        continue;
      }
      aliveBalls.push(ball);
    }

    this.balls = aliveBalls;

    if (this.balls.length === 0) {
      this.lives -= 1;
      this.combo = 0;
      this.capsules = [];
      this.lasers = [];
      this.shake = 0.55;
      Object.keys(this.effects).forEach((k) => {
        this.effects[k] = 0;
      });
      if (this.lives <= 0) {
        this.mode = 'gameOver';
        this._saveHighScore();
        this.emit('gameOver');
      } else {
        this._spawnDockedBall();
        this.emit('lifeLost', { lives: this.lives });
      }
    }
  }

  _collideBallWithBricks(ball) {
    let closest = null;
    let bestPen = -1;
    let hitNx = 0;
    let hitNz = 0;

    for (const brick of this.bricks) {
      if (!brick.alive) continue;
      const hx = brick.w * 0.5;
      const hz = brick.d * 0.5;
      const cx = Math.max(brick.x - hx, Math.min(ball.x, brick.x + hx));
      const cz = Math.max(brick.z - hz, Math.min(ball.z, brick.z + hz));
      const dx = ball.x - cx;
      const dz = ball.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq > BALL.radius * BALL.radius) continue;

      const dist = Math.sqrt(distSq);
      const pen = BALL.radius - dist;
      if (pen > bestPen) {
        bestPen = pen;
        closest = brick;
        if (dist > 0.0001) {
          hitNx = dx / dist;
          hitNz = dz / dist;
        } else {
          // Ball center inside brick: bounce along axis with shallowest penetration
          const ox = hx - Math.abs(ball.x - brick.x);
          const oz = hz - Math.abs(ball.z - brick.z);
          if (ox < oz) {
            hitNx = ball.x >= brick.x ? 1 : -1;
            hitNz = 0;
          } else {
            hitNx = 0;
            hitNz = ball.z >= brick.z ? 1 : -1;
          }
        }
      }
    }

    if (!closest) return;

    const piercing = this.effects.FIRE > 0 && !closest.indestructible;

    if (!piercing) {
      // Push out along collision normal & reflect velocity
      ball.x += hitNx * (bestPen + 0.01);
      ball.z += hitNz * (bestPen + 0.01);
      const dot = ball.vx * hitNx + ball.vz * hitNz;
      if (dot < 0) {
        ball.vx -= 2 * dot * hitNx;
        ball.vz -= 2 * dot * hitNz;
      }
      this._normalizeBallSpeed(ball);
    }

    this._damageBrick(closest, ball);
  }

  _damageBrick(brick, sourceBall = null, fromExplosion = false) {
    if (!brick.alive) return;
    if (brick.indestructible) {
      brick.hitFlash = 1;
      this.shake = Math.max(this.shake, 0.12);
      this.emit('metalHit', { x: brick.x, z: brick.z, indestructible: true });
      return;
    }

    brick.hp -= 1;
    brick.hitFlash = 1;

    if (sourceBall && sourceBall.speed < BALL.maxSpeed) {
      sourceBall.speed = Math.min(BALL.maxSpeed, sourceBall.speed + BALL.speedRampPerBrick);
    }

    if (brick.hp > 0) {
      this.emit('metalHit', { x: brick.x, z: brick.z, indestructible: false, brickId: brick.id, hp: brick.hp });
      return;
    }

    brick.alive = false;
    this.combo += 1;
    this.comboTimer = 2.6;

    const slimMult = this.effects.SLIM > 0 ? 1.5 : 1.0;
    const comboMult = 1 + Math.min(12, this.combo - 1) * 0.15;
    const pts = Math.round(brick.score * comboMult * slimMult);
    this.score += pts;
    this._saveHighScore();

    const spec = BRICK_COLORS[brick.type];
    this.emit('brickBreak', {
      brickId: brick.id,
      x: brick.x,
      z: brick.z,
      color: spec.main,
      pts,
      combo: this.combo,
      fromExplosion,
    });

    if (brick.explosive) {
      this.hitstop = GAME.hitstopDuration * 1.4;
      this.shake = Math.max(this.shake, 0.48);
      this.emit('explosion', { x: brick.x, z: brick.z });
      // Trigger 3x3 blast
      for (const other of this.bricks) {
        if (!other.alive || other.id === brick.id) continue;
        if (Math.abs(other.row - brick.row) <= 1 && Math.abs(other.col - brick.col) <= 1) {
          this._damageBrick(other, null, true);
        }
      }
      return;
    }

    if (!fromExplosion && Math.random() < GAME.powerupDropChance) {
      const allowLife = this.lives < GAME.maxLives;
      const pid = rollRandomPowerup(allowLife);
      this.capsules.push({
        id: this.nextId++,
        type: pid,
        x: brick.x,
        z: brick.z,
        rot: Math.random() * Math.PI * 2,
      });
    }
  }

  _updateLasers(dt) {
    const alive = [];
    for (const l of this.lasers) {
      if (!l.alive) continue;
      l.z -= LASER.speed * dt;
      if (l.z < ARENA.topZ + 0.1) continue;

      let hit = false;
      for (const b of this.bricks) {
        if (!b.alive) continue;
        if (
          Math.abs(l.x - b.x) <= b.w * 0.5 + LASER.radius &&
          Math.abs(l.z - b.z) <= b.d * 0.5 + LASER.length * 0.4
        ) {
          this._damageBrick(b, null, false);
          hit = true;
          break;
        }
      }
      if (!hit) alive.push(l);
    }
    this.lasers = alive;
  }

  _updateCapsules(dt) {
    const alive = [];
    const halfP = this.paddle.width * 0.5 + GAME.capsuleRadius * 0.85;
    for (const cap of this.capsules) {
      cap.z += GAME.capsuleFallSpeed * dt;
      cap.rot += dt * 4.2;

      if (
        Math.abs(cap.z - ARENA.paddleZ) <= PADDLE.depth * 0.65 + GAME.capsuleRadius * 0.6 &&
        Math.abs(cap.x - this.paddle.x) <= halfP
      ) {
        this._applyPowerup(cap.type, cap.x, cap.z);
        continue;
      }
      if (cap.z > ARENA.killZ + 0.5) continue;
      alive.push(cap);
    }
    this.capsules = alive;
  }

  _applyPowerup(type, x, z) {
    const def = POWERUPS[type];
    if (!def) return;
    this.score += 150;
    this._saveHighScore();
    this.paddle.flash = 1.0;

    if (type === 'WIDE') {
      this.effects.SLIM = 0;
      this.effects.WIDE = def.duration;
    } else if (type === 'SLIM') {
      this.effects.WIDE = 0;
      this.effects.SLIM = def.duration;
    } else if (type === 'LASER') {
      this.effects.LASER = def.duration;
    } else if (type === 'CATCH') {
      this.effects.CATCH = def.duration;
    } else if (type === 'FIRE') {
      this.effects.FIRE = def.duration;
    } else if (type === 'SLOW') {
      this.effects.SLOW = def.duration;
    } else if (type === 'LIFE') {
      this.lives = Math.min(GAME.maxLives, this.lives + 1);
    } else if (type === 'MULTI') {
      const seeds = this.balls.slice(0, 2);
      const extras = [];
      for (const b of seeds) {
        if (b.docked) {
          b.docked = false;
          const spd = this._effectiveBallSpeed(b);
          b.vx = 0.2 * spd;
          b.vz = -0.98 * spd;
        }
        const baseAngle = Math.atan2(b.vx, -b.vz);
        const spd = this._effectiveBallSpeed(b);
        [-0.42, 0.42].forEach((offsetAngle) => {
          if (this.balls.length + extras.length >= 6) return;
          const a = baseAngle + offsetAngle;
          extras.push({
            id: this.nextId++,
            x: b.x,
            z: b.z,
            vx: Math.sin(a) * spd,
            vz: -Math.cos(a) * spd,
            speed: b.speed,
            docked: false,
            dockOffset: 0,
            trail: [],
          });
        });
      }
      this.balls.push(...extras);
    }

    this.emit('pickup', { type, name: def.name, color: def.color, x, z, isRisk: type === 'SLIM' });
  }

  // Predict where the lowest falling ball will intersect paddle Z (for dual-screen touch deck guide!)
  getIncomingBallX() {
    let best = null;
    for (const b of this.balls) {
      if (b.docked || b.vz <= 0.1) continue;
      if (!best || b.z > best.z) best = b;
    }
    if (!best) return null;
    const t = (ARENA.paddleZ - best.z) / best.vz;
    if (t < 0 || t > 3.5) return null;
    let px = best.x + best.vx * t;
    const minX = -ARENA.halfW + BALL.radius;
    const maxX = ARENA.halfW - BALL.radius;
    const span = maxX - minX;
    // Reflect off side walls to compute accurate predicted return X
    while (px < minX || px > maxX) {
      if (px < minX) px = minX + (minX - px);
      if (px > maxX) px = maxX - (px - maxX);
      if (!Number.isFinite(px) || Math.abs(px) > span * 10) return 0.5;
    }
    return (px + ARENA.halfW) / ARENA.width;
  }

  // Serializable compact snapshot sent over Dual-Display Bridge to bottom 4:3 Touch Deck
  getHudSnapshot() {
    const activeEffects = [];
    for (const [id, rem] of Object.entries(this.effects)) {
      if (rem > 0) {
        activeEffects.push({
          id,
          code: POWERUPS[id].code,
          color: POWERUPS[id].color,
          ratio: Math.min(1, rem / POWERUPS[id].duration),
          rem: Math.ceil(rem),
        });
      }
    }

    const lim = this.paddleLimitX;
    const normPaddleX = lim > 0 ? (this.paddle.x / lim + 1) * 0.5 : 0.5;
    const normPaddleW = this.paddle.width / ARENA.width;

    const capsulePips = this.capsules.map((c) => ({
      x: Math.max(0, Math.min(1, (c.x + ARENA.halfW) / ARENA.width)),
      progress: Math.max(0, Math.min(1, (c.z - ARENA.topZ) / (ARENA.paddleZ - ARENA.topZ))),
      color: POWERUPS[c.type].color,
      code: POWERUPS[c.type].code,
    }));

    return {
      mode: this.mode,
      stageIndex: this.stageIndex,
      stageCount: STAGES.length,
      stageName: this.currentStage.name,
      score: this.score,
      highScore: this.highScore,
      lives: this.lives,
      bricksLeft: this.remainingBreakable,
      combo: this.combo,
      paddleX: normPaddleX,
      paddleW: normPaddleW,
      hasDockedBall: this.hasDockedBall,
      laserActive: this.effects.LASER > 0,
      catchActive: this.effects.CATCH > 0,
      fireActive: this.effects.FIRE > 0,
      incomingBallX: this.getIncomingBallX(),
      capsules: capsulePips,
      effects: activeEffects,
      inputSource: this.input.inputSource,
      themeAccent: this.currentStage.theme.skyTop,
    };
  }
}
