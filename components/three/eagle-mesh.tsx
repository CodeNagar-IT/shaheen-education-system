"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface EagleFlightProps {
  /** Normalized timeline progress from 0 (entry) -> 1 (landed & settled). */
  progressRef: React.MutableRefObject<number>;
}

// Natural golden eagle & dark slate-gold heraldic palette
const FEATHER_DARK = "#24160e";
const FEATHER_MID = "#382316";
const FEATHER_WARM = "#5c3c24";
const CROWN_GOLD = "#9c6f3c";
const CROWN_HIGHLIGHT = "#bc8d52";
const BARRING_CREAM = "#cfc0a8";
const BEAK_HORN = "#1d222b";
const GOLD_CERE = "#d4a024";
const EYE_AMBER = "#eab308";
const TALON_BLACK = "#101318";
const SHIELD_SLATE = "#151a24";
const SHIELD_GOLD = "#c89f44";
const SHIELD_GOLD_BRIGHT = "#dfb962";

function createCloudTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
  grad.addColorStop(0, "rgba(148, 168, 196, 0.28)");
  grad.addColorStop(0.45, "rgba(92, 114, 146, 0.14)");
  grad.addColorStop(1, "rgba(15, 23, 42, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createShieldGeometries() {
  // Classic heraldic heater shield centered so top rim is at y = 0
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.76, 0);
  bodyShape.lineTo(0.76, 0);
  bodyShape.quadraticCurveTo(0.76, -0.78, 0, -1.36);
  bodyShape.quadraticCurveTo(-0.76, -0.78, -0.76, 0);

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 24,
  });
  bodyGeo.translate(0, 0, -0.06);

  // Outer gold border frame
  const outerRim = new THREE.Shape();
  outerRim.moveTo(-0.72, -0.03);
  outerRim.lineTo(0.72, -0.03);
  outerRim.quadraticCurveTo(0.71, -0.74, 0, -1.29);
  outerRim.quadraticCurveTo(-0.71, -0.74, -0.72, -0.03);

  const innerCut = new THREE.Path();
  innerCut.moveTo(-0.62, -0.11);
  innerCut.lineTo(0.62, -0.11);
  innerCut.quadraticCurveTo(0.61, -0.69, 0, -1.18);
  innerCut.quadraticCurveTo(-0.61, -0.69, -0.62, -0.11);
  outerRim.holes.push(innerCut);

  const rimGeo = new THREE.ExtrudeGeometry(outerRim, {
    depth: 0.035,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 24,
  });
  rimGeo.translate(0, 0, 0.07);

  // Inner geometric Y-crest left & right wings
  const leftCrest = new THREE.Shape();
  leftCrest.moveTo(-0.52, -0.19);
  leftCrest.lineTo(-0.1, -0.19);
  leftCrest.lineTo(-0.04, -0.35);
  leftCrest.lineTo(-0.04, -1.04);
  leftCrest.quadraticCurveTo(-0.46, -0.68, -0.52, -0.19);

  const leftHole = new THREE.Path();
  leftHole.moveTo(-0.41, -0.28);
  leftHole.lineTo(-0.17, -0.28);
  leftHole.lineTo(-0.12, -0.39);
  leftHole.lineTo(-0.12, -0.88);
  leftHole.quadraticCurveTo(-0.38, -0.61, -0.41, -0.28);
  leftCrest.holes.push(leftHole);

  const rightCrest = new THREE.Shape();
  rightCrest.moveTo(0.52, -0.19);
  rightCrest.lineTo(0.1, -0.19);
  rightCrest.lineTo(0.04, -0.35);
  rightCrest.lineTo(0.04, -1.04);
  rightCrest.quadraticCurveTo(0.46, -0.68, 0.52, -0.19);

  const rightHole = new THREE.Path();
  rightHole.moveTo(0.41, -0.28);
  rightHole.lineTo(0.17, -0.28);
  rightHole.lineTo(0.12, -0.39);
  rightHole.lineTo(0.12, -0.88);
  rightHole.quadraticCurveTo(0.38, -0.61, 0.41, -0.28);
  rightCrest.holes.push(rightHole);

  const crestExtrude = {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 16,
  };
  const leftCrestGeo = new THREE.ExtrudeGeometry(leftCrest, crestExtrude);
  leftCrestGeo.translate(0, 0, 0.072);
  const rightCrestGeo = new THREE.ExtrudeGeometry(rightCrest, crestExtrude);
  rightCrestGeo.translate(0, 0, 0.072);

  return { bodyGeo, rimGeo, leftCrestGeo, rightCrestGeo };
}

