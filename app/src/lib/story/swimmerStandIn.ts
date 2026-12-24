/**
 * Stand-in for lib/swimmer until its parts are there: flat water, mud and rock in the colours of the joins, and the place
 * in the act as a number. Same contract, so that every join of the story can be seen and measured now. To be deleted when
 * closeSlot.ts loads the real scenes.
 */
import type { Act, Swimmer, SwimmerFrame } from '../swimmer';
import { findCamera } from '../swimmer/findWay';

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size, middle;
uniform float act, at, cover, metres;
out vec4 color;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
void main() {
  vec2 p = gl_FragCoord.xy / size;
  vec3 blue = vec3(0.310, 0.576, 0.659), dark = vec3(0.059, 0.227, 0.306), ink = vec3(0.071, 0.082, 0.110);
  // the water of terrain/sea.ts seen level from inside
  vec3 open = mix(mix(vec3(0.016, 0.082, 0.122), vec3(0.110, 0.384, 0.471), smoothstep(0.0, 0.62, p.y)), vec3(0.38, 0.59, 0.62), smoothstep(0.55, 1.05, p.y));
  vec3 c; float a = cover;
  if (act < 0.5) c = mix(blue, mix(dark * 0.55, dark * 1.6, p.y), smoothstep(0.1, 1.0, at));
  else if (act < 1.5) c = mix(mix(open, vec3(0.10, 0.09, 0.08), smoothstep(0.36, 0.60, at)), ink, smoothstep(0.80, 0.97, at));
  else {
    vec2 q = (gl_FragCoord.xy - middle) * metres;
    float n = 0.0, w = 0.5, step_ = exp2(floor(log2(metres * 60.0)));
    for (int i = 0; i < 4; i++) { n += w * noise(q / step_ + float(i) * 7.0); step_ *= 2.0; w *= 0.6; }
    c = mix(vec3(0.32, 0.25, 0.19), vec3(0.58, 0.48, 0.38), n);
    float sea = smoothstep(0.42, 0.56, at) * (1.0 - smoothstep(0.7, 0.79, at));
    c = mix(c, vec3(0.12, 0.40, 0.46), 0.7 * sea);
    a = smoothstep(0.0, 1.0, cover * 2.2 - 1.2 * length(gl_FragCoord.xy - middle) / size.x * 1.6);
  }
  color = vec4(c * a, a);
}`;

export function createSwimmer(_: { light: boolean; reduced?: boolean }): Swimmer {
  const canvas = document.createElement('canvas');
  const label = document.createElement('output');
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  label.style.cssText = 'position:absolute;right:24px;top:50%;font:600 20px var(--font-sans);color:#fff8';
  let gl: WebGL2RenderingContext | null = null;
  let program: WebGLProgram;
  let last: SwimmerFrame | null = null;

  function draw() {
    if (!gl || !last || !canvas.width) return;
    const { act, at, cover, padding: p } = last;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const set = (name: string, ...v: number[]) => gl![`uniform${v.length as 1 | 2}f`](gl!.getUniformLocation(program, name), ...(v as [number, number]));
    set('size', w, h);
    set('middle', (w + p.left - p.right) / 2, h - (h + p.top - p.bottom) / 2);
    set('act', ['dying', 'sea', 'find'].indexOf(act));
    set('at', at);
    set('cover', cover);
    set('metres', act === 'find' ? findCamera(at, { width: w, height: h, padding: p }).scale : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    label.textContent = `${act} ${at.toFixed(3)}`;
    label.style.opacity = String(cover);
  }
  function resize() {
    canvas.width = canvas.clientWidth;
    canvas.height = canvas.clientHeight;
    gl?.viewport(0, 0, canvas.width, canvas.height);
    draw();
  }
  return {
    async mount(el) {
      el.append(canvas, label);
      gl = canvas.getContext('webgl2', { alpha: true });
      if (!gl) throw new Error('no WebGL 2');
      program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1), 0, 1); }'], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      gl.useProgram(program);
      resize();
    },
    frame(f) { last = f; draw(); },
    warm: async (_act: Act) => {},
    resize,
    onContext(cb) { canvas.addEventListener('webglcontextlost', () => cb('lost')); },
    dispose() {
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      gl = null;
    },
  };
}
