/* Locally bundled MIT-licensed Kubai Icons subset.
 * Source: https://github.com/kubai087/kubai-icons/tree/2289b1f846f9973f4b3f2274e615e0f951757401
 * Only MIT-covered icon definitions and packages/core/src/ are included.
 *
 * MIT License
 * 
 * Copyright (c) 2026 Kubai087 and the Kubai Icons contributors
 * 
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * 
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * 
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

// Upstream: packages/core/src/color.js
const k_packages_core_src_color_js = (() => {
// Colour derivation. Every colour in an icon is written against the reference blue
// #5393FF and moved to the chosen accent by its relative lightness.

const REF = [83, 147, 255];
const hex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Exact tint: moves a reference colour to the accent `sel` (an [r, g, b] array). */
function tint(src, sel) {
  const s = rgb(src);
  return hex([0, 1, 2].map((i) => {
    const amt = i === 2 ? (s[0] - REF[0]) / (255 - REF[0]) : (s[i] - REF[i]) / (255 - REF[i]);
    return amt >= 0 ? sel[i] + (255 - sel[i]) * amt : sel[i] * (1 + amt);
  }));
}
/** Lifts a colour toward white by k. */
const soften = (h, k) => hex(rgb(h).map((v) => v + (255 - v) * k));
/** Pulls a colour toward its own grey by `sat`, then darkens it by `dark`. */
const mute = (h, sat, dark) => {
  const c = rgb(h), g = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  return hex(c.map((v) => (v + (g - v) * sat) * (1 - dark)));
};
/** Outlines and deep marks follow the edge colour; lighter colours follow the fill. */
const usesEdge = (src) => rgb(src)[0] <= REF[0];

// ---------- CSS form ----------
// The same rule written as color-mix() over CSS custom properties, so one markup string
// takes any accent from `color` (currentColor) without script. The red and green amounts
// of each reference colour differ by a few hundredths; their mean is used.
const CSS_FILL = 'var(--ki-c,currentColor)';
const CSS_EDGE = 'var(--ki-e,var(--ki-c,currentColor))';
const CSS_WHITE = 'var(--ki-w,#fff)';
const pct = (n) => `${+(n * 100).toFixed(1)}%`;
function cssTint(src, base) {
  const s = rgb(src);
  const amt = ((s[0] - REF[0]) / (255 - REF[0]) + (s[1] - REF[1]) / (255 - REF[1])) / 2;
  if (Math.abs(amt) < 0.005) return base;
  return amt > 0 ? `color-mix(in srgb,${base} ${pct(1 - amt)},#fff)` : `color-mix(in srgb,${base} ${pct(1 + amt)},#000)`;
}

/**
 * A drop shadow's filter primitives in the form design tools read as a shadow effect.
 * The colour has to be a plain hex value, so it suits exported files and not live icons.
 */
function portableShadow(color, opacity) {
  const [r, g, b] = rgb(color).map((v) => +(v / 255).toFixed(4));
  return '<feFlood flood-opacity="0" result="BackgroundImageFix"/>'
    + '<feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>'
    + '<feOffset dy="2"/><feGaussianBlur stdDeviation="2"/><feComposite in2="hardAlpha" operator="out"/>'
    + `<feColorMatrix type="matrix" values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 ${opacity} 0"/>`
    + '<feBlend in2="BackgroundImageFix" mode="normal" result="shadow"/>'
    + '<feBlend in="SourceGraphic" in2="shadow" mode="normal"/>';
}

/**
 * Variants as CSS custom properties, which inherit: set on an element, they reach every
 * icon inside it. `soft` is the clear look: fills lifted toward white, outlines a step
 * deeper, white marks turned deep. `color` is the default look, and undoes an inherited one.
 */
const VARIANTS = {
  color: { '--ki-c': 'initial', '--ki-e': 'initial', '--ki-w': 'initial', '--ki-l': 'initial' },
  soft: {
    '--ki-c': 'color-mix(in srgb,currentColor 90%,#fff)',
    '--ki-e': 'color-mix(in srgb,currentColor 84%,#000)',
    '--ki-w': 'color-mix(in srgb,currentColor 65%,#000)',
    '--ki-l': '72%'
  }
};

/** Resolved colours for one accent and variant, for static export. */
function palette(accent = '#5393FF', variant = 'color') {
  if (variant === 'soft') return { c: soften(accent, 0.1), e: mute(accent, 0, 0.16), deep: true };
  return { c: accent, e: accent, deep: false };
}
return { REF, hex, rgb, tint, soften, mute, usesEdge, CSS_FILL, CSS_EDGE, CSS_WHITE, cssTint, portableShadow, VARIANTS, palette };
})();

// Upstream: packages/core/src/motion.js
const k_packages_core_src_motion_js = (() => {
// Motion: 460ms on cubic-bezier(.22, 1, .36, 1), every number interpolated on its own.

function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      if (Math.abs(e) < 1e-5) break;
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return sy(t);
  };
}
const EASE = bezier(0.22, 1, 0.36, 1);
const DURATION = 460;

/** Interpolates numbers, arrays and objects of numbers from a to b. */
function interp(a, b, t) {
  if (typeof b === 'number') return typeof a === 'number' ? a + (b - a) * t : b;
  if (Array.isArray(b)) return b.map((v, i) => interp(a ? a[i] : v, v, t));
  if (b && typeof b === 'object') {
    const o = {};
    for (const k in b) o[k] = interp(a ? a[k] : undefined, b[k], t);
    return o;
  }
  return b;
}

let table;
/** Inverse of EASE: the share of the motion's time that has passed when the curve reads y. */
function unease(y) {
  if (y <= 0) return 0;
  if (y >= 1) return 1;
  table = table || Array.from({ length: 129 }, (_, i) => EASE(i / 128));
  let lo = 0, hi = 128;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (table[m] < y) lo = m; else hi = m;
  }
  return (lo + (y - table[lo]) / (table[hi] - table[lo])) / 128;
}

/**
 * Key of the phase the runtime publishes while it calls draw(): { out, e }, with `out` true
 * on the way back to rest and `e` the eased progress of the current motion. It lives on
 * globalThis because each icon bundle may carry its own copy of the authoring kit.
 */
const PHASE = Symbol.for('kubai-icons.phase');
return { bezier, EASE, DURATION, interp, unease, PHASE };
})();

// Upstream: packages/core/src/kit.js
const k_packages_core_src_kit_js = (() => {
// Authoring kit for Kubai Icons: the geometry helpers, fill radii and attribute
// shorthands every icon definition uses. Icon modules import from here; the runtime
// needs only the parts that an icon's draw() calls.
//
// Canvas: viewBox 0 -2 31 29, centre (15.5, 12.5). Keylines (fills; outside outlines add
// 1 all round): circle Ø23, square 20.6, landscape 23×18.4, portrait 18.4×23.
const { unease, PHASE } = k_packages_core_src_motion_js;

/** Fill radius of a body. With the 1-unit outside outline the visible corner is 3.2. */
const KR = 2.2;
/** Fill radius of white content inside a body. */
const CR = 1.2;
/** The clock rests at 10:08, the pose that reads as a clock at any size. */
const CLOCK_MINUTES = 10 * 60 + 8;

/** Rounds to three decimals so path data stays short and stable. */
const f = (n) => +n.toFixed(3);
const clamp01 = (n) => Math.max(0, Math.min(1, n));

// ---------- Attribute shorthands ----------
/** Outside outline: a 2-wide stroke masked by its own shape, so 1 unit shows outside. */
const OL = 'class="ol" data-t="stroke:#5393FF"';
/** Light content line, 1.6 wide. */
const LINE = 'class="ln" data-t="stroke:#D3E2FC"';
/** Accent content line, 1.6 wide. */
const ACC = 'class="ln" data-t="stroke:#5393FF"';
/** Deep mark fill. */
const DEEP = 'data-t="fill:#2F6FE0"';
/** Deep mark stroke. */
const DEEPS = 'data-t="stroke:#2F6FE0"';
/** A lighter mark, for the lower of two overlapping marks. */
const SOFT = 'data-t="fill:#89B5FF"';
const SOFTS = 'data-t="stroke:#89B5FF"';
/** White mark on a mid-tone body; soft variants turn it deep. */
const WHITE = 'fill="#fff" data-w="fill"';
const WHITES = 'stroke="#fff" data-w="stroke"';

// ---------- Geometry ----------
/** Corner points of a rectangle, clockwise. */
const R = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/**
 * Rounded polygon. `r` is one radius or one per corner; `full` lets a corner use a whole
 * edge when its neighbour on that edge is small.
 */
function rp(pts, r, full) {
  const n = pts.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const v = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const ri = Array.isArray(r) ? r[i] : r;
    const la = Math.hypot(a[0] - v[0], a[1] - v[1]) || 1e-6;
    const lb = Math.hypot(b[0] - v[0], b[1] - v[1]) || 1e-6;
    const lim = full ? 1 : 0.5;
    const k1 = Math.min(ri, la * lim) / la, k2 = Math.min(ri, lb * lim) / lb;
    d += (i ? 'L' : 'M') + f(v[0] + (a[0] - v[0]) * k1) + ' ' + f(v[1] + (a[1] - v[1]) * k1)
      + 'Q' + f(v[0]) + ' ' + f(v[1]) + ' ' + f(v[0] + (b[0] - v[0]) * k2) + ' ' + f(v[1] + (b[1] - v[1]) * k2);
  }
  return d + 'Z';
}
/** Rounded rectangle, clockwise. */
const rr = (x, y, w, h, r) => rp(R(x, y, w, h), r);
/** Circle, counter-clockwise: overlapping it with a clockwise shape in one path punches a hole. */
const circ = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)}Z`;
/** Ellipse, counter-clockwise. */
const ellipse = (cx, cy, rx, ry) => `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)}Z`;
/** Open polyline through the points. */
const poly = (pts) => 'M' + pts.map((p) => f(p[0]) + ' ' + f(p[1])).join('L');
/** Content lines 3 apart, starting at (x, y), one per width. */
const lines = (x, y, widths) => widths.map((w, i) => `M${f(x)} ${f(y + i * 3)}H${f(x + w)}`).join('');

/** Five-pointed star centred on the origin. */
function star(r1, r2, points = 5) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / points, r = i % 2 ? r2 : r1;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return rp(pts, 0.2);
}
/** Gear centred on (cx, cy). */
function gear(teeth, rOut, rIn, cx = 15.5, cy = 12.5) {
  const pts = [], step = 360 / teeth, rad = (d) => d * Math.PI / 180;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    [[rIn, a - step * 0.3], [rOut, a - step * 0.17], [rOut, a + step * 0.17], [rIn, a + step * 0.3]].forEach(([r, d]) => {
      pts.push([cx + r * Math.sin(rad(d)), cy - r * Math.cos(rad(d))]);
    });
  }
  return rp(pts, 0.8);
}
/** Upper intersection of two circles given as [cx, cy, r]. */
function cross(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
  const l = (a[2] * a[2] - b[2] * b[2] + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a[2] * a[2] - l * l));
  const mx = a[0] + dx * l / d, my = a[1] + dy * l / d;
  const p1 = [mx + h * dy / d, my - h * dx / d], p2 = [mx - h * dy / d, my + h * dx / d];
  return p1[1] < p2[1] ? p1 : p2;
}
/** Arc command along circle c ([cx, cy, r]) from one point to another, clockwise. */
function arc(c, from, to) {
  let dl = Math.atan2(to[1] - c[1], to[0] - c[0]) - Math.atan2(from[1] - c[1], from[0] - c[0]);
  while (dl < 0) dl += Math.PI * 2;
  return `A${f(c[2])} ${f(c[2])} 0 ${dl > Math.PI ? 1 : 0} 1 ${f(to[0])} ${f(to[1])}`;
}
/** Cloud from a left, top and right circle, each [cx, cy, r], with a flat bottom. */
function cloud(L, T, Rc) {
  const s = [L[0], L[1] + L[2]], i1 = cross(L, T), i2 = cross(T, Rc), e = [Rc[0], Rc[1] + Rc[2]];
  return `M${f(s[0])} ${f(s[1])}${arc(L, s, i1)}${arc(T, i1, i2)}${arc(Rc, i2, e)}Z`;
}
/**
 * The part of a round shape below y=c: left side on circle A, right side on circle B,
 * flat bottom between their lowest points, top corners rounded by rc like a front panel.
 */
function frontPiece(A, B, c, rc) {
  const xl = A[0] - Math.sqrt(A[2] ** 2 - (c - A[1]) ** 2), xr = B[0] + Math.sqrt(B[2] ** 2 - (c - B[1]) ** 2);
  const aL = Math.atan2(c - A[1], xl - A[0]) - rc / A[2];
  const aR = Math.atan2(c - B[1], xr - B[0]) + rc / B[2];
  const bL = [A[0] + A[2] * Math.cos(aL), A[1] + A[2] * Math.sin(aL)];
  const bR = [B[0] + B[2] * Math.cos(aR), B[1] + B[2] * Math.sin(aR)];
  return `M${f(xl + rc)} ${f(c)}Q${f(xl)} ${f(c)} ${f(bL[0])} ${f(bL[1])}`
    + `A${f(A[2])} ${f(A[2])} 0 0 0 ${f(A[0])} ${f(A[1] + A[2])}L${f(B[0])} ${f(B[1] + B[2])}`
    + `A${f(B[2])} ${f(B[2])} 0 0 0 ${f(bR[0])} ${f(bR[1])}Q${f(xr)} ${f(c)} ${f(xr - rc)} ${f(c)}Z`;
}
/** Pie slice from the canvas centre: start angle and sweep in degrees, clockwise from north. */
function sector(base, sw, r, cx = 15.5, cy = 12.5) {
  const p = (a) => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)];
  const a = p(base), b = p(base + sw);
  return `M${f(cx)} ${f(cy)}L${f(a[0])} ${f(a[1])}A${r} ${r} 0 ${sw > 180 ? 1 : 0} 1 ${f(b[0])} ${f(b[1])}Z`;
}
/** A capsule ring centred on the origin: outer w×h, wall t (use fill-rule evenodd). */
const capsuleRing = (w, h, t) => rr(-w / 2, -h / 2, w, h, h / 2) + rr(-w / 2 + t, -h / 2 + t, w - 2 * t, h - 2 * t, (h - 2 * t) / 2);
/**
 * An arc of radius r round the origin from angle a0 to a1 (degrees, clockwise) and a solid
 * arrowhead whose base covers the arc's end, so strokes never overlap at the tip.
 */
function arcArrow(a0, a1, r, head = 2.5, len = 3) {
  const rad = (d) => d * Math.PI / 180;
  const pt = (a) => [r * Math.cos(rad(a)), r * Math.sin(rad(a))];
  const s = pt(a0), e = pt(a1);
  const t = [-Math.sin(rad(a1)), Math.cos(rad(a1))], n = [Math.cos(rad(a1)), Math.sin(rad(a1))];
  const tip = [e[0] + t[0] * len, e[1] + t[1] * len];
  const hd = rp([[e[0] + n[0] * head, e[1] + n[1] * head], tip, [e[0] - n[0] * head, e[1] - n[1] * head]], 0.5);
  return { arc: `M${f(s[0])} ${f(s[1])}A${r} ${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} 1 ${f(e[0])} ${f(e[1])}`, head: hd };
}
/**
 * A straight arrow from (x1, y1) to (x2, y2): a shaft ending under a solid head.
 * Returns { shaft, head }: stroke the shaft at 2.2 with round caps, fill the head.
 */
function arrow(x1, y1, x2, y2, head = 3.4, half = 2.9) {
  const d = Math.hypot(x2 - x1, y2 - y1) || 1e-6, ux = (x2 - x1) / d, uy = (y2 - y1) / d;
  const bx = x2 - ux * head, by = y2 - uy * head;
  const hd = rp([[bx - uy * half, by + ux * half], [x2, y2], [bx + uy * half, by - ux * half]], [0.5, 0.6, 0.5]);
  return { shaft: `M${f(x1)} ${f(y1)}L${f(bx + ux * 0.6)} ${f(by + uy * 0.6)}`, head: hd };
}
/** Sets attributes on an element; ignores a missing element. */
const at = (el, o) => { if (el) for (const k in o) el.setAttribute(k, o[k]); };
/** A transform that scales by s about (cx, cy). */
const scaleAt = (s, cx, cy, sy = s) => `translate(${f(cx)} ${f(cy)}) scale(${f(s)} ${f(sy)}) translate(${f(-cx)} ${f(-cy)})`;
/**
 * Evaluates fn(t), a movement that does not run straight from rest to hover: a swing, a
 * pulse, a blink. `o` is the eased progress; fn gets real time from 0 to 1, so the movement
 * fills the whole motion rather than bunching at the start of the curve. On the way back
 * to rest it does not replay: whatever is left of it eases into its rest value.
 */
function wave(o, fn) {
  const m = globalThis[PHASE];
  if (!m) return fn(unease(o));
  if (m.out) {
    const left = 1 - m.e;
    return fn(left > 1e-4 ? unease(Math.min(1, o / left)) : 1) * left + fn(0) * m.e;
  }
  // Hovered again part-way back: the movement starts afresh from the pose on screen.
  return fn(unease(o > m.e + 1e-3 ? m.e : o));
}
const SWING = 0.75, MAX_HALF_TURNS = 3;
/** A damped swing that is 0 at rest and at the end of the hover: amplitude a, k half-turns. */
const rattle = (o, a, k = 3) => wave(o, (t) => a * SWING * (1 - t) * Math.sin(Math.min(k, MAX_HALF_TURNS) * Math.PI * t * t * (3 - 2 * t)));
/**
 * Real time reshaped so a movement comes to rest smoothly: unchanged up to halfway, then
 * slowing to a stop at 1. A wave written as fn(settle(t)) that ends where it started (a
 * pulse, a full swing) no longer arrives at full speed and stops dead.
 */
const settle = (t) => {
  if (t <= 0.5) return t;
  const u = Math.min(t, 1) - 0.5;
  return 0.5 + u + 2 * u * u - 4 * u * u * u;
};
/** A single out-and-back pulse, 0 at rest and at the end of the hover, 1 halfway through. */
const bump = (o) => wave(o, (t) => Math.sin(Math.PI * settle(t)));

/**
 * Declares an icon. Fields:
 * - name: kebab-case English id, unique across the set.
 * - zh: Simplified Chinese label.
 * - category: one of the categories in categories.json.
 * - tags: search terms (English, plus Chinese synonyms when helpful).
 * - variants: badge ids this object takes (see badges/), e.g. ['plus', 'check'].
 * - off: true if a slashed "-off" variant makes sense.
 * - svg(u), target(hover, state), draw(p, E): the layers and the motion.
 * - tap: true when a click toggles `state.active`.
 * - by: contributor GitHub handle.
 * - allow: findings of tools/audit.mjs kept on purpose, each with its reason, e.g.
 *   { leaves: 'the lid lifts clear of the bin' }. Reported apart; they cost no points.
 */
function defineIcon(def) {
  return def;
}
/** Declares a badge: a small supporting mark composed onto a base icon's corner. */
function defineBadge(def) {
  return def;
}
return { KR, CR, CLOCK_MINUTES, f, clamp01, OL, LINE, ACC, DEEP, DEEPS, SOFT, SOFTS, WHITE, WHITES, R, rp, rr, circ, ellipse, poly, lines, star, gear, cross, arc, cloud, frontPiece, sector, capsuleRing, arcArrow, arrow, at, scaleAt, wave, rattle, settle, bump, defineIcon, defineBadge };
})();

// Upstream: packages/core/src/render.js
const k_packages_core_src_render_js = (() => {
// Renders an icon definition to SVG markup without a DOM, so the same code runs in the
// build, on a server and in the browser. An icon's draw() writes attributes through
// setAttribute(), which the light element tree below provides.

const { tint, soften, rgb, hex, usesEdge, cssTint, portableShadow, CSS_FILL, CSS_EDGE, CSS_WHITE } = k_packages_core_src_color_js;
const { interp } = k_packages_core_src_motion_js;
const { f } = k_packages_core_src_kit_js;

const VIEWBOX = '0 -3 31 31';
const FONT = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif";

// ---------- A light element tree ----------
class Node {
  constructor(tag, attrs) { this.tag = tag; this.attrs = attrs; this.children = []; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  removeAttribute(k) { this.attrs.delete(k); }
  get tagName() { return this.tag; }
}

const ATTR = /([:\w-]+)\s*=\s*"([^"]*)"/g;
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** Parses the well-formed SVG fragments icon templates produce. */
function parse(src) {
  const root = new Node('#root', new Map());
  const stack = [root];
  const re = /<(\/?)([\w:-]+)((?:\s+[:\w-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[5] !== undefined) {
      const text = m[5];
      if (text.trim()) top.children.push(unesc(text.trim()));
      continue;
    }
    if (m[1]) {
      if (stack.length < 2 || top.tag !== m[2]) throw new Error(`Unbalanced </${m[2]}> in icon markup`);
      stack.pop();
      continue;
    }
    const attrs = new Map();
    for (const a of m[3].matchAll(ATTR)) attrs.set(a[1], unesc(a[2]));
    const node = new Node(m[2], attrs);
    top.children.push(node);
    if (!m[4]) stack.push(node);
  }
  if (stack.length !== 1) throw new Error(`Unclosed <${stack[stack.length - 1].tag}> in icon markup`);
  return root;
}

function serialize(node) {
  if (typeof node === 'string') return esc(node);
  const attrs = [...node.attrs].map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  if (!node.children.length) return `<${node.tag}${attrs}/>`;
  return `<${node.tag}${attrs}>${node.children.map(serialize).join('')}</${node.tag}>`;
}
const walk = (node, fn) => { for (const c of node.children) if (typeof c !== 'string') { fn(c); walk(c, fn); } };
// Like walk, and passes the tone of the badge an element sits in, if any.
const walkTone = (node, fn, tone) => {
  for (const c of node.children) {
    if (typeof c === 'string') continue;
    const t = c.getAttribute('data-badge') || tone;
    fn(c, t);
    walkTone(c, fn, t);
  }
};

// ---------- Fills and filters ----------
const BAND = 1.2;
/** The `u` helper an icon's svg(u) receives: gradient and filter references, unique ids. */
function makeU(k) {
  const grads = new Map();
  grads.set(`loS-${k}`, [[0, '#93BBFF'], [1, '#7FAEFF']]);
  grads.set(`upS-${k}`, [[0, '#CCDFFF'], [1, '#ADCBFF']]);
  const banded = (kind, h) => {
    const o = f(Math.max(0.5, 1 - BAND / h));
    const id = `${kind}-${k}-${Math.round(o * 1000)}`;
    if (!grads.has(id)) {
      grads.set(id, kind === 'lo'
        ? [[0, '#93BBFF'], [o, '#81B0FF'], [f(o + 0.0001), '#4389FF'], [1, '#97BEFF']]
        : [[0, '#CCDFFF'], [o, '#B2CEFF'], [f(o + 0.0001), '#89B5FF'], [1, '#97BEFF']]);
    }
    return `url(#${id})`;
  };
  const pure = (src) => {
    const id = `pure-${k}-${src.slice(1)}`;
    if (!grads.has(id)) grads.set(id, { pure: src });
    return `url(#${id})`;
  };
  return {
    grads, pure,
    lo: (h) => banded('lo', h), up: (h) => banded('up', h),
    loS: `url(#loS-${k})`, upS: `url(#upS-${k})`,
    sh: `url(#sh-${k})`, hi: `url(#hi-${k})`, id: (n) => `${n}-${k}`
  };
}

