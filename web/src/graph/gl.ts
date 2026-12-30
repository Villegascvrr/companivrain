import { ARROW, type Frame, LINE, type Painter } from "./frame";

// The same picture as flat.ts, with the graphics card: all the lines in one call and all the dots in another. It is WebGL 2
// with no library, because a scene of this kind needs three short programs.

const PX = `uniform vec2 u_size; vec4 px(vec2 p){ return vec4(p.x/u_size.x*2.-1., 1.-p.y/u_size.y*2., 0., 1.); }`;
export const DOTS = [`#version 300 es
layout(location=0) in vec2 a_at; layout(location=1) in vec4 i_at; layout(location=2) in vec4 i_color; layout(location=3) in float i_soft; ${PX}
out vec2 v_at; out vec4 v_color; flat out float v_form; flat out float v_soft; flat out float v_r;
void main(){ float wide=1.75+2./i_at.z; v_at=a_at*wide; gl_Position=px(i_at.xy+v_at*i_at.z); v_color=i_color; v_form=i_at.w; v_soft=i_soft; v_r=i_at.z; }`,
`#version 300 es
precision highp float; in vec2 v_at; in vec4 v_color; flat in float v_form; flat in float v_soft; flat in float v_r; uniform float u_dpr; uniform vec3 u_ground; out vec4 color;
// it is paler because it is far, and not because one sees through it
vec4 over(vec3 c, float a, float in_){ float s=v_color.a, k=max(s, min(1., s*2.5)*step(v_soft,.3)*in_); return vec4(mix(u_ground, c, s/max(k,.001))*k*a, k*a); }
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){ float one=1./(v_r*u_dpr), d=length(v_at); vec3 c=v_color.rgb; float a;
 if(v_form>.5&&v_form<1.5){ float b=box(v_at, vec2(.78,1.), .16), e=max(one, .45/v_r); a=clamp(.5-b/one,0.,1.);
  c=mix(c, vec3(.498,.553,.584), clamp(.5-(abs(b)-e)/one, 0., 1.));
  if(v_r>4.5&&b<0.){ float y=(v_at.y+.52)/.35, q=floor(y+.5); float line=step(0.,q)*step(q,3.)*step(-.46,v_at.x)*step(v_at.x, q>2.5?.06:.46); c=mix(c, vec3(.749,.792,.808), line*clamp(.5+(.045-abs(y-q)*.35)/one,0.,1.)); }
  float s=box(v_at-vec2(0.,.14), vec2(.78,1.), .3), sh=.17*pow(clamp(1.-(s+.1)/.6,0.,1.),2.); color=vec4(mix(vec3(.059,.247,.286), c, a/max(a+sh*(1.-a),.001)), 1.); a=a+sh*(1.-a); color=over(color.rgb, a, step(b,0.)); return; }
 if(v_form>1.5&&v_form<2.5){ float e=max(1.4/v_r,.26)*.5; a=clamp(.5-(d-.9-e)/one,0.,1.); c=mix(u_ground, c, clamp(.5+(d-.9+e)/one,0.,1.)); }
 else { float w=max(v_soft, one*.5); a=v_soft>.02 ? pow(clamp((1.+w*.7-d)/(w*1.7),0.,1.),1.4) : clamp(.5-(d-1.)/one,0.,1.);
  float g=clamp(length(v_at-vec2(-.3,-.36))/1.25,0.,1.); vec3 lit=g<.55?mix(mix(c,vec3(1.),.3),c,g/.55):mix(c,c*.88,(g-.55)/.45); c=mix(lit,c,smoothstep(0.,.3,v_soft));
  if(v_form>2.5){ float e=max(1.2/v_r,.16)*.5; a=max(a, clamp(.5-(abs(d-1.5)-e)/one,0.,1.)); if(d>1.2) c=v_color.rgb; } }
 color=over(c, a, d<1.?1.:0.); }`];
export const LINES = [`#version 300 es
layout(location=0) in vec2 a_at; layout(location=1) in vec4 i_at; layout(location=2) in vec4 i_look; layout(location=3) in vec4 i_dash; ${PX}
out vec4 v_color; out vec2 v_run; flat out vec3 v_dash; flat out float v_w;
void main(){ vec2 d=i_at.zw-i_at.xy; float len=max(length(d),.001); d/=len; v_w=i_look.x*.5; float w=v_w+.7; v_run=vec2(a_at.x*len, a_at.y*w);
 gl_Position=px(i_at.xy+d*v_run.x+vec2(-d.y,d.x)*v_run.y); v_color=vec4(i_look.yzw, i_dash.x); v_dash=i_dash.yzw; }`,
`#version 300 es
precision highp float; in vec4 v_color; in vec2 v_run; flat in vec3 v_dash; flat in float v_w; uniform float u_dpr; out vec4 color;
void main(){ float a=v_color.a*clamp((v_w-abs(v_run.y))*u_dpr+.5,0.,1.);
 if(v_dash.x>0.){ float q=mod(v_run.x-v_dash.z, v_dash.x+v_dash.y); a*=clamp(min(q, v_dash.x-q)+.5,0.,1.); }
 color=vec4(v_color.rgb*a, a); }`];
