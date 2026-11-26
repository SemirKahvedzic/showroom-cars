'use client';
import { useEffect, useRef } from 'react';

/**
 * Talking photo avatar: a single portrait photo animated in a WebGL fragment
 * shader — the jaw drops and a dark mouth gap opens while talking (driven by
 * word boundaries from the speech engine, with a syllable rhythm on top), the
 * eyelids blink now and then, and the head breathes / sways slightly.
 *
 * Landmarks are in the coordinates of the 512×512 portrait (y down), measured
 * on public/host/host.jpg. If the photo changes, re-measure them.
 */
export const HOST_PHOTO = {
  url: '/host/host.jpg',
  size: 512,
  eyes: [
    { x: 209, y: 221, rx: 21, ry: 8.6 },
    { x: 303, y: 217, rx: 21, ry: 8.6 },
  ],
  /** line where the upper teeth meet the lower lip */
  mouth: { x: 263, y: 334, halfWidth: 37 },
  /** lower face that moves with the jaw */
  jaw: { x: 261, y: 371, rx: 100, ry: 61 },
  /** maximum jaw drop (px of the 512 image) */
  maxOpen: 10,
};

/** Mouth openness pulses fed by the speech engine (word boundaries). */
const mouthDriver = { pulse: 0, lastBoundary: 0 };
export function mouthPulse() {
  mouthDriver.pulse = 1;
  mouthDriver.lastBoundary = performance.now();
}

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform float uOpen;   // 0…1 jaw drop
uniform float uBlink;  // 0…1 eyelids closed
uniform vec4 uEyeA;    // x, y, rx, ry (pixels, y down)
uniform vec4 uEyeB;
uniform vec3 uMouth;   // x, y, half width
uniform vec4 uJaw;     // x, y, rx, ry
uniform float uMaxOpen;
uniform float uSize;

// image uploaded without UNPACK_FLIP_Y: row 0 is v = 0, so pixel coords (y down) map directly
vec4 tex(vec2 p) { return texture2D(uTex, p / uSize); }

