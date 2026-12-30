// This function runs inside the local renderer's isolated page. Evaluate
// five distinct skeletal poses during a centred 180-degree exposure.
// Accumulate in linear light. Never mix across a camera cut or take edge.
export function installShutter({ width, height, start, end, fps }) {
  const result = new OffscreenCanvas(width, height);
  const gl = result.getContext('webgl2', { alpha: false, depth: false, antialias: false });
  if (!gl) throw Error('Motion blur needs an additional WebGL 2 context.');
  const vertex = `#version 300 es
    out vec2 uv;
    void main(){
      uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(2.*uv-1.,0.,1.);
    }`;
  const fragment = `#version 300 es
    precision highp float;
    in vec2 uv;
    uniform sampler2D a,b,c,d,e;
    out vec4 color;
    void main(){
      vec3 rgb=.2*(texture(a,uv)+texture(b,uv)+texture(c,uv)+texture(d,uv)+texture(e,uv)).rgb;
      vec3 encoded=mix(1.055*pow(rgb,vec3(1./2.4))-.055,12.92*rgb,lessThanEqual(rgb,vec3(.0031308)));
      color=vec4(encoded,1.);
    }`;
  const program = gl.createProgram();
  for (const [kind, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.viewport(0, 0, width, height);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const taps = [0, -2, -1, 1, 2].map((step, index) => {
    gl.activeTexture(gl.TEXTURE0 + index);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.SRGB8_ALPHA8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return { step, index, slot: gl.getUniformLocation(program, 'abcde'[index]) };
  });
  const { stage } = window.band;
  window.band.expose = time => {
    let cut;
    for (const { step, index, slot } of taps) {
      const t = time + step / (10 * fps);
      if (t < start || t >= end) {
        gl.uniform1i(slot, 0);
        continue;
      }
      const { shot } = stage.render(t);
      if (index === 0) cut = shot;
      if (shot !== cut) {
        gl.uniform1i(slot, 0);
        continue;
      }
      gl.activeTexture(gl.TEXTURE0 + index);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, stage.canvas);
      gl.uniform1i(slot, index);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('Shutter frame failed.');
    return result;
  };
}
