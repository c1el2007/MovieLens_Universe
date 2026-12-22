// ============================================================ WebGL 2 renderer (no library: works offline from one file)
// Each frame: sky and nebula into a quarter-size buffer, stars and lines into an HDR buffer, a bloom chain over that,
// then one tone-mapping pass to the screen.
const canvas = $('#gl');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
let HDR = !!gl && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
let W = 1, H = 1, PR = 1;            // CSS size, and drawn pixels per CSS pixel

const NOISE = `
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float s = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { s += a * n3(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }`;

const SH = {
  fullV: `#version 300 es
layout(location = 0) in vec2 aP; out vec2 vUV; void main(){ vUV = aP * 0.5 + 0.5; gl_Position = vec4(aP, 0.0, 1.0); }`,
  skyF: `#version 300 es
precision highp float;
in vec2 vUV; uniform vec3 uRt; uniform vec3 uUp; uniform vec3 uFw; uniform vec2 uTan; out vec4 o;${NOISE}
void main(){
  vec2 q = vUV * 2.0 - 1.0;
  vec3 d = normalize(uFw + uRt * q.x * uTan.x + uUp * q.y * uTan.y);
  float v = length(q * vec2(0.8, 0.9));
  vec3 col = vec3(0.012, 0.060, 0.076) + vec3(0.010, 0.046, 0.052) * smoothstep(1.2, 0.0, v);
  float band = exp(-pow(dot(d, normalize(vec3(0.28, 0.9, -0.33))) * 3.0, 2.0));
  float f = fbm(d * 2.6 + 3.0), g = fbm(d * 5.4 + 11.0);
  col += vec3(0.022, 0.082, 0.088) * smoothstep(0.42, 0.85, f) * (0.3 + band);
  col += vec3(0.090, 0.030, 0.046) * smoothstep(0.48, 0.9, g) * band;
  col += vec3(0.040, 0.075, 0.085) * band * smoothstep(0.42, 0.8, g * 0.5 + f * 0.5);
  o = vec4(col, 1.0);
}`,
  nebV: `#version 300 es
in vec2 aQ; in vec4 aC; in vec4 aCol; uniform mat4 uVP; uniform vec3 uRt; uniform vec3 uUp;
out vec2 vP; out vec3 vCol; out float vS; out float vA;
void main(){
  vec3 p = aC.xyz + (uRt * aQ.x + uUp * aQ.y) * aC.w;
  gl_Position = uVP * vec4(p, 1.0);
  vec4 c = uVP * vec4(aC.xyz, 1.0);
  vP = aQ; vCol = aCol.rgb; vS = aCol.a; vA = smoothstep(6.0, 34.0, c.w);
}`,
  nebF: `#version 300 es
precision highp float;
in vec2 vP; in vec3 vCol; in float vS; in float vA; uniform float uAlpha; uniform float uTime; out vec4 o;${NOISE}
void main(){
  float r = length(vP); if (r > 1.0) discard;
  vec3 q = vec3(vP * 1.7 + vS * 17.0, uTime * 0.016 + vS * 5.0);
  float w = fbm(q * 1.3 + 4.0);
  float f = fbm(q * 1.6 + vec3(w * 1.9, w * 1.4, 0.0));
  float a = pow(1.0 - r, 1.25) * (0.22 + 1.25 * smoothstep(0.40, 0.72, f)) * uAlpha * vA;
  o = vec4(vCol * a, 1.0);
}`,
  ptV: `#version 300 es
in vec3 aPos; in vec3 aCol; in float aSize; in float aAlpha; in float aSeed;
uniform mat4 uVP; uniform float uScale; uniform float uTime; uniform float uMin; uniform float uMax; uniform float uFlare; uniform float uBoost; uniform vec3 uFog;
out vec3 vCol; out float vA; out float vFl; out float vK; out float vSeed;
void main(){
  vec4 p = uVP * vec4(aPos, 1.0);
  gl_Position = p;
  float tw = 0.84 + 0.16 * sin(uTime * (1.2 + aSeed * 1.4) + aSeed * 6.2832);
  float sz = aSize * (1.0 + uBoost * 0.35 * step(0.11, aAlpha));
  float px = sz * uScale / max(p.w, 0.5);
  float core = clamp(px, uMin, uMax);
  vFl = uFlare * smoothstep(0.92, 1.22, sz) * smoothstep(uMin * 1.9, uMin * 4.8, core);
  vK = vFl > 0.02 ? 3.6 : 1.0;
  gl_PointSize = core * vK;
  vCol = aCol; vSeed = aSeed;
  float al = mix(aAlpha, min(1.0, aAlpha * 1.7), uBoost * step(0.11, aAlpha));
  vA = al * tw * clamp(px / uMin, 0.38, 1.0) * clamp(uMin * 11.5 / px, 0.52, 1.0) * (1.0 - uFog.z * smoothstep(uFog.x, uFog.y, p.w));
  if (aAlpha < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
  ptF: `#version 300 es
precision highp float;
in vec3 vCol; in float vA; in float vFl; in float vK; in float vSeed; out vec4 o;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0; float e = dot(q, q);
  if (e > 1.0) discard;
  vec2 c = q * vK; float d = dot(c, c);
  float a = smoothstep(0.34, 0.0, d) * 1.15 + exp(-d * 3.4) * 0.42;
  vec3 col = mix(vCol, vec3(1.0), smoothstep(0.16, 0.0, d) * 0.55) * a;
  if (vFl > 0.02) {
    vec2 g = abs(c);
    float s = exp(-g.x * 1.35 - g.y * g.y * 42.0) + exp(-g.y * 1.35 - g.x * g.x * 42.0);
    col += mix(vCol, vec3(1.0), 0.52) * s * vFl * 1.35 * (1.0 - e);
  }
  o = vec4(col * vA, 1.0);
}`,
  ringF: `#version 300 es