/**
 * Colour resolvers. `css` writes color-mix() over custom properties (the accent comes
 * from currentColor); a palette object { c, e, deep } writes exact hex values; 'template'
 * writes tokens that fillTemplate() turns into exact values later.
 */
function painter(paint) {
  if (paint === 'template') {
    return {
      css: false,
      template: true,
      tint: (src, edge, tone) => `{t${src}${tone ? `b${tone}` : edge ? 'e' : 'c'}}`,
      white: '{w}',
      pureTop: (base) => `{p${base}}`
    };
  }
  if (!paint || paint === 'css') {
    return {
      css: true,
      tint: (src, edge, tone) => cssTint(src, tone ? `var(--ki-b,${tone})` : edge ? CSS_EDGE : CSS_FILL),
      white: CSS_WHITE,
      pureTop: (base) => `color-mix(in srgb,${base},#fff var(--ki-l,0%))`,
      shadow: cssTint('#8AB6FF', CSS_FILL)
    };
  }
  const c = rgb(paint.c), e = rgb(paint.e || paint.c);
  return {
    css: false,
    tint: (src, edge, tone) => tint(src, tone ? rgb(paint.b || tone) : edge ? e : c),
    white: paint.deep ? tint('#2F6FE0', e) : '#FFFFFF',
    pureTop: (base) => (paint.deep ? soften(base, 0.72) : base),
    shadow: tint('#8AB6FF', c)
  };
}
// Writes a colour as a presentation attribute (exact) or an inline style (CSS form, since
// presentation attributes do not take var()).
function paintAttr(el, attr, value, css) {
  if (!css) { el.setAttribute(attr, value); return; }
  el.removeAttribute(attr);
  const prev = el.getAttribute('style');
  el.setAttribute('style', (prev ? prev + ';' : '') + `${attr}:${value}`);
}

function defsMarkup(k, grads, P) {
  const stop = (o, color) => P.css ? `<stop offset="${o}" style="stop-color:${color}"/>` : `<stop offset="${o}" stop-color="${color}"/>`;
  const g = [...grads].map(([id, stops]) => {
    if (stops.pure) {
      const base = P.tint(stops.pure, usesEdge(stops.pure));
      return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stop(0, P.pureTop(base))}${stop(1, base)}</linearGradient>`;
    }
    return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => stop(o, P.tint(c, false))).join('')}</linearGradient>`;
  }).join('');
  const liveShadow = `<feGaussianBlur in="SourceAlpha" stdDeviation="2"/><feOffset dy="2" result="o"/>`
    + `<feFlood style="flood-color:${P.shadow}" flood-opacity="0.21"/><feComposite in2="o" operator="in"/>`
    + `<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>`;
  return g
    + `<filter id="sh-${k}" x="-40%" y="-40%" width="180%" height="190%" color-interpolation-filters="sRGB">`
    + (P.css ? liveShadow : P.template ? '{s}' : portableShadow(P.shadow, 0.21)) + `</filter>`
    + `<filter id="hi-${k}" x="-10%" y="-10%" width="120%" height="130%" color-interpolation-filters="sRGB">`
    + `<feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="a"/>`
    + `<feOffset in="a" dy="0.7"/><feGaussianBlur stdDeviation="0.35"/>`
    + `<feComposite in2="a" operator="arithmetic" k2="-1" k3="1"/>`
    + `<feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.5 0"/>`
    + `<feBlend in2="SourceGraphic" mode="overlay"/></filter>`;
}

// ---------- Which shapes get an outline ----------
const hasClass = (el, name) => (el.getAttribute('class') || '').split(/\s+/).includes(name);
const IDENTITY = [1, 0, 0, 1, 0, 0];
const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
];
/** The matrix of an SVG transform attribute. */
function matrixOf(transform) {
  let m = IDENTITY;
  for (const [, name, body] of (transform || '').matchAll(/(\w+)\(([^)]*)\)/g)) {
    const n = body.trim().split(/[\s,]+/).map(Number);
    if (name === 'translate') m = multiply(m, [1, 0, 0, 1, n[0], n[1] || 0]);
    else if (name === 'scale') m = multiply(m, [n[0], 0, 0, n[1] ?? n[0], 0, 0]);
    else if (name === 'matrix') m = multiply(m, n);
    else if (name === 'rotate') {
      const r = n[0] * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), x = n[1] || 0, y = n[2] || 0;
      m = multiply(m, [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]);
    }
  }
  return m;
}
/** Bounding boxes [x0, y0, x1, y1] of each subpath of a path, from its absolute commands. */
function subpathBoxes(d) {
  const boxes = [];
  let b = null, x = 0, y = 0;
  const add = (px, py) => { if (b) { b[0] = Math.min(b[0], px); b[1] = Math.min(b[1], py); b[2] = Math.max(b[2], px); b[3] = Math.max(b[3], py); } };
  for (const [, cmd, body] of d.matchAll(/([MLHVQCA Z])([^MLHVQCAZ]*)/g)) {
    const n = (body.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
    if (cmd === 'M') { b = [n[0], n[1], n[0], n[1]]; boxes.push(b); [x, y] = n; for (let i = 2; i < n.length; i += 2) { add(n[i], n[i + 1]); x = n[i]; y = n[i + 1]; } }
    else if (cmd === 'L') for (let i = 0; i < n.length; i += 2) { add(n[i], n[i + 1]); x = n[i]; y = n[i + 1]; }
    else if (cmd === 'H') for (const v of n) { add(v, y); x = v; }
    else if (cmd === 'V') for (const v of n) { add(x, v); y = v; }
    else if (cmd === 'Q' || cmd === 'C') { const w = cmd === 'Q' ? 4 : 6; for (let i = 0; i + w <= n.length; i += w) { for (let j = 0; j < w; j += 2) add(n[i + j], n[i + j + 1]); x = n[i + w - 2]; y = n[i + w - 1]; } }
    else if (cmd === 'A') for (let i = 0; i + 7 <= n.length; i += 7) {
      const ex = n[i + 5], ey = n[i + 6], mx = (x + ex) / 2, my = (y + ey) / 2;
      add(ex, ey);
      if (n[i + 3]) { add(mx - n[i], my); add(mx + n[i], my); add(mx, my - n[i + 1]); add(mx, my + n[i + 1]); }
      x = ex; y = ey;
    }
  }
  return boxes;
}
/** A path's outline as polylines, one per subpath, with curves and arcs flattened. */
function flatten(d) {
  const rings = [];
  let ring = null, x = 0, y = 0, sx = 0, sy = 0;
  // Straight runs get points along them too, so a shape whose corners all hide under another
  // shape but whose middle shows (a bar between two weights) is not taken as inside it.
  const to = (px, py) => {
    const steps = ring.length ? Math.ceil(Math.hypot(px - x, py - y) / 0.8) : 1;
    for (let k = 1; k < steps; k++) ring.push([x + (px - x) * k / steps, y + (py - y) * k / steps]);
    ring.push([px, py]); x = px; y = py;
  };
  for (const [, cmd, body] of d.matchAll(/([MLHVQCAZ])([^MLHVQCAZ]*)/g)) {
    const n = (body.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
    if (cmd === 'M') { ring = []; rings.push(ring); sx = n[0]; sy = n[1]; to(n[0], n[1]); for (let i = 2; i + 1 < n.length; i += 2) to(n[i], n[i + 1]); }
    else if (!ring) continue;
    else if (cmd === 'L') for (let i = 0; i + 1 < n.length; i += 2) to(n[i], n[i + 1]);
    else if (cmd === 'H') for (const v of n) to(v, y);
    else if (cmd === 'V') for (const v of n) to(x, v);
    else if (cmd === 'Q') for (let i = 0; i + 3 < n.length; i += 4) {
      const x0 = x, y0 = y;
      for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; to(u * u * x0 + 2 * u * t * n[i] + t * t * n[i + 2], u * u * y0 + 2 * u * t * n[i + 1] + t * t * n[i + 3]); }
    } else if (cmd === 'C') for (let i = 0; i + 5 < n.length; i += 6) {
      const x0 = x, y0 = y;
      for (let k = 1; k <= 12; k++) {
        const t = k / 12, u = 1 - t;
        to(u * u * u * x0 + 3 * u * u * t * n[i] + 3 * u * t * t * n[i + 2] + t * t * t * n[i + 4],
          u * u * u * y0 + 3 * u * u * t * n[i + 1] + 3 * u * t * t * n[i + 3] + t * t * t * n[i + 5]);
      }
    } else if (cmd === 'A') for (let i = 0; i + 6 < n.length; i += 7) {
      arcPoints(x, y, n[i], n[i + 1], n[i + 2], n[i + 3], n[i + 4], n[i + 5], n[i + 6]).forEach(([px, py]) => to(px, py));
    } else if (cmd === 'Z') { x = sx; y = sy; }
  }
  return rings.filter((r) => r.length > 1);
}
/** Points along an SVG arc from (x1, y1), by the endpoint-to-centre conversion in the SVG spec. */
function arcPoints(x1, y1, rx, ry, phi, large, sweep, x2, y2) {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x2, y2]];
  rx = Math.abs(rx); ry = Math.abs(ry);
  const a = phi * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = c * dx + sn * dy, yp = -sn * dx + c * dy;
  const lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp, den = rx * rx * yp * yp + ry * ry * xp * xp;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = k * rx * yp / ry, cyp = -k * ry * xp / rx;
  const cx = c * cxp - sn * cyp + (x1 + x2) / 2, cy = sn * cxp + c * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => { const d = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return d; };
  const t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
  let dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
  const steps = Math.max(4, Math.ceil(Math.abs(dt) / (Math.PI / 16))), out = [];
  for (let j = 1; j <= steps; j++) {
    const t = t1 + dt * j / steps;
    out.push([cx + rx * Math.cos(t) * c - ry * Math.sin(t) * sn, cy + rx * Math.cos(t) * sn + ry * Math.sin(t) * c]);
  }
  return out;
}
/** Whether (x, y) is inside the filled rings (nonzero or evenodd), or within tol of an edge, so a
 * shape that shares an edge with another still counts as inside it once both are flattened. */
function insideRings(rings, evenodd, x, y, tol = 0.3) {
  let wind = 0, cross = 0;
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
      const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
      const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2)) : 0;
      if (Math.hypot(x - (ax + t * vx), y - (ay + t * vy)) <= tol) return true;
      if ((ay <= y) !== (by <= y)) {
        const xi = ax + (y - ay) / (by - ay) * vx;
        if (xi > x) { cross++; wind += by > ay ? 1 : -1; }
      }
    }
  }
  return evenodd ? cross % 2 === 1 : wind !== 0;
}
/** Each outlined shape in the tree, in document order: its box, and its outline in canvas space. */
function outlineHulls(tree) {
  const hulls = [];
  const visit = (node, parent) => {
    for (const el of node.children) {
      if (typeof el === 'string') continue;
      const m = multiply(parent, matrixOf(el.getAttribute('transform')));
      if (hasClass(el, 'ol')) {
        const d = el.getAttribute('d') || '';
        const pts = subpathBoxes(d).flatMap(([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]])
          .map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
        const rings = flatten(d).map((r) => r.map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]));
        hulls.push(pts.length ? {
          box: [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))],
          rings, evenodd: el.getAttribute('fill-rule') === 'evenodd'
        } : null);
      }
      visit(el, m);
    }
  };
  visit(tree, IDENTITY);
  return hulls;
}
const area = (b) => (b[2] - b[0]) * (b[3] - b[1]);
const within = (a, b) => a[0] >= b[0] - 0.01 && a[1] >= b[1] - 0.01 && a[2] <= b[2] + 0.01 && a[3] <= b[3] + 0.01;
/**
 * Whether shape h lies inside shape o: its box inside o's box, and every point of the shape
 * inside o's shape too. Boxes alone would let a shape that pokes out of o on a slant, such as
 * a fuselage across a pair of wings, count as inside.
 */
const inside = (h, o) => within(h.box, o.box) && h.rings.every((r) => r.every(([x, y]) => insideRings(o.rings, o.evenodd, x, y)));

const innerCache = new WeakMap();
/**
 * Only an object's silhouette carries an outline. A shape that stays inside a larger
 * outlined shape throughout the hover is told apart by its lighter fill, so it needs none;
 * anything that sticks out, or moves out, keeps its own. Returns the indexes, in document
 * order, of the outlined shapes to leave bare.
 */
function innerOutlines(def, state) {
  let found = innerCache.get(def);
  if (found) return found;
  const tree = parse(def.svg(makeU('x')));
  const E = {};
  walk(tree, (el) => { const n = el.getAttribute('data-n'); if (n) E[n] = el; });
  const rest = def.target(false, state), hover = def.target(true, state);
  found = null;
  for (const k of [0, 0.25, 0.5, 0.75, 1]) {
    def.draw(interp(rest, hover, k), E, {});
    const hulls = outlineHulls(tree);
    const inner = new Set(hulls.flatMap((h, i) => (h && hulls.some((o, j) => j !== i && o && area(o.box) > area(h.box) && inside(h, o)) ? [i] : [])));
    found = found ? new Set([...found].filter((i) => inner.has(i))) : inner;
  }
  innerCache.set(def, found);
  return found;
}

// ---------- Closing the seam under an outline ----------
/** Width of the stroke under a fill; half of it reaches out beneath the 1-unit outline. */
const UNDERLAP = 1;
const paintOf = (el) => el.getAttribute('fill') || /(?:^|;)fill:([^;]+)/.exec(el.getAttribute('style') || '')?.[1];
const seeThrough = (el) => el.getAttribute('opacity') !== null || el.getAttribute('fill-opacity') !== null || /(?:^|;)(?:fill-)?opacity:/.test(el.getAttribute('style') || '');

/**
 * A fill and its outline shade their shared edge separately, so pixels on that edge let the
 * page show through. Each outlined fill gets a stroke of its own paint beneath it, under its
 * shadow and glow so neither changes, which gives the seam something solid to sit on.
 * A fill that can be seen through has none, since its underlap would show.
 */
function closeSeams(tree, outlined, names) {
  const parents = new Map(), order = [];
  const visit = (node) => { for (const c of node.children) if (typeof c !== 'string') { parents.set(c, node); order.push(c); visit(c); } };
  visit(tree);
  const closed = new Set();
  let index = 0;
  for (const outline of outlined) {
    const d = outline.getAttribute('d');
    // A clipped fill is only part of the silhouette, so the search carries on to the whole one.
    const fill = order.slice(0, order.indexOf(outline)).reverse().find((n) => n.getAttribute('d') === d && n.getAttribute('mask') === null && n.getAttribute('clip-path') === null && paintOf(n) && paintOf(n) !== 'none');
    if (!fill || closed.has(fill) || seeThrough(fill)) continue;
    closed.add(fill);
    let top = fill;
    // Climb out of the fill's shadow and glow groups, but never out of a group that moves it
    // (one with a transform, even an empty one, or a name that draw() animates).
    const moves = (g) => g.getAttribute('transform') !== null || g.getAttribute('data-n') !== null;
    while (parents.get(top).tag === 'g' && parents.get(top).getAttribute('filter') && !parents.get(top).getAttribute('clip-path') && !moves(parents.get(top))) top = parents.get(top);
    const attrs = new Map([['d', d], ['fill', 'none'], ['stroke-width', String(UNDERLAP)]]);
    // Joined the way the outline is, the narrower stroke stays inside it even at sharp points.
    if (outline.getAttribute('stroke-linejoin')) attrs.set('stroke-linejoin', outline.getAttribute('stroke-linejoin'));
    if (fill.getAttribute('transform')) attrs.set('transform', fill.getAttribute('transform'));
    if (names) {
      attrs.set('data-under', String(index));
      fill.setAttribute('data-over', String(index++));
    }
    const under = new Node('path', attrs);
    const paint = paintOf(fill);
    if (fill.getAttribute('fill')) under.setAttribute('stroke', paint);
    else under.setAttribute('style', `stroke:${paint}`);
    const siblings = parents.get(top).children;
    siblings.splice(siblings.indexOf(top), 0, under);
  }
}

/**
 * Builds an icon's inner SVG markup (defs and layers; no <svg> wrapper).
 *
 * options:
 * - k: id suffix, unique per icon on the page. '__K__' leaves a placeholder to replace.
 * - hover: render the end of the hover instead of the rest pose.
 * - progress: 0..1 between rest and hover (overrides hover), for frame sheets.
 * - state: tap state passed to target().
 * - paint: 'css' (default), 'template', or { c, e, deep, b } for exact colours (b: badge colour).
 * - names: keep data-n attributes so a runtime can animate the markup (default true).
 */
