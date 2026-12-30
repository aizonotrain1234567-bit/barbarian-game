import * as THREE from 'three';
const base = {
  box: new THREE.BoxGeometry(1, 1, 1), ball: new THREE.IcosahedronGeometry(.5, 1), rock: new THREE.IcosahedronGeometry(.5, 0), cone: new THREE.ConeGeometry(.5, 1, 7), cyl: new THREE.CylinderGeometry(.5, .5, 1, 8), tap: new THREE.CylinderGeometry(.32, .5, 1, 7), tor: new THREE.TorusGeometry(.5, .1, 5, 14), half: new THREE.SphereGeometry(.5, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), wing: null,
};
{ const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .25, 1, .15, .1, .55, 0, -.45, 0, 0, .25, .55, 0, -.45, 0, 0, -.35], 3)); g.computeVertexNormals(); base.wing = g; }
const nonIndexed = Object.fromEntries(Object.entries(base).map(([k, g]) => [k, g.index ? g.toNonIndexed() : g]));
const col = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
export const shade = (c, k) => col.set(c).multiplyScalar(k).getHex();

/** [形, 拡縮, 位置, 色, 回転] の配列を頂点色つきの1メッシュに統合（描画回数を減らす） */
export function merge(prims) {
  let n = 0; for (const p of prims) n += nonIndexed[p[0]].attributes.position.count;
  const pos = new Float32Array(n * 3), cs = new Float32Array(n * 3); let o = 0;
  for (const [k, s, p, c, r] of prims) {
    const a = nonIndexed[k].attributes.position; M.compose(V.set(...p), Q.setFromEuler(EU.set(...(r ?? [0, 0, 0]))), typeof s === 'number' ? S.set(s, s, s) : S.set(...s)); col.set(c);
    for (let i = 0; i < a.count; i++) { V.fromBufferAttribute(a, i).applyMatrix4(M); pos[o * 3] = V.x; pos[o * 3 + 1] = V.y; pos[o * 3 + 2] = V.z; cs[o * 3] = col.r; cs[o * 3 + 1] = col.g; cs[o * 3 + 2] = col.b; o++; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); g.computeVertexNormals(); return g;
}
export const MAT = {
  solid: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  two: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  ghost: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: .62, emissive: 0x33507a, depthWrite: false }),
};
