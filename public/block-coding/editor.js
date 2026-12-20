'use strict';
/**
 * editor.js — Scratch-style 블록 에디터 UI
 * project 객체를 직접 수정하며 getProject()로 현재 상태를 반환한다.
 */

// ── 블록 정의 ────────────────────────────────────────────────────────
const TRIGGER_DEFS = [
  { type: 'when_start',  label: '🟡 시작했을 때',           params: {} },
  { type: 'when_key',    label: '🟡 키 눌렸을 때',           params: { key: '스페이스' } },
  { type: 'when_touch',  label: '🟡 오브젝트에 닿았을 때',   params: { targetId: '' } },
];

const BLOCK_DEFS_BY_CAT = {
  '물리': [
    { type: 'gravity_on', label: '중력 켜기',   color: '#4C97FF', params: {} },
    { type: 'solid_on',   label: '충돌 켜기',   color: '#4C97FF', params: {} },
    { type: 'move_keys',  label: '좌우 이동키', color: '#4C97FF', params: { speed: 5 } },
    { type: 'jump',       label: '점프하기',    color: '#4C97FF', params: { height: '보통', count: 1 } },
  ],
  '게임': [
    { type: 'change_score', label: '점수 바꾸기', color: '#9966FF', params: { n: 1 } },
    { type: 'change_hp',    label: 'HP 바꾸기',   color: '#9966FF', params: { target: 'player', n: 1, dir: '줄이기' } },
    { type: 'destroy',      label: '사라지기',    color: '#FF6680', params: {} },
    { type: 'game_clear',   label: '게임 클리어', color: '#59C059', params: {} },
    { type: 'game_over',    label: '게임 오버',   color: '#FF6680', params: {} },
  ],
};

const ALL_BLOCK_DEFS = Object.values(BLOCK_DEFS_BY_CAT).flat();

const KEY_OPTS    = ['스페이스', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'z', 'x', 'a', 'd', 'w', 's'];
const HEIGHT_OPTS = ['낮은', '보통', '높은'];
const DIR_OPTS    = ['늘리기', '줄이기'];
const SHAPE_OPTS  = ['rect', 'circle', 'character', 'spike', 'flag'];

function blockColor(type) {
  const d = ALL_BLOCK_DEFS.find(b => b.type === type);
  return d ? d.color : '#888';
}

function cloneDeep(obj) { return JSON.parse(JSON.stringify(obj)); }

// ── Editor 클래스 ────────────────────────────────────────────────────
class Editor {
  /**
   * @param {object} project  EXAMPLE_PROJECT 형태 (clone해서 사용)
   * @param {HTMLElement} container  에디터를 그릴 DOM
   * @param {string[]} allObjIds  모든 오브젝트 ID 목록 (change_hp target 선택용)
   */
  constructor(project, container) {
    this._project      = cloneDeep(project);
    this._container    = container;
    this._selObjId     = project.objects[0]?.id ?? null;
    this._selStackIdx  = null;
    this._paletteCat   = Object.keys(BLOCK_DEFS_BY_CAT)[0];
    this._onChange     = null;

    this._render();
  }

  /** 프로젝트 변경 콜백 등록 */
  onChange(cb) { this._onChange = cb; }

  /** 현재 에디터 상태를 project 객체로 반환 */
  getProject() { return cloneDeep(this._project); }

  /** 프로젝트 완전 교체 (외부에서 불러오기) */
  setProject(project) {
    this._project   = cloneDeep(project);
    this._selObjId  = project.objects[0]?.id ?? null;
    this._selStackIdx = null;
    this._render();
  }

  // ── private ────────────────────────────────────────────────────────

  _emit() { if (this._onChange) this._onChange(this._project); }

  _selObj() {
    return this._project.objects.find(o => o.id === this._selObjId) ?? null;
  }

  _render() {
    this._container.innerHTML = '';

    this._container.appendChild(this._buildObjList());
    this._container.appendChild(this._buildProps());
    this._container.appendChild(this._buildScripts());
    this._container.appendChild(this._buildPalette());
  }

  // ── 오브젝트 목록 ─────────────────────────────────────────────────

