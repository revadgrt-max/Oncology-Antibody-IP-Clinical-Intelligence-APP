"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

// Soft round glow sprite (radial gradient baked into a canvas texture) so
// particles render as bright bokeh dots instead of hard squares.
function makeGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Ambient three.js scene used as the app's background: a bright, slowly
 * drifting field of glowing data-point particles with faint connecting lines
 * (a nod to the antigen/target "network" the app analyzes), rendered with
 * additive blending over a lightened gradient backdrop.
 */
export function AuroraBackground() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.z = 9;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    mount.appendChild(renderer.domElement);

    const glowTexture = makeGlowTexture();

    // --- particles ---------------------------------------------------------
    const COUNT = 140;
    const positions = new Float32Array(COUNT * 3);
    const basePositions = new Float32Array(COUNT * 3);
    const colors = new Float32Array(COUNT * 3);
    const phases = new Float32Array(COUNT);

    const palette = [
      new THREE.Color(0x7dd3fc), // bright sky blue
      new THREE.Color(0x38bdf8), // sky
      new THREE.Color(0xf472b6), // fuchsia
      new THREE.Color(0xe9d5ff), // pale violet highlight
    ];

    for (let i = 0; i < COUNT; i++) {
      const x = (Math.random() - 0.5) * 18;
      const y = (Math.random() - 0.5) * 11;
      const z = (Math.random() - 0.5) * 10 - 2;
      positions[i * 3] = basePositions[i * 3] = x;
      positions[i * 3 + 1] = basePositions[i * 3 + 1] = y;
      positions[i * 3 + 2] = basePositions[i * 3 + 2] = z;

      const c = palette[(Math.random() * palette.length) | 0];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      phases[i] = Math.random() * Math.PI * 2;
    }

    const particleGeom = new THREE.BufferGeometry();
    particleGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    particleGeom.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const particleMaterial = new THREE.PointsMaterial({
      size: 0.9,
      map: glowTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(particleGeom, particleMaterial);
    scene.add(points);

    // --- connecting lines (nearest-neighbor "network" links) ---------------
    const MAX_LINKS_PER_NODE = 2;
    const linkPairs: [number, number][] = [];
    for (let i = 0; i < COUNT; i++) {
      const dists: { j: number; d: number }[] = [];
      for (let j = 0; j < COUNT; j++) {
        if (i === j) continue;
        const dx = basePositions[i * 3] - basePositions[j * 3];
        const dy = basePositions[i * 3 + 1] - basePositions[j * 3 + 1];
        const dz = basePositions[i * 3 + 2] - basePositions[j * 3 + 2];
        dists.push({ j, d: dx * dx + dy * dy + dz * dz });
      }
      dists.sort((a, b) => a.d - b.d);
      for (let k = 0; k < MAX_LINKS_PER_NODE; k++) {
        const j = dists[k]?.j;
        if (j === undefined) continue;
        const pair: [number, number] = i < j ? [i, j] : [j, i];
        if (!linkPairs.some(([a, b]) => a === pair[0] && b === pair[1])) linkPairs.push(pair);
      }
    }
    const linePositions = new Float32Array(linkPairs.length * 2 * 3);
    const lineGeom = new THREE.BufferGeometry();
    lineGeom.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));
    const lineMaterial = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(lineGeom, lineMaterial);
    scene.add(lines);

    function syncLinePositions() {
      const pos = particleGeom.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < linkPairs.length; k++) {
        const [a, b] = linkPairs[k];
        linePositions[k * 6] = pos.getX(a);
        linePositions[k * 6 + 1] = pos.getY(a);
        linePositions[k * 6 + 2] = pos.getZ(a);
        linePositions[k * 6 + 3] = pos.getX(b);
        linePositions[k * 6 + 4] = pos.getY(b);
        linePositions[k * 6 + 5] = pos.getZ(b);
      }
      lineGeom.attributes.position.needsUpdate = true;
    }

    let raf = 0;
    let t = 0;
    function animate() {
      t += 0.0032;
      const pos = particleGeom.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < COUNT; i++) {
        const bx = basePositions[i * 3];
        const by = basePositions[i * 3 + 1];
        const bz = basePositions[i * 3 + 2];
        const ph = phases[i];
        pos.setXYZ(
          i,
          bx + Math.sin(t * 0.7 + ph) * 0.35,
          by + Math.cos(t * 0.9 + ph * 1.3) * 0.3,
          bz + Math.sin(t * 0.5 + ph * 0.6) * 0.25
        );
      }
      pos.needsUpdate = true;
      syncLinePositions();

      points.rotation.y += 0.00035;
      lines.rotation.y += 0.00035;
      camera.position.x = Math.sin(t * 0.18) * 0.6;
      camera.position.y = Math.cos(t * 0.14) * 0.35;
      camera.lookAt(0, 0, 0);

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    }
    animate();

    function handleResize() {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    }
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      cancelAnimationFrame(raf);
      renderer.dispose();
      particleGeom.dispose();
      particleMaterial.dispose();
      lineGeom.dispose();
      lineMaterial.dispose();
      glowTexture.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{
        background:
          "radial-gradient(ellipse 120% 80% at 50% 0%, #1b2a4a 0%, #0e1830 45%, #05070d 100%)",
      }}
    >
      <div ref={mountRef} className="absolute inset-0" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.08),transparent_60%)]" />
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
    </div>
  );
}
