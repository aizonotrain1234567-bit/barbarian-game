// 入力 → 抽象コマンド。カメラの向きは「yaw」だけ受け取り、描画には依存しない。
// 操作割り当ては KEYS を差し替えるだけで変更できる。
export const KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  attack: ['KeyJ'], dodge: ['Space'], skill0: ['Digit1'], skill1: ['Digit2'], skill2: ['Digit3'], skill3: ['Digit4'], skill4: ['Digit5'],
  interact: ['KeyE'], lock: ['Tab', 'KeyQ'], talk: ['KeyT', 'Enter'], sheath: ['KeyF'], menace: ['KeyR'], potion: ['KeyC'], meat: ['KeyX'], smoke: ['KeyZ'],
  camera: ['KeyV'], souls: ['KeyB'], bestiary: ['KeyN'], map: ['KeyM'], minds: ['KeyL'], help: ['KeyH'], menu: ['Escape'],
};
const HOLD = new Set(['forward', 'back', 'left', 'right', 'attack']);
const CODE = Object.fromEntries(Object.entries(KEYS).flatMap(([a, L]) => L.map((c) => [c, a])));

export class Input {
  /** @param on {(action:string)=>void} 押した瞬間の操作（UI・道具など） */
  constructor(el, { on, enabled }) {
    this.el = el; this.on = on; this.enabled = enabled; this.held = new Set(); this.pressed = new Set(); this.stick = { x: 0, y: 0, id: null }; this.lookId = null; this.dx = this.dy = this.wheel = 0; this.mouse = { x: 0, y: 0, down: false, seen: false }; this.touch = false; this.sens = 1; this.invert = false; this.lockMode = true; this.pad = {};
    addEventListener('keydown', (e) => this.#key(e, true)); addEventListener('keyup', (e) => this.#key(e, false)); addEventListener('blur', () => this.clear());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => this.#down(e)); addEventListener('pointermove', (e) => this.#move(e)); addEventListener('pointerup', (e) => this.#up(e)); addEventListener('pointercancel', (e) => this.#up(e));
    el.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  }
  get locked() { return document.pointerLockElement === this.el; }
  release() { if (this.locked) document.exitPointerLock(); this.clear(); }
  clear() { this.held.clear(); this.pressed.clear(); this.mouse.down = false; this.stick.id = null; this.stick.x = this.stick.y = 0; this.lookId = null; this.btnAttack = false; }
  #key(e, d) {
    const a = CODE[e.code]; if (!a || e.isComposing || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (!this.enabled()) { if (d && !e.repeat && (a === 'menu' || !HOLD.has(a) && !['interact', 'dodge', 'talk'].includes(a))) { this.on(a, true); e.preventDefault(); } return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault();
    if (!d) return void this.held.delete(a); if (e.repeat) return; this.held.add(a); this.pressed.add(a); if (!HOLD.has(a) && a !== 'dodge' && !a.startsWith('skill')) this.on(a);
  }
  press(a) { if (a === 'dodge' || a.startsWith('skill')) this.pressed.add(a); else this.on(a); }
  #down(e) {
    this.touch = e.pointerType === 'touch'; if (!this.enabled()) return;
    if (this.touch) {
      if (e.clientX < innerWidth * .42 && this.stick.id == null) { this.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }; } else if (this.lookId == null) { this.lookId = e.pointerId; this.lx = e.clientX; this.ly = e.clientY; } return;
    }
    if (e.button === 2 || e.button === 1) { this.dragging = true; e.preventDefault(); }
    if (e.button === 0) { this.mouse.down = true; this.pressed.add('attack'); if (this.lockMode && !this.locked && this.el.requestPointerLock) { try { this.el.requestPointerLock()?.catch?.(() => { this.lockMode = false; }); } catch { this.lockMode = false; } } }
  }
  #move(e) {
    if (e.pointerId === this.stick.id) { const R = 52; let x = (e.clientX - this.stick.ox) / R, y = (e.clientY - this.stick.oy) / R; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } this.stick.x = x; this.stick.y = y; return; }
    if (e.pointerId === this.lookId) { this.dx += (e.clientX - this.lx) * 1.5; this.dy += (e.clientY - this.ly) * 1.5; this.lx = e.clientX; this.ly = e.clientY; return; }
    if (e.pointerType === 'touch') return; this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.seen = true; if (this.locked || this.dragging) { this.dx += clamp(e.movementX); this.dy += clamp(e.movementY); }
  }
  #up(e) { if (e.pointerId === this.stick.id) this.stick = { id: null, x: 0, y: 0 }; if (e.pointerId === this.lookId) this.lookId = null; if (e.pointerType !== 'touch') { if (e.button === 0) this.mouse.down = false; else this.dragging = false; } }
  #gamepad() {
    const g = navigator.getGamepads?.()[0]; if (!g) { this.gx = this.gy = 0; return; } const z = (v) => (Math.abs(v) < .18 ? 0 : v); this.gx = z(g.axes[0] ?? 0); this.gy = z(g.axes[1] ?? 0); this.dx += z(g.axes[2] ?? 0) * 14; this.dy += z(g.axes[3] ?? 0) * 9;
    ['dodge', 'interact', 'attack', 'talk', 'skill0', 'skill1', 'skill2', 'skill3', 'map', 'menu', 'camera', 'lock'].forEach((a, i) => { const d = !!g.buttons[i]?.pressed; if (d && !this.pad[i]) { if (a === 'attack') this.pressed.add(a); else this.press(a); } this.pad[i] = d; }); this.padAttack = this.pad[2];
  }
  /** 描画1回ごと：カメラ操作量 */
  look() { if (this.enabled()) this.#gamepad(); const o = { lookX: this.dx * this.sens, lookY: this.dy * this.sens * (this.invert ? -1 : 1), zoom: this.wheel }; this.dx = this.dy = this.wheel = 0; return o; }
  /** 物理1刻みごと：世界へ渡すコマンド */
  command(yaw, aim) {
    const h = (a) => (this.held.has(a) ? 1 : 0); let r = h('right') - h('left') + this.stick.x + (this.gx || 0), f = h('forward') - h('back') - this.stick.y - (this.gy || 0); const m = Math.hypot(r, f); if (m > 1) { r /= m; f /= m; }
    const s = Math.sin(yaw), c = Math.cos(yaw), P = this.pressed, sk = [0, 1, 2, 3, 4].find((i) => P.has('skill' + i));
    const cmd = { mx: s * f - c * r, mz: c * f + s * r, attack: P.has('attack') || this.held.has('attack') || this.mouse.down || this.btnAttack || this.padAttack, dodge: P.has('dodge'), skill: sk ?? null, aim }; P.clear(); return cmd;
  }
}
const clamp = (v) => Math.max(-120, Math.min(120, v || 0));
