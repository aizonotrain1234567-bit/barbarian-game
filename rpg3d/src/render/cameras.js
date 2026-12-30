// カメラ装置。どれも update(dt, focus, input, map) → camera を動かし、yaw を返すだけ。視点の追加はここに1つ足せばよい。
import * as THREE from 'three';
import { clamp } from '../core/rng.js';

class Rig { constructor() { this.yaw = Math.PI; this.look = new THREE.Vector3(); this.ready = false; }
  /** 注目中は相手が正面に来るよう緩やかに回り込む（手動操作が優先） */
  chase(dt, inp) { this.hold = inp.lookX ? 1.2 : Math.max(0, (this.hold ?? 0) - dt); if (inp.lockYaw == null || this.hold) return false; const d = Math.atan2(Math.sin(inp.lockYaw - this.yaw), Math.cos(inp.lockYaw - this.yaw)); if (Math.abs(d) > .12) this.yaw += d * Math.min(1, dt * 3.2); return true; }
  smooth(cam, p, l, dt, k = 12) { const a = this.ready ? 1 - Math.exp(-dt * k) : 1; cam.position.lerp(p, a); this.look.lerp(l, this.ready ? 1 - Math.exp(-dt * k * 1.4) : 1); cam.lookAt(this.look); this.ready = true; } }
const P = new THREE.Vector3(), L = new THREE.Vector3();

export class ThirdPerson extends Rig { id = 'third'; label = '三人称'; fov = 58; pitch = .5; dist = 9.5;
  update(dt, cam, f, inp, map) {
    this.yaw -= inp.lookX * .0052; this.pitch = clamp(this.pitch + inp.lookY * .004, .12, 1.25); this.dist = clamp(this.dist * (1 + inp.zoom * .1), 4, 18);
    if (!this.chase(dt, inp) && inp.autoTurn && f.moving && !inp.lookX) { const d = Math.atan2(Math.sin(f.yaw - this.yaw), Math.cos(f.yaw - this.yaw)); if (Math.abs(d) < 2.3) this.yaw += d * dt * .9; }
    const hx = Math.sin(this.yaw), hz = Math.cos(this.yaw), ch = Math.cos(this.pitch); let D = this.dist * f.zoom;
    for (let s = 1.5; s < D; s += .5) if (map.opaque(f.x - hx * ch * s, f.z - hz * ch * s) && Math.sin(this.pitch) * s < 4.5) { D = Math.max(2.6, s - .7); break; } // 崖・壁にめり込まない
    P.set(f.x - hx * ch * D, f.y + 1.6 + Math.sin(this.pitch) * D, f.z - hz * ch * D); L.set(f.x + hx * 1.2, f.y + 1.5, f.z + hz * 1.2); this.smooth(cam, P, L, dt);
  } }
export class TopDown extends Rig { id = 'top'; label = '見下ろし'; fov = 42; dist = 24;
  update(dt, cam, f, inp) { this.yaw -= inp.lookX * .0052; this.dist = clamp(this.dist * (1 + inp.zoom * .1), 13, 40); const hx = Math.sin(this.yaw), hz = Math.cos(this.yaw), D = this.dist * f.zoom; P.set(f.x - hx * D * .52, f.y + D * .86, f.z - hz * D * .52); L.set(f.x, f.y + .5, f.z); this.smooth(cam, P, L, dt, 9); } }
export class Shoulder extends Rig { id = 'shoulder'; label = '肩越し'; fov = 68; pitch = .12;
  update(dt, cam, f, inp, map) {
    this.yaw -= inp.lookX * .0046; this.pitch = clamp(this.pitch + inp.lookY * .0035, -.35, .9); this.chase(dt, inp); const hx = Math.sin(this.yaw), hz = Math.cos(this.yaw), ch = Math.cos(this.pitch); let D = 3.6;
    for (let s = .6; s < D; s += .3) if (map.opaque(f.x - hx * ch * s, f.z - hz * ch * s)) { D = Math.max(1.2, s - .4); break; }
    P.set(f.x - hx * ch * D - hz * .75, f.y + 2.05 + Math.sin(this.pitch) * D, f.z - hz * ch * D + hx * .75); L.set(f.x + hx * 9, f.y + 1.7 - Math.sin(this.pitch) * 9, f.z + hz * 9); this.smooth(cam, P, L, dt, 18);
  } }
export const RIGS = [ThirdPerson, TopDown, Shoulder];
