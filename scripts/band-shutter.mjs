// Runs inside the offline renderer. The middle sample is kept in texture
// zero so an out-of-shot sample can be replaced without crossing a cut.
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
    uniform sampler2D a,b,c,d,e,history;
    uniform int batch;
    uniform bool finalPass;
    out vec4 color;
    void main(){
      vec3 rgb=.2*(texture(a,uv)+texture(b,uv)+texture(c,uv)+texture(d,uv)+texture(e,uv)).rgb;
      if(batch>0){
        vec3 prior=texture(history,uv).rgb;
        rgb=mix(prior*prior,rgb,1./float(batch+1));
      }
      if(!finalPass){
        color=vec4(sqrt(rgb),1.);
        return;
      }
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
  // Two RGB10_A2 buffers avoid a full-size texture for every sub-frame.
  // Square-root storage preserves darker graduations. Average in linear
  // light and do the display transform just once at the end.
  function texture(unit, format) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }
  const buffers = [];
  function allocate() {
    texture(5, gl.SRGB8_ALPHA8);
    for (let i = 0; i < 2; i++) {
      const t = texture(6 + i, gl.RGB10_A2);
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Incomplete exposure buffer.');
      buffers.push(f);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  const taps = [0, -2, -1, 1, 2].map((step, index) => {
    texture(index, gl.SRGB8_ALPHA8);
    return { step, index, slot: gl.getUniformLocation(program, 'abcde'[index]) };
  });
  const history = gl.getUniformLocation(program, 'history');
  const batch = gl.getUniformLocation(program, 'batch');
  const finalPass = gl.getUniformLocation(program, 'finalPass');
  const { stage } = window.band;
  const subjects = stage.audience?.contact?.dancers ?? [];
  const histogram = {};
  window.band.shutterCounts = histogram;
  function batches(lens, t) {
    if (lens !== 'dancer') return 1;
    let count = 1;
    for (const subject of subjects) {
      if (Math.abs(subject.time - t) < 0.55) return 9;
      if (t >= subject.start && t < subject.end) count = 3;
    }
    return count;
  }
  window.band.expose = time => {
    const center = stage.render(time);
    const rounds = batches(center.lens, time);
    const samples = rounds * 5;
    histogram[samples] = (histogram[samples] ?? 0) + 1;
    if (rounds > 1 && !buffers.length) allocate();
    for (let group = 0; group < rounds; group++) {
      // Visit the central five points first, then alternate equal
      // earlier and later groups on the 180 degree exposure grid.
      const base = 5 * (group % 2 ? -(group + 1) / 2 : group / 2);
      for (const { step, index, slot } of taps) {
        const k = base + step,
          t = time + k / (2 * samples * fps);
        if (k && (t < start || t >= end || stage.render(t).shot !== center.shot)) {
          gl.uniform1i(slot, 0);
          continue;
        }
        const unit = group ? index + 1 : index;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, stage.canvas);
        gl.uniform1i(slot, unit);
      }
      const last = group === rounds - 1;
      gl.uniform1i(history, group ? 6 + ((group - 1) % 2) : 0);
      gl.uniform1i(batch, group);
      gl.uniform1i(finalPass, last ? 1 : 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, last ? null : buffers[group % 2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('Shutter frame failed.');
    return result;
  };
}