  _buildObjList() {
    const wrap = el('div', 'obj-list');
    const header = el('div', 'obj-list-header');
    const title = el('span', 'panel-title');
    title.textContent = '오브젝트';
    header.appendChild(title);

    const addBtn = el('button', 'btn-add-obj');
    addBtn.textContent = '＋';
    addBtn.title = '새 오브젝트 추가';
    addBtn.addEventListener('click', () => this._addObject());
    header.appendChild(addBtn);
    wrap.appendChild(header);

    const list = el('div', 'obj-items');
    for (const obj of this._project.objects) {
      const btn = el('button', 'obj-item' + (obj.id === this._selObjId ? ' selected' : ''));
      const preview = el('span', 'obj-preview');
      preview.style.background = obj.color || '#888';
      preview.style.borderRadius = obj.shape === 'circle' ? '50%' : '4px';
      preview.style.clipPath = obj.shape === 'spike' ? 'polygon(50% 0, 100% 100%, 0 100%)' : '';
      btn.appendChild(preview);

      const name = el('span', 'obj-name');
      name.textContent = obj.name || obj.id;
      btn.appendChild(name);

      btn.addEventListener('click', () => {
        this._selObjId   = obj.id;
        this._selStackIdx = null;
        this._render();
      });
      list.appendChild(btn);
    }
    wrap.appendChild(list);
    return wrap;
  }

  _addObject() {
    const id = 'obj_' + Date.now();
    this._project.objects.push({
      id, name: '새 오브젝트',
      shape: 'rect', color: '#8888ff',
      x: 0, y: 0, w: 40, h: 40,
      solid: false, hp: 3, stacks: [],
    });
    this._selObjId   = id;
    this._selStackIdx = null;
    this._render();
    this._emit();
  }

  // ── 속성 패널 ──────────────────────────────────────────────────────

  _buildProps() {
    const wrap = el('div', 'props-panel');
    const obj  = this._selObj();
    if (!obj) {
      wrap.classList.add('props-empty');
      return wrap;
    }

    const grid = el('div', 'props-grid');

    // 이름
    grid.appendChild(propLabel('이름'));
    const nameInp = propInput('text', obj.name || '', (v) => {
      obj.name = v; this._refreshObjList(); this._emit();
    });
    nameInp.className = 'prop-name-input';
    grid.appendChild(nameInp);

    // 모양
    grid.appendChild(propLabel('모양'));
    const shapeSel = makeSelect(SHAPE_OPTS, obj.shape || 'rect', (v) => {
      obj.shape = v; this._refreshObjList(); this._refreshProps(); this._emit();
    });
    shapeSel.className += ' prop-select';
    grid.appendChild(shapeSel);

    // 색상
    grid.appendChild(propLabel('색상'));
    const colorInp = el('input', 'prop-color');
    colorInp.type = 'color';
    colorInp.value = obj.color || '#888888';
    colorInp.addEventListener('input', (e) => {
      obj.color = e.target.value; this._refreshObjList(); this._refreshProps(); this._emit();
    });
    grid.appendChild(colorInp);

    // X, Y
    grid.appendChild(propLabel('X'));
    grid.appendChild(propInput('number', obj.x, (v) => { obj.x = v; this._emit(); }, -240, 240));
    grid.appendChild(propLabel('Y'));
    grid.appendChild(propInput('number', obj.y, (v) => { obj.y = v; this._emit(); }, -180, 180));

    // W, H
    grid.appendChild(propLabel('너비'));
    grid.appendChild(propInput('number', obj.w, (v) => { obj.w = Math.max(4, v); this._emit(); }, 4, 480));
    grid.appendChild(propLabel('높이'));
    grid.appendChild(propInput('number', obj.h, (v) => { obj.h = Math.max(4, v); this._emit(); }, 4, 360));

    // Solid, HP
    grid.appendChild(propLabel('충돌벽'));
    const solidChk = el('input', 'prop-check');
    solidChk.type = 'checkbox';
    solidChk.checked = !!obj.solid;
    solidChk.addEventListener('change', (e) => { obj.solid = e.target.checked; this._emit(); });
    grid.appendChild(solidChk);

    grid.appendChild(propLabel('HP'));
    grid.appendChild(propInput('number', obj.hp ?? 3, (v) => { obj.hp = v; this._emit(); }, 1, 99));

    wrap.appendChild(grid);

    // 삭제 버튼 (playerId 오브젝트는 삭제 불가)
    const isPlayer = obj.id === this._project.playerId;
    const delBtn = el('button', 'btn-del-obj');
    delBtn.textContent = isPlayer ? '× 삭제 불가 (플레이어)' : '× 오브젝트 삭제';
    delBtn.disabled = isPlayer;
    delBtn.addEventListener('click', () => {
      if (!confirm(`"${obj.name || obj.id}" 오브젝트를 삭제할까요?`)) return;
      const idx = this._project.objects.findIndex(o => o.id === obj.id);
      if (idx !== -1) this._project.objects.splice(idx, 1);
      this._selObjId   = this._project.objects[0]?.id ?? null;
      this._selStackIdx = null;
      this._render();
      this._emit();
    });
    wrap.appendChild(delBtn);

    return wrap;
  }

