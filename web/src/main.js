import { sound } from './game/audio.js';
import { DualDisplayBridge } from './game/bridge.js';
import { GAME, RESOLUTION_PROFILES } from './game/constants.js';
import { InputController } from './game/controller.js';
import { DuoBreakerEngine } from './game/engine.js';
import { WiiRenderer3D } from './game/renderer3d.js';
import { TouchDeck } from './game/touchdeck.js';

// Parse display role:
// - 'dual'   (default desktop simulator: both screens rendered in clamshell mockup)
// - 'top'    (Retroid Pocket Duo primary 1920x1080 16:9 display)
// - 'bottom' (Retroid Pocket Duo secondary 1280x960 4:3 touch deck display)
const params = new URLSearchParams(window.location.search);
const displayParam = params.get('display');
const role = displayParam === 'top' || displayParam === 'bottom' ? displayParam : 'dual';

const rootEl = document.getElementById('app-root');
rootEl.className = `mode-${role}`;

const topCanvas = document.getElementById('game-canvas');
const overlayCanvas = document.getElementById('overlay-canvas');
const deckCanvas = document.getElementById('touchdeck-canvas');
const topSpecLabel = document.getElementById('top-spec-label');

// Shared UI settings state
let currentResId = '360p';
let currentFilter = 'pixelated';
let currentTouchMode = 'ABS';
let latestRemoteHud = {
  mode: 'title',
  stageIndex: 0,
  stageCount: 8,
  stageName: 'SUNNY COURT',
  score: 0,
  highScore: 0,
  lives: 3,
  bricksLeft: 0,
  paddleX: 0.5,
  paddleW: 0.15,
  hasDockedBall: true,
  effects: [],
  capsules: [],
  inputSource: 'TOUCH',
};

let engine = null;
let renderer3d = null;
let deck = null;
let controller = null;
let bridge = null;

function updateSpecLabels() {
  const p = RESOLUTION_PROFILES[currentResId];
  if (topSpecLabel) {
    topSpecLabel.textContent = `5.5" 16:9 · ${p.width}×${p.height} ×${p.scale} → 1920×1080 (${currentFilter === 'pixelated' ? 'INT' : 'BLR'})`;
  }
  deck?.setSettings({
    resLabel: p.label,
    filterMode: currentFilter,
    muted: sound.muted,
    touchMode: currentTouchMode,
  });
}

function setResolution(resId) {
  currentResId = RESOLUTION_PROFILES[resId] ? resId : '360p';
  renderer3d?.setResolution(currentResId);
  updateSpecLabels();
  if (role === 'top') bridge.send({ type: 'settings', resId: currentResId, filter: currentFilter, muted: sound.muted });
}

function toggleResolution() {
  setResolution(currentResId === '360p' ? '540p' : '360p');
  sound.playClick();
}

function toggleFilter(explicit) {
  currentFilter = explicit || (currentFilter === 'pixelated' ? 'smooth' : 'pixelated');
  renderer3d?.setFilterMode(currentFilter);
  deck?.setFilterMode(currentFilter);
  updateSpecLabels();
  sound.playClick();
  if (role === 'top') bridge.send({ type: 'settings', resId: currentResId, filter: currentFilter, muted: sound.muted });
}

function toggleMute(explicit) {
  const next = typeof explicit === 'boolean' ? explicit : !sound.muted;
  sound.setMuted(next);
  updateSpecLabels();
  if (!next) sound.playClick();
  if (role === 'top') bridge.send({ type: 'settings', resId: currentResId, filter: currentFilter, muted: sound.muted });
}

function dispatchAudio(events) {
  for (const ev of events) {
    switch (ev.type) {
      case 'brickBreak':
        sound.playBrickBreak(ev.combo);
        break;
      case 'metalHit':
        sound.playMetalHit(ev.indestructible);
        break;
      case 'explosion':
        sound.playExplosion();
        break;
      case 'paddleHit':
        sound.playPaddle();
        break;
      case 'wallHit':
        sound.playWall();
        break;
      case 'launch':
        sound.playLaunch();
        break;
      case 'pickup':
        sound.playPowerup(ev.isRisk);
        break;
      case 'laser':
        sound.playLaser();
        break;
      case 'lifeLost':
      case 'gameOver':
        sound.playLifeLost();
        break;
      case 'stageClear':
      case 'victory':
        sound.playStageClear();
        break;
      case 'uiClick':
        sound.playClick();
        break;
      default:
        break;
    }
  }
}

// =========================================================
// INITIALIZE BY DISPLAY ROLE
// =========================================================
if (role === 'top' || role === 'dual') {
  engine = new DuoBreakerEngine();
  renderer3d = new WiiRenderer3D(topCanvas, overlayCanvas);
  // Apply initial stage theme & bricks immediately
  const initEvents = engine.drainEvents();
  renderer3d.handleEvents(initEvents, engine);

  controller = new InputController({
    onUnlockAudio: () => sound.unlock(),
    onAction: () => engine.triggerAction(),
    onPause: () => engine.togglePause(),
    onRestart: () => engine.restartStage(),
    onStageDelta: (d) => engine.selectStage(engine.stageIndex + d),
    onToggleMute: () => toggleMute(),
    onSetRes: (id) => setResolution(id),
    onToggleRes: () => toggleResolution(),
    onToggleFilter: () => toggleFilter(),
  });

  // Allow clicking directly on the top screen to start / launch on desktop convenience
  topCanvas.addEventListener('pointerdown', () => {
    sound.unlock();
    if (engine.mode === 'title' || engine.hasDockedBall || engine.effects.LASER > 0 || engine.mode !== 'playing') {
      engine.triggerAction();
    }
  });
}

