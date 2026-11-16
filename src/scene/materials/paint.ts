import * as THREE from 'three';
import type { PaintConfig } from '@/config/vehicles';

/** Automotive paint: metallic base + clear coat. One instance per vehicle. */
export function createPaintMaterial(p: PaintConfig): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    name: 'car-paint',
    color: p.color,
    metalness: p.metalness,
    roughness: p.roughness,
    clearcoat: p.clearcoat,
    clearcoatRoughness: p.clearcoatRoughness,
    envMapIntensity: 1.5,
  });
}

export function createRimMaterial(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ name: 'car-rim', color, metalness: 1, roughness: 0.35, envMapIntensity: 1.3 });
}

/** Cheap tinted glass (no transmission pass). */
export function createCarGlassMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    name: 'car-glass',
    color: '#0a0c0e',
    metalness: 0.2,
    roughness: 0.02,
    transparent: true,
    opacity: 0.55,
    envMapIntensity: 1.8,
    clearcoat: 1,
  });
}

/**
 * Glass for interactive models: lighter tint so the cabin stays visible from
 * outside and the view out of the windshield stays clear from the driver seat.
 */
export function createGlassMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    name: 'car-glass-clear',
    color: '#1a2024',
    metalness: 0,
    roughness: 0.02,
    transparent: true,
    opacity: 0.28,
    envMapIntensity: 1.6,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