function renderInner(def, { k = 'k', hover = false, progress, state = {}, paint = 'css', names = true } = {}) {
  const P = painter(paint);
  const u = makeU(k);
  const tree = parse(def.svg(u));
  const E = {};
  walk(tree, (el) => { const n = el.getAttribute('data-n'); if (n) E[n] = el; });
  const p = typeof progress === 'number'
    ? interp(def.target(false, state), def.target(true, state), progress)
    : def.target(Boolean(hover), state);
  def.draw(p, E, {});

  const skip = innerOutlines(def, state);
  let outlineIndex = 0;
  const masks = [], outlined = [];
  walkTone(tree, (el, tone) => {
    if (hasClass(el, 'ol') && skip.has(outlineIndex++)) {
      el.removeAttribute('class');
      el.removeAttribute('data-t');
      el.setAttribute('fill', 'none');
    }
    const cls = el.getAttribute('class');
    if (cls) {
      const list = cls.split(/\s+/);
      if (list.includes('ol')) {
        const id = `ol-${k}-${masks.length}`;
        masks.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="-40" y="-40" width="111" height="109"><rect x="-40" y="-40" width="111" height="109" fill="#fff"/><path d="${esc(el.getAttribute('d') || '')}" fill="#000"${el.getAttribute('fill-rule') ? ` fill-rule="${el.getAttribute('fill-rule')}"` : ''}/></mask>`);
        el.setAttribute('mask', `url(#${id})`);
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke-width', '2');
        outlined.push(el);
      } else if (list.includes('ln')) {
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke-width', '1.6');
        el.setAttribute('stroke-linecap', 'round');
      }
      el.removeAttribute('class');
    }
    if (el.tag === 'text' && !el.getAttribute('font-family')) el.setAttribute('font-family', FONT);
    const t = el.getAttribute('data-t');
    if (t) {
      const [attr, src] = t.split(':');
      paintAttr(el, attr, P.tint(src, usesEdge(src), tone), P.css);
      el.removeAttribute('data-t');
    }
    const w = el.getAttribute('data-w');
    if (w) { paintAttr(el, w, P.white, P.css); el.removeAttribute('data-w'); }
    for (const a of [...el.attrs.keys()]) if (a.startsWith('data-') && !(names && a === 'data-n')) el.removeAttribute(a);
  });
  closeSeams(tree, outlined, names);
  return `<defs>${defsMarkup(k, u.grads, P)}${masks.join('')}</defs>${tree.children.map(serialize).join('')}`;
}

/** A standalone SVG document: exact colours, square canvas with room for the shadow. */
function renderSVG(def, { accent = '#5393FF', variant = 'color', badge, size = 96, pad = 2.5, hover = false, progress, state, k } = {}) {
  const paint = variant === 'soft'
    ? { c: soften(accent, 0.1), e: hex(rgb(accent).map((v) => v * 0.84)), deep: true }
    : { c: accent, e: accent, deep: false };
  if (badge) paint.b = badge;
  const side = 31 + pad * 2, box = [15.5 - side / 2, 12.5 - side / 2, side, side].map(f);
  const inner = renderInner(def, { k: k || `ki-${def.name}${variant === 'soft' ? '-soft' : ''}`, hover, progress, state, paint, names: false });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" width="${size}" height="${size}" fill="none">${inner}</svg>`;
}
return { VIEWBOX, FONT, parse, serialize, makeU, renderInner, renderSVG };
})();

// Upstream: packages/core/src/duotone.js
const k_packages_core_src_duotone_js = (() => {
// The two-tone style (双色面性): solid icons on a 16 grid, a light body with accents in the
// primary colour, and a hover motion that acts out what the icon means. The icons are drawn
// with the kubai-duotone skill and imported into icons-duotone/ as plain layer data
// (tools/duotone-import.mjs); this file turns that data into markup and plays the motion.
//
// Colours follow CSS: the primary is currentColor (set `color`), the light tone is the
// primary at 40% over white unless --kd-b sets another.

const DUO_VIEWBOX = '0 0 16 16';
/** Square icons are drawn on 12 x 12 and scaled up about the centre (the skill's FIT). */
const FIT = { square: 13 / 12 };
const n = (v) => +v.toFixed(3);
const LIGHT = 'var(--kd-b,color-mix(in srgb,currentColor 40%,#fff))';

/**
 * Inner markup of an icon definition { key, layers, moves }. Each layer is { d, tone?, sw?,
 * gap?, part?, clip?, cut?, n }; ids carry the __K__ placeholder. Parts that only show on
 * hover start in their rest pose, so markup rendered on a server never flashes them. With
 * colors: { a, b } the paint is fixed and the parts that exist only for the motion are left out
 * (static files); otherwise the paint follows CSS. colors.light, an opacity, is applied to the
 * light-tone shapes, so both tones can be one colour told apart only by lightness.
 */
function duoMarkup(def, { colors } = {}) {
  const k = FIT[def.key] || 1, id = '__K__';
  const still = Boolean(colors);
  const layers = still ? def.layers.filter((l) => !/^[ca]\d+$/.test(String(l.n))) : def.layers;
  // A badge drawn in the main colour follows --ki-b when it is set (badgeColor), as on the layered icons.
  const paint = (l) => (colors ? (l.tone === 'b' ? colors.b : colors.a) : l.tone === 'b' ? null : l.part === 'badge' ? 'var(--ki-b, currentColor)' : 'currentColor');
  const defs = [];
  const shape = (s, ink, extra = 0, dash = false) => {
    // The light tone is set as a style, so --kd-b and color-mix() resolve per instance.
    const fill = ink === null ? ` style="${s.sw ? 'stroke' : 'fill'}:${LIGHT}"` : '';
    const c = ink ?? '#000';
    if (s.sw) return `<path d="${s.d}" fill="none" stroke="${c}"${fill} stroke-width="${n((s.sw + extra) / k)}" stroke-linecap="round" stroke-linejoin="round"${dash ? ' pathLength="1"' : ''}/>`;
    if (extra) return `<path d="${s.d}" fill="${c}" stroke="${c}" stroke-width="${n(extra / k)}" stroke-linejoin="round"/>`;
    return `<path d="${s.d}" fill="${c}"${fill}/>`;
  };
  const box = 'maskUnits="userSpaceOnUse" x="-2" y="-2" width="20" height="20"><rect x="-2" y="-2" width="20" height="20" fill="#fff"/>';
  const pieces = [];
  const rest = (key) => {
    const p = def.moves?.[key];
    if (still || !p?.rest) return '';
    const v = restOf(p);
    let a = ` transform="${transform(p, v)}"`;
    if (p.rest.a !== undefined) a += ` opacity="${unit(v.a)}"`;
    if (p.rest.w !== undefined) a += ` stroke-dasharray="${unit(v.w)} 2" stroke-opacity="${v.w < 0.01 ? 0 : 1}"`;
    return a;
  };
  const tag = (l, i, svg) => `<g data-l="${l.n ?? i}"${rest(l.n ?? i)}>${svg}</g>`;
  layers.forEach((l, i) => {
    const part = l.part ?? `#${i}`;
    if (l.gap) {
      defs.push(`<mask id="${id}-g${i}" ${box}${tag(l, i, shape(l, '#000', l.gap * 2, true))}</mask>`);
      for (const p of pieces) if (p.part !== part) p.svg = `<g mask="url(#${id}-g${i})">${p.svg}</g>`;
    }
    if (l.clip) defs.push(`<clipPath id="${id}-c${i}" clipPathUnits="userSpaceOnUse"><path d="${l.clip}"/></clipPath>`);
    if (l.cut?.length) defs.push(`<mask id="${id}-x${i}" ${box}${l.cut.map((c) => shape(c, '#000')).join('')}</mask>`);
    const trim = (svg) => {
      if (l.clip) svg = `<g clip-path="url(#${id}-c${i})">${svg}</g>`;
      return l.cut?.length ? `<g mask="url(#${id}-x${i})">${svg}</g>` : svg;
    };
    let piece = shape(l, paint(l), 0, true);
    if (colors?.light !== undefined && l.tone === 'b') {
      // A see-through light shape would let what is under it show through, so it first cuts
      // its own outline out of everything drawn before it.
      piece = piece.replace('<path ', `<path opacity="${colors.light}" `);
      if (pieces.length) defs.push(`<mask id="${id}-o${i}" ${box}${trim(shape(l, '#000'))}</mask>`);
      for (const p of pieces) p.svg = `<g mask="url(#${id}-o${i})">${p.svg}</g>`;
    }
    pieces.push({ part, svg: tag(l, i, trim(piece)) });
  });
  let out = `<g data-l="all"${rest('all')}>${pieces.map((p) => p.svg).join('')}</g>`;
  if (k !== 1) out = `<g transform="translate(8 8) scale(${n(k)}) translate(-8 -8)">${out}</g>`;
  return (defs.length ? `<defs>${defs.join('')}</defs>` : '') + out;
}

/** A built two-tone icon: the same shape as a layered one, with its motion as moves. */
const duo = (name, markup, moves, ms, tone) => ({ name, markup, viewBox: DUO_VIEWBOX, style: 'duotone', moves, ...(ms ? { ms } : {}), ...(tone ? { tone } : {}), tap: false });

// ---------- Motion ----------
// Hover: 480ms on cubic-bezier(.34, 1.56, .64, 1), a small overshoot, to a pose held while
// hovered; leave: 360ms back without overshoot. Keyframed motions spread their keyframes
// evenly and add 110ms for each one after the first. A pose maps x, y (move), r (turn),
// s, sx, sy (scale), a (opacity), w (how much of a stroke is drawn) and o (the point turns and
// scales are about) to a held value or a list of keyframes; rest is the pose at rest.
const DUO_DURATION = 480, DUO_STEP = 110, DUO_BACK = 360;

function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t, sy = (t) => ((ay * t + by) * t + cy) * t, dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) { const e = sx(t) - x; if (Math.abs(e) < 1e-5) break; const d = dx(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
    return sy(t);
  };
}
const EASE = bezier(0.34, 1.56, 0.64, 1), EASE_BACK = bezier(0.33, 1, 0.68, 1);
const REST = { x: 0, y: 0, r: 0, s: 1, sx: 1, sy: 1, a: 1, w: 1 };
const KEYS = Object.keys(REST);
const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const restOf = (p) => ({ ...REST, ...(p.rest || {}) });
function track(from, v, q, ease) {
  const pts = [from, ...(Array.isArray(v) ? v : [v])], m = pts.length - 1;
  if (m === 1) return from + (pts[1] - from) * ease(q);
  // q below 0 would index before the first keyframe and give NaN.
  const kq = Math.min(m - 1e-9, Math.max(0, q * m)), i = Math.floor(kq), t = kq - i;
  return pts[i] + (pts[i + 1] - pts[i]) * (i === m - 1 ? ease(t) : inOut(t));
}
const count = (p) => Math.max(1, ...KEYS.filter((k) => Array.isArray(p[k])).map((k) => p[k].length));
/** How long an icon's hover motion runs, in ms. */
const duoDuration = (ic) => ic.ms ?? DUO_DURATION + DUO_STEP * (Math.max(1, ...Object.values(ic.moves || {}).map(count)) - 1);
function values(p, q, from, on) {
  const r = restOf(p), o = {};
  for (const k of KEYS) if (k in p || (p.rest && k in p.rest)) o[k] = track((from || r)[k] ?? r[k], on ? (k in p ? p[k] : r[k]) : r[k], q, on ? EASE : EASE_BACK);
  return o;
}
const unit = (v) => n(Math.min(1, Math.max(0, v)));
function transform(p, v) {
  const g = (k) => (k in v ? v[k] : REST[k]);
  const [ox, oy] = p.o || [8, 8];
  const s = g('s');
  return `translate(${n(g('x') + ox)} ${n(g('y') + oy)}) rotate(${n(g('r'))}) scale(${n(s * g('sx'))} ${n(s * g('sy'))}) translate(${-ox} ${-oy})`;
}

/**
 * The values of every moving layer t of the way into the hover motion (0 rest, 1 held), as
 * attributes: for rendering a pose without running the motion (previews, tests).
 */
function duoPose(ic, t) {
  const out = {};
  for (const [k, p] of Object.entries(ic.moves || {})) {
    const v = values(p, t, null, true), a = { transform: transform(p, v) };
    if ('a' in v) a.opacity = unit(v.a);
    if ('w' in v) { a['stroke-dasharray'] = `${unit(v.w)} 2`; a['stroke-opacity'] = v.w < 0.01 ? 0 : 1; }
    out[k] = a;
  }
  return out;
}

// The query is kept and its `matches` read on each motion, so a change to the setting takes
// effect at once, without a reload.
let motionQuery = null;
try { motionQuery = matchMedia('(prefers-reduced-motion: reduce)'); } catch { /* not a browser */ }
const reduced = () => Boolean(motionQuery && motionQuery.matches);
// Looked up on each call, so a page or test that replaces them later is followed.
const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(() => fn(Date.now()), 16));
const caf = (id) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Attaches the hover motion to a rendered two-tone <svg>; the same controller as animate(). */
function animateDuotone(svg, ic) {
  const els = Object.keys(ic.moves || {}).map((k) => ({ p: ic.moves[k], list: [...svg.querySelectorAll(`[data-l="${k}"]`)], cur: restOf(ic.moves[k]) }));
  const long = duoDuration(ic);
  let on = false, frame = 0, stopped = false;
  const paint = (el) => {
    const t = transform(el.p, el.cur);
    for (const node of el.list) {
      node.setAttribute('transform', t);
      if ('a' in el.p || el.p.rest?.a !== undefined) node.setAttribute('opacity', unit(el.cur.a));
      // A stroke not yet drawn hides entirely; its round caps would otherwise leave a dot.
      if ('w' in el.p) { node.setAttribute('stroke-dasharray', `${unit(el.cur.w)} 2`); node.setAttribute('stroke-opacity', el.cur.w < 0.01 ? 0 : 1); }
    }
  };
  // Parts that only show on hover start hidden.
  for (const el of els) if (el.p.rest) paint(el);
  const go = (instant) => {
    caf(frame);
    const from = els.map((el) => ({ ...el.cur }));
    if (instant || reduced()) { els.forEach((el, i) => { el.cur = { ...el.cur, ...values(el.p, 1, from[i], on) }; paint(el); }); return; }
    const run = on ? long : DUO_BACK, t0 = now();
    const tick = (t) => {
      if (stopped) return;
      // A frame's timestamp can be a little earlier than t0, which is read when hover changes.
      const q = Math.min(1, Math.max(0, ((typeof t === 'number' ? t : now()) - t0) / run));
      els.forEach((el, i) => { el.cur = { ...el.cur, ...values(el.p, q, from[i], on) }; paint(el); });
      if (q < 1) frame = raf(tick);
    };
    frame = raf(tick);
  };
  return {
    hover(next, instant) { if (Boolean(next) !== on && els.length) { on = Boolean(next); go(instant); } },
    state() {},
    get hovered() { return on; },
    get active() { return false; },
    svg,
    destroy() { stopped = true; caf(frame); }
  };
}
return { DUO_VIEWBOX, duoMarkup, duo, DUO_DURATION, duoDuration, duoPose, animateDuotone };
})();

