'use strict';
/**
 * engine.js — 블록코딩 물리 실행기 (DOM/Canvas 의존 없음)
 */

const TICK_RATE   = 60;
const GRAVITY_ACC = -1;
const MAX_FALL    = -20;  // 이동량 한계 (velY 자체는 무제한)
const STEP_SIZE   = 4;    // 터널링 방지
const TOUCH_GAP   = 0.5;
const BLOCK_LIMIT = 1000;

const JUMP_VEL = { '낮음': 11, '보통': 15, '높음': 19 };
const KEY_MAP  = {
  '스페이스': ' ', '오른쪽': 'ArrowRight', '왼쪽': 'ArrowLeft',
  '위쪽': 'ArrowUp', '아래쪽': 'ArrowDown', 'z': 'z', 'x': 'x',
};
function resolveKey(k) { return KEY_MAP[k] || k; }

function overlaps(a, b) {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 &&
         Math.abs(a.y - b.y) < (a.h + b.h) / 2;
}
function touching(a, b) {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + TOUCH_GAP &&
         Math.abs(a.y - b.y) < (a.h + b.h) / 2 + TOUCH_GAP;
}

class Engine {
  constructor(W = 480, H = 360) {
    this.W = W; this.H = H;
    this.objects      = new Map();
    this.score        = 0;
    this.playerId     = null;
    this.status       = null;
    this._tick        = 0;
    this._keys        = new Set();
    this._prevKeys    = new Set();
    this._justPressed = new Set();
    this._touchPrev   = new Map();
    this._runners     = [];
    this._pendingTold = [];
  }

  addObject(def) {
    const obj = {
      id: def.id, name: def.name || def.id,
      x: def.x || 0, y: def.y || 0,
      w: def.w || 32, h: def.h || 32,
      solid:   !!def.solid,
      solidOn: false,
      gravityActive:  false,
      moveKeysActive: false,
      velX: 0, velY: 0,
      hp: typeof def.hp === 'number' ? def.hp : 3,
      visible: true, destroyed: false,
      onGround: false, jumpCount: 0, maxJumps: 1,
      stacks: def.stacks || [],
      _ix: def.x || 0, _iy: def.y || 0,
      _ihp: typeof def.hp === 'number' ? def.hp : 3,
    };
    this.objects.set(obj.id, obj);
    return obj;
  }

  setPlayerId(id) { this.playerId = id; }

  start() {
    this.status = null; this.score = 0; this._tick = 0;
    this._runners = [];
    this._touchPrev.clear(); this._pendingTold = [];
    for (const obj of this.objects.values()) {
      obj.x = obj._ix; obj.y = obj._iy; obj.hp = obj._ihp;
      obj.velX = 0; obj.velY = 0;
      obj.visible = true; obj.destroyed = false;
      obj.onGround = false; obj.jumpCount = 0; obj.maxJumps = 1;
      obj.solidOn = false; obj.gravityActive = false; obj.moveKeysActive = false;
    }
    for (const obj of this.objects.values()) {
      for (const stack of obj.stacks) {
        if (stack.trigger.type === 'when_start')
          this._spawnRunner(obj, stack.blocks);
      }
    }
  }

  tick(keysHeld = new Set()) {
    if (this.status) return;

    this._prevKeys    = this._keys;
    this._keys        = keysHeld;
    this._justPressed = new Set([...keysHeld].filter(k => !this._prevKeys.has(k)));

    for (const { objId, msg } of this._pendingTold.splice(0)) {
      const obj = this.objects.get(objId);
      if (!obj || obj.destroyed) continue;
      for (const stack of obj.stacks) {
        if (stack.trigger.type === 'when_told' && stack.trigger.msg === msg)
          this._spawnRunner(obj, stack.blocks);
      }
    }

    for (const obj of this.objects.values()) {
      if (obj.destroyed) continue;
      for (const stack of obj.stacks) {
        if (stack.trigger.type !== 'when_key') continue;
        if (this._justPressed.has(resolveKey(stack.trigger.key)))
          this._spawnRunner(obj, stack.blocks);
      }
    }

    // snapshot 후 실행 — 실행 중 추가된 러너는 다음 틱에 처리
    const snapshot = this._runners.splice(0);
    const keepRunners = [];
    for (const r of snapshot) {
      if (r.done || this.status) continue;
      const obj = this.objects.get(r.objId);
      if (!obj || obj.destroyed) continue;
      let count = 0, yielded = false;
      while (!r.done && !yielded && count < BLOCK_LIMIT) {
        const res = r.gen.next();
        r.done = !!res.done;
        if (!res.done) yielded = true;
        count++;
      }
      if (!r.done) keepRunners.push(r);
    }
    this._runners = [...keepRunners, ...this._runners];

    const solids = [...this.objects.values()].filter(o => !o.destroyed && o.solid);
    for (const obj of this.objects.values()) {
      if (obj.destroyed || !obj.solidOn) continue;
      const wasOnGround = obj.onGround;
      obj.onGround = false;
      this._moveAndCollide(obj, solids);

      if (obj.x - obj.w / 2 < -this.W / 2) { obj.x = -this.W / 2 + obj.w / 2; obj.velX = 0; }
      if (obj.x + obj.w / 2 >  this.W / 2) { obj.x =  this.W / 2 - obj.w / 2; obj.velX = 0; }

      if (obj.y + obj.h / 2 < -this.H / 2 && obj.id === this.playerId)
        this._setStatus('gameover');

      if (wasOnGround && !obj.onGround && obj.jumpCount === 0)
        obj.jumpCount = 1;
    }

    this._detectTouches();

    if (this.playerId && !this.status) {
      const player = this.objects.get(this.playerId);
      if (player && player.hp <= 0) this._setStatus('gameover');
    }

    this._tick++;
  }

