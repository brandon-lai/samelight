"use client"

// The live sphere: instanced light quads added together, a twilight limb and core haze, the night sky
// behind, and a bloom pass that spreads only what is brighter than the dark-adapted threshold.
// Everything that moves is read from the shared SphereController each frame.
/* eslint-disable react-hooks/immutability --
   React Three Fiber's model: three.js materials, uniforms and groups are mutable GPU handles updated in
   useFrame, never through React state (that would re-render 60 times a second). The React Compiler,
   which these rules prepare for, is not enabled. */
import { useEffect, useMemo, useRef, useState } from "react"
import { Canvas, useFrame } from "@react-three/fiber"
import { Bloom, EffectComposer } from "@react-three/postprocessing"
import { KernelSize } from "postprocessing"
import * as THREE from "three"

import type { SphereController } from "@/components/sphere/controller"
import { ATMOS_FRAG, ATMOS_VERT, LIGHT_FRAG, LIGHT_VERT, SKY_FRAG, SKY_VERT } from "@/components/sphere/shaders"
import { LIMB_AMT } from "@/components/sphere/still"
import { lights, tierLight, tokens } from "@/lib/design"
import { FOV_DEG } from "@/lib/sphere/frame"
import { pointScale } from "@/lib/sphere/points"

type Props = {
  controller: SphereController
  active: boolean
  /** Runs first in every frame: advances the controller and draws the orb layer. */
  onFrame: (now: number) => void
  /** The first frame is on screen. */
  onReady: () => void
  /** The GPU dropped the context: fall back to the still. */
  onLost: () => void
}

/** Raw sRGB components, for shaders that do their own conversion (THREE.Color would linearise them). */
function srgb(hex: string): THREE.Vector3 {
  const v = parseInt(hex.slice(1), 16)
  return new THREE.Vector3(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255)
}

const quad = () => {
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}

function Rig({ controller, onFrame, onReady }: Pick<Props, "controller" | "onFrame" | "onReady">) {
  const ready = useRef(false)
  useFrame((state) => {
    const { width, height } = state.size
    if (width !== controller.width || height !== controller.height) controller.resize(width, height)
    onFrame(performance.now())
    const cam = state.camera as THREE.PerspectiveCamera
    const f = controller.framing
    cam.fov = FOV_DEG
    cam.aspect = width / Math.max(1, height)
    cam.near = 0.05
    cam.far = 40
    cam.position.set(0, 0, f.dist * controller.dolly)
    // Shift the projection centre to the sphere's framed centre, exactly as lib/sphere/project.ts does.
    cam.setViewOffset(width, height, 0, height / 2 - f.cy, width, height)
    cam.updateProjectionMatrix()
  }, -1)
  useFrame(() => {
    if (ready.current) return
    ready.current = true
    onReady()
  }, 2)
  return null
}

function Sky() {
  const geometry = useMemo(() => quad(), [])
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        uniforms: {
          uTop: { value: srgb(tokens.night950) },
          uMid: { value: srgb(tokens.night900) },
          uLow: { value: srgb(tokens.sodium900) },
        },
        depthTest: false,
        depthWrite: false,
      }),
    []
  )
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material])
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-2} />
}

function Atmosphere({ controller }: { controller: SphereController }) {
  const geometry = useMemo(() => quad(), [])
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ATMOS_VERT,
        fragmentShader: ATMOS_FRAG,
        uniforms: {
          uExtent: { value: 1.7 },
          uLimb: { value: new THREE.Color(lights.limb) },
          uCore: { value: new THREE.Color(lights.lamplight) },
          uLimbAmt: { value: LIMB_AMT },
          uCoreAmt: { value: 0.03 },
          uLimbR: { value: 1.03 },
        },
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        transparent: true,
      }),
    []
  )
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material])
  useFrame(() => {
    const d = controller.framing.dist * controller.dolly
    material.uniforms.uLimbR.value = 1 / Math.sqrt(1 - 1 / (d * d))
    material.uniforms.uCoreAmt.value = controller.coreAmt
  })
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-1} />
}

