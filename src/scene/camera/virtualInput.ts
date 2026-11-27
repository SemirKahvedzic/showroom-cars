/**
 * Analog movement input from on-screen controls (touch joystick).
 * x = strafe (-1 left … 1 right), y = forward (-1 back … 1 forward).
 * Read every frame by the explore controller.
 */
export const virtualInput = { x: 0, y: 0 };

type GroundPoint = { x: number; z: number };

/**
 * Point-and-click / tap-to-walk state, shared by the explore controller and the
 * ground marker: `hover` = where a click would send the visitor (mouse only),
 * `target` = where the visitor is walking to right now.
 */
export const walkPoint: { hover: GroundPoint | null; target: GroundPoint | null } = { hover: null, target: null };
