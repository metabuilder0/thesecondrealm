// Local axes of the camera rig. +Z is behind the view; X is sideways.
// Both stay in the rig's horizontal plane, so local height and facing are unchanged.
const LATERAL_MIN = -5000;
const LATERAL_SPAN = 10000;
const BEHIND_MIN = 2000;
const BEHIND_SPAN = 8000;

/*
 * Move a non-guide visitor off the recorded spawn.
 * The rig must already sit on that spawn, with its default orientation.
 */
export function placeVisitorBehindSpawn(rig) {
  rig.translateX(LATERAL_MIN + Math.random() * LATERAL_SPAN);
  rig.translateZ(BEHIND_MIN + Math.random() * BEHIND_SPAN);
}
