'use strict';
/**
 * stage.js — 게임 화면 렌더링 + 입력 + 게임 루프
 * Engine과 프로젝트 데이터를 받아 canvas에 그린다.
 */

const WORLD_W = 480;
const WORLD_H = 360;
const TICK_MS  = 1000 / 60;

class Stage {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} project  EXAMPLE_PROJECT 형태
   */
  constructor(canvas, project) {
    this.canvas  = canvas;
    this.ctx     = canvas.getContext('2d');
    this.project = project;
    this.engine  = null;
    this.playing = false;
    this._keys   = new Set();
    this._focused = false;  // 게임 화면에 포커스가 있을 때만 키 전달

    this._accumulator = 0;
    this._lastTime    = 0;
    this._rafId       = null;
    this._onStatus    = null; // (status) => void

    this._setupInput();
    this._buildEngine();
    this._loop = this._loop.bind(this);
  }

  // ── 엔진 초기화 ──────────────────────────────────────
  _buildEngine() {
    const E = new Engine(WORLD_W, WORLD_H);
    for (const obj of this.project.objects) {
      E.addObject({
        id: obj.id, name: obj.name,
        x: obj.x, y: obj.y,
        w: obj.w, h: obj.h,
        solid: !!obj.solid, hp: obj.hp ?? 3,
        stacks: obj.stacks || [],
      });
    }
    E.setPlayerId(this.project.playerId);
    this.engine = E;
  }

  // ── 공개 API ──────────────────────────────────────────
  play() {
    if (this.playing) return;
    this.playing = true;
    this.engine.start();
    this._accumulator = 0;
    this._lastTime    = 0;
    this._rafId = requestAnimationFrame(this._loop);
  }

  stop() {
    this.playing = false;
  }

  restart(newProject) {
    const wasPlaying = this.playing;
    this.stop();
    if (this._rafId) { cancelAnimationFrame(this._rafId); this._rafId = null; }
    if (newProject) this.project = newProject;
    this._buildEngine();
    this._accumulator = 0;
    this._lastTime    = 0;
    this._render();
    if (wasPlaying) this.play();
  }

  /** 상태 변경 콜백 등록 (status: null | 'gameover' | 'clear') */
  onStatus(cb) { this._onStatus = cb; }

  // ── 입력 ──────────────────────────────────────────────
  _setupInput() {
    // 캔버스 클릭 → 포커스 획득
    this.canvas.addEventListener('click', () => {
      this._focused = true;
      this.canvas.focus();
    });
    this.canvas.addEventListener('blur', () => { this._focused = false; });
    this.canvas.addEventListener('focus', () => { this._focused = true; });
    this.canvas.setAttribute('tabindex', '0');

    window.addEventListener('keydown', (e) => {
      if (!this._focused) return;
      // 스크롤 방지
      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key))
        e.preventDefault();
      this._keys.add(e.key);
    });
    window.addEventListener('keyup', (e) => {
      this._keys.delete(e.key);
    });
  }

  // ── 게임 루프 ──────────────────────────────────────────
  _loop(timestamp) {
    if (!this.playing) {
      this._render();
      return;
    }

    if (this._lastTime === 0) this._lastTime = timestamp;
    const delta = Math.min(timestamp - this._lastTime, 100);
    this._lastTime = timestamp;
    this._accumulator += delta;

    while (this._accumulator >= TICK_MS) {
      this.engine.tick(new Set(this._keys));
      this._accumulator -= TICK_MS;

      if (this.engine.status) {
        this.playing = false;
        if (this._onStatus) this._onStatus(this.engine.status);
        break;
      }
    }

    this._render();

    if (this.playing) {
      this._rafId = requestAnimationFrame(this._loop);
    }
  }

  // ── 렌더링 ────────────────────────────────────────────
  _render() {
    const { ctx, canvas, engine } = this;
    const cw = canvas.width, ch = canvas.height;

    // 배경
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, cw, ch);

    if (!engine) return;

    // 월드 → 캔버스 변환 (스케일 적용)
    const scale = cw / WORLD_W;
    ctx.save();
    ctx.scale(scale, scale);

    // 오브젝트 그리기
    for (const state of engine.getState().objects) {
      if (!state.visible) continue;
      const obj = this.project.objects.find(o => o.id === state.id);
      const shape = obj ? obj.shape : 'rect';
      const color = obj ? obj.color : '#888';
      this._drawObject(state, shape, color);
    }

    ctx.restore();

    // HUD (스케일 미적용)
    this._drawHUD(cw, ch);
  }

  _drawObject(state, shape, color) {
    const ctx = this.ctx;
    // 월드좌표 → 캔버스 좌표
    const cx = WORLD_W / 2 + state.x;
    const cy = WORLD_H / 2 - state.y;
    const hw = state.w / 2, hh = state.h / 2;
    const left = cx - hw, top = cy - hh;

    ctx.save();
    switch (shape) {
      case 'character':
        // 몸통
        ctx.fillStyle = color;
        this._roundRect(ctx, left, top, state.w, state.h, 6);
        ctx.fill();
        // 눈
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(cx - 6, top + state.h * 0.3, 4, 0, Math.PI * 2);
        ctx.arc(cx + 6, top + state.h * 0.3, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(cx - 5, top + state.h * 0.3 + 1, 2, 0, Math.PI * 2);
        ctx.arc(cx + 7, top + state.h * 0.3 + 1, 2, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'circle':
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(hw, hh), 0, Math.PI * 2);
        ctx.fill();
        // 반짝임
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.beginPath();
        ctx.arc(cx - 3, cy - 3, Math.min(hw, hh) * 0.35, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'spike':
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(cx, top);
        ctx.lineTo(left, top + state.h);
        ctx.lineTo(left + state.w, top + state.h);
        ctx.closePath();
        ctx.fill();
        break;

      case 'flag': {
        // 깃대
        ctx.strokeStyle = '#888';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - 2, cy + hh);
        ctx.lineTo(cx - 2, cy - hh);
        ctx.stroke();
        // 깃발 천
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(cx - 2, cy - hh);
        ctx.lineTo(cx + hw, cy - hh + 10);
        ctx.lineTo(cx - 2, cy - hh + 20);
        ctx.closePath();
        ctx.fill();
        break;
      }

      default: // rect (바닥, 발판 포함)
        ctx.fillStyle = color;
        ctx.fillRect(left, top, state.w, state.h);
        // 위쪽 선
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.fillRect(left, top, state.w, 3);
    }
    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  _drawHUD(cw, ch) {
    if (!this.engine) return;
    const state = this.engine.getState();
    const player = state.objects.find(o => o.id === this.project.playerId);
    if (!player) return;

    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 16px sans-serif';

    // 하트 표시
    const hp = Math.max(0, Math.round(player.hp));
    let hearts = '';
    for (let i = 0; i < 3; i++) hearts += i < hp ? '❤️' : '🖤';

    // 점수 표시
    const score = state.score;

    // HUD 배경
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, 0, cw, 28);

    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.fillText(hearts, 10, 14);
    ctx.textAlign = 'right';
    ctx.fillText('점수: ' + score, cw - 10, 14);
    ctx.restore();
  }
}

if (typeof module !== 'undefined') module.exports = { Stage };
