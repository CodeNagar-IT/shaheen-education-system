"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface EagleFlightProps {
  /** Normalized timeline progress from 0 (entry) -> 1 (landed & settled). */
  progressRef: React.MutableRefObject<number>;
}

const GOLD = "#eab308";
const GOLD_BRIGHT = "#fde047";
const CYAN = "#22d3ee";
const OBSIDIAN = "#0f172a";
const SLATE_FEATHER = "#1e293b";
const EMERALD = "#10b981";

export function EagleFlightScene({ progressRef }: EagleFlightProps) {
  const eagleRef = useRef<THREE.Group>(null);
  const leftInnerWingRef = useRef<THREE.Group>(null);
  const leftOuterWingRef = useRef<THREE.Group>(null);
  const rightInnerWingRef = useRef<THREE.Group>(null);
  const rightOuterWingRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const talonsRef = useRef<THREE.Group>(null);
  const pedestalRef = useRef<THREE.Group>(null);
  const shockwaveRef = useRef<THREE.Mesh>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const trailRef = useRef<THREE.Points>(null);

  // Curved aerial banking trajectory leading directly onto the emblem perch
  const flightCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-8.5, 4.2, -10.5),
        new THREE.Vector3(-3.8, 2.8, -5.2),
        new THREE.Vector3(2.9, 1.9, -2.4),
        new THREE.Vector3(1.1, 1.05, 0.35),
        new THREE.Vector3(0, 0.56, 0),
      ]),
    []
  );

  // Particle dust + wingtip wake geometry
  const particleData = useMemo(() => {
    const count = 90;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 14;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 8;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10 - 2;
      seeds[i] = Math.random();
    }
    return { count, positions, seeds };
  }, []);

  useFrame((state, delta) => {
    const t = Math.min(1, Math.max(0, progressRef.current));
    const clock = state.clock.getElapsedTime();

    // Smoothly advance eagle along flight curve until touchdown (t = 0.78)
    const flightT = Math.min(1, t / 0.78);
    const easedFlight = 1 - Math.pow(1 - flightT, 2.35);

    if (eagleRef.current) {
      const pos = flightCurve.getPointAt(easedFlight);
      eagleRef.current.position.copy(pos);

      if (flightT < 0.98) {
        const lookAhead = flightCurve.getPointAt(Math.min(1, easedFlight + 0.02));
        const dir = new THREE.Vector3().subVectors(lookAhead, pos).normalize();
        const yaw = Math.atan2(dir.x, dir.z);
        const pitch = -Math.asin(THREE.MathUtils.clamp(dir.y, -0.9, 0.9));
        // Dynamic bank angle through the turn
        const bank = Math.sin(flightT * Math.PI * 1.45) * 0.62 * (1 - flightT * 0.65);

        eagleRef.current.rotation.set(pitch * 0.55, yaw, bank);
      } else {
        // Settle proudly facing camera with slight heroic poise
        const settle = Math.min(1, (t - 0.76) / 0.16);
        eagleRef.current.rotation.x = THREE.MathUtils.lerp(eagleRef.current.rotation.x, 0.08, delta * 6);
        eagleRef.current.rotation.y = THREE.MathUtils.lerp(eagleRef.current.rotation.y, 0.0, delta * 6);
        eagleRef.current.rotation.z = THREE.MathUtils.lerp(eagleRef.current.rotation.z, 0, delta * 6);
        eagleRef.current.position.y = 0.56 + Math.sin(clock * 2.2) * 0.015 * settle;
      }
    }

    // Articulated wingbeat: strong strokes in flight -> flare brake -> folded heroic rest
    const flapFreq = 11.5;
    const isFlaring = t > 0.64 && t <= 0.82;
    const isLanded = t > 0.82;
    const flapAmp = isLanded ? 0.03 : isFlaring ? 0.55 : 0.72;
    const flap = Math.sin(clock * flapFreq) * flapAmp;
    const outerLag = Math.sin(clock * flapFreq - 0.7) * (flapAmp * 0.65);

    const foldFactor = isLanded ? Math.min(1, (t - 0.82) / 0.14) : 0;

    if (leftInnerWingRef.current && rightInnerWingRef.current) {
      const innerZ = THREE.MathUtils.lerp(flap + 0.12, -0.68, foldFactor);
      const innerY = THREE.MathUtils.lerp(0, 0.45, foldFactor);
      leftInnerWingRef.current.rotation.z = innerZ;
      leftInnerWingRef.current.rotation.y = innerY;
      rightInnerWingRef.current.rotation.z = -innerZ;
      rightInnerWingRef.current.rotation.y = -innerY;
    }

    if (leftOuterWingRef.current && rightOuterWingRef.current) {
      const outerZ = THREE.MathUtils.lerp(outerLag, -0.55, foldFactor);
      leftOuterWingRef.current.rotation.z = outerZ;
      rightOuterWingRef.current.rotation.z = -outerZ;
    }

    // Tail fan flares wide during landing flare
    if (tailRef.current) {
      const flareScale = isFlaring ? 1.32 : 1.0;
      tailRef.current.scale.x = THREE.MathUtils.lerp(tailRef.current.scale.x, flareScale, delta * 7);
      tailRef.current.rotation.x = isFlaring ? -0.35 : -0.1;
    }

    // Head tracks forward then looks squarely toward the viewer
    if (headRef.current) {
      headRef.current.rotation.y = isLanded ? Math.sin(clock * 1.1) * 0.08 : 0;
      headRef.current.rotation.x = isLanded ? -0.05 : 0.12;
    }

    // Talons extend right before touchdown
    if (talonsRef.current) {
      const extend = t > 0.58 && t < 0.86 ? 1 : 0.45;
      talonsRef.current.rotation.x = THREE.MathUtils.lerp(
        talonsRef.current.rotation.x,
        extend * 0.35,
        delta * 8
      );
    }

    // Emblem pedestal rises and locks into view as the eagle approaches
    if (pedestalRef.current) {
      const rise = THREE.MathUtils.smoothstep(t, 0.18, 0.72);
      pedestalRef.current.position.y = THREE.MathUtils.lerp(-2.2, -0.55, rise);
      pedestalRef.current.rotation.y = (1 - rise) * 1.4 + Math.sin(clock * 0.6) * 0.08;
      pedestalRef.current.scale.setScalar(0.65 + rise * 0.35);
    }

    // Touchdown shockwave ring at t >= 0.76
    if (shockwaveRef.current) {
      const burst = Math.max(0, Math.min(1, (t - 0.76) / 0.22));
      const scale = 0.4 + burst * 3.8;
      shockwaveRef.current.scale.setScalar(scale);
      const mat = shockwaveRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = burst > 0 ? Math.max(0, (1 - burst) * 0.75) : 0;
    }

    // Orbital halo ring around emblem
    if (haloRef.current) {
      haloRef.current.rotation.z = clock * 0.5;
    }

    // Subtle floating starlight
    if (trailRef.current) {
      trailRef.current.rotation.y = clock * 0.04;
    }
  });

  const featherOffsets = [0, 1, 2, 3, 4];

  return (
    <>
      <ambientLight intensity={0.65} />
      <directionalLight position={[5, 8, 6]} intensity={1.8} color="#fffbeb" />
      <pointLight position={[-4, 3, 4]} intensity={2.2} color={CYAN} distance={14} />
      <pointLight position={[3, -1, 3]} intensity={1.6} color={GOLD} distance={12} />

      {/* Ambient spatial starfield */}
      <points ref={trailRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={particleData.count}
            array={particleData.positions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial size={0.06} color={CYAN} transparent opacity={0.6} sizeAttenuation />
      </points>

      {/* Sculpted 3D Shaheen Emblem Pedestal */}
      <group ref={pedestalRef} position={[0, -0.55, 0]}>
        {/* Outer Gold Crest Ring */}
        <mesh rotation={[Math.PI / 2 - 0.18, 0, 0]}>
          <torusGeometry args={[1.35, 0.075, 20, 64]} />
          <meshStandardMaterial color={GOLD} metalness={0.85} roughness={0.2} emissive={GOLD} emissiveIntensity={0.25} />
        </mesh>

        {/* Inner Cyan Tech Ring */}
        <mesh ref={haloRef} rotation={[Math.PI / 2 - 0.18, 0, 0]} position={[0, 0.05, 0]}>
          <torusGeometry args={[1.08, 0.03, 16, 48]} />
          <meshStandardMaterial color={CYAN} metalness={0.6} roughness={0.25} emissive={CYAN} emissiveIntensity={0.75} />
        </mesh>

        {/* Crest Medallion Disc */}
        <mesh rotation={[-0.18, 0, 0]} position={[0, -0.02, 0]}>
          <cylinderGeometry args={[1.02, 1.06, 0.12, 48]} />
          <meshStandardMaterial color={OBSIDIAN} metalness={0.5} roughness={0.35} />
        </mesh>

        {/* Perch Bar */}
        <mesh position={[0, 0.92, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.045, 0.045, 1.3, 16]} />
          <meshStandardMaterial color={GOLD_BRIGHT} metalness={0.9} roughness={0.15} />
        </mesh>

        {/* Touchdown Shockwave */}
        <mesh ref={shockwaveRef} rotation={[Math.PI / 2 - 0.18, 0, 0]} position={[0, 0.92, 0]}>
          <ringGeometry args={[0.75, 0.9, 48]} />
          <meshBasicMaterial color={CYAN} transparent opacity={0} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* Sculpted 3D Shaheen Eagle */}
      <group ref={eagleRef} scale={0.72}>
        {/* Aerodynamic Torso */}
        <mesh rotation={[0.38, 0, 0]} scale={[0.52, 0.56, 1.05]}>
          <sphereGeometry args={[0.68, 24, 24]} />
          <meshStandardMaterial color={OBSIDIAN} metalness={0.45} roughness={0.35} />
        </mesh>

        {/* Golden Breast Shield */}
        <mesh position={[0, -0.06, 0.34]} rotation={[0.45, 0, 0]} scale={[0.38, 0.42, 0.55]}>
          <sphereGeometry args={[0.55, 20, 20]} />
          <meshStandardMaterial color={GOLD} metalness={0.75} roughness={0.25} emissive={GOLD} emissiveIntensity={0.18} />
        </mesh>

        {/* Neck & Crowned Head */}
        <group ref={headRef} position={[0, 0.36, 0.58]}>
          {/* Neck */}
          <mesh position={[0, -0.08, -0.06]} rotation={[0.55, 0, 0]}>
            <cylinderGeometry args={[0.18, 0.25, 0.42, 18]} />
            <meshStandardMaterial color={SLATE_FEATHER} metalness={0.4} roughness={0.4} />
          </mesh>
          {/* Head */}
          <mesh position={[0, 0.12, 0.08]} scale={[0.85, 0.9, 1.08]}>
            <sphereGeometry args={[0.23, 20, 20]} />
            <meshStandardMaterial color="#f8fafc" metalness={0.2} roughness={0.35} />
          </mesh>
          {/* Crest Plume */}
          <mesh position={[0, 0.27, -0.05]} rotation={[-0.7, 0, 0]}>
            <coneGeometry args={[0.09, 0.26, 8]} />
            <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.25} />
          </mesh>
          {/* Hooked Golden Beak */}
          <mesh position={[0, 0.06, 0.32]} rotation={[Math.PI / 2 + 0.28, 0, 0]}>
            <coneGeometry args={[0.085, 0.26, 10]} />
            <meshStandardMaterial color={GOLD_BRIGHT} metalness={0.85} roughness={0.18} emissive={GOLD} emissiveIntensity={0.25} />
          </mesh>
          {/* Glowing Cyan Eyes */}
          <mesh position={[-0.14, 0.15, 0.2]}>
            <sphereGeometry args={[0.036, 12, 12]} />
            <meshStandardMaterial color={CYAN} emissive={CYAN} emissiveIntensity={2.2} />
          </mesh>
          <mesh position={[0.14, 0.15, 0.2]}>
            <sphereGeometry args={[0.036, 12, 12]} />
            <meshStandardMaterial color={CYAN} emissive={CYAN} emissiveIntensity={2.2} />
          </mesh>
        </group>

        {/* Left Articulated Wing */}
        <group ref={leftInnerWingRef} position={[-0.28, 0.18, 0.12]}>
          {/* Inner Wing Covert */}
          <mesh position={[-0.68, 0, -0.06]} scale={[1.35, 0.09, 0.62]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={SLATE_FEATHER} metalness={0.5} roughness={0.35} />
          </mesh>
          {/* Gold Leading Edge Trim */}
          <mesh position={[-0.68, 0.02, 0.24]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.03, 0.03, 1.35, 10]} />
            <meshStandardMaterial color={GOLD} metalness={0.85} roughness={0.2} />
          </mesh>
          {/* Outer Wing + Primary Feathers */}
          <group ref={leftOuterWingRef} position={[-1.32, 0, 0]}>
            <mesh position={[-0.58, 0, -0.1]} rotation={[0, 0.22, 0]} scale={[1.2, 0.065, 0.45]}>
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial color={OBSIDIAN} metalness={0.55} roughness={0.3} />
            </mesh>
            {featherOffsets.map((idx) => (
              <mesh
                key={idx}
                position={[-1.12 - idx * 0.06, 0, -0.22 + idx * 0.11]}
                rotation={[0, 0.35 - idx * 0.12, 0]}
                scale={[0.55, 0.03, 0.1]}
              >
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial
                  color={idx === 0 ? CYAN : idx === 4 ? GOLD : SLATE_FEATHER}
                  emissive={idx === 0 ? CYAN : "#000000"}
                  emissiveIntensity={idx === 0 ? 0.65 : 0}
                  metalness={0.6}
                  roughness={0.3}
                />
              </mesh>
            ))}
          </group>
        </group>

        {/* Right Articulated Wing */}
        <group ref={rightInnerWingRef} position={[0.28, 0.18, 0.12]}>
          <mesh position={[0.68, 0, -0.06]} scale={[1.35, 0.09, 0.62]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={SLATE_FEATHER} metalness={0.5} roughness={0.35} />
          </mesh>
          <mesh position={[0.68, 0.02, 0.24]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.03, 0.03, 1.35, 10]} />
            <meshStandardMaterial color={GOLD} metalness={0.85} roughness={0.2} />
          </mesh>
          <group ref={rightOuterWingRef} position={[1.32, 0, 0]}>
            <mesh position={[0.58, 0, -0.1]} rotation={[0, -0.22, 0]} scale={[1.2, 0.065, 0.45]}>
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial color={OBSIDIAN} metalness={0.55} roughness={0.3} />
            </mesh>
            {featherOffsets.map((idx) => (
              <mesh
                key={idx}
                position={[1.12 + idx * 0.06, 0, -0.22 + idx * 0.11]}
                rotation={[0, -0.35 + idx * 0.12, 0]}
                scale={[0.55, 0.03, 0.1]}
              >
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial
                  color={idx === 0 ? CYAN : idx === 4 ? GOLD : SLATE_FEATHER}
                  emissive={idx === 0 ? CYAN : "#000000"}
                  emissiveIntensity={idx === 0 ? 0.65 : 0}
                  metalness={0.6}
                  roughness={0.3}
                />
              </mesh>
            ))}
          </group>
        </group>

        {/* Fanned Tail Feathers */}
        <group ref={tailRef} position={[0, -0.15, -0.68]}>
          {[-2, -1, 0, 1, 2].map((slot) => (
            <mesh
              key={slot}
              position={[slot * 0.1, 0, -0.28]}
              rotation={[0, slot * -0.18, 0]}
              scale={[0.14, 0.04, 0.62]}
            >
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial
                color={slot === 0 ? GOLD : EMERALD}
                metalness={0.55}
                roughness={0.35}
                emissive={slot === 0 ? GOLD : "#000000"}
                emissiveIntensity={0.2}
              />
            </mesh>
          ))}
        </group>

        {/* Golden Talons */}
        <group ref={talonsRef} position={[0, -0.38, 0.05]}>
          <mesh position={[-0.14, -0.1, 0]}>
            <cylinderGeometry args={[0.04, 0.03, 0.24, 10]} />
            <meshStandardMaterial color={GOLD_BRIGHT} metalness={0.85} roughness={0.2} />
          </mesh>
          <mesh position={[0.14, -0.1, 0]}>
            <cylinderGeometry args={[0.04, 0.03, 0.24, 10]} />
            <meshStandardMaterial color={GOLD_BRIGHT} metalness={0.85} roughness={0.2} />
          </mesh>
        </group>
      </group>
    </>
  );
}