// Upstream: packages/core/src/line-motion.js
const k_packages_core_src_line_motion_js = (() => {
// The line style's motion engine (线性): damped springs after SF Symbols' presets. Each icon
// names one effect that acts out what it means (bounce, beat, wiggle, shake, rotate, flip,
// orbit, draw, variable, keys, from, and the depth effects turn, leaf and scan) and aims it at
// some of its layers by their data-l name. Every effect returns to rest. The same engine as the kubai-line skill's motion.mjs; a test
// keeps the two in step.

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const f = (v) => +v.toFixed(3);

// Springs. impulse: a kick that peaks at 1 and dies away with one small swing back. settle: from
// 1 to 0 with a little overshoot. hz is the spring's own frequency, z its damping ratio.
function impulse(t, hz = 1.8, z = 0.42) {
  if (t <= 0) return 0;
  const w = TAU * hz, wd = w * Math.sqrt(1 - z * z), tp = Math.atan(wd / (z * w)) / wd;
  const peak = Math.exp(-z * w * tp) * Math.sin(wd * tp);
  return (Math.exp(-z * w * t) * Math.sin(wd * t)) / peak;
}
function settle(t, hz = 2.2, z = 0.55) {
  if (t <= 0) return 1;
  const w = TAU * hz, wd = w * Math.sqrt(1 - z * z);
  return Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
}
const easeOut = (u) => 1 - Math.pow(1 - clamp(u), 3);
const inOut = (u) => { u = clamp(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };

/**
 * Path data scaled by kx across and ky down about (ox, oy): the shape narrows, mirrors when a
 * factor is below 0, and its stroke keeps its width because only the coordinates change. Arcs
 * keep their tilt (0 in this set).
 */
function scalePath(d, kx = 1, ky = 1, ox = 12, oy = 12) {
  const tok = d.match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
  const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  const X = (v, rel) => f(rel ? v * kx : ox + (v - ox) * kx), Y = (v, rel) => f(rel ? v * ky : oy + (v - oy) * ky);
  let out = '', cmd = '', i = 0;
  while (i < tok.length) {
    if (/[a-z]/i.test(tok[i])) { cmd = tok[i++]; out += cmd; if (!ARGS[cmd.toLowerCase()]) continue; }
    const c = cmd.toLowerCase(), rel = cmd !== cmd.toUpperCase(), a = tok.slice(i, i + ARGS[c]).map(Number);
    i += ARGS[c];
    let v;
    if (c === 'h') v = [X(a[0], rel)];
    else if (c === 'v') v = [Y(a[0], rel)];
    else if (c === 'a') v = [f(Math.abs(a[0] * kx)), f(Math.abs(a[1] * ky)), a[2], a[3], kx * ky < 0 ? 1 - a[4] : a[4], X(a[5], rel), Y(a[6], rel)];
    else v = a.map((q, j) => (j % 2 ? Y(q, rel) : X(q, rel)));
    out += (/[a-z]$/i.test(out) ? '' : ' ') + v.join(' ');
  }
  return out;
}

const REST = { x: 0, y: 0, r: 0, s: 1, sx: 1, sy: 1, gx: 1, gy: 1, a: 1, w: 1 };
const SEG = 150; // ms per keyframe step
const HOME = 0.42; // s for the spring home

// Each effect: (spec, t in ms, i: index of the target group, n: number of groups) -> pose,
// and len(spec, n): how long it runs (ms); loop effects give a period instead.
const EFFECTS = {
  bounce: {
    len: (p, n) => 720 + (p.by ? (n - 1) * (p.stagger ?? 90) : 0),
    pose(p, t, i) {
      const u = (t - (p.by ? i * (p.stagger ?? 90) : 0)) / 1000, amp = p.amp ?? 1.6;
      const lift = impulse(u - 0.07, 1.9, 0.45), pre = u > 0 && u < 0.07 ? Math.sin((Math.PI * u) / 0.07) : 0;
      const land = impulse(u - 0.07, 3.8, 0.5);
      return { y: p.dir === 'down' ? amp * lift : -amp * Math.max(lift, -0.35), sy: 1 - 0.07 * pre + 0.03 * Math.max(land, -0.6), sx: 1 + 0.04 * pre };
    }
  },
  beat: {
    len: () => 760,
    pose(p, t) {
      const b = (c) => { const u = (t - c) / 200; return u > 0 && u < 1 ? Math.sin(Math.PI * u) ** 2 : 0; };
      const tail = impulse((t - 420) / 1000, 3, 0.5);
      return { s: 1 + (p.amp ?? 0.12) * b(0) + (p.amp ?? 0.12) * 0.7 * b(240) + 0.015 * Math.max(0, tail) };
    }
  },
  wiggle: {
    len: (p) => 1000 + (p.delay ?? 0),
    pose(p, t) {
      const u = (t - (p.delay ?? 0)) / 1000;
      if (u <= 0) return {};
      const hz = p.hz ?? 3, env = Math.exp(-u * 3.6) * clamp(u / 0.05);
      return { r: (p.deg ?? 10) * env * Math.sin(TAU * hz * u) };
    }
  },
  shake: {
    len: (p) => p.ms ?? 520,
    pose(p, t) {
      const L = p.ms ?? 520, u = t / L;
      return { x: (p.x ?? 0.7) * Math.sin(TAU * 7 * u) * Math.sin(Math.PI * clamp(u)) };
    }
  },
  rotate: {
    len: (p) => (Math.abs(p.deg ?? 360) >= 180 ? 1050 : 820),
    pose(p, t) {
      const u = t / 1000, deg = p.deg ?? 360, big = Math.abs(deg) >= 180, L = big ? 1050 : 820;
      const out = { r: deg * (1 - settle(u, big ? 1.25 : 1.9, big ? 0.62 : 0.5)) };
      // dip: shrink a little while turning, for a part that reaches into a corner
      if (p.dip) out.s = 1 - p.dip * clamp(t / 50) * clamp((L - t) / 260);
      return out;
    }
  },
  flip: {
    len: (p) => 820 * (p.turns ?? 1),
    pose(p, t) { const L = 820 * (p.turns ?? 1); return { sx: Math.cos(TAU * (p.turns ?? 1) * inOut(t / L)) }; }
  },
  orbit: {
    len: (p) => 700 * (p.turns ?? 1),
    pose(p, t) {
      const L = 700 * (p.turns ?? 1), q = TAU * (p.turns ?? 1) * inOut(t / L), R = p.R ?? 0.9;
      return { x: R * Math.sin(q), y: R * (Math.cos(q) - 1) * 0.9 };
    }
  },
  draw: {
    len: (p, n) => 380 + (n - 1) * (p.stagger ?? 150) + 40,
    pose(p, t, i) {
      const u = (t - i * (p.stagger ?? 150)) / 380;
      return { w: easeOut(u) };
    }
  },
  variable: {
    loop: true,
    len: (p, n) => 120 + n * (p.step ?? 160) + 460,
    pose(p, t, i, n) {
      const step = p.step ?? 160, P = 120 + n * step + 460, q = t % P, DIM = 0.25, fade = (v) => clamp(v / 120);
      if (q < 120) return { a: 1 - (1 - DIM) * fade(q) };
      const on = q - 120 - i * step;
      if (p.mode !== 'iterative') return { a: on < 0 ? DIM : DIM + (1 - DIM) * fade(on) };
      // iterative: each part lights and dims in turn; at the end of the cycle all come back
      const lit = on < 0 ? 0 : on < step * 1.5 ? fade(on) : 1 - fade(on - step * 1.5), end = P - 140;
      return { a: DIM + (1 - DIM) * Math.max(lit, q > end ? fade(q - end) : 0) };
    }
  },
  from: {
    len: (p, n) => 760 + (p.delay ?? 0) + (p.by ? (n - 1) * (p.stagger ?? 80) : 0),
    pose(p, t, i) {
      const u = (t - (p.delay ?? 0) - (p.by ? i * (p.stagger ?? 80) : 0)) / 1000, k = settle(Math.max(u, 0), p.hz ?? 2.2, p.z ?? 0.55), out = {};
      for (const key of ['x', 'y', 'r', 's', 'sx', 'sy', 'gx', 'gy']) if (p[key] != null) out[key] = REST[key] + (p[key] - REST[key]) * k;
      if (p.a != null) out.a = p.a + (1 - p.a) * easeOut(u / 0.18);
      return out;
    }
  },
  keys: {
    len(p) {
      if (p.ms) return p.ms + HOME * 1000;
      const k = Math.max(1, ...['x', 'y', 'r', 's', 'sx', 'sy', 'gx', 'gy', 'a'].map((key) => (Array.isArray(p[key]) ? p[key].length : 0)));
      return 190 + (k - 1) * SEG + HOME * 1000 + (p.by ? 70 : 0);
    },
    pose(p, t, i) {
      const keys = ['x', 'y', 'r', 's', 'sx', 'sy', 'gx', 'gy', 'a'].filter((k) => p[k] != null);
      const k = Math.max(1, ...keys.map((key) => [].concat(p[key]).length));
      t -= p.by ? i * (p.stagger ?? 70) : 0;
      const out = {}, go = p.ms ? p.ms : 190 + (k - 1) * SEG;
      for (const key of keys) {
        const v = [].concat(p[key]), rest = REST[key];
        const home = key === 'a' && p.ghost ? 0 : rest, pts = [home, ...v], last = v[v.length - 1];
        if (t <= 0) { out[key] = home; continue; }
        if (t < go) {
          // out to the first key, then key to key
          const seg = go / v.length, j = Math.min(v.length - 1, Math.floor(t / seg)), u = (t - j * seg) / seg;
          out[key] = pts[j] + (pts[j + 1] - pts[j]) * (j === 0 ? easeOut(u) : inOut(u));
        } else out[key] = key === 'a' ? last + (home - last) * easeOut((t - go) / (HOME * 600)) : rest + (last - rest) * settle((t - go) / 1000);
      }
      return out;
    }
  },
  // Meridians round a sphere seen from the front. Each group is one meridian drawn as a half
  // ellipse at its longitude `at` (degrees, 0 facing the viewer); a cycle turns the sphere by
  // `step`, so with meridians `step` apart the last frame looks like the first. A meridian's
  // width follows sin(longitude); it fades out between edge[0] and edge[1] as it goes round the rim.
  turn: {
    loop: true,
    len: (p) => p.ms ?? 1100,
    pose(p, t, i) {
      const L = p.ms ?? 1100, rad = Math.PI / 180, at = p.at[i], q = at + p.step * ((t % L) / L);
      const [e0, e1] = p.edge ?? [70, 90], off = Math.abs(((q + 540) % 360) - 180);
      return { gx: Math.sin(q * rad) / Math.sin(at * rad), a: 1 - clamp((off - e0) / (e1 - e0)) };
    }
  },
  // Pages turning over the spine at o: each group is a page drawn lying on the right, hidden at
  // rest. Its width is the cosine of the angle it has turned, so it narrows to a line as it
  // stands up and opens out on the left; groups follow one another by stagger.
  leaf: {
    len: (p, n) => (p.ms ?? 560) + (n - 1) * (p.stagger ?? 200),
    pose(p, t, i) {
      const u = (t - i * (p.stagger ?? 200)) / (p.ms ?? 560);
      if (u <= 0 || u >= 1) return { a: 0 };
      return { [p.axis === 'y' ? 'gy' : 'gx']: Math.cos(Math.PI * inOut(u)), a: 1 };
    }
  },
  // A bar sweeps in front of a picture: the first group is the bar, drawn upright at x = 12 and
  // hidden at rest; the others are the picture. The bar comes in at x1 and runs to x0, wiping the
  // picture away behind it, and fades; the empty frame waits; the bar comes back at x0 and runs
  // to x1 drawing the picture again. The picture shows only left of the bar. With axis 'y' the
  // bar lies across at y = 12 and runs from y1 up to y0 and back down; the picture shows above it.
  scan: {
    len: (p) => 2 * (p.ms ?? 460) + (p.hold ?? 200) + 120,
    pose(p, t, i) {
      const S = p.ms ?? 460, H = p.hold ?? 200, F = 90, Y = p.axis === 'y';
      const p0 = (Y ? p.y0 : p.x0) ?? 3, p1 = (Y ? p.y1 : p.x1) ?? 21;
      const back = t >= S + H, u = back ? (t - S - H) / S : t / S;
      const pos = t < S ? p1 + (p0 - p1) * inOut(u) : back ? p0 + (p1 - p0) * inOut(u) : p0;
      if (i > 0) return Y ? { clipY: pos } : { clip: pos };
      const a = back ? clamp((t - S - H) / F) * (1 - clamp((t - 2 * S - H) / 120)) : clamp(t / 60) * (1 - clamp((t - S + F) / F));
      return { [Y ? 'y' : 'x']: pos - 12, a };
    }
  }
};

const mergePose = (a, b) => ({
  x: (a.x ?? 0) + (b.x ?? 0), y: (a.y ?? 0) + (b.y ?? 0), r: (a.r ?? 0) + (b.r ?? 0),
  s: (a.s ?? 1) * (b.s ?? 1), sx: (a.sx ?? 1) * (b.sx ?? 1), sy: (a.sy ?? 1) * (b.sy ?? 1),
  a: a.a == null ? b.a : b.a == null ? a.a : a.a * b.a, w: a.w == null ? b.w : b.w == null ? a.w : Math.min(a.w, b.w),
  gx: a.gx == null ? b.gx : b.gx == null ? a.gx : a.gx * b.gx, gy: a.gy == null ? b.gy : b.gy == null ? a.gy : a.gy * b.gy,
  clip: a.clip == null ? b.clip : b.clip == null ? a.clip : Math.min(a.clip, b.clip),
  clipY: a.clipY == null ? b.clipY : b.clipY == null ? a.clipY : Math.min(a.clipY, b.clipY),
  o: b.o ?? a.o
});

/** Transform for a pose about the point o. */
function transform(p) {
  const [ox, oy] = p.o || [12, 12];
  const s = p.s ?? 1, sx = s * (p.sx ?? 1), sy = s * (p.sy ?? 1);
  return `translate(${f((p.x ?? 0) + ox)} ${f((p.y ?? 0) + oy)}) rotate(${f(p.r ?? 0)}) scale(${f(sx)} ${f(sy)}) translate(${-ox} ${-oy})`;
}

/** Targets of one effect as groups of layer names; 'all' is the whole drawing. */
function groups(spec) {
  if (spec.on === 'all' || !spec.on) return [['all']];
  const list = spec.on.map((g) => [].concat(g));
  return spec.by || ['draw', 'variable', 'turn', 'leaf', 'scan'].includes(spec.t) ? list : [list.flat()];
}

/** Hover motion for one <svg> rendered with motion: true. */
function attach(svg, fx) {
  const list = [].concat(fx || []);
  const raf = globalThis.requestAnimationFrame || ((fn) => setTimeout(() => fn(performance.now()), 16));
  const caf = globalThis.cancelAnimationFrame || clearTimeout;
  const fill = svg.getAttribute('data-variant') === 'fill';
  let reduced = false;
  try { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* not a browser */ }
  const find = (name) => [...svg.querySelectorAll(`[data-l="${name}"]`)];
  const pathsOf = (el) => (el.tagName === 'path' ? [el] : [...el.querySelectorAll('path')]);
  const pathCenter = (el) => {
    const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (px, py) => {
      if (px < x0) x0 = px; if (px > x1) x1 = px;
      if (py < y0) y0 = py; if (py > y1) y1 = py;
    };
    for (const p of pathsOf(el)) {
      const tok = (p.getAttribute('d') || '').match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
      let cmd = '', i = 0, x = 0, y = 0, sx = 0, sy = 0;
      while (i < tok.length) {
        if (/[a-z]/i.test(tok[i])) { cmd = tok[i++]; if (cmd.toLowerCase() === 'z') { x = sx; y = sy; continue; } }
        const c = cmd.toLowerCase(), rel = cmd !== cmd.toUpperCase(), n = ARGS[c];
        if (!n) break;
        const a = tok.slice(i, i + n).map(Number);
        i += n;
        if (c === 'h') { x = rel ? x + a[0] : a[0]; add(x, y); }
        else if (c === 'v') { y = rel ? y + a[0] : a[0]; add(x, y); }
        else if (c === 'a') { x = rel ? x + a[5] : a[5]; y = rel ? y + a[6] : a[6]; add(x, y); }
        else {
          for (let j = 0; j < n; j += 2) {
            const px = rel ? x + a[j] : a[j], py = rel ? y + a[j + 1] : a[j + 1];
            add(px, py);
            if (j === n - 2) { x = px; y = py; }
          }
          if (c === 'm') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
        }
      }
    }
    return x0 <= x1 ? [f((x0 + x1) / 2), f((y0 + y1) / 2)] : [12, 12];
  };
  // The centre of a part, for effects that turn it about itself (a badge or masked mark).
  const centre = (name) => {
    const all = find(name), el = all.find((e) => !e.closest('mask'));
    if (el && el.getBBox) {
      try {
        const b = el.getBBox();
        if (b.width || b.height) return [b.x + b.width / 2, b.y + b.height / 2];
      } catch { /* detached or hidden svg */ }
    }
    const maskEl = all.find((e) => e.closest('mask'));
    const target = el || maskEl;
    return target ? pathCenter(target) : [12, 12];
  };
  const parts = list.map((given) => {
    // spec.fill: settings that differ in the fill variant (a knock-out must keep its rim)
    const spec = fill && given.fill ? { ...given, ...given.fill } : given;
    const gs = groups(spec), E = EFFECTS[spec.t];
    if (!E) throw new Error(`Unknown effect ${spec.t}`);
    return { spec, gs, E, len: E.len(spec, gs.length), o: spec.oBadge ? centre(gs[0][0]) : spec.o };
  });
  const names = [...new Set(parts.flatMap((p) => p.gs.flat()))];
  const nodes = Object.fromEntries(names.map((n) => [n, find(n)]));
  const ghost = Object.fromEntries(names.map((n) => [n, nodes[n].some((e) => e.getAttribute('opacity') === '0')]));
  const loops = parts.some((p) => p.E.loop);
  const span = Math.max(...parts.map((p) => p.len));
  // Reshaped paths keep their rest data here; one clip, made on first use, serves every part.
  const rest = new Map();
  let clipRect = null;
  const clipTo = (x, y) => {
    if (!clipRect) {
      const NS = 'http://www.w3.org/2000/svg', doc = svg.ownerDocument, cp = doc.createElementNS(NS, 'clipPath');
      cp.setAttribute('id', `kl-clip-${Math.random().toString(36).slice(2, 10)}`);
      cp.setAttribute('clipPathUnits', 'userSpaceOnUse');
      clipRect = doc.createElementNS(NS, 'rect');
      for (const [k, v] of [['x', -6], ['y', -6]]) clipRect.setAttribute(k, v);
      cp.appendChild(clipRect);
      let defs = svg.querySelector('defs');
      if (!defs) { defs = doc.createElementNS(NS, 'defs'); svg.insertBefore(defs, svg.firstChild); }
      defs.appendChild(cp);
    }
    clipRect.setAttribute('width', x == null ? 36 : f(Math.max(0, x + 6)));
    clipRect.setAttribute('height', y == null ? 36 : f(Math.max(0, y + 6)));
    return clipRect.parentNode.getAttribute('id');
  };

  function paint(t, done) {
    const pose = {};
    for (const p of parts) {
      p.gs.forEach((grp, i) => {
        let q = done ? {} : p.E.pose(p.spec, t, i, p.gs.length) || {};
        if (q.w != null && fill) q = { a: q.w, s: 0.7 + 0.3 * q.w };
        for (const n of grp) pose[n] = mergePose(pose[n] || {}, { ...q, o: p.o });
      });
    }
    for (const n of names) {
      const q = pose[n] || {};
      for (const el of nodes[n]) {
        el.setAttribute('transform', transform(q));
        if (q.a != null || ghost[n]) el.setAttribute('opacity', f(clamp(q.a ?? 0)));
        else el.removeAttribute('opacity');
        if (q.w != null && !fill) {
          el.setAttribute('stroke-dasharray', `${f(clamp(q.w))} 2`);
          el.setAttribute('stroke-opacity', q.w < 0.01 ? 0 : 1);
        } else { el.removeAttribute('stroke-dasharray'); el.removeAttribute('stroke-opacity'); }
        const gx = q.gx ?? 1, gy = q.gy ?? 1, bent = Math.abs(gx - 1) > 1e-6 || Math.abs(gy - 1) > 1e-6;
        if (bent || rest.size) {
          for (const p of pathsOf(el)) {
            if (!bent && !rest.has(p)) continue;
            if (!rest.has(p)) rest.set(p, p.getAttribute('d'));
            const [ox, oy] = q.o || [12, 12];
            const d = bent ? scalePath(rest.get(p), gx, gy, ox, oy) : rest.get(p);
            if (p.getAttribute('d') !== d) p.setAttribute('d', d);
          }
        }
        if (q.clip != null || q.clipY != null) el.setAttribute('clip-path', `url(#${clipTo(q.clip, q.clipY)})`);
        else el.removeAttribute('clip-path');
      }
    }
  }

  let frame = 0, t0 = 0, running = false, hovered = false;
  const stop = () => { caf(frame); running = false; paint(0, true); };
  const tick = (now) => {
    const t = now - t0;
    if (loops) {
      const P = span;
      if (!hovered && t >= Math.ceil(Math.max(t, 1) / P) * P - 16) { stop(); return; }
      paint(t, false);
    } else {
      if (t >= span) { stop(); return; }
      paint(t, false);
    }
    frame = raf(tick);
  };
  return {
    play() {
      if (reduced || !parts.length) return;
      if (running && loops) return;
      caf(frame); running = true; t0 = performance.now(); frame = raf(tick);
    },
    hover(on) {
      hovered = Boolean(on);
      if (hovered) this.play();
    },
    /** Paint the pose at t ms (for checks and video frames). */
    at(t) { if (t >= span && !loops) paint(0, true); else paint(t, false); },
    get length() { return span; },
    get loops() { return loops; }
  };
}
return { impulse, settle, scalePath, EFFECTS, transform, attach };
})();

// Upstream: packages/core/src/line.js
const k_packages_core_src_line_js = (() => {
// The line style (线性): line icons on a 24 grid after SF Symbols, drawn with the kubai-line
// skill and imported into icons-line/ as layer data (tools/line-import.mjs). A line icon's
// geometry depends on its stroke, so each icon keeps its layers at strokes 1.5, 2 and 2.5; this
// file draws any stroke above 0 with the nearest of them, in one of four variants:
//   outline     线性      lines in one colour
//   line-duo    线性双色  inner and key parts in a light tone, under the dark lines
//   fill        面性      closed shapes filled, details knocked out
//   solid-tint  面性填充  dark lines over areas filled in a light tone
// Colours follow CSS: the lines are currentColor (set `color`); the light tone and the fill are
// currentColor mixed toward --kl-bg (white unless set) at 42% and 20%, or --kl-light and
// --kl-fill when those are set. The motion is line-motion.js.

const { attach } = k_packages_core_src_line_motion_js;

const LINE_VIEWBOX = '0 0 24 24';
const LINE_VARIANTS = ['outline', 'line-duo', 'fill', 'solid-tint'];
/** The stroke widths the line style is drawn for (and the site offers), and the regular one. Any
 * width above 0 is drawn: lineStroke does not hold it to this range. */
const LINE_STROKE = { min: 0.25, max: 3, step: 0.25, regular: 2 };

const n = (v) => +(+v).toFixed(3);
const gapOf = (s) => n(0.5 * s + 0.75);
const BG = 'var(--kl-bg, #FFFFFF)';
const LIGHT = `var(--kl-light, color-mix(in srgb, currentColor 42%, ${BG}))`;
const FILL = `var(--kl-fill, color-mix(in srgb, currentColor 20%, ${BG}))`;

/** The stroke width to draw: any width above 0 as given; anything else draws the regular one. */
function lineStroke(s) {
  const v = Number(s);
  return Number.isFinite(v) && v > 0 ? n(v) : LINE_STROKE.regular;
}
/** The variant to draw: one of LINE_VARIANTS, else outline. */
const lineVariant = (v) => (LINE_VARIANTS.includes(v) ? v : 'outline');

/**
 * Inner markup of a line icon definition ({ w: { '1.5': snapshot, '2': ..., '2.5': ... } }) at
 * stroke s in a variant, with ids as the __K__ placeholder and every part tagged data-l for the
 * motion. With colors { dark, light, fill } the paint is fixed (static files); otherwise it
 * follows CSS as described above.
 */
function lineMarkup(def, { s = LINE_STROKE.regular, variant = 'outline', colors } = {}) {
  s = lineStroke(s);
  variant = lineVariant(variant);
  const geos = Object.keys(def.w).map(Number);
  const geo = geos.reduce((a, b) => (Math.abs(b - s) < Math.abs(a - s) ? b : a));
  const snap = def.w[String(geo)];
  const fill = variant === 'fill', duo = variant === 'solid-tint', two = variant === 'line-duo';
  const L = fill ? snap.f : snap.o;
  const dark = colors?.dark ?? 'currentColor', light = colors?.light ?? LIGHT, area = colors?.fill ?? FILL;
  // A badge follows --ki-b when it is set (badgeColor), as on the layered icons; fixed colours don't.
  const ink = (l) => {
    const c = two && l.lit ? light : dark;
    if (l.key !== 'badge') return c;
    return colors ? colors.badge ?? c : `var(--ki-b, ${c})`;
  };
  const byName = {};
  for (const l of L) if (!/^\d+$/.test(l.key)) byName[l.key] = l;
  const depth = (j, i) => {
    if (!fill) return null;
    let d = 0, cur = j;
    while (cur && cur.on && d < 8) { d++; cur = byName[cur.on]; if (cur === i) return d; }
    return null;
  };
  const solidForm = (l) => l.k === 'solid' || (l.k === 'shell' && fill);
  const shape = (l, c, extra = 0, filled = solidForm(l)) => {
    const t = l.tf ? ` transform="${l.tf}"` : '';
    const sw = n((s + extra) / (l.sc ?? 1)), cap = l.cap === 'butt' && !extra ? 'butt' : 'round';
    if (!filled) return `<path d="${l.d}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="${cap}" stroke-linejoin="round" pathLength="1"${t}/>`;
    if (l.k === 'solid' && !extra) return `<path d="${l.d}" fill="${c}"${t}/>`;
    const w = l.k === 'solid' ? n(extra / (l.sc ?? 1)) : sw;
    return `<path d="${l.d}" fill="${c}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" pathLength="1"${t}/>`;
  };
  const tagged = (l, svg) => `<g data-l="${l.key}"${l.ghost ? ' opacity="0"' : ''}>${svg}</g>`;
  const box = 'maskUnits="userSpaceOnUse" x="-6" y="-6" width="36" height="36"><rect x="-6" y="-6" width="36" height="36" fill="#fff"/>';
  const byKey = {};
  for (const l of L) byKey[l.key] = l;
  // The clear bands parts in front cut round them out of layer i (gap, occ, cutD, cut), in ink.
  const bands = (i, ink) => {
    const l = L[i], B = [];
    L.forEach((m, j) => {
      if (j <= i || m.part === l.part || depth(m, l)) return;
      if (m.cutD) B.push(tagged(m, `<path d="${m.cutD}" fill="${ink}"${m.tf ? ` transform="${m.tf}"` : ''}/>`));
      else if (m.cut) B.push(tagged(m, `<path d="${m.cut.d}" fill="none" stroke="${ink}" stroke-width="${n(m.cut.w)}" stroke-linecap="round" pathLength="1"/>`));
      else if (m.gap || m.occ) B.push(tagged(m, shape(m, ink, 2 * gapOf(s), m.occ ? true : solidForm(m))));
    });
    return B;
  };
  // line-duo: a light part loses the far half of each dark stroke it reaches under (l.clip, worked
  // out by the skill), so it does not show through that stroke's outer edge: a band round the dark
  // layer, less the side the light part keeps (or the strips given); where the dark layer is itself
  // cut away (its bands, in white) the light part stays.
  const clipMask = ([key, k, d]) => {
    const m = byKey[key], t = m.tf ? ` transform="${m.tf}"` : '';
    if (k === 'strip') return tagged(m, `<path d="${d}" fill="#000"${t}/>`) + bands(L.indexOf(m), '#fff').join('');
    const keep = k === 'in' ? m.d : k === 'out' ? `M-12 -12H36V36H-12Z${m.d}` : d;
    return tagged(m, `<path d="${m.d}" fill="none" stroke="#000" stroke-width="${n((2 * s + 0.5) / (m.sc ?? 1))}" stroke-linecap="round" stroke-linejoin="round"${t}/>`)
      + tagged(m, `<path d="${keep}" fill="#fff" fill-rule="evenodd"${t}/>`) + bands(L.indexOf(m), '#fff').join('');
  };
  const defs = [], out = [], under = [], back = [];
  L.forEach((l, i) => {
    const c = ink(l);
    // Hosted in the fill variant with the same paint: the hole alone draws it.
    const host = fill && l.on ? byName[l.on] : null;
    const skip = host && ink(host) === c;
    const cuts = [];
    L.forEach((m, j) => {
      if (j <= i) return;
      const d = depth(m, l);
      if (d) cuts.push(tagged(m, shape(m, d % 2 ? '#000' : '#fff')));
    });
    cuts.push(...bands(i, '#000'));
    if (skip) return;
    if (duo && l.tint) {
      const holes = L.filter((m, j) => j > i && m.on === l.key && m.k !== 'line').map((m) => tagged(m, shape(m, '#000', 0, true)));
      let tint = `<g data-l="${l.key}"${l.ghost ? ' opacity="0"' : ''}><path d="${l.d}" fill="${area}"${l.tf ? ` transform="${l.tf}"` : ''}/></g>`;
      if (cuts.length || holes.length) {
        defs.push(`<mask id="__K__-t${i}" ${box}${cuts.join('')}${holes.join('')}</mask>`);
        tint = `<g mask="url(#__K__-t${i})">${tint}</g>`;
      }
      under.push(tint);
    }
    let piece = `<g data-l="${l.key}"${l.ghost ? ' opacity="0"' : ''}${l.vc != null ? ` data-vc="${l.vc}"` : ''}>${shape(l, c)}</g>`;
    if (cuts.length) {
      defs.push(`<mask id="__K__-m${i}" ${box}${cuts.join('')}</mask>`);
      piece = `<g mask="url(#__K__-m${i})">${piece}</g>`;
    }
    if (two && l.lit && l.clip) l.clip.forEach((c, j) => {
      defs.push(`<mask id="__K__-c${i}-${j}" ${box}${clipMask(c)}</mask>`);
      piece = `<g mask="url(#__K__-c${i}-${j})">${piece}</g>`;
    });
    (two && l.lit ? back : out).push(piece);
  });
  if (duo) for (const l of [...(snap.x || []), ...(snap.a || [])]) under.push(`<g data-l="${l.key}"><path d="${l.d}" fill="${area}"${l.tf ? ` transform="${l.tf}"` : ''}/></g>`);
  return (defs.length ? `<defs>${defs.join('')}</defs>` : '') + `<g data-l="all">${under.join('')}${back.join('')}${out.join('')}</g>`;
}

// Mixes a #rgb / #rrggbb colour toward white, the light tones of a standalone file.
const hex = (c) => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c).trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const mix = (c, share) => {
  const rgb = hex(c);
  return rgb ? '#' + rgb.map((v) => Math.round(v * share + 255 * (1 - share)).toString(16).padStart(2, '0')).join('').toUpperCase() : null;
};

/**
 * A standalone line SVG: no motion tags, no parts that only show on hover. With a hex color the
 * light tone and fill are that colour over white; otherwise every part is in that colour (or
 * currentColor), as in the outline files of kubai-icons-static.
 */
function lineStill(def, { s = LINE_STROKE.regular, variant = 'outline', color = 'currentColor', size = 24, id = def.name, badge } = {}) {
  const colors = { dark: color, light: mix(color, 0.42) ?? color, fill: mix(color, 0.2) ?? 'none', ...(badge ? { badge } : {}) };
  const m = lineMarkup(def, { s, variant, colors }).replace(/ pathLength="1"/g, '').replace(/__K__/g, id);
  const stack = [];
  let hide = 0;
  const body = m.replace(/<g( [^>]*)?>|<\/g>|<[^>]+>/g, (t, attrs) => {
    if (t === '</g>') { const top = stack.pop(); if (top === 'hide') hide--; return top === 'keep' && !hide ? t : ''; }
    if (t.startsWith('<g') && (t[2] === ' ' || t[2] === '>')) {
      if (/opacity="0"/.test(attrs || '')) { stack.push('hide'); hide++; return ''; }
      const keep = /mask=/.test(attrs || '');
      stack.push(keep ? 'keep' : 'drop');
      return keep && !hide ? t : '';
    }
    return hide ? '' : t;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LINE_VIEWBOX}" width="${size}" height="${size}" fill="none">${body}</svg>`;
}

/** A built line icon: the shape every icon module exports, with its layers kept for redrawing. */
const line = (name, def) => ({ name, viewBox: LINE_VIEWBOX, style: 'line', line: def, markup: lineMarkup(def), tap: false, ...(def.tone ? { tone: def.tone } : {}) });

/** The markup of a line icon for the given options (stroke width and variant). */
const lineIconMarkup = (ic, { strokeWidth, variant } = {}) =>
  strokeWidth == null && (variant == null || lineVariant(variant) === 'outline') ? ic.markup : lineMarkup(ic.line, { s: strokeWidth ?? LINE_STROKE.regular, variant });

/** Attaches the hover motion to a rendered line <svg>; the same controller as animate(). */
function animateLine(svg, ic, { variant } = {}) {
  // The draw effect fades parts instead of drawing them in the fill variant.
  svg.setAttribute('data-variant', lineVariant(variant));
  const m = attach(svg, ic.line.fx);
  let on = false;
  return {
    hover(next) { const v = Boolean(next); if (v === on) return; on = v; m.hover(v); },
    state() {},
    get hovered() { return on; },
    get active() { return false; },
    svg,
    destroy() { m.hover(false); m.at(1e9); }
  };
}
return { LINE_VIEWBOX, LINE_VARIANTS, LINE_STROKE, lineStroke, lineVariant, lineMarkup, lineStill, line, lineIconMarkup, animateLine };
})();

// Upstream: packages/core/src/runtime.js
const k_packages_core_src_runtime_js = (() => {
// Browser runtime: animates an icon whose markup is already on the page. The markup
// carries the rest pose; only target() and draw() run here, on hover or state changes.

const { EASE, DURATION, PHASE, interp } = k_packages_core_src_motion_js;
const { VARIANTS } = k_packages_core_src_color_js;
const { animateDuotone } = k_packages_core_src_duotone_js;
const { animateLine } = k_packages_core_src_line_js;

// The query is kept and its `matches` read on each motion, so a change to the setting takes
// effect at once, without a reload.
let motionQuery = null;
try { motionQuery = matchMedia('(prefers-reduced-motion: reduce)'); } catch { /* not a browser */ }
const reduced = () => Boolean(motionQuery && motionQuery.matches);

const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(() => fn(Date.now()), 16);
const caf = typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : clearTimeout;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Attaches motion to a rendered <svg>.
 * `icon` needs target(hover, state) and draw(p, E).
 * Returns { hover(on), state(next), hovered, active, svg, destroy() }.
 */
function animate(svg, icon, { state = {}, variant } = {}) {
  // Two-tone icons carry their motion as poses, played by their own runtime.
  if (icon.style === 'duotone') return animateDuotone(svg, icon);
  // Line icons play their spring motion; the variant decides how the draw effect shows.
  if (icon.style === 'line') return animateLine(svg, icon, { variant });
  const E = {};
  for (const el of svg.querySelectorAll('[data-n]')) E[el.getAttribute('data-n')] = el;
  // An outlined path is masked by a copy of its own shape; keep the copy in step. A mask
  // with a shape of its own is left to the icon's draw().
  const clips = [];
  for (const el of svg.querySelectorAll('[mask]')) {
    const id = (el.getAttribute('mask').match(/url\(#([^)]+)\)/) || [])[1];
    const shape = id && svg.querySelector(`mask[id="${id}"] path`);
    if (shape && shape.getAttribute('d') === el.getAttribute('d')) clips.push([el, shape]);
  }
  // Under each outlined fill sits a stroke of the same shape; it moves with the fill.
  const unders = [];
  for (const under of svg.querySelectorAll('[data-under]')) {
    const fill = svg.querySelector(`[data-over="${under.getAttribute('data-under')}"]`);
    if (fill) unders.push([fill, under]);
  }
  let on = false, s = { ...state }, frame = 0, stopped = false;
  let cur = icon.target(false, s);
  // While it moves, the icon gets its own compositing layer, so each frame repaints only
  // this icon and not every icon painted next to it. The layer is dropped once it settles.
  const style = svg.style;
  const will = style ? style.willChange : '';
  const lift = (up) => { if (style) style.willChange = up ? 'transform' : will; };

  const paint = (phase) => {
    globalThis[PHASE] = phase;
    icon.draw(cur, E, {});
    globalThis[PHASE] = undefined;
    for (const [el, shape] of clips) {
      const d = el.getAttribute('d');
      if (d && shape.getAttribute('d') !== d) shape.setAttribute('d', d);
    }
    for (const [fill, under] of unders) {
      for (const attr of ['d', 'transform']) {
        const v = fill.getAttribute(attr);
        if (v === under.getAttribute(attr)) continue;
        if (v === null) under.removeAttribute(attr); else under.setAttribute(attr, v);
      }
    }
  };
  const go = (instant) => {
    const to = icon.target(on, s);
    caf(frame);
    if (instant || reduced()) { cur = to; paint(); lift(false); return; }
    const from = cur, t0 = now();
    lift(true);
    const tick = (t) => {
      if (stopped) return;
      // A frame's timestamp can be a little earlier than t0, which is read when hover changes.
      const k = Math.min(1, Math.max(0, ((typeof t === 'number' ? t : now()) - t0) / DURATION));
      const e = EASE(k);
      cur = interp(from, to, e);
      paint({ out: !on, e });
      if (k < 1) frame = raf(tick); else lift(false);
    };
    frame = raf(tick);
  };
  // A non-default starting state is applied at once.
  if (Object.keys(s).length) go(true);

  return {
    hover(next, instant) { if (Boolean(next) !== on) { on = Boolean(next); go(instant); } },
    state(next, instant) { s = { ...s, ...next }; go(instant); },
    get hovered() { return on; },
    get active() { return Boolean(s.active); },
    svg,
    destroy() { stopped = true; caf(frame); lift(false); }
  };
}

/**
 * Wires hover, focus and touch on `target` (the icon itself, or a parent such as a button)
 * to a controller. Tap icons toggle `active` on click. Returns a cleanup function.
 */
function bindTrigger(target, ctl, icon, onToggle) {
  let count = 0;
  const enter = (e) => { if (!e.pointerType || e.pointerType === 'mouse') { count++; ctl.hover(true); } };
  const leave = (e) => { if (!e.pointerType || e.pointerType === 'mouse') { count = Math.max(0, count - 1); if (!count) ctl.hover(false); } };
  // Keyboard focus plays the motion like hover; focus left behind by a mouse click does not.
  let focused = false;
  const focus = (e) => {
    let visible = true;
    try { visible = e.target.matches(':focus-visible'); } catch { /* older browsers */ }
    if (!visible || focused) return;
    focused = true; count++; ctl.hover(true);
  };
  const blur = () => { if (!focused) return; focused = false; count = Math.max(0, count - 1); if (!count) ctl.hover(false); };
  const click = (e) => {
    if (icon.tap) {
      const active = !ctl.active;
      if (onToggle) onToggle(active); else ctl.state({ active });
      return;
    }
    // Touch has no hover: a tap plays the motion forward and back.
    if (e.pointerType && e.pointerType !== 'mouse') { ctl.hover(true); setTimeout(() => ctl.hover(false), DURATION + 240); }
  };
  const handlers = { pointerenter: enter, pointerleave: leave, focusin: focus, focusout: blur, click };
  const off = () => { for (const type in handlers) target.removeEventListener(type, run); };
  // An icon taken off the page stops listening to the parent it was bound to.
  const run = (e) => { if (ctl.svg && !ctl.svg.isConnected) off(); else handlers[e.type](e); };
  for (const type in handlers) target.addEventListener(type, run);
  return off;
}




/** Sets the variant for every icon inside `root` that does not choose its own. */
function setVariant(root, variant) {
  for (const [k, v] of Object.entries(VARIANTS[variant] || {})) root.style.setProperty(k, v);
}
return { animate, bindTrigger, setVariant };
})();

// Upstream: icons/_interface.js
const k_icons_interface_js = (() => {
// Shared shapes for the interface and layout icons: the disc, tile and window bodies,
// their layered markup, and the white symbol stroke drawn on them.
const { KR, OL, WHITES, f, circ, rr, rp } = k_packages_core_src_kit_js;

/** Round body on the circle keyline. */
const DISC = circ(15.5, 12.5, 11.5);
/** Square body on the square keyline. */
const TILE = rr(5.2, 2.2, 20.6, 20.6, KR);
/** Landscape window body. */
const WIN = rr(4, 3.3, 23, 18.4, KR);

/** A back piece: mid-tone fill with shadow and top glow, plus its outline. */
const back = (u, d, fill = u.loS) =>
  `<g filter="${u.sh}"><g filter="${u.hi}"><path d="${d}" fill="${fill}"/></g></g><path d="${d}" ${OL}/>`;
/** A front piece: light fill with top glow, plus its outline. */
const front = (u, d, fill = u.upS) =>
  `<g filter="${u.hi}"><path d="${d}" fill="${fill}"/></g><path d="${d}" ${OL}/>`;

/** A white symbol stroke (2.2) on a mid-tone body. */
const MARK = `fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${WHITES}`;

/** Plus centred on (cx, cy) with arms of half-length a. */
const plusPath = (a, cx = 15.5, cy = 12.5) => `M${f(cx - a)} ${f(cy)}H${f(cx + a)}M${f(cx)} ${f(cy - a)}V${f(cy + a)}`;

/** A rounded bar between two points, w wide, as a closed shape (for outlined parts). */
function bar(x1, y1, x2, y2, w, r = w / 2) {
  const d = Math.hypot(x2 - x1, y2 - y1) || 1e-6, nx = -(y2 - y1) / d * w / 2, ny = (x2 - x1) / d * w / 2;
  return rp([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]], r);
}

/** Progress of one item in a staggered run: item i of n starts later, all end by o=1. */
const stagger = (o, i, n, span = 0.6) => {
  const s = n > 1 ? (1 - span) * i / (n - 1) : 0;
  return Math.max(0, Math.min(1, (o - s) / span));
};

/** A tick mark scaled by s about (15.5, 12.9) and moved down by dy. */
const tick = (s = 1, dy = 0) => 'M' + [[10.4, 12.9], [14, 16.4], [20.6, 9.4]]
  .map(([x, y]) => `${f(15.5 + (x - 15.5) * s)} ${f(12.9 + (y - 12.9) * s + dy)}`).join('L');
return { DISC, TILE, WIN, back, front, MARK, plusPath, bar, stagger, tick };
})();

// Upstream: icons/layout-dashboard.js
const k_icons_layout_dashboard_js = (() => {
const { defineIcon, CR, rr, at } = k_packages_core_src_kit_js;
const { TILE, back } = k_icons_interface_js;

const defaultIcon = defineIcon({
  name: 'layout-dashboard',
  zh: '数据看板',
  category: 'layout',
  tags: ['dashboard', 'widgets', 'panels', 'overview', 'layout', '看板'],
  variants: ['plus', 'cog'],
  // Four cards of a dashboard; on hover the tall and short cards trade places.
  svg: (u) => `${back(u, TILE)}${[0, 1, 2, 3].map((i) => `<path data-n="k${i}" fill="#fff"/>`).join('')}`,
  target: (h) => ({ l: h ? 5.2 : 8.6, r: h ? 8.6 : 5.2 }),
  draw(p, E) {
    const col = (x, top, a, b) => {
      at(E['k' + a], { d: rr(x, 4.6, 6.9, top, CR) });
      at(E['k' + b], { d: rr(x, 4.6 + top + 2, 6.9, 13.8 - top, CR) });
    };
    col(7.6, p.l, 0, 1); col(16.5, p.r, 2, 3);
  }
});
return { default: defaultIcon };
})();

// Upstream: icons/backpack.js
const k_icons_backpack_js = (() => {
const { defineIcon, f, OL, DEEP, DEEPS, R, rp, rr, rattle, at, clamp01 } = k_packages_core_src_kit_js;

const BODY_PTS = R(6.4, 4.4, 18.2, 19.2), BODY_R = [6, 6, 2.4, 2.4];
const POCKET_PTS = R(9, 12.6, 13, 8.6), POCKET_R = [2, 2, 1.6, 1.6];
const BODY = rp(BODY_PTS, BODY_R), POCKET = rp(POCKET_PTS, POCKET_R);
const HANDLE = 'M12.6 6V4.2A2.9 2.9 0 0 1 18.4 4.2V6';
// A point turned by a degrees about the top of the carry loop.
const turn = (a) => {
  const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180);
  return ([x, y]) => [15.5 + (x - 15.5) * c - (y - 1.3) * s, 1.3 + (x - 15.5) * s + (y - 1.3) * c].map(f);
};
const seg = (t, x0, x1, y) => `M${t([x0, y]).join(' ')}L${t([x1, y]).join(' ')}`;

const defaultIcon = defineIcon({
  name: 'backpack',
  zh: '书包',
  category: 'education',
  tags: ['bag', 'school', 'rucksack', 'travel', 'student', '背包'],
  // A backpack with a front pocket; on hover the zip pull is tugged across, its tab trailing,
  // and the bag sways on its carry loop.
  svg: (u) => `<path data-n="loop" d="${HANDLE}" fill="none" stroke-width="2.2" stroke-linecap="round" ${DEEPS}/>
    <g filter="${u.sh}"><g filter="${u.hi}"><path data-n="body" d="${BODY}" fill="${u.loS}"/></g></g><path data-n="bodyO" d="${BODY}" ${OL}/>
    <path data-n="top" d="M12.2 8.8H18.8" class="ln" stroke="#fff" data-w="stroke"/>
    <g filter="${u.hi}"><path data-n="pk" d="${POCKET}" fill="${u.upS}"/></g><path data-n="pkO" d="${POCKET}" ${OL}/>
    <path data-n="zip" d="M11.4 15.4H19.6" class="ln" ${DEEPS}/>
    <path data-n="tab" d="${rr(-1.2, -0.6, 2.4, 4.2, 1.2)}" ${DEEP}/>`,
  target: (h) => ({ x: h ? 18.8 : 12.2 }),
  draw(p, E) {
    const k = clamp01((p.x - 12.2) / 6.6), rock = rattle(k, 5, 2), lag = rattle(k, -28, 2);
    if (rock) {
      const t = turn(rock), [a, b] = t([12.6, 6]), [c, d] = t([12.6, 4.2]), [g, h] = t([18.4, 4.2]), [i, j] = t([18.4, 6]);
      at(E.loop, { d: `M${a} ${b}L${c} ${d}A2.9 2.9 0 0 1 ${g} ${h}L${i} ${j}` });
      const body = rp(BODY_PTS.map(t), BODY_R), pk = rp(POCKET_PTS.map(t), POCKET_R);
      at(E.body, { d: body }); at(E.bodyO, { d: body }); at(E.pk, { d: pk }); at(E.pkO, { d: pk });
      at(E.top, { d: seg(t, 12.2, 18.8, 8.8) }); at(E.zip, { d: seg(t, 11.4, 19.6, 15.4) });
    } else {
      at(E.loop, { d: HANDLE }); at(E.body, { d: BODY }); at(E.bodyO, { d: BODY }); at(E.pk, { d: POCKET }); at(E.pkO, { d: POCKET });
      at(E.top, { d: 'M12.2 8.8H18.8' }); at(E.zip, { d: 'M11.4 15.4H19.6' });
    }
    // The tab hangs from the zip and swings behind the pull as it moves.
    const tab = `translate(${f(p.x)} 15.4)`;
    at(E.tab, { transform: rock ? `rotate(${f(rock)} 15.5 1.3) ${tab} rotate(${f(lag)})` : tab });
  }
});
return { default: defaultIcon };
})();

// Upstream: icons/calendar.js
const k_icons_calendar_js = (() => {
const { defineIcon, KR, CR, f, OL, R, rp, rr, at } = k_packages_core_src_kit_js;

// A fixed date keeps every build the same.
const TODAY = 17, TOMORROW = 18;

const defaultIcon = defineIcon({
  name: 'calendar',
  allow: { text: 'the date is the point of the icon' },
  zh: '日历',
  category: 'time',
  tags: ['date', 'day', 'schedule', 'event'],
  variants: ['plus', 'minus', 'check', 'x', 'clock', 'search', 'heart', 'star', 'sync', 'lock', 'alert', 'cog'],
  svg: (u) => {
    const body = rr(5.2, 3.4, 20.6, 19.4, KR);
    const sheet = rp(R(8.2, 9, 14.6, 10.8), [0, 0, CR, CR]);
    const head = rp(R(5.2, 3.4, 20.6, 5.6), [KR, KR, 0, 0]);
    const ring = rr(10.4, 1.6, 1.8, 3.8, 0.9) + rr(18.8, 1.6, 1.8, 3.8, 0.9);
    return `
    <g filter="${u.sh}"><path d="${body}" fill="${u.loS}"/></g>
    <path d="${sheet}" fill="#fff"/>
    <text x="15.5" y="17.4" text-anchor="middle" font-size="8.4" font-weight="700" data-t="fill:#81B0FF">${TOMORROW}</text>
    <g data-n="sheet"><path d="${sheet}" fill="#fff"/>
      <text x="15.5" y="17.4" text-anchor="middle" font-size="8.4" font-weight="700" data-t="fill:#4389FF">${TODAY}</text>
      <path data-n="shade" d="${sheet}" data-t="fill:#4389FF" opacity="0"/></g>
    <path d="${body}" ${OL}/>
    <g filter="${u.hi}"><path d="${head}" fill="${u.upS}"/></g>
    <path d="${head}" ${OL}/>
    <g data-n="rings"><path d="${ring}" fill="#fff"/><path d="${ring}" ${OL}/></g>`;
  },
  target: (h) => ({ o: h ? 1 : 0, rings: h ? -0.6 : 0 }),
  draw(p, E) {
    // Today's page turns up under the header: it foreshortens toward its top edge and
    // darkens as it faces away, uncovering tomorrow.
    const o = Math.max(0, Math.min(1, p.o));
    const sy = Math.cos(o * Math.PI / 2);
    at(E.sheet, { transform: `translate(0 9) scale(1 ${f(Math.max(0.001, sy))}) translate(0 -9)`, opacity: o > 0.985 ? 0 : 1 });
    at(E.shade, { opacity: f(0.45 * Math.sin(o * Math.PI / 2)) });
    at(E.rings, { transform: `translate(0 ${f(p.rings)})` });
  }
});
return { default: defaultIcon };
})();

// Upstream: icons/newspaper.js
const k_icons_newspaper_js = (() => {
const { defineIcon, KR, f, OL, DEEP, DEEPS, WHITES, R, rp, rr, lines, at } = k_packages_core_src_kit_js;

const HINGE = 7.4, W = 19.6;

const defaultIcon = defineIcon({
  name: 'newspaper',
  zh: '报纸',
  category: 'files',
  tags: ['news', 'newspaper', 'article', 'press', 'feed', 'blog', '新闻'],
  variants: ['plus', 'check', 'x', 'alert', 'clock', 'star', 'heart', 'search', 'sync', 'sparkle'],
  // A folded newspaper; on hover its front page turns back over the fold, showing the page inside.
  svg: (u) => {
    const back = rr(4, 3.3, 23, 18.4, KR);
    return `<g filter="${u.sh}"><g filter="${u.hi}"><path d="${back}" fill="${u.loS}"/></g></g><path d="${back}" ${OL}/>
      <path d="${lines(14.4, 9.4, [9.6, 6.8])}${lines(14.4, 15.4, [8.2])}" class="ln" ${WHITES}/>
      <g><g filter="${u.hi}"><path data-n="pf" fill="${u.upS}"/></g>
        <path data-n="shade" ${DEEP} opacity="0"/>
        <path data-n="pO" ${OL}/>
        <g data-n="print">
          <path d="${lines(10.4, 7.2, [13])}" class="ln" ${DEEPS}/>
          <path d="${rr(10.4, 10.6, 6.2, 6.6, 1)}" fill="${u.loS}"/>
          <path d="${lines(18.8, 11.8, [4.6, 3.4])}" class="ln" ${DEEPS} stroke-opacity=".55"/>
        </g></g>`;
  },
  target: (h) => ({ o: h ? 1 : 0 }),
  draw(p, E) {
    // The page narrows toward the fold like a turning leaf and darkens as it faces away.
    const o = Math.max(0, Math.min(1, p.o)), s = 1 - 0.8 * o;
    const d = rp(R(HINGE, 3.3, W * s, 18.4), [1.8, KR, KR, 1.8]);
    at(E.pf, { d }); at(E.pO, { d }); at(E.shade, { d, opacity: f(0.35 * o) });
    at(E.print, { transform: `translate(${HINGE} 0) scale(${f(Math.max(0.001, s))} 1) translate(${-HINGE} 0)`, opacity: f(Math.max(0, 1 - 1.6 * o)) });
  }
});
return { default: defaultIcon };
})();

// Upstream: icons/library.js
const k_icons_library_js = (() => {
const { defineIcon, f, OL, DEEPS, WHITES, R, rp, rr, at } = k_packages_core_src_kit_js;

// Book spines standing side by side: left edge, width, top; light ones alternate with mid ones.
const BOOKS = [[5.2, 4.6, 6.4], [9.8, 4.8, 3.2], [14.6, 4.2, 7.6], [18.8, 6.6, 5]];

const defaultIcon = defineIcon({
  name: 'library',
  zh: '书架',
  category: 'files',
  tags: ['library', 'books', 'bookshelf', 'collection', 'reading', '图书馆'],
  variants: ['plus', 'check', 'star', 'heart', 'search', 'sparkle'],
  // Books on a shelf; on hover the second book is drawn up out of the row.
  svg: (u) => {
    const book = (i) => {
      const [x, w, y] = BOOKS[i], d = rp(R(x, y, w, 23 - y), [1.2, 1.2, 0, 0]), light = i % 2 === 1;
      // The label is a band right across the spine, clipped at its edges.
      const mark = `<clipPath id="${u.id('k' + i)}"><path d="${d}"/></clipPath><path d="M${f(x - 1)} ${f(y + 3)}H${f(x + w + 1)}" clip-path="url(#${u.id('k' + i)})" fill="none" stroke-width="1.6" ${light ? `${DEEPS} stroke-opacity=".55"` : WHITES}/>`;
      return `<g data-n="b${i}"><g filter="${u.hi}"><path d="${d}" fill="${light ? u.upS : u.loS}"/></g><path d="${d}" ${OL}/>${mark}</g>`;
    };
    const shelf = rr(4, 19.6, 23, 3.8, 1.2);
    return `<g filter="${u.sh}">${BOOKS.map((_, i) => book(i)).join('')}</g>
      <g filter="${u.sh}"><g filter="${u.hi}"><path d="${shelf}" fill="${u.upS}"/></g></g><path d="${shelf}" ${OL}/>`;
  },
  target: (h) => ({ y: h ? -3.4 : 0 }),
  draw(p, E) { at(E.b1, { transform: `translate(0 ${f(p.y)})` }); }
});
return { default: defaultIcon };
})();

// Upstream: icons/notebook.js
const k_icons_notebook_js = (() => {
const { defineIcon, KR, CR, f, OL, ACC, DEEP, DEEPS, R, rp, rr, lines, at } = k_packages_core_src_kit_js;

const defaultIcon = defineIcon({
  name: 'notebook',
  zh: '笔记本',
  category: 'files',
  tags: ['journal', 'diary', 'notes', 'spiral'],
  variants: ['plus', 'check', 'x', 'heart', 'star', 'lock', 'search', 'sparkle', 'clock'],
  // A spiral notebook. On hover the cover turns over on its rings and folds away behind,
  // leaving the lined first page.
  svg: (u) => {
    const back = rr(6.3, 1, 18.4, 23, KR);
    const rings = [5.5, 10.2, 14.8, 19.5].map((y) => rr(3.8, y - 1.2, 7.4, 2.4, 1.2)).join('');
    return `
    <g filter="${u.sh}"><g filter="${u.hi}"><path d="${back}" fill="${u.loS}"/></g></g>
    <path d="${back}" ${OL}/>
    <path d="${rr(9.4, 3, 13.3, 19, CR)}" fill="#fff"/>
    <path d="${lines(13.4, 8.4, [7.4, 5])}" ${ACC}/>
    <g data-n="cvG"><g filter="${u.hi}"><path data-n="cv" fill="${u.upS}"/></g>
      <path data-n="shade" ${DEEP} opacity="0"/>
      <path data-n="cvO" ${OL}/>
      <g data-n="label"><path d="${lines(13.4, 7.4, [7])}" class="ln" ${DEEPS} stroke-opacity=".55"/></g></g>
    <path d="${rings}" ${DEEP}/>`;
  },
  target: (h) => ({ o: h ? 1 : 0 }),
  draw(p, E) {
    // The cover's width shrinks to its hinge on the rings, darkening as it faces away; at
    // the end it has gone round behind the back.
    const o = Math.max(0, Math.min(1, p.o));
    const s = Math.cos(o * Math.PI / 2), w = 15.3 * s;
    const d = rp(R(9.4, 1, w, 23), [1.6, KR, KR, 1.6]);
    at(E.cv, { d }); at(E.cvO, { d }); at(E.shade, { d, opacity: f(0.4 * Math.sin(o * Math.PI / 2)) });
    at(E.label, { transform: `translate(9.4 0) scale(${f(Math.max(0.001, s))} 1) translate(-9.4 0)` });
    at(E.cvG, { opacity: o > 0.985 ? 0 : 1 });
  }
});
return { default: defaultIcon };
})();

// Upstream: icons/clock.js
const k_icons_clock_js = (() => {
const { defineIcon, CLOCK_MINUTES, f, OL, circ, sector, at } = k_packages_core_src_kit_js;

const defaultIcon = defineIcon({
  name: 'clock',
  zh: '时钟',
  category: 'time',
  tags: ['time', 'hour', 'watch', 'history'],
  variants: ['plus', 'minus', 'check', 'x', 'alert'],
  svg: (u) => `
    <g filter="${u.sh}"><g filter="${u.hi}"><path d="${circ(15.5, 12.5, 11.5)}" fill="${u.loS}"/></g></g>
    <path d="${circ(15.5, 12.5, 11.5)}" ${OL}/>
    <path d="${circ(15.5, 12.5, 8.2)}" fill="#fff"/>
    <g filter="${u.hi}"><path data-n="sweep" fill="${u.upS}"/></g>
    <path data-n="hh" d="M15.5 12.5V8.3" stroke-width="2.6" stroke-linecap="round" data-t="stroke:#89B5FF"/>
    <path data-n="mh" d="M15.5 12.5V6.2" stroke-width="2" stroke-linecap="round" data-t="stroke:#2F6FE0"/>
    <circle cx="15.5" cy="12.5" r="1.7" data-t="fill:#2F6FE0"/>`,
  target: (h) => {
    // Time moves on: the hands run 25 minutes forward (10:08 to 10:33, still well apart)
    // and the face marks the stretch passed.
    const m = CLOCK_MINUTES, sw = h ? 150 : 0;
    return { base: m * 6, sw, mA: m * 6 + sw, hA: m / 2 + sw / 12 };
  },
  draw(p, E) {
    at(E.sweep, { d: sector(p.base, Math.max(0, p.sw), 7) });
    at(E.mh, { transform: `rotate(${f(p.mA)} 15.5 12.5)` });
    at(E.hh, { transform: `rotate(${f(p.hA)} 15.5 12.5)` });
  }
});
return { default: defaultIcon };
})();

// Upstream: icons/book-open.js
const k_icons_book_open_js = (() => {
const { defineIcon, KR, f, OL, ACC, DEEP, rp, at, clamp01 } = k_packages_core_src_kit_js;

const COVER = rp([[4, 3.6], [27, 3.6], [27, 21.2], [15.5, 22.8], [4, 21.2]], [KR, KR, KR, 1.2, KR]);
const LEFT = 'M15.5 7C12.8 5.6 9.4 5.2 6.2 5.6V19.2C9.4 18.8 12.8 19.4 15.5 20.6Z';
const RIGHT = 'M15.5 7C18.2 5.6 21.6 5.2 24.8 5.6V19.2C21.6 18.8 18.2 19.4 15.5 20.6Z';
const LINES_R = 'M17.8 10.6H23M17.8 13.6H21.4', LINES_L = 'M13.2 10.6H8M13.2 13.6H9.6';

const defaultIcon = defineIcon({
  name: 'book-open',
  zh: '打开的书',
  category: 'education',
  tags: ['read', 'reading', 'library', 'study', 'docs', '阅读'],
  variants: ['check', 'star', 'plus', 'clock'],
  // An open book; on hover the right page turns over onto the left.
  svg: (u) => `<g filter="${u.sh}"><g filter="${u.hi}"><path d="${COVER}" fill="${u.loS}"/></g></g><path d="${COVER}" ${OL}/>
    <path d="${LEFT}" fill="#fff"/><path d="${LINES_L}" ${ACC}/>
    <path d="${RIGHT}" fill="#fff"/><path d="${LINES_R}" ${ACC}/>
    <g data-n="pg"><path d="${RIGHT}" fill="#fff"/><path d="${LINES_R}" ${ACC}/><path data-n="sh" d="${RIGHT}" ${DEEP} opacity="0"/></g>`,
  target: (h) => ({ o: h ? 1 : 0 }),
  draw(p, E) {
    // The page swings about the spine: it narrows, darkens edge-on, then lies mirrored on the left.
    const o = clamp01(p.o), s = Math.cos(o * Math.PI);
    at(E.pg, { transform: `translate(15.5 0) scale(${f(Math.abs(s) < 0.001 ? 0.001 : s)} 1) translate(-15.5 0)` });
    at(E.sh, { opacity: f(0.4 * Math.sin(o * Math.PI)) });
  }
});
return { default: defaultIcon };
})();

// Upstream: icons/music.js
const k_icons_music_js = (() => {
const { defineIcon, f, OL, rp, at } = k_packages_core_src_kit_js;

// A note head tilted 18° about its own centre, drawn clockwise like the stems so the two
// join into one shape.
const TILT = 18 * Math.PI / 180;
const head = (cx, cy) => {
  const dx = 3.6 * Math.cos(TILT), dy = 3.6 * Math.sin(TILT);
  return `M${f(cx - dx)} ${f(cy + dy)}A3.6 2.7 -18 1 1 ${f(cx + dx)} ${f(cy - dy)}A3.6 2.7 -18 1 1 ${f(cx - dx)} ${f(cy + dy)}Z`;
};
// Each stem runs up from the right half of its head and ends at the head's centre line.
const L = [10.9, 20.1], Rt = [21.5, 17.9];
const STEMS = rp([[L[0] + 0.2, 4.4], [Rt[0] + 2.4, 1.8], [Rt[0] + 2.4, Rt[1]], [Rt[0] + 0.2, Rt[1]], [Rt[0] + 0.2, 5.6], [L[0] + 2.4, 7.6], [L[0] + 2.4, L[1]], [L[0] + 0.2, L[1]]], [0.8, 0.8, 0.6, 0.6, 0.3, 0.3, 0.6, 0.6]);
const NOTE = STEMS + head(...L) + head(...Rt);

const defaultIcon = defineIcon({
  name: 'music',
  zh: '音乐',
  category: 'media',
  tags: ['note', 'song', 'audio', 'melody'],
  variants: ['plus', 'heart', 'star', 'sparkle'],
  off: true,
  // Two beamed notes that bounce on hover.
  svg: (u) => `<g data-n="g">
      <g filter="${u.sh}"><g filter="${u.hi}"><path d="${NOTE}" fill="${u.loS}"/></g></g><path d="${NOTE}" ${OL}/>
    </g>`,
  target: (h) => ({ y: h ? -1.4 : 0, a: h ? -6 : 0 }),
  draw(p, E) { at(E.g, { transform: `translate(0 ${f(p.y)}) rotate(${f(p.a)} 15.5 12.5)` }); }
});
return { default: defaultIcon };
})();

// Upstream: icons/chart-pie.js
const k_icons_chart_pie_js = (() => {
const { defineIcon, f, OL, sector, at } = k_packages_core_src_kit_js;

// The pie sits a little down and left so the slice pulled out up-right stays in bounds.
const CX = 14.7, CY = 13.3, RAD = 10, BASE = 20, SW = 100, MID = (BASE + SW / 2) * Math.PI / 180;

const defaultIcon = defineIcon({
  name: 'chart-pie',
  zh: '饼图',
  category: 'charts',
  tags: ['chart', 'pie', 'share', 'proportion', 'statistics', 'analytics', '占比'],
  variants: ['plus', 'x', 'search', 'cog'],
  // A pie chart; on hover one slice slides out of the pie.
  svg: (u) => {
    const rest = sector(BASE + SW, 360 - SW, RAD, CX, CY), slice = sector(BASE, SW, RAD, CX, CY);
    return `<g filter="${u.sh}"><g filter="${u.hi}"><path d="${rest}" fill="${u.loS}"/></g></g><path d="${rest}" ${OL}/>
      <g data-n="sl"><g filter="${u.sh}"><g filter="${u.hi}"><path d="${slice}" fill="${u.upS}"/></g></g><path d="${slice}" ${OL}/></g>`;
  },
  target: (h) => ({ d: h ? 2.7 : 0 }),
  draw(p, E) { at(E.sl, { transform: `translate(${f(p.d * Math.sin(MID))} ${f(-p.d * Math.cos(MID))})` }); }
});
return { default: defaultIcon };
})();

// Upstream: icons/folder.js
const k_icons_folder_js = (() => {
const { defineIcon, KR, f, OL, LINE, rp, rr, at } = k_packages_core_src_kit_js;

const FOLDER_BACK_R = [KR, 1.4, 1.4, KR, KR, KR];

const defaultIcon = defineIcon({
  name: 'folder',
  zh: '文件夹',
  category: 'files',
  tags: ['directory', 'open', 'files'],
  variants: ['plus', 'minus', 'check', 'x', 'alert', 'info', 'up', 'down', 'right', 'clock', 'star', 'heart', 'lock', 'search', 'sync', 'cog', 'sparkle', 'bolt'],
  svg: (u) => `
    <g filter="${u.sh}"><path data-n="back" fill="${u.lo(21)}"/></g>
    <path data-n="backO" ${OL}/>
    <g data-n="file"><path d="${rr(0, 0, 17, 9, 1)}" fill="#fff"/><path d="M5.5 2.3H11.5" ${LINE} stroke-width="1"/></g>
    <g filter="${u.hi}"><path data-n="front" fill="${u.up(18)}"/></g>
    <path data-n="frontO" ${OL}/>`,
  target: (h) => ({
    back: h ? [[4, 3], [11.2, 3], [14.2, 6], [27, 6], [27.6, 23], [4.6, 23]] : [[4, 2], [11.2, 2], [14.2, 5], [27, 5], [27, 23], [4, 23]],
    fx: h ? 7.9 : 7,
    front: h ? [[6.8, 13], [29.3, 13], [27.6, 23], [5.4, 23]] : [[4, 5], [27, 5], [27, 23], [4, 23]],
    fr: h ? 1.8 : KR
  }),
  draw(p, E) {
    const b = rp(p.back, FOLDER_BACK_R), fr = rp(p.front, p.fr);
    at(E.back, { d: b }); at(E.backO, { d: b });
    at(E.file, { transform: `translate(${f(p.fx)} 9)` });
    at(E.front, { d: fr }); at(E.frontO, { d: fr });
  }
});
return { default: defaultIcon };
})();

const LAYERED = Object.freeze({"layout-dashboard":k_icons_layout_dashboard_js.default,"backpack":k_icons_backpack_js.default,"calendar":k_icons_calendar_js.default,"newspaper":k_icons_newspaper_js.default,"library":k_icons_library_js.default,"notebook":k_icons_notebook_js.default,"clock":k_icons_clock_js.default,"book-open":k_icons_book_open_js.default,"music":k_icons_music_js.default,"chart-pie":k_icons_chart_pie_js.default,"folder":k_icons_folder_js.default});

// Upstream: selected icons-line/*.json (regular stroke) and icons-duotone/wallet.json
const LINE = Object.freeze({"layout-dashboard":{"name":"layout-dashboard","zh":"数据看板","key":"landscape","category":"layout","tags":["dashboard","widgets","panels","overview","layout","看板"],"fx":[{"t":"keys","on":["hl"],"y":[-2.5,0.3]},{"t":"keys","on":["hr"],"y":[2.5,-0.3]}],"w":{"2":{"o":[{"d":"M3 10.4C3 8.171 3 6.757 3.879 5.879C4.757 5 6.171 5 8.4 5L15.6 5C17.829 5 19.243 5 20.121 5.879C21 6.757 21 8.171 21 10.4L21 13.6C21 15.829 21 17.243 20.121 18.121C19.243 19 17.829 19 15.6 19L8.4 19C6.171 19 4.757 19 3.879 18.121C3 17.243 3 15.829 3 13.6Z","k":"shell","key":"frame","part":"#0","tint":true},{"d":"M12 6L12 18","k":"line","key":"v","part":"#1","on":"frame","lit":true,"clip":[["frame","in"]]},{"d":"M4 15L12 15","k":"line","key":"hl","part":"#2","on":"frame","lit":true,"clip":[["frame","in"]]},{"d":"M12 9L20 9","k":"line","key":"hr","part":"#3","on":"frame","lit":true,"clip":[["frame","in"]]}],"f":[{"d":"M3 10.4C3 8.171 3 6.757 3.879 5.879C4.757 5 6.171 5 8.4 5L15.6 5C17.829 5 19.243 5 20.121 5.879C21 6.757 21 8.171 21 10.4L21 13.6C21 15.829 21 17.243 20.121 18.121C19.243 19 17.829 19 15.6 19L8.4 19C6.171 19 4.757 19 3.879 18.121C3 17.243 3 15.829 3 13.6Z","k":"shell","key":"frame","part":"#0"},{"d":"M12 7L12 17","k":"line","key":"v","part":"#1","on":"frame"},{"d":"M5.05 15L12 15","k":"line","key":"hl","part":"#2","on":"frame"},{"d":"M12 9L18.95 9","k":"line","key":"hr","part":"#3","on":"frame"}],"x":[],"a":[]}}},"backpack":{"name":"backpack","zh":"书包","key":"portrait","category":"education","tags":["bag","school","rucksack","travel","student","背包"],"fx":{"t":"wiggle","on":"all","o":[12,2],"deg":7,"hz":2.4},"w":{"2":{"o":[{"d":"M9 7V5A2 2 0 0 1 11 3H13A2 2 0 0 1 15 5V7","k":"line","key":"handle","part":"#0"},{"d":"M5 14C5 11.228 5 9.343 6.172 8.172C7.343 7 9.228 7 12 7L12 7C14.772 7 16.657 7 17.828 8.172C19 9.343 19 11.228 19 14L19 16.5C19 18.357 19 19.536 18.268 20.268C17.536 21 16.357 21 14.5 21L9.5 21C7.643 21 6.464 21 5.732 20.268C5 19.536 5 18.357 5 16.5Z","k":"shell","key":"bag","part":"#1","tint":true},{"d":"M9 12L15 12","k":"line","key":"strap","part":"#2","on":"bag","lit":true},{"d":"M9 21V18A2 2 0 0 1 11 16H13A2 2 0 0 1 15 18V21","k":"line","key":"pocket","part":"#3","on":"bag","lit":true,"clip":[["bag","in"]]}],"f":[{"d":"M9 7V5A2 2 0 0 1 11 3H13A2 2 0 0 1 15 5V7","k":"line","key":"handle","part":"#0"},{"d":"M5 14C5 11.228 5 9.343 6.172 8.172C7.343 7 9.228 7 12 7L12 7C14.772 7 16.657 7 17.828 8.172C19 9.343 19 11.228 19 14L19 16.5C19 18.357 19 19.536 18.268 20.268C17.536 21 16.357 21 14.5 21L9.5 21C7.643 21 6.464 21 5.732 20.268C5 19.536 5 18.357 5 16.5Z","k":"shell","key":"bag","part":"#1"},{"d":"M9 12L15 12","k":"line","key":"strap","part":"#2","on":"bag"},{"d":"M9 23L9 18A2 2 0 0 1 11 16L13 16A2 2 0 0 1 15 18L15 23","k":"line","key":"pocket","part":"#3","on":"bag"}],"x":[],"a":[]}}},"calendar":{"name":"calendar","zh":"日历","key":"square","category":"time","tags":["date","day","schedule","event"],"fx":{"t":"variable","on":["d0","d1","d2","d3","d4","d5"],"mode":"cumulative","step":110},"w":{"2":{"o":[{"d":"M4 10.3C4 7.7 4 6.05 5.025 5.025C6.05 4 7.7 4 10.3 4L13.7 4C16.3 4 17.95 4 18.975 5.025C20 6.05 20 7.7 20 10.3L20 13.7C20 16.3 20 17.95 18.975 18.975C17.95 20 16.3 20 13.7 20L10.3 20C7.7 20 6.05 20 5.025 18.975C4 17.95 4 16.3 4 13.7Z","k":"shell","key":"box","part":"#0","tint":true},{"d":"M5 8L19 8","k":"line","key":"band","part":"#1","lit":true,"clip":[["box","in"]]},{"d":"M6.88 11.96A1.1199999999999999 1.1199999999999999 0 1 1 9.12 11.96A1.1199999999999999 1.1199999999999999 0 1 1 6.88 11.96Z","k":"solid","key":"d0","part":"#2","on":"box","vc":0,"lit":true},{"d":"M10.88 11.96A1.1199999999999999 1.1199999999999999 0 1 1 13.12 11.96A1.1199999999999999 1.1199999999999999 0 1 1 10.88 11.96Z","k":"solid","key":"d1","part":"#3","on":"box","vc":1,"lit":true},{"d":"M14.88 11.96A1.1199999999999999 1.1199999999999999 0 1 1 17.12 11.96A1.1199999999999999 1.1199999999999999 0 1 1 14.88 11.96Z","k":"solid","key":"d2","part":"#4","on":"box","vc":2,"lit":true},{"d":"M6.88 16.04A1.1199999999999999 1.1199999999999999 0 1 1 9.12 16.04A1.1199999999999999 1.1199999999999999 0 1 1 6.88 16.04Z","k":"solid","key":"d3","part":"#5","on":"box","vc":3,"lit":true},{"d":"M10.88 16.04A1.1199999999999999 1.1199999999999999 0 1 1 13.12 16.04A1.1199999999999999 1.1199999999999999 0 1 1 10.88 16.04Z","k":"solid","key":"d4","part":"#6","on":"box","vc":4,"lit":true},{"d":"M14.88 16.04A1.1199999999999999 1.1199999999999999 0 1 1 17.12 16.04A1.1199999999999999 1.1199999999999999 0 1 1 14.88 16.04Z","k":"solid","key":"d5","part":"#7","on":"box","vc":5,"lit":true}],"f":[{"d":"M4 10.3C4 7.7 4 6.05 5.025 5.025C6.05 4 7.7 4 10.3 4L13.7 4C16.3 4 17.95 4 18.975 5.025C20 6.05 20 7.7 20 10.3L20 13.7C20 16.3 20 17.95 18.975 18.975C17.95 20 16.3 20 13.7 20L10.3 20C7.7 20 6.05 20 5.025 18.975C4 17.95 4 16.3 4 13.7Z","k":"shell","key":"box","part":"#0"},{"d":"M6.88 11.96A1.1199999999999999 1.1199999999999999 0 1 1 9.12 11.96A1.1199999999999999 1.1199999999999999 0 1 1 6.88 11.96Z","k":"solid","key":"d0","part":"#1","on":"box","vc":0},{"d":"M10.88 11.96A1.1199999999999999 1.1199999999999999 0 1 1 13.12 11.96A1.1199999999999999 1.1199999999999999 0 1 1 10.88 11.96Z","k":"solid","key":"d1","part":"#2","on":"box","vc":1},{"d":"M14.88 11.96A1.1199999999999999 1.1199999999999999 0 1 1 17.12 11.96A1.1199999999999999 1.1199999999999999 0 1 1 14.88 11.96Z","k":"solid","key":"d2","part":"#3","on":"box","vc":2},{"d":"M6.88 16.04A1.1199999999999999 1.1199999999999999 0 1 1 9.12 16.04A1.1199999999999999 1.1199999999999999 0 1 1 6.88 16.04Z","k":"solid","key":"d3","part":"#4","on":"box","vc":3},{"d":"M10.88 16.04A1.1199999999999999 1.1199999999999999 0 1 1 13.12 16.04A1.1199999999999999 1.1199999999999999 0 1 1 10.88 16.04Z","k":"solid","key":"d4","part":"#5","on":"box","vc":4},{"d":"M14.88 16.04A1.1199999999999999 1.1199999999999999 0 1 1 17.12 16.04A1.1199999999999999 1.1199999999999999 0 1 1 14.88 16.04Z","k":"solid","key":"d5","part":"#6","on":"box","vc":5}],"x":[],"a":[]}}},"newspaper":{"name":"newspaper","zh":"报纸","key":"landscape","category":"files","tags":["news","newspaper","article","press","feed","blog","新闻"],"fx":{"t":"draw","on":["t1","t2"]},"w":{"2":{"o":[{"d":"M7 9C7 7.643 7 6.464 7.732 5.732C8.464 5 9.643 5 11 5L16.5 5C18.357 5 19.536 5 20.268 5.732C21 6.464 21 7.643 21 9.5L21 14.5C21 16.357 21 17.536 20.268 18.268C19.536 19 18.357 19 16.5 19L5.7 19C4.585 19 3.879 19 3.439 18.561C3 18.121 3 17.415 3 16.3L3 10.8C3 10.057 3 9.586 3.293 9.293C3.586 9 4.057 9 4.8 9L7 9Z","k":"shell","key":"sheet","part":"#0","tint":true},{"d":"M7 9V17A2 2 0 0 1 5 19","k":"line","key":"fold","part":"#1","on":"sheet"},{"d":"M11 10L17 10","k":"line","key":"t1","part":"#2","on":"sheet","lit":true},{"d":"M11 14L14.6 14","k":"line","key":"t2","part":"#3","on":"sheet","lit":true}],"f":[{"d":"M7 9C7 7.643 7 6.464 7.732 5.732C8.464 5 9.643 5 11 5L16.5 5C18.357 5 19.536 5 20.268 5.732C21 6.464 21 7.643 21 9.5L21 14.5C21 16.357 21 17.536 20.268 18.268C19.536 19 18.357 19 16.5 19L5.7 19C4.585 19 3.879 19 3.439 18.561C3 18.121 3 17.415 3 16.3L3 10.8C3 10.057 3 9.586 3.293 9.293C3.586 9 4.057 9 4.8 9L7 9Z","k":"shell","key":"sheet","part":"#0"},{"d":"M7 10.828L7 22","k":"line","key":"fold","part":"#1","on":"sheet"},{"d":"M11 10L17 10","k":"line","key":"t1","part":"#2","on":"sheet"},{"d":"M11 14L14.6 14","k":"line","key":"t2","part":"#3","on":"sheet"}],"x":[],"a":[]}}},"library":{"name":"library","zh":"书架","key":"square","category":"files","tags":["library","books","bookshelf","collection","reading","图书馆"],"fx":{"t":"keys","on":["b3"],"o":[15.1,21],"r":[7,-1.5],"ms":360},"w":{"2":{"o":[{"d":"M4 5.8C4 5.057 4 4.586 4.293 4.293C4.586 4 5.057 4 5.8 4L6.2 4C6.943 4 7.414 4 7.707 4.293C8 4.586 8 5.057 8 5.8L8 20L5.8 20C5.057 20 4.586 20 4.293 19.707C4 19.414 4 18.943 4 18.2Z","k":"shell","key":"b1","part":"up","tint":true},{"d":"M8 8L10.2 8C10.943 8 11.414 8 11.707 8.293C12 8.586 12 9.057 12 9.8L12 18.2C12 18.943 12 19.414 11.707 19.707C11.414 20 10.943 20 10.2 20L8 20Z","k":"shell","key":"b2","part":"up","tint":true},{"d":"M15.624 18.073C15.747 18.806 15.825 19.271 16.162 19.511C16.499 19.752 16.964 19.674 17.697 19.552L18.091 19.486C18.824 19.363 19.289 19.285 19.529 18.948C19.77 18.611 19.692 18.146 19.569 17.413L18.018 8.142C17.895 7.409 17.817 6.945 17.48 6.704C17.143 6.463 16.678 6.541 15.945 6.664L15.551 6.73C14.818 6.852 14.353 6.93 14.113 7.267C13.872 7.605 13.95 8.069 14.073 8.802Z","k":"shell","key":"b3","part":"#2","occ":true,"lit":true,"tint":true}],"f":[{"d":"M4 5.8C4 5.057 4 4.586 4.293 4.293C4.586 4 5.057 4 5.8 4L6.2 4C6.943 4 7.414 4 7.707 4.293C8 4.586 8 5.057 8 5.8L8 20L5.8 20C5.057 20 4.586 20 4.293 19.707C4 19.414 4 18.943 4 18.2Z","k":"shell","key":"b1","part":"up"},{"d":"M8 8L10.2 8C10.943 8 11.414 8 11.707 8.293C12 8.586 12 9.057 12 9.8L12 18.2C12 18.943 12 19.414 11.707 19.707C11.414 20 10.943 20 10.2 20L8 20Z","k":"shell","key":"b2","part":"up"},{"d":"M15.624 18.073C15.747 18.806 15.825 19.271 16.162 19.511C16.499 19.752 16.964 19.674 17.697 19.552L18.091 19.486C18.824 19.363 19.289 19.285 19.529 18.948C19.77 18.611 19.692 18.146 19.569 17.413L18.018 8.142C17.895 7.409 17.817 6.945 17.48 6.704C17.143 6.463 16.678 6.541 15.945 6.664L15.551 6.73C14.818 6.852 14.353 6.93 14.113 7.267C13.872 7.605 13.95 8.069 14.073 8.802Z","k":"shell","key":"b3","part":"#2","occ":true}],"x":[],"a":[]}}},"notebook":{"name":"notebook","zh":"笔记本","key":"portrait","category":"files","tags":["journal","diary","notes","spiral"],"fx":{"t":"draw","on":["l1","l2"]},"w":{"2":{"o":[{"d":"M7 7.5C7 5.643 7 4.464 7.732 3.732C8.464 3 9.643 3 11.5 3L14.5 3C16.357 3 17.536 3 18.268 3.732C19 4.464 19 5.643 19 7.5L19 16.5C19 18.357 19 19.536 18.268 20.268C17.536 21 16.357 21 14.5 21L11.5 21C9.643 21 8.464 21 7.732 20.268C7 19.536 7 18.357 7 16.5Z","k":"shell","key":"cover","part":"#0","tint":true},{"d":"M5 7L7 7M5 12L7 12M5 17L7 17","k":"line","key":"rings","part":"#1"},{"d":"M11 8L15 8","k":"line","key":"l1","part":"#2","on":"cover","lit":true},{"d":"M11 12L13.2 12","k":"line","key":"l2","part":"#3","on":"cover","lit":true}],"f":[{"d":"M7 7.5C7 5.643 7 4.464 7.732 3.732C8.464 3 9.643 3 11.5 3L14.5 3C16.357 3 17.536 3 18.268 3.732C19 4.464 19 5.643 19 7.5L19 16.5C19 18.357 19 19.536 18.268 20.268C17.536 21 16.357 21 14.5 21L11.5 21C9.643 21 8.464 21 7.732 20.268C7 19.536 7 18.357 7 16.5Z","k":"shell","key":"cover","part":"#0"},{"d":"M5 7L7 7M5 12L7 12M5 17L7 17","k":"line","key":"rings","part":"#1"},{"d":"M11 8L15 8","k":"line","key":"l1","part":"#2","on":"cover"},{"d":"M11 12L13.2 12","k":"line","key":"l2","part":"#3","on":"cover"}],"x":[],"a":[]}}},"clock":{"name":"clock","zh":"时间","key":"circle","category":"time","tags":["time","hour","watch","history"],"fx":{"t":"rotate","on":["min"],"deg":360,"o":[12,12]},"w":{"2":{"o":[{"d":"M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12Z","k":"shell","key":"face","part":"#0","tint":true},{"d":"M12 12L12 7","k":"line","key":"min","part":"#1","on":"face","lit":true},{"d":"M12 12L15.9 14.25","k":"line","key":"hour","part":"#2","on":"face","lit":true}],"f":[{"d":"M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12Z","k":"shell","key":"face","part":"#0"},{"d":"M12 12L12 7","k":"line","key":"min","part":"#1","on":"face"},{"d":"M12 12L15.9 14.25","k":"line","key":"hour","part":"#2","on":"face"}],"x":[],"a":[]}}},"book-open":{"name":"book-open","zh":"打开的书","key":"landscape","category":"education","tags":["read","reading","library","study","docs","阅读"],"fx":{"t":"leaf","on":["leaf1","leaf2"],"o":[12,12],"ms":560,"stagger":220},"w":{"2":{"o":[{"d":"M12 9A3 3 0 0 1 15 6H19.5A1.5 1.5 0 0 1 21 7.5V15.5A1.5 1.5 0 0 1 19.5 17H15A3 3 0 0 0 12 20A3 3 0 0 0 9 17H4.5A1.5 1.5 0 0 1 3 15.5V7.5A1.5 1.5 0 0 1 4.5 6H9A3 3 0 0 1 12 9Z","k":"shell","key":"book","part":"#0","tint":true},{"d":"M12 9L12 20","k":"line","key":"spine","part":"#1","on":"book","lit":true,"clip":[["book","in"]]},{"d":"M12 9A3 3 0 0 1 15 6H19.5A1.5 1.5 0 0 1 21 7.5V15.5A1.5 1.5 0 0 1 19.5 17H15A3 3 0 0 0 12 20Z","k":"shell","key":"leaf1","part":"#2","cutD":"M12 9A3 3 0 0 1 15 6H19.5A1.5 1.5 0 0 1 21 7.5V15.5A1.5 1.5 0 0 1 19.5 17H15A3 3 0 0 0 12 20Z","ghost":true,"tint":true},{"d":"M12 9A3 3 0 0 1 15 6H19.5A1.5 1.5 0 0 1 21 7.5V15.5A1.5 1.5 0 0 1 19.5 17H15A3 3 0 0 0 12 20Z","k":"shell","key":"leaf2","part":"#3","cutD":"M12 9A3 3 0 0 1 15 6H19.5A1.5 1.5 0 0 1 21 7.5V15.5A1.5 1.5 0 0 1 19.5 17H15A3 3 0 0 0 12 20Z","ghost":true,"tint":true}],"f":[{"d":"M12 9A3 3 0 0 1 15 6H19.5A1.5 1.5 0 0 1 21 7.5V15.5A1.5 1.5 0 0 1 19.5 17H15A3 3 0 0 0 12 20A3 3 0 0 0 9 17H4.5A1.5 1.5 0 0 1 3 15.5V7.5A1.5 1.5 0 0 1 4.5 6H9A3 3 0 0 1 12 9Z","k":"shell","key":"book","part":"#0"},{"d":"M12 11L12 16","k":"line","key":"spine","part":"#1","on":"book"},{"d":"M12 9A3 3 0 0 1 15 6H19.5A1.5 1.5 0 0 1 21 7.5V15.5A1.5 1.5 0 0 1 19.5 17H15A3 3 0 0 0 12 20Z","k":"shell","key":"leaf1","part":"#2","occ":true,"ghost":true},{"d":"M12 9A3 3 0 0 1 15 6H19.5A1.5 1.5 0 0 1 21 7.5V15.5A1.5 1.5 0 0 1 19.5 17H15A3 3 0 0 0 12 20Z","k":"shell","key":"leaf2","part":"#3","occ":true,"ghost":true}],"x":[],"a":[]}}},"music":{"name":"music","zh":"音乐","key":"square","category":"media","tags":["note","song","audio","melody"],"fx":{"t":"wiggle","on":"all","o":[11,21],"deg":7,"hz":2.4},"w":{"2":{"o":[{"d":"M8 17.5L8 6L19 4L19 15.5","k":"line","key":"stems","part":"#0"},{"d":"M3 17.5A2.5 2.5 0 1 1 8 17.5A2.5 2.5 0 1 1 3 17.5Z","k":"shell","key":"h1","part":"#1","tint":true},{"d":"M14 15.5A2.5 2.5 0 1 1 19 15.5A2.5 2.5 0 1 1 14 15.5Z","k":"shell","key":"h2","part":"#2","tint":true}],"f":[{"d":"M8 17.5L8 6L19 4L19 15.5","k":"line","key":"stems","part":"#0"},{"d":"M3 17.5A2.5 2.5 0 1 1 8 17.5A2.5 2.5 0 1 1 3 17.5Z","k":"shell","key":"h1","part":"#1"},{"d":"M14 15.5A2.5 2.5 0 1 1 19 15.5A2.5 2.5 0 1 1 14 15.5Z","k":"shell","key":"h2","part":"#2"}],"x":[],"a":[]}}},"chart-pie":{"name":"chart-pie","zh":"饼图","key":"circle","category":"charts","tags":["chart","pie","share","proportion","statistics","analytics","占比"],"fx":{"t":"keys","on":["slice"],"x":[0.9],"y":[-0.9],"ms":300},"w":{"2":{"o":[{"d":"M10 14L19.416 14A1 1 0 0 1 20.343 15.375A9 9 0 1 1 8.625 3.657A1 1 0 0 1 10 4.584Z","k":"shell","key":"pie","part":"#0","tint":true},{"d":"M14 9.25L14 4.584A1 1 0 0 1 15.375 3.657A9 9 0 0 1 20.343 8.625A1 1 0 0 1 19.416 10L14.75 10A0.75 0.75 0 0 1 14 9.25Z","k":"shell","key":"slice","part":"#1","lit":true,"tint":true}],"f":[{"d":"M10 14L19.416 14A1 1 0 0 1 20.343 15.375A9 9 0 1 1 8.625 3.657A1 1 0 0 1 10 4.584Z","k":"shell","key":"pie","part":"#0"},{"d":"M14 9.25L14 4.584A1 1 0 0 1 15.375 3.657A9 9 0 0 1 20.343 8.625A1 1 0 0 1 19.416 10L14.75 10A0.75 0.75 0 0 1 14 9.25Z","k":"shell","key":"slice","part":"#1"}],"x":[],"a":[]}}},"folder":{"name":"folder","zh":"文件夹","key":"landscape","category":"files","tags":["directory","open","files"],"fx":{"t":"bounce","on":"all","o":[12,20]},"w":{"2":{"o":[{"d":"M3 7.7C3 6.585 3 5.879 3.439 5.439C3.879 5 4.585 5 5.7 5L7.923 5C8.45 5 8.825 5 9.123 5.151C9.422 5.302 9.643 5.605 9.955 6.03L10.915 7.338C11.115 7.611 11.257 7.806 11.449 7.903C11.641 8 11.882 8 12.221 8L16.5 8C18.357 8 19.536 8 20.268 8.732C21 9.464 21 10.643 21 12.5L21 13.6C21 15.829 21 17.243 20.121 18.121C19.243 19 17.829 19 15.6 19L8.4 19C6.171 19 4.757 19 3.879 18.121C3 17.243 3 15.829 3 13.6Z","k":"shell","key":"folder","part":"#0","tint":true},{"d":"M7.4 12L16.6 12","k":"line","key":"front","part":"#1","lit":true}],"f":[{"d":"M3 7.7C3 6.585 3 5.879 3.439 5.439C3.879 5 4.585 5 5.7 5L7.923 5C8.45 5 8.825 5 9.123 5.151C9.422 5.302 9.643 5.605 9.955 6.03L10.915 7.338C11.115 7.611 11.257 7.806 11.449 7.903C11.641 8 11.882 8 12.221 8L16.5 8C18.357 8 19.536 8 20.268 8.732C21 9.464 21 10.643 21 12.5L21 13.6C21 15.829 21 17.243 20.121 18.121C19.243 19 17.829 19 15.6 19L8.4 19C6.171 19 4.757 19 3.879 18.121C3 17.243 3 15.829 3 13.6Z","k":"shell","key":"folder","part":"#0"}],"x":[],"a":[]}}},"wallet":{"name":"wallet","zh":"钱包","key":"landscape","category":"commerce","tags":["money","payment","purse","cash"],"fx":{"t":"keys","on":["dot"],"o":[17.5,9.5],"s":[0.4,1.25]},"w":{"2":{"o":[{"d":"M3 10.4C3 8.171 3 6.757 3.879 5.879C4.757 5 6.171 5 8.4 5L15.6 5C17.829 5 19.243 5 20.121 5.879C21 6.757 21 8.171 21 10.4L21 13.6C21 15.829 21 17.243 20.121 18.121C19.243 19 17.829 19 15.6 19L8.4 19C6.171 19 4.757 19 3.879 18.121C3 17.243 3 15.829 3 13.6Z","k":"shell","key":"body","part":"#0","tint":true},{"d":"M14 5V11A3 3 0 0 0 17 14H21","k":"line","key":"flap","part":"#1","on":"body","lit":true,"clip":[["body","in"]]},{"d":"M16.5 9.5A1 1 0 1 1 18.5 9.5A1 1 0 1 1 16.5 9.5Z","k":"solid","key":"dot","part":"#2","on":"body","lit":true}],"f":[{"d":"M3 10.4C3 8.171 3 6.757 3.879 5.879C4.757 5 6.171 5 8.4 5L15.6 5C17.829 5 19.243 5 20.121 5.879C21 6.757 21 8.171 21 10.4L21 13.6C21 15.829 21 17.243 20.121 18.121C19.243 19 17.829 19 15.6 19L8.4 19C6.171 19 4.757 19 3.879 18.121C3 17.243 3 15.829 3 13.6Z","k":"shell","key":"body","part":"#0"},{"d":"M14 3L14 11A3 3 0 0 0 17 14L23 14","k":"line","key":"flap","part":"#1","on":"body"},{"d":"M17.5 9.5A1 1 0 1 1 19.5 9.5A1 1 0 1 1 17.5 9.5Z","k":"solid","key":"dot","part":"#2","on":"body"}],"x":[],"a":[]}}},"settings":{"name":"settings","zh":"设置","key":"circle","category":"interface","tags":["gear","cog","preferences","options","config"],"fx":{"t":"rotate","on":"all","deg":90},"w":{"2":{"o":[{"d":"M9.479 5.914C9.336 5.973 9.191 5.833 9.245 5.688L9.898 3.942C9.968 3.756 10.103 3.392 10.386 3.196C10.669 3 11.057 3 11.255 3L12.745 3C12.943 3 13.331 3 13.614 3.196C13.897 3.392 14.032 3.756 14.102 3.942L14.755 5.688C14.809 5.833 14.664 5.973 14.521 5.914L14.521 5.914C14.378 5.855 14.374 5.653 14.515 5.589L16.212 4.816C16.393 4.733 16.745 4.572 17.084 4.634C17.423 4.695 17.697 4.969 17.837 5.11L18.89 6.163C19.031 6.303 19.305 6.577 19.366 6.916C19.428 7.255 19.267 7.607 19.184 7.788L18.411 9.485C18.347 9.626 18.145 9.622 18.086 9.479L18.086 9.479C18.027 9.336 18.167 9.191 18.312 9.245L20.058 9.898C20.244 9.968 20.608 10.103 20.804 10.386C21 10.669 21 11.057 21 11.255L21 12.745C21 12.943 21 13.331 20.804 13.614C20.608 13.897 20.244 14.032 20.058 14.102L18.312 14.755C18.167 14.809 18.027 14.664 18.086 14.521L18.086 14.521C18.145 14.378 18.347 14.374 18.411 14.515L19.184 16.212C19.267 16.393 19.428 16.745 19.366 17.084C19.305 17.423 19.031 17.697 18.89 17.837L17.837 18.89C17.697 19.031 17.423 19.305 17.084 19.366C16.745 19.428 16.393 19.267 16.212 19.184L14.515 18.411C14.374 18.347 14.378 18.145 14.521 18.086L14.521 18.086C14.664 18.027 14.809 18.167 14.755 18.312L14.102 20.058C14.032 20.244 13.897 20.608 13.614 20.804C13.331 21 12.943 21 12.745 21L11.255 21C11.057 21 10.669 21 10.386 20.804C10.103 20.608 9.968 20.244 9.898 20.058L9.245 18.312C9.191 18.167 9.336 18.027 9.479 18.086L9.479 18.086C9.622 18.145 9.626 18.347 9.485 18.411L7.788 19.184C7.607 19.267 7.255 19.428 6.916 19.366C6.577 19.305 6.303 19.031 6.163 18.89L5.11 17.837C4.969 17.697 4.695 17.423 4.634 17.084C4.572 16.745 4.733 16.393 4.816 16.212L5.589 14.515C5.653 14.374 5.855 14.378 5.914 14.521L5.914 14.521C5.973 14.664 5.833 14.809 5.688 14.755L3.942 14.102C3.756 14.032 3.392 13.897 3.196 13.614C3 13.331 3 12.943 3 12.745L3 11.255C3 11.057 3 10.669 3.196 10.386C3.392 10.103 3.756 9.968 3.942 9.898L5.688 9.245C5.833 9.191 5.973 9.336 5.914 9.479L5.914 9.479C5.855 9.622 5.653 9.626 5.589 9.485L4.816 7.788C4.733 7.607 4.572 7.255 4.634 6.916C4.695 6.577 4.969 6.303 5.11 6.163L6.163 5.11C6.303 4.969 6.577 4.695 6.916 4.634C7.255 4.572 7.607 4.733 7.788 4.816L9.485 5.589C9.626 5.653 9.622 5.855 9.479 5.914Z","k":"shell","key":"gear","part":"#0","tint":true},{"d":"M9.375 12A2.625 2.625 0 1 1 14.625 12A2.625 2.625 0 1 1 9.375 12Z","k":"shell","key":"hole","part":"#1","on":"gear","lit":true}],"f":[{"d":"M9.479 5.914C9.336 5.973 9.191 5.833 9.245 5.688L9.898 3.942C9.968 3.756 10.103 3.392 10.386 3.196C10.669 3 11.057 3 11.255 3L12.745 3C12.943 3 13.331 3 13.614 3.196C13.897 3.392 14.032 3.756 14.102 3.942L14.755 5.688C14.809 5.833 14.664 5.973 14.521 5.914L14.521 5.914C14.378 5.855 14.374 5.653 14.515 5.589L16.212 4.816C16.393 4.733 16.745 4.572 17.084 4.634C17.423 4.695 17.697 4.969 17.837 5.11L18.89 6.163C19.031 6.303 19.305 6.577 19.366 6.916C19.428 7.255 19.267 7.607 19.184 7.788L18.411 9.485C18.347 9.626 18.145 9.622 18.086 9.479L18.086 9.479C18.027 9.336 18.167 9.191 18.312 9.245L20.058 9.898C20.244 9.968 20.608 10.103 20.804 10.386C21 10.669 21 11.057 21 11.255L21 12.745C21 12.943 21 13.331 20.804 13.614C20.608 13.897 20.244 14.032 20.058 14.102L18.312 14.755C18.167 14.809 18.027 14.664 18.086 14.521L18.086 14.521C18.145 14.378 18.347 14.374 18.411 14.515L19.184 16.212C19.267 16.393 19.428 16.745 19.366 17.084C19.305 17.423 19.031 17.697 18.89 17.837L17.837 18.89C17.697 19.031 17.423 19.305 17.084 19.366C16.745 19.428 16.393 19.267 16.212 19.184L14.515 18.411C14.374 18.347 14.378 18.145 14.521 18.086L14.521 18.086C14.664 18.027 14.809 18.167 14.755 18.312L14.102 20.058C14.032 20.244 13.897 20.608 13.614 20.804C13.331 21 12.943 21 12.745 21L11.255 21C11.057 21 10.669 21 10.386 20.804C10.103 20.608 9.968 20.244 9.898 20.058L9.245 18.312C9.191 18.167 9.336 18.027 9.479 18.086L9.479 18.086C9.622 18.145 9.626 18.347 9.485 18.411L7.788 19.184C7.607 19.267 7.255 19.428 6.916 19.366C6.577 19.305 6.303 19.031 6.163 18.89L5.11 17.837C4.969 17.697 4.695 17.423 4.634 17.084C4.572 16.745 4.733 16.393 4.816 16.212L5.589 14.515C5.653 14.374 5.855 14.378 5.914 14.521L5.914 14.521C5.973 14.664 5.833 14.809 5.688 14.755L3.942 14.102C3.756 14.032 3.392 13.897 3.196 13.614C3 13.331 3 12.943 3 12.745L3 11.255C3 11.057 3 10.669 3.196 10.386C3.392 10.103 3.756 9.968 3.942 9.898L5.688 9.245C5.833 9.191 5.973 9.336 5.914 9.479L5.914 9.479C5.855 9.622 5.653 9.626 5.589 9.485L4.816 7.788C4.733 7.607 4.572 7.255 4.634 6.916C4.695 6.577 4.969 6.303 5.11 6.163L6.163 5.11C6.303 4.969 6.577 4.695 6.916 4.634C7.255 4.572 7.607 4.733 7.788 4.816L9.485 5.589C9.626 5.653 9.622 5.855 9.479 5.914Z","k":"shell","key":"gear","part":"#0"},{"d":"M9.375 12A2.625 2.625 0 1 1 14.625 12A2.625 2.625 0 1 1 9.375 12Z","k":"shell","key":"hole","part":"#1","on":"gear"}],"x":[],"a":[]}}},"circle-plus":{"name":"circle-plus","zh":"添加","key":"circle","category":"interface","tags":["add","new","create","plus","新建"],"fx":{"t":"rotate","on":["plus"],"deg":90,"o":[12,12]},"w":{"2":{"o":[{"d":"M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12Z","k":"shell","key":"ring","part":"#0","tint":true},{"d":"M12 7.025L12 16.975M7.025 12L16.975 12","k":"line","key":"plus","part":"#1","on":"ring","lit":true}],"f":[{"d":"M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12Z","k":"shell","key":"ring","part":"#0"},{"d":"M12 7.025L12 16.975M7.025 12L16.975 12","k":"line","key":"plus","part":"#1","on":"ring"}],"x":[],"a":[]}}}});
const DUO = {"name":"wallet","zh":"钱包","key":"landscape","layers":[{"n":"a0","d":"M2.5 5.8C2.5 5.057 2.5 4.586 2.793 4.293C3.086 4 3.557 4 4.3 4L9.7 4C10.443 4 10.914 4 11.207 4.293C11.5 4.586 11.5 5.057 11.5 5.8L11.5 8.2C11.5 8.943 11.5 9.414 11.207 9.707C10.914 10 10.443 10 9.7 10L4.3 10C3.557 10 3.086 10 2.793 9.707C2.5 9.414 2.5 8.943 2.5 8.2Z","part":"+0"},{"n":0,"d":"M1 7.4C1 5.171 1 3.757 1.879 2.879C2.757 2 4.171 2 6.4 2L9.6 2C11.829 2 13.243 2 14.121 2.879C15 3.757 15 5.171 15 7.4L15 8.6C15 10.829 15 12.243 14.121 13.121C13.243 14 11.829 14 9.6 14L6.4 14C4.171 14 2.757 14 1.879 13.121C1 12.243 1 10.829 1 8.6Z","tone":"b","gap":1,"part":"#0"},{"n":1,"d":"M9.5 8C9.5 7.034 10.284 6.25 11.25 6.25L12.25 6.25C13.216 6.25 14 7.034 14 8L14 8C14 8.966 13.216 9.75 12.25 9.75L11.25 9.75C10.284 9.75 9.5 8.966 9.5 8Z","part":"#1","cut":[{"d":"M10.5 8A0.75 0.75 0 1 1 12 8A0.75 0.75 0 1 1 10.5 8Z"}]}],"moves":{"a0":{"y":[-4,-4]}}};

/* Tracker-specific adapter: render and animate only the pinned, trusted geometry. */
const NAMES = Object.freeze({
  board:'layout-dashboard', pack:'backpack', calendar:'calendar', feed:'newspaper',
  games:'library', hub:'notebook', expenses:'wallet', gear:'settings', capture:'circle-plus',
  clock:'clock', audio:'music', phrase:'book-open', loot:'folder', stats:'backpack',
  recent:'library', currency:'wallet', notebook:'notebook', chart:'chart-pie'
});
export const ICON_STYLES = Object.freeze(['classic','kubai','minimal']);
export function normalizeIconStyle(style) { return ICON_STYLES.includes(style) ? style : 'classic'; }
function kindFor(key,style) {
  if (style==='minimal'||key==='gear'||key==='capture') return 'line';
  return key==='expenses'||key==='currency' ? 'duotone' : 'layered';
}
const models=new Map();
function modelFor(name,kind) {
  const key=kind+':'+name;
  if(!models.has(key)){
    const model=kind==='duotone'
      ? k_packages_core_src_duotone_js.duo(name,k_packages_core_src_duotone_js.duoMarkup(DUO),DUO.moves,DUO.ms,DUO.tone)
      : kind==='line'?k_packages_core_src_line_js.line(name,LINE[name]):LAYERED[name];
    models.set(key,model);
  }
  return models.get(key);
}
let serial=0;
/** SVG IDs are unique per instance, with no user-supplied markup or attributes. */
export function kubaiIconSvg(key,style='classic') {
  style=normalizeIconStyle(style);
  if(style==='classic'||!Object.hasOwn(NAMES,key))return '';
  const name=NAMES[key],kind=kindFor(key,style),id='tracker-ki-'+(++serial);
  const model=modelFor(name,kind);
  const body=kind==='layered'
    ? k_packages_core_src_render_js.renderInner(model,{k:id,names:true})
    : model.markup.replace(/__K__/g,id);
  const box=kind==='layered'?'-2.5 -5.5 36 36':kind==='duotone'?'0 0 16 16':'0 0 24 24';
  return '<svg xmlns="http://www.w3.org/2000/svg" class="kubai-icon kubai-'+kind+'" data-kubai-name="'+name+'" data-kubai-kind="'+kind+'" viewBox="'+box+'" width="24" height="24" fill="none" aria-hidden="true" focusable="false">'+body+'</svg>';
}
export function currentIconStyle() {
  return normalizeIconStyle(typeof document==='undefined'?null:document.documentElement.dataset.iconStyle);
}
export function kubaiMotionAllowed(root,osReduced=false) {
  return !osReduced&&!root.classList.contains('reduce-animations')&&root.dataset.spriteMotion!=='static';
}
/** One delegated controller for the shell, dashboard, and transient settings previews. */
export function installKubaiMotion(root=document) {
  const doc=root.ownerDocument||root, page=doc.documentElement;
  const media=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
  const live=new Map();
  const targetFor=e=>e.target?.closest?.('.slot,.gear,.quick-capture-trigger,.widget-head,.kubai-preview');
  function reset(svg,state) {
    clearTimeout(state.timer);
    state.controller.destroy();
    svg.innerHTML=state.initial;
    live.delete(svg);
  }
  function update(target,channel,on) {
    const svg=target?.querySelector('svg.kubai-icon');
    if(!svg)return;
    let state=live.get(svg);
    if(!state&&!on)return;
    if(!kubaiMotionAllowed(page,Boolean(media?.matches))) {
      if(state)reset(svg,state);
      return;
    }
    if(!state){
      const name=svg.dataset.kubaiName,kind=svg.dataset.kubaiKind;
      if(!['layered','line','duotone'].includes(kind)||!Object.values(NAMES).includes(name))return;
      if(kind==='layered'&&!Object.hasOwn(LAYERED,name)||kind==='line'&&!Object.hasOwn(LINE,name)||kind==='duotone'&&name!==DUO.name)return;
      const initial=svg.innerHTML;
      state={hover:false,focus:false,timer:0,initial,controller:k_packages_core_src_runtime_js.animate(svg,modelFor(name,kind))};
      live.set(svg,state);
    }
    clearTimeout(state.timer);
    state[channel]=on;
    const active=state.hover||state.focus;
    state.controller.hover(active);
    // Let the return pose finish, then release the controller and any frame handles.
    if(!active)state.timer=setTimeout(()=>reset(svg,state),1600);
  }
  const handle=(channel,on)=>e=>{
    const target=targetFor(e);
    if(!target||(e.relatedTarget instanceof Node&&target.contains(e.relatedTarget)))return;
    if(channel==='hover'&&e.pointerType&&e.pointerType!=='mouse')return;
    if(channel==='focus'&&on&&!e.target.matches(':focus-visible'))return;
    update(target,channel,on);
  };
  const handlers={pointerover:handle('hover',true),pointerout:handle('hover',false),focusin:handle('focus',true),focusout:handle('focus',false)};
  for(const [type,handler] of Object.entries(handlers))root.addEventListener(type,handler);
  const refresh=()=>{
    for(const [svg,state] of live)
      if(!svg.isConnected||!kubaiMotionAllowed(page,Boolean(media?.matches)))reset(svg,state);
  };
  // Removed nodes may have no pointerout/focusout (e.g. a rerendered widget).
  const observer=new MutationObserver(records=>{
    if(live.size&&records.some(record=>record.removedNodes.length))refresh();
  });
  observer.observe(root,{childList:true,subtree:true});
  media?.addEventListener?.('change',refresh);
  doc.defaultView?.addEventListener('tracker-kubai-motion-refresh',refresh);
  doc.defaultView?.addEventListener('tracker-icon-style-change',refresh);
  return ()=>{
    observer.disconnect();
    for(const [type,handler] of Object.entries(handlers))root.removeEventListener(type,handler);
    media?.removeEventListener?.('change',refresh);
    doc.defaultView?.removeEventListener('tracker-kubai-motion-refresh',refresh);
    doc.defaultView?.removeEventListener('tracker-icon-style-change',refresh);
    for(const [svg,state] of live)reset(svg,state);
  };
}
