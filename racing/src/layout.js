// Circuit layout for "Kaali Ghat" - a mountain circuit: a long start/finish
// straight on a plateau, a climbing east side, a technical summit ridge with a
// tunnel, a hairpin at the far end, then a fast descent back to the straight.
// x/z are plan metres, y is elevation in metres.
// inner/outer: how steeply the ground rises toward the inside of the loop and
// falls away outside it, as metres of height per metre of distance.
export const WAYPOINTS = [
  // start / finish straight, heading +X
  { x: -276, z: 128, y: 10.5, w: 15, inner: 0.35, outer: -0.40 },
  { x: -160, z: 120, y: 9.0,  w: 15, inner: 0.40, outer: -0.45 },
  { x: -40,  z: 112, y: 9.2,  w: 15, inner: 0.45, outer: -0.50 },
  { x: 80,   z: 104, y: 9.6,  w: 14, inner: 0.50, outer: -0.55 },
  { x: 176,  z: 74,  y: 10.4, w: 14, inner: 0.60, outer: -0.65 },
  // turn one, a fast right onto the climb
  { x: 244,  z: 16,  y: 13.5, w: 13, inner: 0.85, outer: -0.90 },
  { x: 300,  z: -56, y: 18.5, w: 12, inner: 1.05, outer: -1.10 },
  // the climb
  { x: 340,  z: -140,y: 25.0, w: 12, inner: 1.20, outer: -1.15 },
  { x: 356,  z: -232,y: 33.0, w: 12, inner: 1.30, outer: -1.10 },
  { x: 350,  z: -324,y: 41.5, w: 12, inner: 1.25, outer: -1.00 },
  { x: 324,  z: -412,y: 50.0, w: 11, inner: 1.10, outer: -0.90 },
  // the cutting: tight left-right onto the summit
  { x: 272,  z: -486,y: 57.0, w: 11, inner: 1.00, outer: -0.85 },
  { x: 198,  z: -538,y: 61.5, w: 11, inner: 0.80, outer: -0.75 },
  // across the summit ridge, heading west (tunnel section)
  { x: 108,  z: -566,y: 65.5, w: 12, inner: 0.45, outer: -0.65 },
  { x: 14,   z: -572,y: 68.5, w: 12, inner: 0.30, outer: -0.75 },
  { x: -74,  z: -556,y: 71.0, w: 12, inner: 0.30, outer: -0.80 },
  // hairpin at the far end, turning south
  { x: -152, z: -520,y: 72.5, w: 11, inner: 0.55, outer: -0.85 },
  { x: -204, z: -462,y: 73.0, w: 11, inner: 0.75, outer: -0.90 },
  { x: -228, z: -392,y: 72.0, w: 11, inner: 0.85, outer: -0.95 },
  // the descent, running south
  { x: -246, z: -312,y: 69.5, w: 12, inner: 0.90, outer: -1.00 },
  { x: -276, z: -232,y: 65.0, w: 12, inner: 0.90, outer: -1.05 },
  { x: -312, z: -152,y: 59.5, w: 12, inner: 0.85, outer: -1.05 },
  { x: -348, z: -74, y: 53.0, w: 12, inner: 0.75, outer: -1.00 },
  { x: -374, z: 4,   y: 46.0, w: 12, inner: 0.65, outer: -0.95 },
  { x: -390, z: 72,  y: 39.0, w: 12, inner: 0.55, outer: -0.90 },
  // the last corner, turning east onto the straight
  { x: -386, z: 122, y: 33.0, w: 13, inner: 0.50, outer: -0.80 },
  { x: -364, z: 158, y: 28.0, w: 13, inner: 0.45, outer: -0.70 },
  { x: -326, z: 176, y: 23.0, w: 14, inner: 0.42, outer: -0.60 },
];