  _moveAndCollide(obj, solids) {
    const sx = Math.ceil(Math.abs(obj.velX) / STEP_SIZE) || 1;
    const dx = obj.velX / sx;
    for (let i = 0; i < sx; i++) {
      obj.x += dx;
      for (const s of solids) {
        if (s === obj || !overlaps(obj, s)) continue;
        obj.x    = dx > 0 ? s.x - (s.w + obj.w) / 2 : s.x + (s.w + obj.w) / 2;
        obj.velX = 0;
      }
    }

    // velY 자체는 무제한, 이동량만 -20 한계 (easy/expanded 동치 보장)
    const effVelY = Math.max(MAX_FALL, obj.velY);
    const sy = Math.ceil(Math.abs(effVelY) / STEP_SIZE) || 1;
    const dy = effVelY / sy;
    for (let i = 0; i < sy; i++) {
      obj.y += dy;
      for (const s of solids) {
        if (s === obj || !overlaps(obj, s)) continue;
        if (dy > 0) {
          obj.y = s.y - (s.h + obj.h) / 2;
          obj.velY = 0;
        } else {
          obj.y = s.y + (s.h + obj.h) / 2;
          obj.velY = 0;
          obj.onGround = true;
          obj.jumpCount = 0;
        }
      }
    }
  }