if (role === 'bottom' || role === 'dual') {
  deck = new TouchDeck(deckCanvas, {
    onUnlockAudio: () => sound.unlock(),
    onTouchAbs: (norm, down) => {
      if (engine) engine.setTouchTargetNormalized(norm, down);
      else bridge.send({ type: 'touchAbs', norm, down });
    },
    onTouchRel: (delta) => {
      if (engine) engine.nudgePaddleNormalized(delta);
      else bridge.send({ type: 'touchRel', delta });
    },
    onTouchRelease: () => {
      if (engine) engine.input.touchActive = false;
      else bridge.send({ type: 'touchRelease' });
    },
    onAction: () => {
      if (engine) engine.triggerAction();
      else bridge.send({ type: 'action' });
    },
    onStageDelta: (delta) => {
      if (engine) engine.selectStage(engine.stageIndex + delta);
      else bridge.send({ type: 'stageDelta', delta });
    },
    onPause: () => {
      if (engine) engine.togglePause();
      else bridge.send({ type: 'pause' });
    },
    onRestart: () => {
      if (engine) engine.restartStage();
      else bridge.send({ type: 'restart' });
    },
    onTogglePadMode: (mode) => {
      currentTouchMode = mode;
      updateSpecLabels();
      sound.playClick();
    },
    onToggleRes: () => {
      if (engine) toggleResolution();
      else bridge.send({ type: 'toggleRes' });
    },
    onToggleFilter: (mode) => {
      if (engine) toggleFilter(mode);
      else bridge.send({ type: 'toggleFilter', mode });
    },
    onToggleMute: (muted) => {
      if (engine) toggleMute(muted);
      else bridge.send({ type: 'toggleMute', muted });
    },
  });
}

bridge = new DualDisplayBridge(role, (msg) => {
  if (role === 'top' && engine) {
    switch (msg.type) {
      case 'touchAbs':
        engine.setTouchTargetNormalized(msg.norm, msg.down);
        break;
      case 'touchRel':
        engine.nudgePaddleNormalized(msg.delta);
        break;
      case 'touchRelease':
        engine.input.touchActive = false;
        break;
      case 'action':
        sound.unlock();
        engine.triggerAction();
        break;
      case 'stageDelta':
        engine.selectStage(engine.stageIndex + msg.delta);
        break;
      case 'pause':
        engine.togglePause();
        break;
      case 'restart':
        engine.restartStage();
        break;
      case 'toggleRes':
        toggleResolution();
        break;
      case 'toggleFilter':
        toggleFilter(msg.mode);
        break;
      case 'toggleMute':
        toggleMute(msg.muted);
        break;
      default:
        break;
    }
  } else if (role === 'bottom') {
    if (msg.type === 'hud' && msg.hud) {
      latestRemoteHud = msg.hud;
    } else if (msg.type === 'settings') {
      currentResId = msg.resId || currentResId;
      currentFilter = msg.filter || currentFilter;
      sound.setMuted(!!msg.muted);
      deck?.setFilterMode(currentFilter);
      updateSpecLabels();
    }
  }
});

updateSpecLabels();

// Expose quick debug/inspection handle cleanly
window.__duoBreaker = {
  getState: () => (engine ? engine.getHudSnapshot() : latestRemoteHud),
  selectStage: (i) => engine?.selectStage(i),
  setRes: (id) => setResolution(id),
};

// =========================================================
// MAIN 120Hz-FRIENDLY FIXED-TIMESTEP LOOP
// =========================================================
let lastTime = performance.now();
let accumulator = 0;
let hudSyncTimer = 0;

function frame(now) {
  const frameDt = Math.min(GAME.maxFrameDt, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;

  if (engine && renderer3d && controller) {
    const polled = controller.poll();
    engine.setMoveAxis(polled.dir, polled.source);

    accumulator += frameDt;
    while (accumulator >= GAME.fixedDt) {
      engine.step(GAME.fixedDt);
      accumulator -= GAME.fixedDt;
    }

    const events = engine.drainEvents();
    if (events.length > 0) {
      renderer3d.handleEvents(events, engine);
      dispatchAudio(events);
    }

    renderer3d.render(engine, frameDt);

    const hud = engine.getHudSnapshot();
    if (deck) {
      deck.render(hud, frameDt);
    }

    // Stream compact telemetry to secondary Android bottom display at ~60Hz
    if (role === 'top') {
      hudSyncTimer += frameDt;
      if (hudSyncTimer >= 1 / 60) {
        hudSyncTimer = 0;
        bridge.send({ type: 'hud', hud });
      }
    }
  } else if (deck) {
    deck.render(latestRemoteHud, frameDt);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