  _refreshObjList() {
    const old  = this._container.querySelector('.obj-list');
    if (old) this._container.replaceChild(this._buildObjList(), old);
  }

  _refreshProps() {
    const old  = this._container.querySelector('.props-panel');
    if (old) this._container.replaceChild(this._buildProps(), old);
  }

  // ── 스크립트 편집 영역 ────────────────────────────────────────────

  _buildScripts() {
    const wrap = el('div', 'script-area');

    const obj = this._selObj();
    if (!obj) {
      wrap.innerHTML = '<div class="empty-hint">오브젝트를 선택하세요.</div>';
      return wrap;
    }

    const header = el('div', 'script-header');
    const title  = el('span', 'script-title');
    title.textContent = `📝 ${obj.name || obj.id}`;
    header.appendChild(title);

    const addStackBtn = el('button', 'btn-add-stack');
    addStackBtn.textContent = '＋ 새 스택';
    addStackBtn.addEventListener('click', () => this._showAddStackModal(obj));
    header.appendChild(addStackBtn);
    wrap.appendChild(header);

    const stacks = el('div', 'stacks-container');
    for (let si = 0; si < obj.stacks.length; si++) {
      stacks.appendChild(this._buildStack(obj, si));
    }
    if (obj.stacks.length === 0) {
      const hint = el('div', 'empty-hint');
      hint.textContent = '＋ 새 스택으로 블록을 추가해보세요.';
      stacks.appendChild(hint);
    }
    wrap.appendChild(stacks);
    return wrap;
  }