function Lights({ controller }: { controller: SphereController }) {
  const group = useRef<THREE.Group>(null)
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: LIGHT_VERT,
        fragmentShader: LIGHT_FRAG,
        uniforms: {
          uLogN: { value: 0 },
          uTime: { value: 0 },
          uMotion: { value: 1 },
          uPixelRatio: { value: 1 },
          uSizeScale: { value: 1 },
          uViewport: { value: new THREE.Vector2(1, 1) },
          uLod: { value: 0 },
          uCap: { value: 1 },
          uHighlight: { value: -1 },
          uHighlightAmt: { value: 0 },
          uPulse: { value: 0 },
          uDim: { value: 0 },
          uExposure: { value: 1 },
          uTier: { value: tierLight.map((hex) => new THREE.Color(hex)) },
          uAuroraRed: { value: new THREE.Color(lights.auroraRed) },
        },
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        transparent: true,
      }),
    []
  )
  const [geometry, setGeometry] = useState<THREE.InstancedBufferGeometry | null>(null)

  useEffect(() => {
    let current: THREE.InstancedBufferGeometry | null = null
    const build = () => {
      const pts = controller.points
      if (!pts) return
      const g = new THREE.InstancedBufferGeometry()
      g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
      g.setIndex([0, 1, 2, 0, 2, 3])
      g.setAttribute("aDir", new THREE.InstancedBufferAttribute(pts.dir, 3))
      g.setAttribute("aOffset", new THREE.InstancedBufferAttribute(pts.offset, 3))
      g.setAttribute("aData", new THREE.InstancedBufferAttribute(pts.data, 4))
      g.instanceCount = pts.count
      current?.dispose()
      current = g
      setGeometry(g)
    }
    build()
    const off = controller.onSnapshot(build)
    return () => {
      off()
      current?.dispose()
    }
  }, [controller])
  useEffect(() => () => material.dispose(), [material])

  useFrame((state) => {
    const g = group.current
    if (!g) return
    g.rotation.set(controller.pitchEff, controller.yawEff, 0)
    const u = material.uniforms
    const pts = controller.points
    u.uLogN.value = controller.logN
    u.uTime.value = controller.time
    u.uMotion.value = controller.motionAllowed ? 1 : 0
    u.uPixelRatio.value = state.gl.getPixelRatio()
    u.uSizeScale.value = pointScale(controller.quality, controller.framing.radiusPx)
    ;(u.uViewport.value as THREE.Vector2).set(state.gl.domElement.width, state.gl.domElement.height)
    u.uLod.value = pts?.lod ? 1 : 0
    u.uCap.value = pts?.memberCap ?? 1
    u.uHighlight.value = controller.highlight
    u.uHighlightAmt.value = controller.highlightAmt
    u.uPulse.value = controller.pulse(performance.now())
    u.uDim.value = controller.highlightAmt * 0.8
    u.uExposure.value = controller.exposure
  })

  return (
    <group ref={group}>
      {geometry && <mesh geometry={geometry} material={material} frustumCulled={false} />}
    </group>
  )
}

export default function SphereGL({ controller, active, onFrame, onReady, onLost }: Props) {
  const q = controller.quality
  return (
    <Canvas
      aria-hidden
      dpr={q.dpr}
      frameloop={active ? "always" : "never"}
      gl={{ antialias: false, alpha: false, stencil: false, depth: false, powerPreference: "high-performance" }}
      camera={{ fov: FOV_DEG, near: 0.05, far: 40, position: [0, 0, controller.framing.dist] }}
      onCreated={({ gl }) => {
        gl.setClearColor(tokens.night950)
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault()
          onLost()
        })
      }}
      style={{ position: "absolute", inset: 0 }}
    >
      <Rig controller={controller} onFrame={onFrame} onReady={onReady} />
      <Sky />
      <Atmosphere controller={controller} />
      <Lights controller={controller} />
      <EffectComposer multisampling={0} depthBuffer={false} frameBufferType={THREE.HalfFloatType}>
        {q.name === "desktop" ? (
          <Bloom mipmapBlur levels={q.bloomLevels} luminanceThreshold={0.5} luminanceSmoothing={0.3} intensity={0.9} radius={0.45} />
        ) : (
          // Phones: the separable Kawase blur at half resolution instead of the full mip chain.
          <Bloom
            mipmapBlur={false}
            kernelSize={KernelSize.LARGE}
            resolutionScale={q.bloomScale}
            luminanceThreshold={0.5}
            luminanceSmoothing={0.3}
            intensity={0.9}
          />
        )}
      </EffectComposer>
    </Canvas>
  )
}
