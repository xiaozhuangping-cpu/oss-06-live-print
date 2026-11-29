// 电影感调色（最后一道后期，在 OutputPass 之后、sRGB 空间里做）：
// 轻微 S 曲线对比 + 饱和度、暗部偏冷 / 亮部偏暖的分离色调、柔和暗角、极轻的动态胶片颗粒、画面边缘一点点色差。
// 都是很小的量：要的是「像游戏引擎出的图」，不是滤镜感。参数见 uniforms。
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    contrast: { value: 0.1 }, // S 曲线强度
    saturation: { value: 1.1 },
    shadowTint: { value: new THREE.Vector3(-0.012, 0.0, 0.022) }, // 暗部偏青蓝
    highlightTint: { value: new THREE.Vector3(0.025, 0.01, -0.02) }, // 亮部偏暖
    vignette: { value: 0.32 },
    grain: { value: 0.028 },
    aberration: { value: 0.0008 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, contrast, saturation, vignette, grain, aberration;
    uniform vec3 shadowTint, highlightTint;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      // 边缘色差：红绿蓝各偏一点，越靠边越明显
      vec2 off = d * aberration * (1.0 + r2 * 6.0);
      vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float a = texture2D(tDiffuse, vUv).a;
      // S 曲线对比
      c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
      // 饱和度
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      // 分离色调：按亮度在暗部 / 亮部各加一点颜色
      c += shadowTint * (1.0 - smoothstep(0.0, 0.5, l)) + highlightTint * smoothstep(0.5, 1.0, l);
      // 暗角
      c *= 1.0 - vignette * smoothstep(0.12, 0.75, r2 * 2.2);
      // 胶片颗粒（每帧变化）
      c += (hash(vUv * 1000.0 + time) - 0.5) * grain;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), a);
    }`,
};

export function createGradePass() {
  const pass = new ShaderPass(GradeShader);
  return pass;
}
