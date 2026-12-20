import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three'
import { sunColor, uniforms, WINDOW_LIGHT_GLSL } from '../ambient'

/*
 * Sunlight through the window, all in the window's local space (glass at z = 0, +z into the room).
 * The shaft is a raymarched haze: every pixel walks its view ray through the beam and adds up how much
 * of it is lit through the panes, so it has soft penumbra edges, the window bars, leaf shadows that move
 * with the breeze, and it fades as the light travels. The floor patch and the dust use the same light.
 */


interface Props {
  w: number
  h: number
  y: number
  sun: Vector3
}

function bounds({ w, h, y, sun }: Props) {
  const reach = (y + h / 2) / -sun.y // how far the top of the window's light travels to the floor
  const min = new Vector3(-w / 2 - 0.25 + Math.min(0, sun.x * reach), 0.015, 0.04)
  const max = new Vector3(w / 2 + 0.25 + Math.max(0, sun.x * reach), y + h / 2 + 0.06, sun.z * reach + 0.25)
  return { min, max }
}

function common(p: Props) {
  return {
    ...uniforms,
    uSunDir: { value: p.sun.clone() },
    uWin: { value: new Vector3(p.w / 2, p.h / 2, p.y) },
    uColor: { value: sunColor },
  }
}

export function Sunlight(p: Props) {
  return (
    <>
      <Shaft {...p} />
      <FloorPatch {...p} />
      <Dust {...p} />
    </>
  )
}