// eyelid: inside the eye ellipse, pull the skin just above the eye down over it
vec2 blinkWarp(vec2 p, vec4 e) {
  vec2 d = (p - e.xy) / e.zw;
  float inside = 1.0 - smoothstep(0.75, 1.15, length(d));
  float lid = e.y - e.w + uBlink * e.w * 2.3;           // lid edge moving down
  float covered = step(p.y, lid) * inside * step(0.02, uBlink);
  // sample the lid skin from above the eye
  return mix(p, vec2(p.x, e.y - e.w * 1.9 - (lid - p.y) * 0.15), covered);
}

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;   // pixels, y down

  // ---- jaw: everything below the lip line inside the jaw ellipse moves down ----
  float drop = uOpen * uMaxOpen;
  vec2 jd = (p - uJaw.xy) / uJaw.zw;
  float inJaw = 1.0 - smoothstep(0.7, 1.05, length(jd));
  float below = smoothstep(uMouth.y - 2.0, uMouth.y + 3.0, p.y);
  // fade the drop out toward the chin's bottom so the neck stays still
  float chinFade = 1.0 - smoothstep(uJaw.y + uJaw.w * 0.55, uJaw.y + uJaw.w, p.y);
  float w = inJaw * below * mix(0.55, 1.0, chinFade);
  vec2 src = p - vec2(0.0, drop * w);

  // ---- eyelids ----
  src = blinkWarp(src, uEyeA);
  src = blinkWarp(src, uEyeB);

  vec4 col = tex(src);

  // ---- mouth gap: dark interior between the teeth and the dropped lower lip ----
  // lens-shaped opening: full height in the middle, closing toward the corners
  float u = clamp(abs(p.x - uMouth.x) / uMouth.z, 0.0, 1.0);
  float lens = 1.0 - u * u;
  float gapTop = uMouth.y - 1.0 - drop * 0.15 * lens;
  float gapBot = uMouth.y + drop * 0.95 * lens;
  float across = 1.0 - smoothstep(0.8, 1.0, u);
  float inGap = smoothstep(gapTop, gapTop + 1.5, p.y) * (1.0 - smoothstep(gapBot - 1.5, gapBot, p.y)) * across;
  vec3 mouthCol = mix(vec3(0.16, 0.05, 0.05), vec3(0.32, 0.1, 0.1), smoothstep(gapTop, gapBot, p.y));
  col.rgb = mix(col.rgb, mouthCol, inGap * smoothstep(0.02, 0.18, uOpen));

  gl_FragColor = vec4(col.rgb, 1.0);
}`;

/** Talking-photo portrait (circular). `talking` = speech in progress. */
export function PhotoAvatar({ talking, size = 56 }: { talking: boolean; size?: number | string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const talkingRef = useRef(talking);
  useEffect(() => {
    talkingRef.current = talking;
  }, [talking]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { premultipliedAlpha: false, antialias: true });
    if (!gl) return;
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('[avatar] shader:', gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('[avatar] link:', gl.getProgramInfoLog(prog));
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    const H = HOST_PHOTO;
    gl.uniform4f(U('uEyeA'), H.eyes[0].x, H.eyes[0].y, H.eyes[0].rx, H.eyes[0].ry);
    gl.uniform4f(U('uEyeB'), H.eyes[1].x, H.eyes[1].y, H.eyes[1].rx, H.eyes[1].ry);
    gl.uniform3f(U('uMouth'), H.mouth.x, H.mouth.y, H.mouth.halfWidth);
    gl.uniform4f(U('uJaw'), H.jaw.x, H.jaw.y, H.jaw.rx, H.jaw.ry);
    gl.uniform1f(U('uMaxOpen'), H.maxOpen);
    gl.uniform1f(U('uSize'), H.size);
    const uOpen = U('uOpen');
    const uBlink = U('uBlink');

    const texture = gl.createTexture();
    let ready = false;
    const img = new Image();
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      ready = true;
    };
    img.onerror = () => console.warn('[avatar] photo failed to load:', H.url);
    img.src = H.url;

    let raf = 0;
    let open = 0;
    let nextBlink = performance.now() + 1500 + Math.random() * 2500;
    let blinkStart = -1;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // canvas resolution follows the displayed size
      const cssW = canvas.clientWidth;
      const px = Math.round(cssW * Math.min(2, window.devicePixelRatio || 1));
      if (px > 0 && canvas.width !== px) {
        canvas.width = canvas.height = px;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);

      // mouth: word pulses (if the voice reports boundaries) + a syllable rhythm while talking
      const t = now / 1000;
      mouthDriver.pulse = Math.max(0, mouthDriver.pulse - dt * 5);
      const hasBoundaries = now - mouthDriver.lastBoundary < 1200;
      let target = 0;
      if (talkingRef.current) {
        const syll = 0.5 + 0.5 * Math.sin(t * 13.0) * Math.sin(t * 3.7 + 1.3);
        const flutter = 0.15 * Math.sin(t * 29.0);
        target = hasBoundaries ? Math.min(1, mouthDriver.pulse * 0.85 + syll * 0.45 + flutter) : Math.min(1, 0.2 + syll * 0.75 + flutter);
      }
      open += (target - open) * Math.min(1, dt * 18);

      // blink every few seconds (≈130 ms)
      let blink = 0;
      if (blinkStart < 0 && now > nextBlink) blinkStart = now;
      if (blinkStart >= 0) {
        const k = (now - blinkStart) / 130;
        blink = k < 1 ? Math.sin(k * Math.PI) : 0;
        if (k >= 1) {
          blinkStart = -1;
          nextBlink = now + 2500 + Math.random() * 3500;
        }
      }

      // head: slow breathing / sway, a little livelier while talking
      const wrap = wrapRef.current;
      if (wrap) {
        const live = talkingRef.current ? 1 : 0.4;
        const rot = Math.sin(t * 0.7) * 1.2 * live + Math.sin(t * 2.3) * 0.5 * (talkingRef.current ? 1 : 0);
        const dy = Math.sin(t * 1.1) * 0.6 + (talkingRef.current ? Math.sin(t * 4.1) * 0.5 : 0);
        wrap.style.transform = `translateY(${dy}px) rotate(${rot}deg) scale(${1.0 + Math.sin(t * 1.1) * 0.004})`;
      }

      if (!ready) return;
      gl.uniform1f(uOpen, open);
      gl.uniform1f(uBlink, blink);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      gl.deleteTexture(texture);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    };
  }, []);

  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-full ring-2 ring-[var(--accent)]/70 shadow-[0_6px_24px_rgba(0,0,0,0.45)]"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <div ref={wrapRef} className="h-full w-full will-change-transform">
        <canvas ref={canvasRef} className="block h-full w-full" />
      </div>
    </div>
  );
}