  _detectTouches() {
    const alive = [...this.objects.values()].filter(o => !o.destroyed && o.visible);
    const cur = new Map();
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i], b = alive[j];
        const key = a.id + ':' + b.id;
        const isTouching = touching(a, b);
        cur.set(key, isTouching);
        if (isTouching && !this._touchPrev.get(key)) {
          this._fireTouchTriggers(a, b);
          this._fireTouchTriggers(b, a);
        }
      }
    }
    this._touchPrev = cur;
  }

  _fireTouchTriggers(obj, other) {
    for (const stack of obj.stacks) {
      if (stack.trigger.type !== 'when_touch') continue;
      const tid = stack.trigger.targetId;
      if (!tid || tid === other.id || tid === 'any')
        this._spawnRunner(obj, stack.blocks);
    }
  }

  _spawnRunner(obj, blocks) {
    const gen = this._execBlocks(blocks, obj);
    this._runners.push({ objId: obj.id, gen, done: false });
  }

  *_gravityLoop(obj) {
    while (!this.status && !obj.destroyed) {
      obj.velY += GRAVITY_ACC;
      yield;
    }
  }

  *_moveKeysLoop(obj, speed) {
    while (!this.status && !obj.destroyed) {
      if (this._keys.has('ArrowRight') || this._keys.has('d'))
        obj.velX = speed;
      else if (this._keys.has('ArrowLeft') || this._keys.has('a'))
        obj.velX = -speed;
      else
        obj.velX = 0;
      yield;
    }
  }

  *_execBlocks(blocks, obj) {
    for (const blk of blocks) {
      if (this.status) return;
      yield* this._execBlock(blk, obj);
    }
  }

  *_execBlock(blk, obj) {
    const p = blk.params || {};
    switch (blk.type) {

      case 'move_keys':
        if (!obj.moveKeysActive) {
          obj.moveKeysActive = true;
          const spd = parseFloat(p.speed) || 5;
          this._runners.push({ objId: obj.id, gen: this._moveKeysLoop(obj, spd), done: false });
        }
        return;

      case 'jump': {
        const maxJ = parseInt(p.count) || 1;
        const jv   = JUMP_VEL[p.height] || 15;
        if (obj.jumpCount < maxJ) {
          obj.velY = jv;
          obj.jumpCount++;
          obj.onGround = false;
        }
        return;
      }

      case 'goto_xy':
        obj.x = parseFloat(p.x) || 0;
        obj.y = parseFloat(p.y) || 0;
        return;

      case 'change_pos':
        if (p.axis === 'x') obj.x += parseFloat(p.n) || 0;
        else                obj.y += parseFloat(p.n) || 0;
        return;

      case 'set_speed':
        if (p.axis === 'x') obj.velX = parseFloat(p.v) || 0;
        else                obj.velY = parseFloat(p.v) || 0;
        return;

      case 'change_speed':
        if (p.axis === 'x') obj.velX += parseFloat(p.n) || 0;
        else                obj.velY += parseFloat(p.n) || 0;
        return;

      case 'gravity_on':
        if (!obj.gravityActive) {
          obj.gravityActive = true;
          // 첫 번째 step을 즉시 적용 → expanded form(change_speed y -1)과 타이밍 동치
          obj.velY += GRAVITY_ACC;
          this._runners.push({ objId: obj.id, gen: this._gravityLoop(obj), done: false });
        }
        return;

      case 'solid_on':
        obj.solidOn = true;
        return;

      case 'change_hp': {
        const target = p.target && p.target !== 'self'
          ? this.objects.get(p.target) : obj;
        if (!target) return;
        const sign = p.dir === '늘리기' ? 1 : -1;
        target.hp = Math.max(0, target.hp + sign * (parseFloat(p.n) || 1));
        return;
      }

      case 'change_score':
        this.score += parseFloat(p.n) || 1;
        return;

      case 'tell': {
        const t = this.objects.get(p.targetId);
        if (t && !t.destroyed)
          this._pendingTold.push({ objId: p.targetId, msg: p.msg || '' });
        return;
      }

      case 'destroy':
        obj.visible = false;
        obj.destroyed = true;
        return;

      case 'forever':
        while (!this.status && !obj.destroyed) {
          yield* this._execBlocks(blk.children || [], obj);
          yield;
        }
        return;

      case 'repeat':
        for (let i = 0; i < (parseInt(p.n) || 10); i++) {
          if (this.status || obj.destroyed) return;
          yield* this._execBlocks(blk.children || [], obj);
          yield;
        }
        return;

      case 'if':
        if (this._evalCond(blk.condition, obj))
          yield* this._execBlocks(blk.children || [], obj);
        return;

      case 'if_else':
        if (this._evalCond(blk.condition, obj))
          yield* this._execBlocks(blk.children || [], obj);
        else
          yield* this._execBlocks(blk.elseChildren || [], obj);
        return;

      case 'wait': {
        const ticks = Math.round((parseFloat(p.t) || 1) * TICK_RATE);
        for (let i = 0; i < ticks; i++) yield;
        return;
      }

      case 'game_clear':  this._setStatus('clear');    return;
      case 'game_over':   this._setStatus('gameover'); return;
      case 'set_jumps':   obj.jumpCount = parseInt(p.n) || 0; return;
    }
  }

  _evalCond(cond, obj) {
    if (!cond) return false;
    switch (cond.type) {
      case 'is_key':
        return this._keys.has(resolveKey(cond.key));
      case 'is_touching': {
        const other = this.objects.get(cond.targetId);
        return !!(other && !other.destroyed && touching(obj, other));
      }
      case 'on_ground': return obj.onGround;
      case 'compare': {
        const a = this._evalVal(cond.a, obj);
        const b = this._evalVal(cond.b, obj);
        if (cond.op === '=') return a == b;
        if (cond.op === '<') return a <  b;
        if (cond.op === '>') return a >  b;
        return false;
      }
      default: return false;
    }
  }

  _evalVal(val, obj) {
    if (val === undefined || val === null) return 0;
    if (typeof val === 'number') return val;
    if (typeof val === 'string') return parseFloat(val) || 0;
    switch (val.type) {
      case 'get_value':
        return { '체력': obj.hp, '점수': this.score, 'x 좌표': obj.x,
          'y 좌표': obj.y, 'x 속도': obj.velX, 'y 속도': obj.velY,
          '점프한 횟수': obj.jumpCount }[val.prop] || 0;
      case 'random': {
        const a = this._evalVal(val.a, obj), b = this._evalVal(val.b, obj);
        return Math.floor(Math.random() * (b - a + 1)) + a;
      }
      case 'add': return this._evalVal(val.a, obj) + this._evalVal(val.b, obj);
      case 'literal': return parseFloat(val.value) || 0;
      default: return 0;
    }
  }

  _setStatus(s) { if (!this.status) this.status = s; }

  getState() {
    return {
      tick: this._tick, status: this.status, score: this.score,
      objects: [...this.objects.values()].map(o => ({
        id: o.id, name: o.name, x: o.x, y: o.y, w: o.w, h: o.h,
        velX: o.velX, velY: o.velY, hp: o.hp,
        visible: o.visible, destroyed: o.destroyed,
        onGround: o.onGround, jumpCount: o.jumpCount,
      })),
    };
  }
}

if (typeof module !== 'undefined') module.exports = { Engine, TICK_RATE };