function Shaft(p: Props) {
  const mesh = useRef<Mesh>(null)
  const camera = useThree((s) => s.camera)
  const { geometry, material } = useMemo(() => {
    const { min, max } = bounds(p)
    const size = max.clone().sub(min)
    const centre = max.clone().add(min).multiplyScalar(0.5)
    const geometry = new BoxGeometry(size.x, size.y, size.z).translate(centre.x, centre.y, centre.z)
    const material = new ShaderMaterial({
      uniforms: { ...common(p), uCam: { value: new Vector3() }, uMin: { value: min }, uMax: { value: max }, uDensity: { value: 2.0 } },
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        void main() {
          vLocal = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${WINDOW_LIGHT_GLSL}
        uniform vec3 uCam, uMin, uMax, uColor;
        uniform float uDensity;
        varying vec3 vLocal;
        void main() {
          vec3 rd = vLocal - uCam;
          float len = length(rd);
          rd /= len;
          // the room-space box the haze may fill (we stop at this fragment, on its far side)
          vec3 inv = 1.0 / rd;
          vec3 t0 = (uMin - uCam) * inv, t1 = (uMax - uCam) * inv;
          vec3 tn = min(t0, t1);
          float enter = max(max(max(tn.x, tn.y), tn.z), 0.0);
          float leave = len;
          // the beam itself is a sheared box: undo the shear and clip the ray to it exactly,
          // so we only march where there can be light
          vec2 k = uSunDir.xy / uSunDir.z;
          vec3 so = vec3(uCam.xy - k * uCam.z, uCam.z);
          vec3 sd = vec3(rd.xy - k * rd.z, rd.z);
          vec3 bmin = vec3(-uWin.x - 0.2, uWin.z - uWin.y - 0.2, 0.0);
          vec3 bmax = vec3(uWin.x + 0.2, uWin.z + uWin.y + 0.2, 100.0);
          vec3 sinv = 1.0 / sd;
          vec3 s0 = (bmin - so) * sinv, s1 = (bmax - so) * sinv;
          vec3 smn = min(s0, s1), smx = max(s0, s1);
          enter = max(enter, max(max(smn.x, smn.y), smn.z));
          leave = min(leave, min(min(smx.x, smx.y), smx.z));
          if (leave <= enter) discard;
          const int STEPS = 18;
          float dt = (leave - enter) / float(STEPS);
          float jitter = hash12(gl_FragCoord.xy + fract(uTime * 7.0) * 61.0);
          float acc = 0.0;
          for (int i = 0; i < STEPS; i++) {
            vec3 p = uCam + rd * (enter + (float(i) + jitter) * dt);
            float l = windowLight(p);
            if (l > 0.002) {
              float s = p.z / uSunDir.z;
              // slow-drifting haze, so the air itself feels alive
              float haze = 0.45 + 0.55 * vnoise(p.xy * 1.6 + vec2(uTime * 0.05, -uTime * 0.03) + p.z * 0.7);
              // streaks fixed to where each ray came through the glass, so the light reads as separate shafts
              vec2 q = p.xy - uSunDir.xy * s;
              float streak = 0.25 + 0.75 * smoothstep(0.3, 0.75, vnoise(vec2(q.x * 7.0 + q.y * 2.0, q.y * 1.5) + uTime * 0.04));
              acc += l * haze * streak * exp(-s * 0.3) * smoothstep(0.15, 0.9, s);
            }
          }
          float light = acc * dt * uDensity * (0.25 + 0.75 * uSun * uSun) * min(1.0, uSun * 2.5);
          gl_FragColor = vec4(uColor * light, 1.0);
        }`,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
      toneMapped: false,
    })
    return { geometry, material }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.w, p.h, p.y])

  const cam = useMemo(() => new Vector3(), [])
  useFrame(() => {
    if (!mesh.current) return
    material.uniforms.uCam.value.copy(mesh.current.worldToLocal(cam.copy(camera.position)))
  })

  return <mesh ref={mesh} geometry={geometry} material={material} renderOrder={5} raycast={() => null} />
}

function FloorPatch(p: Props) {
  const { geometry, material } = useMemo(() => {
    const { min, max } = bounds(p)
    const geometry = new PlaneGeometry(max.x - min.x, max.z - min.z)
      .rotateX(-Math.PI / 2)
      .translate((max.x + min.x) / 2, 0.012, (max.z + min.z) / 2)
    const material = new ShaderMaterial({
      uniforms: common(p),
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        void main() {
          vLocal = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${WINDOW_LIGHT_GLSL}
        uniform vec3 uColor;
        varying vec3 vLocal;
        void main() {
          float l = windowLight(vLocal) * (0.15 + 0.85 * uSun * uSun) * min(1.0, uSun * 2.5);
          gl_FragColor = vec4(uColor * l * 0.85, 1.0);
        }`,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
    return { geometry, material }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.w, p.h, p.y])
  return <mesh geometry={geometry} material={material} raycast={() => null} />
}

const MOTES = 260

/** Specks of dust that drift about the room and only catch the eye when they float into the sun. */
function Dust(p: Props) {
  const dpr = useThree((s) => s.viewport.dpr)
  const { geometry, material } = useMemo(() => {
    const { min, max } = bounds(p)
    const pos = new Float32Array(MOTES * 3)
    const seed = new Float32Array(MOTES * 4)
    for (let i = 0; i < MOTES; i++) {
      pos.set([min.x + Math.random() * (max.x - min.x), 0.2 + Math.random() * (max.y - 0.2), min.z + Math.random() * (max.z - min.z)], i * 3)
      seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(pos, 3))
    geometry.setAttribute('aSeed', new BufferAttribute(seed, 4))
    const material = new ShaderMaterial({
      uniforms: { ...common(p), uPx: { value: 1 } },
      vertexShader: /* glsl */ `
        ${WINDOW_LIGHT_GLSL}
        attribute vec4 aSeed;
        uniform float uPx;
        varying float vA;
        void main() {
          float t = uTime;
          vec3 p = position + vec3(
            sin(t * (0.05 + 0.06 * aSeed.x) + aSeed.y * 6.28) * 0.35 + sin(t * 0.4 + aSeed.z * 6.28) * 0.06 * uBreeze,
            sin(t * (0.04 + 0.05 * aSeed.z) + aSeed.w * 6.28) * 0.22,
            cos(t * (0.05 + 0.05 * aSeed.y) + aSeed.x * 6.28) * 0.35);
          vA = windowLight(p) * uSun * (0.55 + 0.45 * sin(t * (0.8 + aSeed.w) + aSeed.x * 40.0));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (1.1 + aSeed.z * 1.6) * uPx / max(0.3, -mv.z) * 2.2;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.05, d) * vA;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor * a * 0.85, 1.0);
        }`,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    return { geometry, material }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.w, p.h, p.y])
  material.uniforms.uPx.value = dpr
  return <points geometry={geometry} material={material} renderOrder={6} raycast={() => null} />
}
