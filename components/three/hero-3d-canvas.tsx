"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  WebGLErrorBoundary,
  supportsWebGL,
  usePrefersReducedMotion,
} from "@/components/three/webgl-utils";

function SpatialBackdropScene() {
  const rigRef = useRef<THREE.Group>(null);
  const ringARef = useRef<THREE.Mesh>(null);
  const ringBRef = useRef<THREE.Mesh>(null);
  const crystalGroupRef = useRef<THREE.Group>(null);

  const stars = useMemo(() => {
    const count = 140;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 10;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10 - 2;
    }
    return { count, positions };
  }, []);

  const nodes = useMemo(
    () => [
      { pos: [-4.2, 1.8, -1.8] as [number, number, number], color: "#22d3ee", size: 0.34 },
      { pos: [4.4, -1.3, -1.5] as [number, number, number], color: "#eab308", size: 0.38 },
      { pos: [-2.8, -2.0, -2.2] as [number, number, number], color: "#10b981", size: 0.28 },
      { pos: [3.2, 2.1, -2.8] as [number, number, number], color: "#38bdf8", size: 0.3 },
    ],
    []
  );

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    if (rigRef.current) {
      rigRef.current.rotation.y = THREE.MathUtils.lerp(
        rigRef.current.rotation.y,
        state.pointer.x * 0.16,
        delta * 3
      );
      rigRef.current.rotation.x = THREE.MathUtils.lerp(
        rigRef.current.rotation.x,
        -state.pointer.y * 0.1,
        delta * 3
      );
    }
    if (ringARef.current) {
      ringARef.current.rotation.z = t * 0.18;
      ringARef.current.rotation.x = 1.15 + Math.sin(t * 0.3) * 0.08;
    }
    if (ringBRef.current) {
      ringBRef.current.rotation.z = -t * 0.14;
      ringBRef.current.rotation.y = t * 0.1;
    }
    if (crystalGroupRef.current) {
      crystalGroupRef.current.children.forEach((child, idx) => {
        child.rotation.x = t * (0.35 + idx * 0.08);
        child.rotation.y = t * (0.4 + idx * 0.06);
        child.position.y = nodes[idx].pos[1] + Math.sin(t * 1.1 + idx) * 0.22;
      });
    }
  });

  return (
    <>
      <ambientLight intensity={0.45} />
      <pointLight position={[4, 4, 4]} intensity={1.8} color="#22d3ee" />
      <pointLight position={[-4, -2, 3]} intensity={1.4} color="#eab308" />

      <group ref={rigRef}>
        <points>
          <bufferGeometry>
            <bufferAttribute
              attach="attributes-position"
              count={stars.count}
              array={stars.positions}
              itemSize={3}
            />
          </bufferGeometry>
          <pointsMaterial size={0.055} color="#7dd3fc" transparent opacity={0.55} sizeAttenuation />
        </points>

        {/* Orbiting Crest Halos */}
        <mesh ref={ringARef} position={[0, 0.2, -3.2]}>
          <torusGeometry args={[3.4, 0.025, 16, 80]} />
          <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={0.65} transparent opacity={0.45} />
        </mesh>

        <mesh ref={ringBRef} position={[0, 0.2, -3.5]} rotation={[0.9, 0.4, 0]}>
          <torusGeometry args={[2.6, 0.02, 16, 72]} />
          <meshStandardMaterial color="#eab308" emissive="#eab308" emissiveIntensity={0.55} transparent opacity={0.38} />
        </mesh>

        <group ref={crystalGroupRef}>
          {nodes.map((node, i) => (
            <mesh key={i} position={node.pos}>
              <octahedronGeometry args={[node.size, 0]} />
              <meshStandardMaterial
                color={node.color}
                emissive={node.color}
                emissiveIntensity={0.45}
                wireframe
              />
            </mesh>
          ))}
        </group>
      </group>
    </>
  );
}

export function Hero3DCanvas() {
  const reducedMotion = usePrefersReducedMotion();
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (!reducedMotion && supportsWebGL()) {
      setEnabled(true);
    }
  }, [reducedMotion]);

  if (!enabled) return null;

  return (
    <WebGLErrorBoundary fallback={null}>
      <div className="pointer-events-none absolute inset-0 z-0 opacity-75">
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [0, 0, 6.2], fov: 48 }}
          gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
        >
          <SpatialBackdropScene />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