  _buildStack(obj, si) {
    const stack = obj.stacks[si];
    const card  = el('div', 'stack-card' + (this._selStackIdx === si ? ' selected' : ''));
    card.addEventListener('click', (e) => {
      if (e.target.closest('button, input, select')) return;
      this._selStackIdx = si;
      this._container.querySelectorAll('.stack-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
    });

    // 트리거 블록 (hat)
    card.appendChild(this._buildTriggerBlock(obj, si, stack.trigger));

    // 블록 목록
    const blockList = el('div', 'block-list');
    for (let bi = 0; bi < stack.blocks.length; bi++) {
      blockList.appendChild(this._buildBlock(obj, si, bi, stack.blocks[bi]));
    }
    card.appendChild(blockList);

    // + 블록 추가 (팔레트 클릭으로도 추가 가능, 여기선 inline dropdown)
    const addRow = el('div', 'add-block-row');
    const addBtn = el('button', 'btn-add-block');
    addBtn.textContent = '＋ 블록 추가';
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._selStackIdx = si;
      // 팔레트 강조로 유도
      this._container.querySelectorAll('.stack-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      this._container.querySelector('.palette-hint').textContent = '↓ 아래 팔레트에서 블록을 선택하세요';
      this._container.querySelector('.palette-hint').style.color = '#FFAB19';
    });
    addRow.appendChild(addBtn);
    card.appendChild(addRow);

    // 스택 삭제
    const delBtn = el('button', 'btn-del-stack');
    delBtn.textContent = '× 스택 삭제';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      obj.stacks.splice(si, 1);
      if (this._selStackIdx >= obj.stacks.length) this._selStackIdx = null;
      this._render();
      this._emit();
    });
    card.appendChild(delBtn);

    return card;
  }

  _buildTriggerBlock(obj, si, trigger) {
    const wrap = el('div', 'trigger-block');
    wrap.style.background = '#FFAB19';

    const def = TRIGGER_DEFS.find(d => d.type === trigger.type);
    const label = el('span', 'block-label');
    label.textContent = def ? def.label : trigger.type;
    wrap.appendChild(label);

    // 파라미터 편집
    if (trigger.type === 'when_key') {
      const sel = makeSelect(KEY_OPTS, trigger.key || '스페이스', (v) => {
        trigger.key = v;
        this._emit();
      });
      wrap.appendChild(sel);
    }
    if (trigger.type === 'when_touch') {
      const ids = this._project.objects.map(o => o.id).filter(id => id !== obj.id);
      const sel = makeSelect(ids.length ? ids : ['player'], trigger.targetId || ids[0] || 'player', (v) => {
        trigger.targetId = v;
        this._emit();
      });
      wrap.appendChild(sel);
    }
    return wrap;
  }

  _buildBlock(obj, si, bi, blk) {
    const row  = el('div', 'block-row');
    const chip = el('div', 'block-chip');
    chip.style.background = blockColor(blk.type);

    const def = ALL_BLOCK_DEFS.find(d => d.type === blk.type);
    const label = el('span', 'block-label');
    label.textContent = def ? def.label : blk.type;
    chip.appendChild(label);

    const p = blk.params || {};

    // 파라미터 편집 인라인
    if (blk.type === 'move_keys') {
      chip.appendChild(numInput(p.speed ?? 5, 1, 20, (v) => { p.speed = v; blk.params = p; this._emit(); }));
    }
    if (blk.type === 'jump') {
      chip.appendChild(makeSelect(HEIGHT_OPTS, p.height || '보통', (v) => { p.height = v; blk.params = p; this._emit(); }));
      chip.appendChild(numInput(p.count ?? 1, 1, 3, (v) => { p.count = v; blk.params = p; this._emit(); }));
    }
    if (blk.type === 'change_score') {
      chip.appendChild(numInput(p.n ?? 1, -99, 99, (v) => { p.n = v; blk.params = p; this._emit(); }));
    }
    if (blk.type === 'change_hp') {
      const ids = this._project.objects.map(o => o.id);
      chip.appendChild(makeSelect(ids, p.target || 'player', (v) => { p.target = v; blk.params = p; this._emit(); }));
      chip.appendChild(numInput(p.n ?? 1, 1, 10, (v) => { p.n = v; blk.params = p; this._emit(); }));
      chip.appendChild(makeSelect(DIR_OPTS, p.dir || '줄이기', (v) => { p.dir = v; blk.params = p; this._emit(); }));
    }

    row.appendChild(chip);

    // 위/아래 이동 버튼
    const upBtn = el('button', 'btn-move');
    upBtn.textContent = '▲';
    upBtn.title = '위로';
    upBtn.disabled = bi === 0;
    upBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const blocks = obj.stacks[si].blocks;
      [blocks[bi - 1], blocks[bi]] = [blocks[bi], blocks[bi - 1]];
      this._render();
      this._emit();
    });

    const dnBtn = el('button', 'btn-move');
    dnBtn.textContent = '▼';
    dnBtn.title = '아래로';
    dnBtn.disabled = bi === obj.stacks[si].blocks.length - 1;
    dnBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const blocks = obj.stacks[si].blocks;
      [blocks[bi + 1], blocks[bi]] = [blocks[bi], blocks[bi + 1]];
      this._render();
      this._emit();
    });

    const delBtn = el('button', 'btn-del-block');
    delBtn.textContent = '×';
    delBtn.title = '블록 삭제';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      obj.stacks[si].blocks.splice(bi, 1);
      this._render();
      this._emit();
    });

    row.appendChild(upBtn);
    row.appendChild(dnBtn);
    row.appendChild(delBtn);
    return row;
  }

  // ── 팔레트 ────────────────────────────────────────────────────────

  _buildPalette() {
    const wrap = el('div', 'palette-area');

    const hintEl = el('div', 'palette-hint');
    hintEl.textContent = '스택을 선택한 뒤 블록을 클릭하면 추가됩니다';
    wrap.appendChild(hintEl);

    const tabs = el('div', 'palette-tabs');
    for (const cat of Object.keys(BLOCK_DEFS_BY_CAT)) {
      const tab = el('button', 'palette-tab' + (cat === this._paletteCat ? ' active' : ''));
      tab.textContent = cat;
      tab.addEventListener('click', () => {
        this._paletteCat = cat;
        // re-render only palette section
        const old = this._container.querySelector('.palette-area');
        const newPalette = this._buildPalette();
        this._container.replaceChild(newPalette, old);
      });
      tabs.appendChild(tab);
    }
    wrap.appendChild(tabs);

    const chips = el('div', 'palette-chips');
    for (const def of BLOCK_DEFS_BY_CAT[this._paletteCat]) {
      const chip = el('div', 'palette-chip');
      chip.style.background = def.color;
      chip.textContent = def.label;
      chip.title = '클릭해서 선택된 스택에 추가';
      chip.addEventListener('click', () => this._addBlockToSelected(def));
      chips.appendChild(chip);
    }
    wrap.appendChild(chips);

    return wrap;
  }

  _addBlockToSelected(def) {
    const obj = this._selObj();
    if (!obj) { alert('오브젝트를 먼저 선택하세요.'); return; }
    if (this._selStackIdx === null) { alert('스택을 먼저 선택하세요 (스택 카드를 클릭하거나 "+ 블록 추가"를 누르세요).'); return; }
    const stack = obj.stacks[this._selStackIdx];
    if (!stack) return;
    stack.blocks.push({ type: def.type, params: cloneDeep(def.params || {}) });
    this._render();
    this._emit();
  }

  // ── 새 스택 모달 ──────────────────────────────────────────────────

  _showAddStackModal(obj) {
    // Simple inline UI: append an overlay div
    const existing = this._container.querySelector('.add-stack-modal');
    if (existing) { existing.remove(); return; }

    const modal = el('div', 'add-stack-modal');
    modal.innerHTML = '<div class="modal-title">트리거 선택</div>';

    for (const tDef of TRIGGER_DEFS) {
      const btn = el('button', 'modal-trigger-btn');
      btn.textContent = tDef.label;
      btn.addEventListener('click', () => {
        const trigger = { type: tDef.type, ...cloneDeep(tDef.params) };
        // for when_touch, default to first other obj
        if (tDef.type === 'when_touch') {
          const others = this._project.objects.filter(o => o.id !== obj.id);
          trigger.targetId = others[0]?.id || '';
        }
        obj.stacks.push({ trigger, blocks: [] });
        this._selStackIdx = obj.stacks.length - 1;
        modal.remove();
        this._render();
        this._emit();
      });
      modal.appendChild(btn);
    }

    const cancelBtn = el('button', 'modal-cancel');
    cancelBtn.textContent = '취소';
    cancelBtn.addEventListener('click', () => modal.remove());
    modal.appendChild(cancelBtn);

    this._container.querySelector('.script-header').appendChild(modal);
  }
}

