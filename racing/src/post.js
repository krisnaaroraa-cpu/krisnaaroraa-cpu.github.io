// Post-processing: bloom, radial motion blur, speed lines, grade, grain.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uBlur: { value: 0 },
    uAberration: { value: 0 },
    uGrain: { value: 0.018 },
    uVignette: { value: 1.0 },
    uLines: { value: 0 },
    uFlash: { value: 0 },
    uExposure: { value: 1.0 },
    uWet: { value: 0 },
    uSat: { value: 1.0 },
    uContrast: { value: 1.07 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime, uSpeed, uBlur, uAberration, uGrain, uVignette, uLines, uFlash, uExposure, uWet, uSat, uContrast;
    varying vec2 vUv;

    vec3 aces(vec3 x){
      const float a=2.51, b=0.03, c=2.43, d=0.59, e=0.14;
      return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0);
    }
    float hash(vec2 p){ p = fract(p*vec2(443.897, 441.423)); p += dot(p, p.yx+19.19); return fract((p.x+p.y)*p.x); }

    void main(){
      vec2 d = vUv - 0.5;
      float r = length(d);
      // radial motion blur toward the vanishing point
      vec3 col = vec3(0.0);
      float total = 0.0;
      float blurAmt = uBlur * (0.25 + r * 1.3);
      for (int i = 0; i < 8; i++) {
        float f = float(i) / 7.0;
        vec2 uv = vUv - d * blurAmt * f;
        float w = 1.0 - f * 0.55;
        col += texture2D(tDiffuse, uv).rgb * w;
        total += w;
      }
      col /= total;

      // chromatic aberration at the edges
      float ab = uAberration * (0.2 + r * r);
      vec2 off = normalize(d + 1e-5) * ab * 0.004;
      col.r = mix(col.r, texture2D(tDiffuse, vUv + off).r, 0.7);
      col.b = mix(col.b, texture2D(tDiffuse, vUv - off).b, 0.7);

      // speed lines
      float ang = atan(d.y, d.x);
      float n = hash(vec2(floor(ang * 220.0), floor(uTime * 12.0)));
      float streak = smoothstep(0.55, 1.0, n) * smoothstep(0.30, 0.85, r);
      streak *= 0.55 + 0.45 * sin(uTime * 40.0 + n * 30.0);
      col += vec3(0.85, 0.92, 1.0) * streak * uLines * 0.10;

      col *= uExposure;
      col = aces(col);
      // grade: the old split-tone pushed a magenta cast into the tarmac, so it went. This one is
      // deliberately small and applied only to the extremes - cool shadows, warm highlights, a
      // touch of saturation in the midtones - which is what makes an image read as graded rather
      // than raw without tinting a neutral surface.
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 cool = vec3(0.94, 0.98, 1.06);
      vec3 warm = vec3(1.05, 1.01, 0.94);
      col *= mix(cool, warm, smoothstep(0.18, 0.85, lum));
      col = mix(vec3(lum), col, uSat * 1.06);
      col = (col - 0.5) * uContrast + 0.5;

      // vignette: pulled in and deepened. A frame that darkens toward its corners reads as framed;
      // an even render reads as a viewport, which is what the build was reading as.
      col *= 1.0 - smoothstep(0.28, 1.02, r * 1.22) * 0.72 * uVignette;

      // grain
      float g = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 91.7);
      col += (g - 0.5) * uGrain;

      // flash (collisions, finish)
      col = mix(col, vec3(1.0), uFlash * 0.55);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      #include <colorspace_fragment>
    }
  `,
};

export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 4,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    // Bloom strength 0.22 at threshold 1.05 lifted distant hills by 43 luminance points - measured by
    // turning it off at the same frame (far hill 136 -> 93). That lift is the "haze" that washes distant
    // frames, not the fog (fog off changes nothing) and not the sky haze (0 changes nothing). A weaker,
    // higher-threshold bloom keeps the sun and the lights blooming without veiling the scenery.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.10, 0.55, 1.15);
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    this.setSize(size.x, size.y);
  }

  setSize(w, h) {
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w, h);
  }

  set bloomEnabled(v) { this.bloom.enabled = v; }

  render(dt, s) {
    const u = this.final.uniforms;
    u.uTime.value += dt;
    u.uSpeed.value = s.speed;
    u.uBlur.value = s.blur;
    u.uAberration.value = s.aberration;
    u.uLines.value = s.lines;
    u.uFlash.value = s.flash;
    u.uExposure.value = s.exposure ?? 1;
    u.uWet.value = s.wet ?? 0;
    // Grain is on again, at 1.6%: the sky is a smooth gradient and an 8-bit framebuffer quantises it
    // into arcs, so the grain's real job is to break those steps up. At this strength it also pulls the
    // low-poly geometry, the sky and the HUD toward one image instead of three stacked ones. The old
    // reason for switching it off (cost) does not hold - it is one hash per pixel in a pass that
    // already runs.
    u.uGrain.value = 0.016;
    this.composer.render(dt);
  }
}