precision highp float;
in vec3 vCol; in float vA; in float vFl; in float vK; in float vSeed; uniform float uTime; out vec4 o;
void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0; float d = length(c);
  if (d > 1.0) discard;
  float ang = atan(c.y, c.x);
  float px = max(fwidth(d), 0.004), w = max(1.7 * px, 0.036);
  float outer = smoothstep(w + px, w, abs(d - 0.84)) * (0.76 + 0.24 * cos(ang * 2.0 - uTime * 2.6 + vSeed * 6.283));
  float inner = smoothstep(w * 0.8 + px, w * 0.8, abs(d - 0.56)) * 0.28 * (0.65 + 0.35 * sin(ang * 3.0 + uTime * 2.0));
  float glow = exp(-pow((d - 0.84) * 8.5, 2.0)) * 0.26;
  o = vec4(vCol * (outer + inner + glow) * vA, 1.0);
}`,
  lnV: `#version 300 es
in vec2 aQ; in vec3 aA; in vec3 aB; in vec4 aCA; in vec4 aCB; in float aW; in float aF;
uniform mat4 uVP; uniform vec2 uRes; uniform float uPR;
out vec4 vC; out float vT; out float vS; out float vF;
void main(){
  vec4 pa = uVP * vec4(aA, 1.0), pb = uVP * vec4(aB, 1.0);
  if (pa.w < 0.05 || pb.w < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 sa = pa.xy / pa.w * uRes * 0.5, sb = pb.xy / pb.w * uRes * 0.5;
  vec2 d = sb - sa; float l = length(d); d = l > 0.0001 ? d / l : vec2(1.0, 0.0);
  vec4 p = mix(pa, pb, aQ.x);
  p.xy += vec2(-d.y, d.x) * aQ.y * max(aW * uPR, 1.6) * 0.5 / (uRes * 0.5) * p.w;
  gl_Position = p;
  vC = mix(aCA, aCB, aQ.x); vT = aQ.x; vS = aQ.y; vF = aF;
}`,
  lnF: `#version 300 es
precision highp float;
in vec4 vC; in float vT; in float vS; in float vF; uniform float uTime; uniform float uAlpha; out vec4 o;
void main(){
  float a = vC.a * uAlpha * (1.0 - smoothstep(0.35, 1.0, abs(vS)));
  if (vF > 0.0) { float f = fract(vT * vF - uTime * 0.55); a *= 0.4 + 1.5 * smoothstep(0.0, 0.12, f) * smoothstep(0.55, 0.12, f); }
  o = vec4(vC.rgb * a, 1.0);
}`,
  qdV: `#version 300 es
in vec2 aUV; uniform mat4 uVP; uniform vec3 uC; uniform vec2 uS; out vec2 vUV;
void main(){ vec3 p = uC + vec3((aUV.x - 0.5) * uS.x, (0.5 - aUV.y) * uS.y, 0.0); gl_Position = uVP * vec4(p, 1.0); vUV = aUV; }`,
  qdF: `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uTex; uniform float uAlpha; out vec4 o;
void main(){ float t = texture(uTex, vUV).r; vec3 c = mix(vec3(0.2, 0.75, 0.7), vec3(1.0, 0.97, 0.9), t) * t * 1.5;
  o = vec4((c + vec3(0.008, 0.026, 0.03)) * uAlpha, 1.0); }`,
  downF: `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uT; uniform vec2 uPx; uniform float uCap; out vec4 o;
vec3 s(vec2 d){ return min(texture(uT, vUV + d * uPx).rgb, vec3(uCap)); }
void main(){ o = vec4((s(vec2(0.0)) * 4.0 + s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0))) / 8.0, 1.0); }`,
  upF: `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uT; uniform vec2 uPx; uniform float uGain; out vec4 o;