// ── 헬퍼 ─────────────────────────────────────────────────────────────

function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

function propLabel(text) {
  const lbl = el('label', 'prop-label');
  lbl.textContent = text;
  return lbl;
}

function propInput(type, value, onChange, min, max) {
  const inp = el('input', 'prop-input');
  inp.type  = type;
  inp.value = value;
  if (min !== undefined) inp.min = min;
  if (max !== undefined) inp.max = max;
  inp.addEventListener('change', (e) => {
    const v = type === 'number' ? Number(e.target.value) : e.target.value;
    if (type === 'number' && isNaN(v)) return;
    onChange(v);
  });
  return inp;
}

function makeSelect(options, value, onChange) {
  const sel = el('select', 'param-select');
  sel.addEventListener('click', e => e.stopPropagation());
  for (const opt of options) {
    const o = document.createElement('option');
    o.value = o.textContent = opt;
    if (opt === value) o.selected = true;
    sel.appendChild(o);
  }
  sel.value = value;
  sel.addEventListener('change', (e) => onChange(e.target.value));
  return sel;
}

function numInput(value, min, max, onChange) {
  const inp = el('input', 'param-number');
  inp.type = 'number'; inp.min = min; inp.max = max;
  inp.value = value;
  inp.addEventListener('click', e => e.stopPropagation());
  inp.addEventListener('change', (e) => {
    const v = Number(e.target.value);
    if (!isNaN(v)) onChange(v);
  });
  return inp;
}

if (typeof module !== 'undefined') module.exports = { Editor };