export function EagleFlightScene({ progressRef }: EagleFlightProps) {
  const eagleRef = useRef<THREE.Group>(null);
  const leftInnerWingRef = useRef<THREE.Group>(null);
  const leftMidWingRef = useRef<THREE.Group>(null);
  const leftOuterWingRef = useRef<THREE.Group>(null);
  const rightInnerWingRef = useRef<THREE.Group>(null);
  const rightMidWingRef = useRef<THREE.Group>(null);
  const rightOuterWingRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const legsRef = useRef<THREE.Group>(null);
  const shieldRef = useRef<THREE.Group>(null);
  const cloudsRef = useRef<THREE.Group>(null);

  const shieldGeos = useMemo(() => createShieldGeometries(), []);
  const cloudTexture = useMemo(() => createCloudTexture(), []);

  useEffect(() => {
    return () => {
      shieldGeos.bodyGeo.dispose();
      shieldGeos.rimGeo.dispose();
      shieldGeos.leftCrestGeo.dispose();
      shieldGeos.rightCrestGeo.dispose();
      cloudTexture?.dispose();
    };
  }, [shieldGeos, cloudTexture]);

  // Steady aerial descent straight toward the centered shield perch
  const flightCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.35, 2.7, -11.5),
        new THREE.Vector3(-0.18, 2.0, -6.2),
        new THREE.Vector3(0.1, 1.35, -2.5),
        new THREE.Vector3(0.03, 0.85, -0.55),
        new THREE.Vector3(0, 0.44, 0.06),
      ]),
    []
  );

  const cloudLayers = useMemo(
    () => [
      { pos: [-3.6, 1.9, -6.5] as [number, number, number], scale: 8.5, speed: 0.09, opacity: 0.45 },
      { pos: [3.4, 0.8, -5.8] as [number, number, number], scale: 7.5, speed: -0.07, opacity: 0.4 },
      { pos: [-2.2, -1.6, -4.6] as [number, number, number], scale: 9.2, speed: 0.06, opacity: 0.5 },
      { pos: [2.8, -1.9, -5.2] as [number, number, number], scale: 8.0, speed: -0.05, opacity: 0.42 },
      { pos: [0, 0.2, -7.2] as [number, number, number], scale: 11.0, speed: 0.03, opacity: 0.35 },
    ],
    []
  );

  useFrame((state, delta) => {
    const t = Math.min(1, Math.max(0, progressRef.current));
    const clock = state.clock.getElapsedTime();

    // Flight ends at t = 0.78 when talons touch the shield rim
    const flightT = Math.min(1, t / 0.78);
    const easedFlight = 1 - Math.pow(1 - flightT, 2.15);

    const isFlaring = t > 0.48 && t <= 0.8;
    const isLanded = t > 0.78;
    const flareWeight = THREE.MathUtils.smoothstep(t, 0.45, 0.68) * (1 - THREE.MathUtils.smoothstep(t, 0.76, 0.88));
    const foldFactor = THREE.MathUtils.smoothstep(t, 0.77, 0.94);

    if (eagleRef.current) {
      const pos = flightCurve.getPointAt(easedFlight);
      eagleRef.current.position.copy(pos);

      if (t <= 0.78) {
        // Gliding forward pitch -> upright flaring brake pitch
        const glidePitch = THREE.MathUtils.lerp(0.28, -0.22, flareWeight);
        const bank = Math.sin(flightT * Math.PI) * 0.06;
        eagleRef.current.rotation.set(glidePitch, 0, bank);
      } else {
        // Settle upright perched atop the shield rim
        eagleRef.current.rotation.x = THREE.MathUtils.lerp(eagleRef.current.rotation.x, 0.04, delta * 8);
        eagleRef.current.rotation.y = THREE.MathUtils.lerp(eagleRef.current.rotation.y, 0, delta * 8);
        eagleRef.current.rotation.z = THREE.MathUtils.lerp(eagleRef.current.rotation.z, 0, delta * 8);
        eagleRef.current.position.y = 0.44 + Math.sin(clock * 2.0) * 0.008 * foldFactor;
      }
    }

    // Wing articulation: graceful glide arch -> broad braking flap -> tight shoulder fold
    const flapCycle = Math.sin(clock * 8.5);
    const flareFlap = Math.sin(clock * 12.0) * 0.34 * flareWeight;
    const glideArch = 0.14 + Math.sin(clock * 3.4) * 0.08 * (1 - flareWeight);

    if (leftInnerWingRef.current && rightInnerWingRef.current) {
      const flightZ = glideArch + flareFlap;
      const flightY = THREE.MathUtils.lerp(-0.12, 0.18, flareWeight);
      const flightX = THREE.MathUtils.lerp(0.08, 0.48, flareWeight);

      const innerZ = THREE.MathUtils.lerp(flightZ, -0.98, foldFactor);
      const innerY = THREE.MathUtils.lerp(flightY, -0.32, foldFactor);
      const innerX = THREE.MathUtils.lerp(flightX, 0.26, foldFactor);

      leftInnerWingRef.current.rotation.set(innerX, innerY, innerZ);
      rightInnerWingRef.current.rotation.set(innerX, -innerY, -innerZ);
    }

    if (leftMidWingRef.current && rightMidWingRef.current) {
      const midFlightZ = -0.26 + flapCycle * 0.09 * (1 - foldFactor) + flareFlap * 0.4;
      const midZ = THREE.MathUtils.lerp(midFlightZ, -0.45, foldFactor);
      const midY = THREE.MathUtils.lerp(0, -0.28, foldFactor);
      leftMidWingRef.current.rotation.set(0, midY, midZ);
      rightMidWingRef.current.rotation.set(0, -midY, -midZ);
    }

    if (leftOuterWingRef.current && rightOuterWingRef.current) {
      const outerFlightZ = -0.32 + Math.sin(clock * 8.5 - 0.6) * 0.12 * (1 - foldFactor);
      const outerZ = THREE.MathUtils.lerp(outerFlightZ, -0.28, foldFactor);
      leftOuterWingRef.current.rotation.set(0, 0, outerZ);
      rightOuterWingRef.current.rotation.set(0, 0, -outerZ);
    }

    // Tail fan spreads wide during flare brake and narrows slightly when perched
    if (tailRef.current) {
      const tailSpread = isFlaring ? 1.28 : isLanded ? 0.88 : 0.96;
      tailRef.current.scale.x = THREE.MathUtils.lerp(tailRef.current.scale.x, tailSpread, delta * 7);
      tailRef.current.rotation.x = THREE.MathUtils.lerp(
        tailRef.current.rotation.x,
        isFlaring ? -0.38 : isLanded ? -0.58 : -0.12,
        delta * 6
      );
    }

    // Head stays locked forward with subtle alertness once perched
    if (headRef.current) {
      headRef.current.rotation.y = isLanded ? Math.sin(clock * 0.9) * 0.06 : 0;
      headRef.current.rotation.x = THREE.MathUtils.lerp(
        headRef.current.rotation.x,
        isLanded ? -0.02 : 0.08,
        delta * 6
      );
    }

    // Feathered legs & talons tuck in flight, reach forward for flare, and lock onto shield rim
    if (legsRef.current) {
      const legPitch = isLanded ? 0.05 : isFlaring ? -0.45 : 0.35;
      legsRef.current.rotation.x = THREE.MathUtils.lerp(legsRef.current.rotation.x, legPitch, delta * 8);
    }

    // Shield rises subtly from below into center and absorbs a slight touchdown weight dip
    if (shieldRef.current) {
      const shieldRise = THREE.MathUtils.smoothstep(t, 0.05, 0.6);
      const impactDip =
        t > 0.77 ? Math.sin(Math.min(1, (t - 0.77) / 0.18) * Math.PI) * -0.05 : 0;
      shieldRef.current.position.y = THREE.MathUtils.lerp(-0.9, -0.18, shieldRise) + impactDip;
      shieldRef.current.rotation.x = impactDip * 1.2;
      shieldRef.current.scale.setScalar(0.84 + shieldRise * 0.16);
    }

    // Slow moody cloud drift
    if (cloudsRef.current) {
      cloudsRef.current.children.forEach((child, i) => {
        const layer = cloudLayers[i];
        if (!layer) return;
        child.position.x = layer.pos[0] + Math.sin(clock * 0.25 + i) * 0.45 + clock * layer.speed * 0.25;
      });
    }
  });

  const primaryIndices = [0, 1, 2, 3, 4, 5, 6];
  const secondaryIndices = [0, 1, 2, 3, 4];
  const tailSlots = [-3, -2, -1, 0, 1, 2, 3];

  return (
    <>
      {/* Moody slate sky & warm golden rim lighting */}
      <ambientLight intensity={0.48} color="#8fa8c8" />
      <directionalLight position={[1.8, 5.5, 4.5]} intensity={1.6} color="#fff7e6" />
      <directionalLight position={[-2.5, 3.2, -3.5]} intensity={2.4} color="#ffd07b" />
      <pointLight position={[0, 2.2, -1.8]} intensity={2.1} color="#f59e0b" distance={10} />
      <pointLight position={[0, -2.0, 2.8]} intensity={0.85} color="#64748b" distance={9} />

      {/* Drifting soft clouds */}
      <group ref={cloudsRef}>
        {cloudTexture &&
          cloudLayers.map((layer, idx) => (
            <mesh key={idx} position={layer.pos}>
              <planeGeometry args={[layer.scale, layer.scale]} />
              <meshBasicMaterial
                map={cloudTexture}
                transparent
                opacity={layer.opacity}
                depthWrite={false}
              />
            </mesh>
          ))}
      </group>

      {/* Dark Slate & Gold Heraldic Shield Emblem */}
      <group ref={shieldRef} position={[0, -0.18, 0]}>
        <mesh geometry={shieldGeos.bodyGeo}>
          <meshStandardMaterial color={SHIELD_SLATE} metalness={0.35} roughness={0.58} />
        </mesh>
        <mesh geometry={shieldGeos.rimGeo}>
          <meshStandardMaterial color={SHIELD_GOLD} metalness={0.82} roughness={0.28} />
        </mesh>
        <mesh geometry={shieldGeos.leftCrestGeo}>
          <meshStandardMaterial color={SHIELD_GOLD_BRIGHT} metalness={0.85} roughness={0.25} />
        </mesh>
        <mesh geometry={shieldGeos.rightCrestGeo}>
          <meshStandardMaterial color={SHIELD_GOLD_BRIGHT} metalness={0.85} roughness={0.25} />
        </mesh>
      </group>

      {/* Sculpted Golden Eagle */}
      <group ref={eagleRef} scale={0.78}>
        {/* Muscular Chest & Mantle */}
        <mesh position={[0, 0.04, 0.06]} rotation={[0.32, 0, 0]} scale={[0.42, 0.46, 0.72]}>
          <sphereGeometry args={[0.68, 24, 24]} />
          <meshStandardMaterial color={FEATHER_DARK} roughness={0.75} metalness={0.08} />
        </mesh>
        {/* Layered Breast Plumage */}
        <mesh position={[0, -0.04, 0.24]} rotation={[0.4, 0, 0]} scale={[0.34, 0.36, 0.46]}>
          <sphereGeometry args={[0.62, 20, 20]} />
          <meshStandardMaterial color={FEATHER_MID} roughness={0.78} metalness={0.05} />
        </mesh>
        {/* Shoulder Mantle Collar */}
        <mesh position={[0, 0.24, 0.16]} rotation={[0.2, 0, 0]} scale={[0.44, 0.24, 0.38]}>
          <sphereGeometry args={[0.58, 18, 18]} />
          <meshStandardMaterial color={FEATHER_WARM} roughness={0.72} metalness={0.06} />
        </mesh>

        {/* Golden-Tawny Head & Neck */}
        <group ref={headRef} position={[0, 0.42, 0.32]}>
          {/* Tawny Neck Ruff */}
          <mesh position={[0, -0.1, -0.04]} rotation={[0.38, 0, 0]}>
            <cylinderGeometry args={[0.17, 0.24, 0.34, 18]} />
            <meshStandardMaterial color={CROWN_GOLD} roughness={0.68} metalness={0.08} />
          </mesh>
          {/* Head Skull */}
          <mesh position={[0, 0.08, 0.04]} scale={[0.88, 0.88, 1.05]}>
            <sphereGeometry args={[0.21, 20, 20]} />
            <meshStandardMaterial color={CROWN_HIGHLIGHT} roughness={0.62} metalness={0.08} />
          </mesh>
          {/* Fierce Brow Ridges */}
          <mesh position={[-0.09, 0.14, 0.16]} rotation={[0.15, -0.25, -0.18]} scale={[0.11, 0.035, 0.08]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={CROWN_GOLD} roughness={0.65} />
          </mesh>
          <mesh position={[0.09, 0.14, 0.16]} rotation={[0.15, 0.25, 0.18]} scale={[0.11, 0.035, 0.08]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={CROWN_GOLD} roughness={0.65} />
          </mesh>
          {/* Golden Cere */}
          <mesh position={[0, 0.07, 0.23]} rotation={[Math.PI / 2 + 0.15, 0, 0]}>
            <cylinderGeometry args={[0.062, 0.078, 0.07, 12]} />
            <meshStandardMaterial color={GOLD_CERE} roughness={0.38} metalness={0.25} />
          </mesh>
          {/* Curved Dark-Horn Beak */}
          <mesh position={[0, 0.04, 0.31]} rotation={[Math.PI / 2 + 0.35, 0, 0]}>
            <coneGeometry args={[0.062, 0.18, 10]} />
            <meshStandardMaterial color={BEAK_HORN} roughness={0.28} metalness={0.45} />
          </mesh>
          {/* Amber-Gold Eyes with Dark Pupils */}
          <mesh position={[-0.105, 0.1, 0.17]}>
            <sphereGeometry args={[0.034, 12, 12]} />
            <meshStandardMaterial color={EYE_AMBER} roughness={0.2} metalness={0.15} />
          </mesh>
          <mesh position={[-0.108, 0.1, 0.198]}>
            <sphereGeometry args={[0.017, 10, 10]} />
            <meshStandardMaterial color="#050505" roughness={0.1} />
          </mesh>
          <mesh position={[0.105, 0.1, 0.17]}>
            <sphereGeometry args={[0.034, 12, 12]} />
            <meshStandardMaterial color={EYE_AMBER} roughness={0.2} metalness={0.15} />
          </mesh>
          <mesh position={[0.108, 0.1, 0.198]}>
            <sphereGeometry args={[0.017, 10, 10]} />
            <meshStandardMaterial color="#050505" roughness={0.1} />
          </mesh>
        </group>

        {/* Left Articulated Wing */}
        <group ref={leftInnerWingRef} position={[-0.24, 0.2, 0.06]}>
          {/* Inner Shoulder Covert */}
          <mesh position={[-0.45, 0, -0.05]} scale={[0.92, 0.11, 0.52]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={FEATHER_MID} roughness={0.72} metalness={0.08} />
          </mesh>
          {/* Warm Tawny Leading Edge */}
          <mesh position={[-0.45, 0.02, 0.2]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.045, 0.055, 0.92, 10]} />
            <meshStandardMaterial color={CROWN_GOLD} roughness={0.62} />
          </mesh>
          {/* Mid Wing & Secondary Feathers */}
          <group ref={leftMidWingRef} position={[-0.9, 0, 0]}>
            <mesh position={[-0.42, 0, -0.06]} scale={[0.88, 0.08, 0.44]}>
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial color={FEATHER_DARK} roughness={0.75} />
            </mesh>
            {secondaryIndices.map((idx) => (
              <mesh
                key={idx}
                position={[-0.14 - idx * 0.16, -0.015, -0.26]}
                rotation={[0, 0.08, 0]}
                scale={[0.16, 0.025, 0.44]}
              >
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial
                  color={idx >= 2 ? BARRING_CREAM : FEATHER_WARM}
                  roughness={0.78}
                />
              </mesh>
            ))}
            {/* Outer Primary Pinion & Fanned Flight Feathers */}
            <group ref={leftOuterWingRef} position={[-0.84, 0, 0]}>
              {primaryIndices.map((idx) => (
                <mesh
                  key={idx}
                  position={[-0.36 - idx * 0.065, -0.01, -0.2 + idx * 0.065]}
                  rotation={[0, 0.42 - idx * 0.11, 0]}
                  scale={[0.72 - idx * 0.035, 0.022, 0.095]}
                >
                  <boxGeometry args={[1, 1, 1]} />
                  <meshStandardMaterial
                    color={idx === 2 || idx === 3 ? BARRING_CREAM : FEATHER_DARK}
                    roughness={0.74}
                  />
                </mesh>
              ))}
            </group>
          </group>
        </group>

        {/* Right Articulated Wing */}
        <group ref={rightInnerWingRef} position={[0.24, 0.2, 0.06]}>
          <mesh position={[0.45, 0, -0.05]} scale={[0.92, 0.11, 0.52]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={FEATHER_MID} roughness={0.72} metalness={0.08} />
          </mesh>
          <mesh position={[0.45, 0.02, 0.2]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.045, 0.055, 0.92, 10]} />
            <meshStandardMaterial color={CROWN_GOLD} roughness={0.62} />
          </mesh>
          <group ref={rightMidWingRef} position={[0.9, 0, 0]}>
            <mesh position={[0.42, 0, -0.06]} scale={[0.88, 0.08, 0.44]}>
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial color={FEATHER_DARK} roughness={0.75} />
            </mesh>
            {secondaryIndices.map((idx) => (
              <mesh
                key={idx}
                position={[0.14 + idx * 0.16, -0.015, -0.26]}
                rotation={[0, -0.08, 0]}
                scale={[0.16, 0.025, 0.44]}
              >
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial
                  color={idx >= 2 ? BARRING_CREAM : FEATHER_WARM}
                  roughness={0.78}
                />
              </mesh>
            ))}
            <group ref={rightOuterWingRef} position={[0.84, 0, 0]}>
              {primaryIndices.map((idx) => (
                <mesh
                  key={idx}
                  position={[0.36 + idx * 0.065, -0.01, -0.2 + idx * 0.065]}
                  rotation={[0, -0.42 + idx * 0.11, 0]}
                  scale={[0.72 - idx * 0.035, 0.022, 0.095]}
                >
                  <boxGeometry args={[1, 1, 1]} />
                  <meshStandardMaterial
                    color={idx === 2 || idx === 3 ? BARRING_CREAM : FEATHER_DARK}
                    roughness={0.74}
                  />
                </mesh>
              ))}
            </group>
          </group>
        </group>

        {/* Fanned Barred Tail */}
        <group ref={tailRef} position={[0, -0.24, -0.32]}>
          {tailSlots.map((slot) => (
            <group key={slot} rotation={[0, slot * -0.14, 0]}>
              <mesh position={[slot * 0.055, 0, -0.28]} scale={[0.14, 0.028, 0.56]}>
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial color={FEATHER_MID} roughness={0.75} />
              </mesh>
              <mesh position={[slot * 0.055, 0.002, -0.42]} scale={[0.135, 0.03, 0.18]}>
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial color={BARRING_CREAM} roughness={0.75} />
              </mesh>
            </group>
          ))}
        </group>

        {/* Feathered Legs & Gripping Golden Talons */}
        <group ref={legsRef} position={[0, -0.34, 0.08]}>
          {[-0.22, 0.22].map((xPos, legIdx) => (
            <group key={legIdx} position={[xPos, 0, 0]}>
              {/* Feathered Thigh */}
              <mesh position={[0, -0.06, 0]} rotation={[0.18, 0, 0]}>
                <cylinderGeometry args={[0.11, 0.075, 0.24, 12]} />
                <meshStandardMaterial color={FEATHER_WARM} roughness={0.75} />
              </mesh>
              {/* Golden Tarsus */}
              <mesh position={[0, -0.2, 0.03]} rotation={[0.1, 0, 0]}>
                <cylinderGeometry args={[0.042, 0.036, 0.16, 10]} />
                <meshStandardMaterial color={GOLD_CERE} roughness={0.42} metalness={0.18} />
              </mesh>
              {/* Three Front Toes & Curved Black Claws */}
              {[-0.045, 0, 0.045].map((toeX, tIdx) => (
                <group key={tIdx} position={[toeX, -0.27, 0.06]} rotation={[0.4, toeX * 3.5, 0]}>
                  <mesh position={[0, 0, 0.04]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.018, 0.015, 0.09, 8]} />
                    <meshStandardMaterial color={GOLD_CERE} roughness={0.4} />
                  </mesh>
                  <mesh position={[0, -0.03, 0.095]} rotation={[Math.PI * 0.72, 0, 0]}>
                    <coneGeometry args={[0.016, 0.075, 8]} />
                    <meshStandardMaterial color={TALON_BLACK} roughness={0.25} metalness={0.5} />
                  </mesh>
                </group>
              ))}
              {/* Rear Hallux Talon */}
              <mesh position={[0, -0.28, -0.03]} rotation={[-Math.PI * 0.7, 0, 0]}>
                <coneGeometry args={[0.016, 0.07, 8]} />
                <meshStandardMaterial color={TALON_BLACK} roughness={0.25} metalness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      </group>
    </>
  );
}
