(function () {
  'use strict';
  const F = LightField;
  const vert = `#version 300 es
out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0,1);}`;
  const frag = `#version 300 es
precision highp float;
in vec2 uv;out vec4 outColor;uniform sampler2D field;uniform vec3 palette[5];uniform vec3 background;uniform vec2 origin;uniform float aspect,rotation,phase,movement,flicker,colorMotion,richness,blending,contrast,core,transparent;
uniform vec4 rayGeometry[24]; // source angle/width, target angle/width
uniform float rayWeights[24];
uniform int raySlots;
uniform float shapeMix,profilePower;
vec2 sourceUV(vec2 p){p.x/=aspect;return vec2(p.x+origin.x,1.-(p.y+origin.y));}
vec3 movingField(vec2 d){
 vec3 original=texture(field,sourceUV(d)).rgb;
 if(shapeMix<.00001)return original;
 float radius=length(d),angle=atan(d.y,d.x)-rotation;
 vec3 light=vec3(0.);float coverage=0.;
 for(int i=0;i<24;i++){
  if(i>=raySlots)break;
  vec4 ray=rayGeometry[i];
  float delta=atan(sin(angle-ray.z),cos(angle-ray.z));
  float local=delta/max(.002,ray.w);
  float window=exp(-.5*local*local)*rayWeights[i];
  if(window<.0001)continue;
  float warp=local*pow(local*local+.01,.5*(profilePower-1.));
  float sourceAngle=rotation+ray.x+warp*ray.y;
  light+=texture(field,sourceUV(radius*vec2(cos(sourceAngle),sin(sourceAngle)))).rgb*window;
  coverage+=window;
 }
 // Reproject the original optical field, retaining its radial falloff and bloom.
 // Continuous weights change ray population without replacing the GPU engine.
 // Round the transition into normalization as neighboring beams overlap.
 float edge=max(0.,.2-abs(coverage-1.));
 light/=max(coverage,1.)+edge*edge/.8;
 return mix(original,light,shapeMix);
}
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(0)),vec3(1./2.4))-.055,step(vec3(.0031308),c));}
void main(){
 vec2 top=vec2(uv.x,1.-uv.y),d=top-origin;d.x*=aspect;float a=atan(d.y,d.x)-rotation;
 float drift=movement*.018*(sin(phase+a*7.)+.16*sin(phase*2.-a*11.));float c=cos(drift),s=sin(drift);vec2 q=mat2(c,s,-s,c)*d;
 float v=dot(movingField(q),vec3(.2126,.7152,.0722));
 float energy=-log(max(.003,1.-v))/1.6;energy*=1.+flicker*.12*sin(phase*3.+a*9.);
 float spectrum=.5+.5*sin(a*10.+.7+colorMotion*.5*sin(phase));
 float level=clamp(pow(max(0.,energy),contrast)*(.85+richness*.6*spectrum),0.,1.4);
 float t=clamp(level*(2.6+core*.7)+richness*spectrum*.65,0.,4.);
 t=mix(t, smoothstep(0.,4.,t)*4.,1.-blending);
 vec3 color=mix(palette[0],palette[1],clamp(t,0.,1.));color=mix(color,palette[2],clamp(t-1.,0.,1.));color=mix(color,palette[3],clamp(t-2.,0.,1.));color=mix(color,palette[4],clamp(t-3.,0.,1.));
 float alpha=1.-exp(-energy*7.);
 float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
 vec3 light=clamp(color+noise/255.*alpha,0.,1.);
 vec3 bg=lin(background);
 // Screen in linear light: emission can only raise each background channel.
 vec3 result=transparent>.5?light:max(background,srgb(bg+(1.-bg)*lin(light)*alpha));
 outColor=vec4(clamp(result,0.,1.),transparent>.5?alpha:1.);
}`;
  function aperture(s) {
    const size = 512,
      cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d'),
      im = ctx.createImageData(size, size),
      rs = F.rays(s);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5) / size - 0.5,
          dy = 0.5 - (y + 0.5) / size,
          r = Math.hypot(dx, dy),
          a = Math.atan2(dy, dx);
        let sharp = 0,
          soft = 0;
        for (const ray of rs) {
          const da = Math.atan2(Math.sin(a - ray.angle), Math.cos(a - ray.angle));
          const width = ray.width;
          const radial = Math.exp(-r / (ray.radius * 1.5)) * Math.exp(-Math.pow(r / 0.47, 12));
          sharp +=
            Math.exp(-Math.pow(Math.abs(da) / Math.max(0.003, width), 2 + 2 * s.sharpness)) *
            radial *
            ray.intensity;
          soft +=
            Math.exp(-0.5 * (da / (width * (1 + s.softness))) ** 2) * radial * ray.intensity * 0.7;
        }
        const gate = Math.min(1, r / 0.035);
        const i = (y * size + x) * 4;
        im.data[i] = 255 * Math.min(1, sharp * gate);
        im.data[i + 1] = 255 * Math.min(1, soft * gate);
        im.data[i + 2] = 255 * Math.min(1, (sharp * 0.3 + soft * 0.7) * gate);
        im.data[i + 3] = 255;
      }
    ctx.putImageData(im, 0, 0);
    return cv;
  }
  class Renderer {
    async init(canvas, force) {
      this.canvas = canvas;
      this.raw = document.createElement('canvas');
      let backend = force || (await LightEngine.selectBackend());
      try {
        this.engine =
          backend === 'webgpu'
            ? new LightEngine.WebGPURayFieldRenderer()
            : new LightEngine.WebGL2RayFieldRenderer();
        await this.engine.init(this.raw);
      } catch (e) {
        if (backend === 'webgl2') throw e;
        this.engine?.destroy();
        this.raw = document.createElement('canvas');
        this.engine = new LightEngine.WebGL2RayFieldRenderer();
        await this.engine.init(this.raw);
      }
      const gl = (this.gl = canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
        preserveDrawingBuffer: true,
      }));
      if (!gl) throw Error('Для отображения спектра требуется WebGL2.');
      const compile = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
        return sh;
      };
      const vs = compile(gl.VERTEX_SHADER, vert),
        fs = compile(gl.FRAGMENT_SHADER, frag);
      this.program = gl.createProgram();
      gl.attachShader(this.program, vs);
      gl.attachShader(this.program, fs);
      gl.linkProgram(this.program);
      if (!gl.getProgramParameter(this.program, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(this.program));
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.useProgram(this.program);
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      this.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.locs = {};
      this.maxSize = Math.min(
        gl.getParameter(gl.MAX_TEXTURE_SIZE),
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
        8192
      );
      canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault();
        this.lost = true;
      });
      return this;
    }
    u(name) {
      return this.locs[name] ?? (this.locs[name] = this.gl.getUniformLocation(this.program, name));
    }
    render(s, time, w, h, transparent = false) {
      if (this.lost)
        throw Error('Соединение с графическим процессором потеряно. Перезагрузите страницу.');
      if (w > this.maxSize || h > this.maxSize || w * h > 33554432)
        throw Error(
          'Размер превышает возможности графического процессора (не более 32 мегапикселей / ' +
            this.maxSize +
            ' пикселей по стороне).'
        );
      // Strokes, alone or (Combo) over the light rendering at full size.
      if (s.mode === 'traced' || s.mode === 'combo') {
        // Canonical analysis resolution makes preview, PNG and SVG resolution independent.
        const ratio = s.heightPx / s.widthPx,
          aw = Math.max(1, Math.round(720 / Math.max(1, ratio))),
          ah = Math.max(1, Math.round(aw * ratio));
        const lightKey = [ratio, s.baseColor, ...F.groups.flatMap(g => g[1].map(([k]) => s[k]))],
          sourceKey = JSON.stringify([...lightKey, s.motionIntensity ? time : 0]),
          structureKey = JSON.stringify(lightKey);
        const capture = t => {
          this.render({ ...s, mode: 'light' }, t, aw, ah, true);
          const data = new Uint8Array(aw * ah * 4);
          this.gl.readPixels(0, 0, aw, ah, this.gl.RGBA, this.gl.UNSIGNED_BYTE, data);
          return TracedRays.reconstruct(s, { width: aw, height: ah, data }, F.motion(s, t));
        };
        // Animated light: the beam structure is measured once on 8 frames spread over the loop,
        // the same samples drive continuous, seekable stroke animation.
        if (s.motionIntensity && structureKey !== this.traceStructureKey) {
          const cycle = F.cycle(s);
          this.traceReferences = Array.from({ length: 8 }, (_, j) => capture((cycle * j) / 8));
          this.traceStructureKey = structureKey;
          this.traceSourceKey = null;
        }
        if (sourceKey !== this.traceSourceKey) {
          this.traceModel = s.motionIntensity
            ? { ...this.traceReferences[0], references: this.traceReferences, phase: F.loop(s, time).phase / (2 * Math.PI) }
            : capture(time);
          this.traceSourceKey = sourceKey;
          this.traceGeometryKey = null;
        }
        const paletteKey = JSON.stringify([
          F.palette(s),
          F.inkPalette(s),
          s.background,
          s.traceColors,
          s.traceSaturation,
          s.traceContrast,
        ]);
        if (paletteKey !== this.tracePaletteKey) {
          this.tracePalette = TracedRays.makePalette(s, F.palette(s), F.inkPalette(s));
          this.tracePaletteKey = paletteKey;
          this.traceGeometryKey = null;
        }
        const geometryKey = JSON.stringify(
          TracedRays.specs.filter(([k]) => !TracedRays.paintKeys.includes(k)).map(([k]) => s[k])
        );
        if (geometryKey !== this.traceGeometryKey) {
          this.tracePaths = TracedRays.geometry(s, this.traceModel, this.tracePalette);
          this.traceGeometryKey = geometryKey;
        }
        let under = null;
        if (s.mode === 'combo') {
          this.render({ ...s, mode: 'light' }, time, w, h, transparent);
          under = this.canvas;
        }
        this.gridCanvas ??= document.createElement('canvas');
        TracedRays.draw(this.gridCanvas, s, this.tracePaths, w, h, transparent, under);
        this.outputCanvas = this.gridCanvas;
        return;
      }
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
        this.engine.resize(w, h);
      }
      const key = JSON.stringify([
        s.count,
        s.density,
        s.thickness,
        s.sharpness,
        s.softness,
        s.asymmetry,
        s.variation,
        s.coreWidth,
        s.spread,
        s.width,
        s.divergence,
        s.seed,
      ]);
      if (key !== this.key) {
        const mask = aperture(s);
        this.engine.setSignMask(mask, LightEngine.buildLightMask(mask, { dissolve: 1 }));
        this.key = key;
      }
      const motion = F.motion(s, time),
        animated = motion.params,
        clock = motion.clock,
        center = [(w * s.originX) / 100, (h * s.originY) / 100];
      const params = {
        ...LightEngine.VARIANTS[0].params,
        signSize: 650 * s.length,
        falloffL: 1800 * s.length,
        godrays:
          animated.intensity * (1 + (clock.breath - 1) * motion.master * (s.exposureMotion ?? 0)),
        bloom: animated.bloom,
        coreIntensity: 0,
        parallax: 0,
        rayEdge: animated.sharpness,
        penumbra: animated.penumbra,
        haze: s.haze,
        hazeDrift: 0.5,
        breathe: 0,
        shimmer: 0,
        ca: 0,
        grain: 0,
      };
      this.engine.setDebug({ frame: 0, ditherAmp: 0 });
      const engineFrame = {
        timeSec: 20 + (clock.engineTime - 20) * motion.master,
        centerPx: center,
        pointerPx: center,
        scale: w / 1440,
        signRot: (-s.rotation * Math.PI) / 180,
        beamAngles: [0, 0, 0, 0],
        linkAngles: [0, 0, 0, 0],
        linkDist: [0, 0, 0, 0],
        linkHalfAng: [0, 0, 0, 0],
        beamHover: [0, 0, 0, 0],
        hoverDir: [0, 0],
        hoverAmt: 0,
        bgMix: 0,
        sceneDim: 0,
        modeMix: 0,
        slitMix: 1,
        layers: 3,
        octaves: 3,
        raySteps: 32,
        rays: 'exact',
        polarTheta: 2048,
        dither: 0,
        params,
      };
      const engineFrameKey = JSON.stringify([this.key, w, h, engineFrame]);
      const fieldChanged = engineFrameKey !== this.engineFrameKey;
      if (fieldChanged) {
        this.engine.render(engineFrame);
        this.engineFrameKey = engineFrameKey;
      }

      const sampleField = s.mode === 'grid';
      const spacing = s.gridSize;
      // Sample the same animated spectral shader at two samples per grid cell.
      // The engine stays at the identical resolution in both modes; no second ray pass.
      const sw = sampleField ? Math.min(w, Math.max(1, Math.ceil((s.widthPx / spacing) * 2))) : w;
      const sh = sampleField ? Math.min(h, Math.max(1, Math.ceil((s.heightPx / spacing) * 2))) : h;
      const gl = this.gl;
      gl.useProgram(this.program);
      gl.bindVertexArray(this.vao);
      gl.viewport(0, 0, sw, sh);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      if (fieldChanged)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.raw);
      gl.uniform1i(this.u('field'), 0);
      // Grid samples this map for its symbol colours; Light/Traced analysis keep the glow palette.
      const palette = s.mode === 'grid' ? F.inkPalette(s) : F.palette(s);
      gl.uniform3fv(this.u('palette[0]'), palette.flat());
      gl.uniform3fv(this.u('background'), F.rgb(s.background));
      gl.uniform2f(this.u('origin'), s.originX / 100, s.originY / 100);
      const rayData = this.rayData ?? (this.rayData = new Float32Array(24 * 4)),
        weights = this.rayWeights ?? (this.rayWeights = new Float32Array(24));
      rayData.fill(0);
      weights.fill(0);
      motion.descriptors.forEach((ray, i) => {
        rayData.set([ray.sourceAngle, ray.sourceWidth, ray.angle, ray.width], i * 4);
        weights[i] = ray.weight;
      });
      gl.uniform4fv(this.u('rayGeometry[0]'), rayData);
      gl.uniform1fv(this.u('rayWeights[0]'), weights);
      gl.uniform1i(this.u('raySlots'), motion.descriptors.length);
      const values = {
        shapeMix: motion.shapeMix,
        profilePower: (2 + 2 * animated.sharpness) / (2 + 2 * s.sharpness),
        aspect: w / h,
        rotation: (s.rotation * Math.PI) / 180,
        phase: clock.phase,
        movement: s.movement * motion.master,
        flicker: s.flicker * motion.master,
        colorMotion: s.colorMotion * motion.master,
        richness: s.richness,
        blending: s.blending,
        contrast: animated.contrast,
        core: animated.core,
        transparent: sampleField || transparent ? 1 : 0,
      };
      for (const [k, v] of Object.entries(values)) gl.uniform1f(this.u(k), v);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.outputCanvas = this.canvas;
      if (sampleField) {
        const length = sw * sh * 4;
        if (this.sampleData?.length !== length) this.sampleData = new Uint8Array(length);
        gl.readPixels(0, 0, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, this.sampleData);
        const field = { width: sw, height: sh, data: this.sampleData };
        this.gridCanvas ??= document.createElement('canvas');
        this.gridSamples = field;
        this.gridView ??= GridView.create();
        this.gridView.render(this.gridCanvas, s, field, w, h, transparent);
        this.outputCanvas = this.gridCanvas;
      }
    }
    destroy() {
      this.engine?.destroy();
      if (this.gl) {
        this.gl.deleteTexture(this.texture);
        this.gl.deleteProgram(this.program);
        this.gl.deleteVertexArray(this.vao);
        this.gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    }
  }
  window.LightRenderer = Renderer;
})();
