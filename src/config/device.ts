import type { QualityTier } from './quality';

/**
 * Rough device class, for what can't change at runtime (geometry density) and for
 * the starting quality tier. The start-up benchmark still steps the tier down if
 * the device can't hold the frame rate.
 */
export const isTouchDevice = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/** A phone: touch, and a short side under 600 CSS px. */
export const isPhone = () => isTouchDevice() && Math.min(window.screen.width, window.screen.height) < 600;

/** Phones start at Performance, tablets (iPad) at Balanced, desktops at High. */
export const initialTier = (): QualityTier => (isPhone() ? 'performance' : isTouchDevice() ? 'balanced' : 'high');
