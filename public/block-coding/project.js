'use strict';
/**
 * project.js — 예제 프로젝트 데이터
 */

const EXAMPLE_PROJECT = {
  version: 1,
  name: '점프 게임 예제',
  playerId: 'player',
  objects: [
    // ── 바닥 ──────────────────────────────────────────
    {
      id: 'floor', name: '바닥',
      shape: 'rect', color: '#5a4a3a',
      x: 0, y: -158, w: 480, h: 44,
      solid: true, hp: 3, stacks: [],
    },
    // ── 발판 1 ───────────────────────────────────────
    {
      id: 'plat1', name: '발판 1',
      shape: 'rect', color: '#5a4a3a',
      x: -60, y: -90, w: 140, h: 16,
      solid: true, hp: 3, stacks: [],
    },
    // ── 발판 2 ───────────────────────────────────────
    {
      id: 'plat2', name: '발판 2',
      shape: 'rect', color: '#5a4a3a',
      x: 130, y: -50, w: 140, h: 16,
      solid: true, hp: 3, stacks: [],
    },
    // ── 플레이어 ──────────────────────────────────────
    {
      id: 'player', name: '플레이어',
      shape: 'character', color: '#4c97ff',
      x: -180, y: -116, w: 32, h: 40,
      solid: false, hp: 3,
      stacks: [
        {
          trigger: { type: 'when_start' },
          blocks: [
            { type: 'gravity_on', params: {} },
            { type: 'solid_on',   params: {} },
            { type: 'move_keys',  params: { speed: 5 } },
          ],
        },
        {
          trigger: { type: 'when_key', key: '스페이스' },
          blocks: [
            { type: 'jump', params: { height: '보통', count: 1 } },
          ],
        },
      ],
    },
    // ── 동전 1 ───────────────────────────────────────
    {
      id: 'coin1', name: '동전 1',
      shape: 'circle', color: '#ffcc00',
      x: -130, y: -116, w: 20, h: 20,
      solid: false, hp: 3,
      stacks: [{
        trigger: { type: 'when_touch', targetId: 'player' },
        blocks: [
          { type: 'change_score', params: { n: 1 } },
          { type: 'destroy', params: {} },
        ],
      }],
    },
    // ── 동전 2 ───────────────────────────────────────
    {
      id: 'coin2', name: '동전 2',
      shape: 'circle', color: '#ffcc00',
      x: -60, y: -62, w: 20, h: 20,
      solid: false, hp: 3,
      stacks: [{
        trigger: { type: 'when_touch', targetId: 'player' },
        blocks: [
          { type: 'change_score', params: { n: 1 } },
          { type: 'destroy', params: {} },
        ],
      }],
    },
    // ── 동전 3 ───────────────────────────────────────
    {
      id: 'coin3', name: '동전 3',
      shape: 'circle', color: '#ffcc00',
      x: 100, y: -22, w: 20, h: 20,
      solid: false, hp: 3,
      stacks: [{
        trigger: { type: 'when_touch', targetId: 'player' },
        blocks: [
          { type: 'change_score', params: { n: 1 } },
          { type: 'destroy', params: {} },
        ],
      }],
    },
    // ── 가시 ─────────────────────────────────────────
    {
      id: 'spike', name: '가시',
      shape: 'spike', color: '#cc3333',
      x: -130, y: -126, w: 28, h: 20,
      solid: false, hp: 3,
      stacks: [{
        trigger: { type: 'when_touch', targetId: 'player' },
        blocks: [
          { type: 'change_hp', params: { target: 'player', n: 1, dir: '줄이기' } },
        ],
      }],
    },
    // ── 깃발 ─────────────────────────────────────────
    {
      id: 'flag', name: '깃발',
      shape: 'flag', color: '#33cc66',
      x: 185, y: -22, w: 20, h: 40,
      solid: false, hp: 3,
      stacks: [{
        trigger: { type: 'when_touch', targetId: 'player' },
        blocks: [
          { type: 'game_clear', params: {} },
        ],
      }],
    },
  ],
};

if (typeof module !== 'undefined') module.exports = { EXAMPLE_PROJECT };
