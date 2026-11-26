/**
 * Which venue the showroom is showing: the open-air piazza or the modern villa.
 * Kept here, free of other imports, so every config module (cars, art, visitors)
 * can place its items for the active venue without import cycles. Set through
 * the store (`useShowroomStore.setVenue`), which also resets the session.
 */
export type VenueId = 'piazza' | 'villa';

export const VENUE_IDS: VenueId[] = ['piazza', 'villa'];

let active: VenueId = 'piazza';

export const activeVenueId = () => active;

export function setActiveVenueId(id: VenueId) {
  active = id;
}

export const isVenueId = (v: unknown): v is VenueId => v === 'piazza' || v === 'villa';