export const HEADS = [`#version 300 es
layout(location=0) in vec2 a_at; layout(location=1) in vec4 i_at; layout(location=2) in vec4 i_color; ${PX} out vec4 v_color;
void main(){ float c=cos(i_at.z), s=sin(i_at.z); vec2 p=a_at*i_at.w; gl_Position=px(i_at.xy+vec2(c*p.x-s*p.y, s*p.x+c*p.y)); v_color=vec4(i_color.rgb*i_color.a, i_color.a); }`,
`#version 300 es
precision mediump float; in vec4 v_color; out vec4 color; void main(){ color=v_color; }`];

export function glPainter(canvas: HTMLCanvasElement, back: string, lost: () => void): Painter | null {
  // Where WebGL is only a program and not a card, the same picture is faster with the 2D canvas.
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const card = gl.getExtension("WEBGL_debug_renderer_info");
  if (card && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(card.UNMASKED_RENDERER_WEBGL)))) return gl.getExtension("WEBGL_lose_context")?.loseContext(), null;
  const program = ([vert, frag]: string[]) => {
    const p = gl.createProgram()!;
    for (const [kind, text] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return p;
  };
  const made = [LINES, HEADS, DOTS].map(program);
  if (made.some((p) => !gl.getProgramParameter(p, gl.LINK_STATUS))) {
    console.warn("The graph is drawn with the 2D canvas, because this machine could not prepare the other one.", made.map((p) => gl.getProgramInfoLog(p)).join(" "));
    return null;
  }
  // Each one is a small shape that is drawn many times. fields: where, how many numbers, from which one.
  const layer = (shape: number[], stride: number, list: [number, number, number][]) => {
    const all = gl.createVertexArray()!, each = gl.createBuffer()!;
    gl.bindVertexArray(all);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shape), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, each);
    for (const [at, size, from] of list) gl.enableVertexAttribArray(at), gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, from * 4), gl.vertexAttribDivisor(at, 1);
    return (p: WebGLProgram, data: Float32Array, count: number, mode: number) => {
      if (!count) return;
      gl.useProgram(p);
      gl.bindVertexArray(all);
      gl.bindBuffer(gl.ARRAY_BUFFER, each);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW, 0, count * stride);
      gl.drawArraysInstanced(mode, 0, shape.length / 2, count);
    };
  };
  const EACH = 9;
  const lines = layer([0, -1, 0, 1, 1, -1, 1, 1], LINE, [[1, 4, 0], [2, 4, 4], [3, 4, 8]]);
  const heads = layer([0, 0, -1, 0.42, -0.74, 0, 0, 0, -0.74, 0, -1, -0.42], ARROW, [[1, 4, 0], [2, 4, 4]]);
  const dots = layer([-1, -1, 1, -1, -1, 1, 1, 1], EACH, [[1, 4, 0], [2, 4, 4], [3, 1, 8]]);
  const ground = [1, 3, 5].map((i) => parseInt(back.slice(i, i + 2), 16) / 255);
  gl.clearColor(ground[0], ground[1], ground[2], 1);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(made[2]);
  gl.uniform3fv(gl.getUniformLocation(made[2], "u_ground"), ground);
  const onLost = (e: Event) => { e.preventDefault(); lost(); };
  canvas.addEventListener("webglcontextlost", onLost);
  let data = new Float32Array(0);
  return {
    size(w, h, dpr) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      for (const p of made) gl.useProgram(p), gl.uniform2f(gl.getUniformLocation(p, "u_size"), w, h), gl.uniform1f(gl.getUniformLocation(p, "u_dpr"), dpr);
    },
    paint(f: Frame) {
      if (data.length < f.nodes.length * EACH) data = new Float32Array(f.nodes.length * EACH);
      let o = 0;
      for (const i of f.order) {
        data[o] = f.x[i]; data[o + 1] = f.y[i]; data[o + 2] = f.r[i]; data[o + 3] = f.form[i];
        data[o + 4] = f.tint[i * 3] / 255; data[o + 5] = f.tint[i * 3 + 1] / 255; data[o + 6] = f.tint[i * 3 + 2] / 255; data[o + 7] = Math.min(1, f.seen[i]);
        data[o + 8] = f.soft[i];
        o += EACH;
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      lines(made[0], f.lines, f.lineCount, gl.TRIANGLE_STRIP);
      heads(made[1], f.arrows, f.arrowCount, gl.TRIANGLES);
      dots(made[2], data, f.order.length, gl.TRIANGLE_STRIP);
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", onLost);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