vec3 s(float x, float y){ return texture(uT, vUV + vec2(x, y) * uPx).rgb; }
void main(){ o = vec4((s(0.0, 0.0) * 4.0 + (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, -1.0) + s(0.0, 1.0)) * 2.0
  + s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) / 16.0 * uGain, 1.0); }`,
  outF: `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uScene; uniform sampler2D uSoft; uniform sampler2D uBloom; uniform float uGlow; uniform float uTime; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 c = texture(uSoft, vUV).rgb + texture(uScene, vUV).rgb;
  if (uGlow > 0.0) c += texture(uBloom, vUV).rgb * uGlow;
  float m = max(c.r, max(c.g, c.b)), t = 1.0 - exp(-m * 1.12);       // tone map on the brightest channel, so dense
  c = mix(c * (t / max(m, 1e-4)), vec3(t), smoothstep(1.6, 7.0, m) * 0.5);   // clusters keep their hue instead of going white
  vec2 q = vUV * 2.0 - 1.0;
  c *= 1.0 - 0.34 * smoothstep(0.55, 1.45, length(q * vec2(0.85, 0.95)));
  c += (h(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;       // dither: no banding on projectors
  o = vec4(c, 1.0);
}`,
};

function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, a = {};
  for (let k = 0; k < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); k++) { const n = gl.getActiveUniform(p, k).name; u[n] = gl.getUniformLocation(p, n); }
  for (let k = 0; k < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); k++) { const n = gl.getActiveAttrib(p, k).name; a[n] = gl.getAttribLocation(p, n); }
  return { p, u, a };
}

let P_SKY, P_NEB, P_PT, P_RING, P_LN, P_QD, P_DOWN, P_UP, P_OUT;

// a set of glowing points: positions, colours, sizes and alphas live in their own buffers, so each can change alone
class PointSet {
  constructor(n, prog) {
    this.n = n; this.vao = gl.createVertexArray(); this.buf = {};
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n);
    this.seed = new Float32Array(n).map(() => Math.random());
    gl.bindVertexArray(this.vao);
    for (const [name, arr, k] of [['aPos', this.pos, 3], ['aCol', this.col, 3], ['aSize', this.size, 1], ['aAlpha', this.alpha, 1], ['aSeed', this.seed, 1]]) {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr, name === 'aSeed' ? gl.STATIC_DRAW : gl.DYNAMIC_DRAW);
      const loc = prog.a[name];
      if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, k, gl.FLOAT, false, 0, 0); }
      this.buf[name] = b;
    }
    gl.bindVertexArray(null);
  }
  push(name) {
    const arr = { aPos: this.pos, aCol: this.col, aSize: this.size, aAlpha: this.alpha }[name];
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf[name]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr);
  }
  draw(count = this.n) {
    if (!count) return;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.POINTS, 0, count);
  }
}

// thick, softly glowing lines drawn as screen-facing quads, one instance per segment
const LN_STRIDE = 16;
class LineLayer {
  constructor() {
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); this.count = 0; this.alpha = 0; this.target = 1;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, LineLayer.quad);
    gl.enableVertexAttribArray(P_LN.a.aQ); gl.vertexAttribPointer(P_LN.a.aQ, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const B = LN_STRIDE * 4;
    for (const [name, k, off] of [['aA', 3, 0], ['aB', 3, 3], ['aCA', 4, 6], ['aCB', 4, 10], ['aW', 1, 14], ['aF', 1, 15]]) {
      const loc = P_LN.a[name];
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, k, gl.FLOAT, false, B, off * 4); gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
  }
  // segs: [{a:[x,y,z], b:[x,y,z], c:[r,g,b,a], c2?:[r,g,b,a], w:CSS px, f:flow}]
  set(segs) {
    const d = new Float32Array(segs.length * LN_STRIDE);
    segs.forEach((s, k) => {
      const o = k * LN_STRIDE, c2 = s.c2 || s.c;
      d.set(s.a, o); d.set(s.b, o + 3); d.set(s.c, o + 6); d.set(c2, o + 10); d[o + 14] = s.w || 1.5; d[o + 15] = s.f || 0;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    this.count = segs.length;
  }
  draw() {
    if (!this.count || this.alpha < 0.003) return;
    gl.uniform1f(P_LN.u.uAlpha, this.alpha);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
  }
}

let MOV, USR, STARS, RINGS, L_DECOR, L_LINK, L_REC, L_PATH, L_METEOR, fullVAO, qdVAO, matTex = null;
const QUAD = { c: [0, -2, 0], s: [96, 48.2], alpha: 0, target: 0 };
const NEB = { vao: null, count: 0, alpha: 0, target: 0 };
const BURSTS = [];
const METEORS = [];
let METEOR_CD = 3.2;
function spawnBurst(pos, col = [0.36, 0.89, 0.82]) {
  if (!pos || REDUCED) return;
  BURSTS.push({ p: [pos[0], pos[1], pos[2]], c: col, t: 0, dur: 0.95 });
  if (BURSTS.length > 10) BURSTS.shift();
}
function stepEffects(dt) {
  for (let k = BURSTS.length - 1; k >= 0; k--) {
    BURSTS[k].t += dt;
    if (BURSTS[k].t >= BURSTS[k].dur) BURSTS.splice(k, 1);
  }
  if (!L_METEOR) return;
  if (REDUCED || (typeof TOUR !== 'undefined' && TOUR.on)) {
    if (METEORS.length) { METEORS.length = 0; L_METEOR.set([]); L_METEOR.alpha = 0; }
    return;
  }
  METEOR_CD -= dt;
  if (METEOR_CD <= 0 && METEORS.length < 2) {
    METEOR_CD = 3.4 + Math.random() * 5.2;
    const th = Math.random() * Math.PI * 2, ph = (Math.random() - 0.3) * 1.1, r = 340 + Math.random() * 180;
    const p0 = [Math.cos(ph) * Math.cos(th) * r, Math.sin(ph) * r, Math.cos(ph) * Math.sin(th) * r];
    const tx = -Math.sin(th) + (Math.random() - 0.5) * 0.4, ty = -0.35 - Math.random() * 0.45, tz = Math.cos(th) + (Math.random() - 0.5) * 0.4;
    const l = Math.hypot(tx, ty, tz) || 1, spd = 160 + Math.random() * 110;
    METEORS.push({ p: p0, v: [(tx / l) * spd, (ty / l) * spd, (tz / l) * spd], t: 0, dur: 0.72 + Math.random() * 0.45, warm: Math.random() < 0.35 });
  }
  const segs = [];
  for (let k = METEORS.length - 1; k >= 0; k--) {
    const m = METEORS[k];
    m.t += dt;
    if (m.t >= m.dur) { METEORS.splice(k, 1); continue; }
    const u = m.t / m.dur, fade = Math.sin(u * Math.PI);
    const hx = m.p[0] + m.v[0] * m.t, hy = m.p[1] + m.v[1] * m.t, hz = m.p[2] + m.v[2] * m.t;
    const tail = 0.16 + 0.12 * fade;
    const tx = hx - m.v[0] * tail, ty = hy - m.v[1] * tail, tz = hz - m.v[2] * tail;
    const hc = m.warm ? [1, 0.9, 0.7, 0.9 * fade] : [0.75, 0.98, 1, 0.9 * fade];
    segs.push({ a: [tx, ty, tz], b: [hx, hy, hz], c: [hc[0], hc[1], hc[2], 0], c2: hc, w: 2.1, f: 0 });
  }
  L_METEOR.set(segs);
  L_METEOR.alpha = segs.length ? 1 : 0;
}

function initGL() {
  if (!gl) return false;
  P_SKY = program(SH.fullV, SH.skyF); P_NEB = program(SH.nebV, SH.nebF);
  P_PT = program(SH.ptV, SH.ptF); P_RING = program(SH.ptV, SH.ringF);
  P_LN = program(SH.lnV, SH.lnF); P_QD = program(SH.qdV, SH.qdF);
  P_DOWN = program(SH.fullV, SH.downF); P_UP = program(SH.fullV, SH.upF); P_OUT = program(SH.fullV, SH.outF);
  LineLayer.quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, LineLayer.quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  // one triangle that covers the screen; its attribute sits at location 0 in every full-screen program
  fullVAO = gl.createVertexArray(); gl.bindVertexArray(fullVAO);
  const bb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  qdVAO = gl.createVertexArray(); gl.bindVertexArray(qdVAO);
  const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(P_QD.a.aUV); gl.vertexAttribPointer(P_QD.a.aUV, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  MOV = new PointSet(N, P_PT); USR = new PointSet(USERS.length, P_PT); RINGS = new PointSet(96, P_RING); RINGS.count = 0;
  // far background stars, thicker along the band of the sky
  STARS = new PointSet(2600, P_PT);
  const bn = [0.28, 0.9, -0.33], bl = Math.hypot(...bn);
  for (let k = 0; k < STARS.n; k++) {
    let d;
    for (let tries = 0; tries < 12; tries++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      d = [s * Math.cos(th), u, s * Math.sin(th)];
      const b = (d[0] * bn[0] + d[1] * bn[1] + d[2] * bn[2]) / bl;
      if (Math.random() < 0.22 + 0.9 * Math.exp(-((b * 3) ** 2))) break;
    }
    const r = 520 + Math.random() * 300, w = Math.random();
    STARS.pos.set(d.map((v) => v * r), k * 3);
    STARS.col.set(w < 0.2 ? [1, 0.82, 0.68] : w < 0.5 ? [0.72, 0.9, 1] : [0.9, 0.97, 1], k * 3);
    STARS.size[k] = 0.8 + Math.random() ** 4 * 4.2; STARS.alpha[k] = 0.1 + Math.random() ** 2 * 0.55;
  }
  ['aPos', 'aCol', 'aSize', 'aAlpha'].forEach((a) => STARS.push(a));
  L_DECOR = new LineLayer(); L_LINK = new LineLayer(); L_REC = new LineLayer(); L_PATH = new LineLayer(); L_METEOR = new LineLayer();
  gl.disable(gl.DEPTH_TEST);
  resize();
  let late = 0;
  addEventListener('resize', () => { resize(); clearTimeout(late); late = setTimeout(() => { if (FLAT.has(S.view) && !S.sel && !S.path && !S.duel) flyTo(viewCam(S.view), 0.7); }, 350); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); toast('Card đồ họa vừa bị ngắt. Đang chờ khôi phục hoặc hãy tải lại trang.', 8000); });
  canvas.addEventListener('webglcontextrestored', () => { toast('Card đồ họa đã khôi phục. Đang tải lại khung hình…', 3000); setTimeout(() => location.reload(), 600); });
  return true;
}

// soft coloured clouds around each constellation
function initNebula(centers) {
  const d = [];
  centers.forEach(({ p, c }, k) => {
    for (let j = 0; j < 5; j++) {
      const q = (n) => rnd(k * 31 + j * 7 + 3, n) - 0.5;
      d.push(p[0] + q(41) * 17, p[1] + q(42) * 9, p[2] + q(43) * 17, 14 + rnd(k * 13 + j, 44) * 12, c[0], c[1], c[2], rnd(k * 17 + j, 45));
    }
  });
  NEB.vao = gl.createVertexArray(); NEB.count = d.length / 8;
  gl.bindVertexArray(NEB.vao);
  const q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(P_NEB.a.aQ); gl.vertexAttribPointer(P_NEB.a.aQ, 2, gl.FLOAT, false, 0, 0);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
  for (const [name, off] of [['aC', 0], ['aCol', 16]]) {
    const loc = P_NEB.a[name];
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(loc, 1);
  }
  gl.bindVertexArray(null);
}

function loadMatrixTexture() {
  const inline = document.getElementById('data-matrix');
  const img = new Image();
  img.onload = () => {
    matTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, matTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
    texParams();
  };
  img.src = inline ? inline.textContent.trim() : 'data/matrix.png';
}
function texParams() {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

// ============================================================ picture quality: lowered by itself when the computer cannot keep up
const QLT = { pref: 'auto', level: 2, t: 0, n: 0, bad: 0 };
const QUALITY = [{ cap: 0.8, bloom: 0, neb: false }, { cap: 1, bloom: 4, neb: true }, { cap: 1.75, bloom: 5, neb: true }];
function setQuality(pref) {
  QLT.pref = pref; QLT.level = pref === 'low' ? 0 : 2; QLT.t = QLT.n = QLT.bad = 0;
  store.set('quality', pref); resize();
}
function watchFrames(dt) {
  if (QLT.pref !== 'auto' || document.hidden || dt > 0.6) return;
  QLT.t += dt; QLT.n++;
  if (QLT.t < 1.6) return;
  const fps = QLT.n / QLT.t;
  QLT.t = QLT.n = 0;
  if (fps >= 27) { QLT.bad = 0; return; }
  if (QLT.level > 0 && ++QLT.bad >= 2) { QLT.level--; QLT.bad = 0; resize(); }
}

// ============================================================ render targets
const RT = { scene: null, soft: null, down: [] };
function makeRT(w, h) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  const tex = gl.createTexture(), fb = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (HDR) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  texParams();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok && HDR) { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); HDR = false; return makeRT(w, h); }
  return { tex, fb, w, h };
}
function resize(pr) {
  const q = QUALITY[QLT.level], dpr = window.devicePixelRatio || 1;
  W = innerWidth; H = innerHeight;
  PR = pr || (QLT.level === 0 ? Math.min(dpr, 1) * q.cap : Math.min(dpr, q.cap));
  canvas.width = Math.max(2, Math.round(W * PR)); canvas.height = Math.max(2, Math.round(H * PR));
  for (const t of [RT.scene, RT.soft, ...RT.down]) if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
  RT.scene = makeRT(canvas.width, canvas.height);
  RT.soft = makeRT(canvas.width / 4, canvas.height / 4);
  RT.down = [];
  for (let k = 1; k <= q.bloom; k++) RT.down.push(makeRT(canvas.width / 2 ** k, canvas.height / 2 ** k));
  const o = $('#qOut');
  if (o) { o.textContent = ['nhẹ', 'vừa', 'cao'][QLT.level]; $$('#qMode button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.q === QLT.pref))); }
}

// ============================================================ camera
const CAM = { t: [0, 0, 0], yaw: 0.75, pitch: 0.42, dist: 104, fov: 0.82, fly: null, spin: true, idle: 0, vy: 0, vp: 0, off: 0, lift: 0, keys: new Set(), ride: null };
let VP = new Float32Array(16), EYE = [0, 0, 100], SCALE = 1, AX = { r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, -1] };
function camEye() {
  const cp = Math.cos(CAM.pitch);
  return [CAM.t[0] + CAM.dist * cp * Math.sin(CAM.yaw), CAM.t[1] + CAM.dist * Math.sin(CAM.pitch), CAM.t[2] + CAM.dist * cp * Math.cos(CAM.yaw)];
}
function flyTo(to, dur = 1.6) {
  CAM.ride = null;
  const from = { t: [...CAM.t], yaw: CAM.yaw, pitch: CAM.pitch, dist: CAM.dist };
  const goal = { t: to.t ? [...to.t] : from.t, yaw: to.yaw ?? from.yaw, pitch: to.pitch ?? from.pitch, dist: to.dist ?? from.dist };
  let dy = (goal.yaw - from.yaw) % (Math.PI * 2);
  if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2;
  goal.yaw = from.yaw + dy;
  CAM.fly = { from, goal, t0: performance.now(), dur: REDUCED ? 0.01 : dur * 1000 };
}
// ride the camera along a list of points, resting a moment at each one; onStop(k) fires as it reaches stop k
function rideAlong(points, dist, onStop, leg = 1700, rest = 900) {
  CAM.fly = null;
  CAM.ride = { points, dist, onStop, leg: REDUCED ? 1 : leg, rest, k: 0, t0: performance.now(), from: { t: [...CAM.t], dist: CAM.dist }, told: -1 };
}
function stepCamera(dt, now) {
  if (CAM.ride) {
    const r = CAM.ride, el = now - r.t0, k = ease(clamp(el / r.leg, 0, 1)), a = r.k ? r.points[r.k - 1] : r.from.t, b = r.points[r.k];
    CAM.t = a.map((v, j) => lerp(v, b[j], k));
    CAM.dist = Math.exp(lerp(Math.log(r.k ? r.dist : r.from.dist), Math.log(r.dist), k));
    CAM.yaw += dt * 0.12;
    if (k >= 0.92 && r.told < r.k) { r.told = r.k; r.onStop && r.onStop(r.k); }
    if (el > r.leg + r.rest) { if (r.k < r.points.length - 1) { r.k++; r.t0 = now; } else CAM.ride = null; }
  } else if (CAM.fly) {
    const f = CAM.fly, k = ease(clamp((now - f.t0) / f.dur, 0, 1));
    CAM.t = f.from.t.map((v, j) => lerp(v, f.goal.t[j], k));
    CAM.yaw = lerp(f.from.yaw, f.goal.yaw, k); CAM.pitch = lerp(f.from.pitch, f.goal.pitch, k);
    CAM.dist = Math.exp(lerp(Math.log(f.from.dist), Math.log(f.goal.dist), k));
    if (k >= 1) CAM.fly = null;
  } else {
    CAM.yaw += CAM.vy; CAM.pitch = clamp(CAM.pitch + CAM.vp, -1.45, 1.45);
    CAM.vy *= 0.9; CAM.vp *= 0.9;
    CAM.idle += dt;
    if (CAM.spin && !REDUCED && CAM.idle > (document.body.classList.contains('hero') ? 0 : 4) && !DRAG.on) CAM.yaw += dt * 0.035 * Math.min(1, (CAM.idle - 3) / 3 + 0.4);
  }
  // free flight with W A S D, Q and E
  if (CAM.keys.size) {
    const v = Math.max(12, CAM.dist * 0.55) * dt, m = [0, 0, 0], add = (ax, s) => { for (let j = 0; j < 3; j++) m[j] += ax[j] * s; };
    if (CAM.keys.has('w')) add(AX.f, v); if (CAM.keys.has('s')) add(AX.f, -v);
    if (CAM.keys.has('d')) add(AX.r, v); if (CAM.keys.has('a')) add(AX.r, -v);
    if (CAM.keys.has('e')) m[1] += v; if (CAM.keys.has('q')) m[1] -= v;
    CAM.t = CAM.t.map((x, j) => clamp(x + m[j], -160, 160)); CAM.idle = 0; CAM.fly = null; CAM.ride = null;
  }
  setView(dt);
}
function sceneShift() {               // how far right of centre the scene sits, so panels and captions do not cover it (CSS px)
  if (W <= 860 || CAM.photo) return 0;
  const b = document.body.classList;
  if (b.contains('hero')) return W * 0.2;
  if (b.contains('bare')) return 0;
  const f = freeArea(), top = ABOVE && FLAT.has(S.view) && b.contains('touring'), c = ((top ? 8 : f[0]) + f[2]) / 2 - W / 2;
  return b.contains('touring') && !FLAT.has(S.view) && !(S.sel || S.path || S.duel || mine()) ? c * 0.75 : c;
}
function sceneLift() {                // on small screens panels cover the bottom, so the scene moves up (clip units)
  const b = document.body.classList;
  if (W > 860 || CAM.photo || b.contains('bare')) return 0;
  if (b.contains('hero')) return 0.3;
  const f = freeArea();
  return clamp(1 - (f[1] + f[3]) / H, -0.8, 0.8);
}
function setView(dt) {
  EYE = camEye();
  const asp = canvas.width / canvas.height;
  CAM.off += ((sceneShift() / W) * 2 - CAM.off) * (dt ? 1 - Math.exp(-dt * 5) : 1);
  const P = M4.persp(CAM.fov, asp, 0.5, 3000), V = M4.look(EYE, CAM.t, [0, 1, 0]);
  P[8] -= CAM.off;
  CAM.lift += (sceneLift() - CAM.lift) * (dt ? 1 - Math.exp(-dt * 5) : 1); P[9] -= CAM.lift;
  VP = M4.mul(P, V);
  AX = { r: [V[0], V[4], V[8]], u: [V[1], V[5], V[9]], f: [-V[2], -V[6], -V[10]] };
  SCALE = canvas.height / (2 * Math.tan(CAM.fov / 2));
}
// world -> CSS pixels; returns null when behind the camera
function toScreen(x, y, z) {
  const m = VP, w = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (w < 0.5) return null;
  return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5 + 0.5)) * H, w];
}

// ============================================================ frame
let TIME = 0;
const FOG_VIEWS = new Set(['galaxy', 'history', 'audience', 'train']);
function target(t) { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height); }
function full() { gl.bindVertexArray(fullVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); }
function tex(unit, t, loc) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); }
function render(now) {
  TIME = now / 1000;
  // 1. sky and nebula, small and soft
  target(RT.soft);
  gl.disable(gl.BLEND);
  gl.useProgram(P_SKY.p);
  const ty = Math.tan(CAM.fov / 2);
  gl.uniform3fv(P_SKY.u.uRt, AX.r); gl.uniform3fv(P_SKY.u.uUp, AX.u); gl.uniform3fv(P_SKY.u.uFw, AX.f);
  gl.uniform2f(P_SKY.u.uTan, ty * canvas.width / canvas.height, ty);
  full();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  if (NEB.vao && NEB.alpha > 0.004 && QUALITY[QLT.level].neb) {
    gl.useProgram(P_NEB.p);
    gl.uniformMatrix4fv(P_NEB.u.uVP, false, VP); gl.uniform3fv(P_NEB.u.uRt, AX.r); gl.uniform3fv(P_NEB.u.uUp, AX.u);
    gl.uniform1f(P_NEB.u.uAlpha, NEB.alpha * 0.2); gl.uniform1f(P_NEB.u.uTime, TIME);
    gl.bindVertexArray(NEB.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, NEB.count);
  }
  // 2. stars, matrix, lines and rings, added together in high dynamic range
  target(RT.scene);
  gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  const P = P_PT.u;
  gl.useProgram(P_PT.p);
  gl.uniformMatrix4fv(P.uVP, false, VP); gl.uniform1f(P.uScale, SCALE); gl.uniform1f(P.uTime, TIME);
  gl.uniform1f(P.uMin, 1.0 * Math.max(PR, 1)); gl.uniform1f(P.uMax, 4.5 * PR); gl.uniform1f(P.uFlare, 0); gl.uniform1f(P.uBoost, 0); gl.uniform3f(P.uFog, 0, 1, 0);
  STARS.draw();
  if (matTex && QUAD.alpha > 0.003) {
    gl.useProgram(P_QD.p);
    gl.uniformMatrix4fv(P_QD.u.uVP, false, VP); gl.uniform3fv(P_QD.u.uC, QUAD.c); gl.uniform2fv(P_QD.u.uS, QUAD.s); gl.uniform1f(P_QD.u.uAlpha, QUAD.alpha);
    tex(0, matTex, P_QD.u.uTex);
    gl.bindVertexArray(qdVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  gl.useProgram(P_LN.p);
  gl.uniformMatrix4fv(P_LN.u.uVP, false, VP); gl.uniform2f(P_LN.u.uRes, canvas.width, canvas.height); gl.uniform1f(P_LN.u.uTime, TIME); gl.uniform1f(P_LN.u.uPR, PR);
  L_METEOR.draw(); L_DECOR.draw(); L_REC.draw(); L_LINK.draw(); L_PATH.draw();
  gl.useProgram(P_PT.p);
  gl.uniform1f(P.uMin, 1.4 * PR); gl.uniform1f(P.uMax, 22.0 * PR);
  gl.uniform1f(P.uFlare, S.view === 'galaxy' || S.view === 'history' ? 1 : 0);
  const boost = ['galaxy', 'genres', 'timeline', 'popularity'].includes(S.view) ? clamp((56 - CAM.dist) / 36, 0, 1) : 0;
  gl.uniform1f(P.uBoost, boost);
  gl.uniform3f(P.uFog, CAM.dist * 0.75, CAM.dist * 1.75, FOG_VIEWS.has(S.view) ? 0.62 : 0);
  MOV.draw();
  gl.uniform1f(P.uFlare, 0); gl.uniform1f(P.uBoost, 0); USR.draw();
  if (RINGS.count) {
    gl.useProgram(P_RING.p);
    const R = P_RING.u;
    gl.uniformMatrix4fv(R.uVP, false, VP); gl.uniform1f(R.uScale, SCALE); gl.uniform1f(R.uTime, TIME);
    gl.uniform1f(R.uMin, 16.0 * PR); gl.uniform1f(R.uMax, 88.0 * PR); gl.uniform1f(R.uFlare, 0); gl.uniform1f(R.uBoost, 0); gl.uniform3f(R.uFog, 0, 1, 0);
    RINGS.draw(RINGS.count);
  }
  // 3. bloom: shrink step by step, then add the levels back together from the smallest up
  const D = RT.down;
  if (D.length) {
    gl.disable(gl.BLEND);
    gl.useProgram(P_DOWN.p);
    let src = RT.scene;
    D.forEach((t, k) => { target(t); tex(0, src.tex, P_DOWN.u.uT); gl.uniform2f(P_DOWN.u.uPx, 1 / src.w, 1 / src.h); gl.uniform1f(P_DOWN.u.uCap, k ? 64 : 5); full(); src = t; });
    gl.enable(gl.BLEND);
    gl.useProgram(P_UP.p);
    for (let k = D.length - 1; k > 0; k--) { target(D[k - 1]); tex(0, D[k].tex, P_UP.u.uT); gl.uniform2f(P_UP.u.uPx, 1 / D[k].w, 1 / D[k].h); gl.uniform1f(P_UP.u.uGain, 0.85); full(); }
  }
  // 4. everything to the screen
  target(null);
  gl.disable(gl.BLEND);
  gl.useProgram(P_OUT.p);
  tex(0, RT.scene.tex, P_OUT.u.uScene); tex(1, RT.soft.tex, P_OUT.u.uSoft); tex(2, D.length ? D[0].tex : RT.soft.tex, P_OUT.u.uBloom);
  gl.uniform1f(P_OUT.u.uGlow, D.length ? 0.55 : 0); gl.uniform1f(P_OUT.u.uTime, TIME);
  full();
}
