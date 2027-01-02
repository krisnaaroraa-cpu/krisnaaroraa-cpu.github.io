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
  // turn one, a fast right onto the climb. MAIN, 2 Jan: at radius 272 m the opening bend asked nothing of the
  // player - measured 210 km/h entry, still 5.0 m of 7.0 m of road to spare and 0 off-road frames, so it taught
  // nothing. The apex is pulled 30 m out along the chord normal, which takes the bend to ~105 m radius: the
  // 420 m run-up reaches 142 km/h, and at that radius 142 km/h is 1.67 g, past the car's 1.27 g - one dab of
  // brake now separates staying on the road from running wide. Nothing else in the layout is touched.
  { x: 273.0, z: 43.6, y: 13.5, w: 13, inner: 0.85, outer: -0.90 },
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
  { x: -383.9, z: -8.1, y: 46.5, w: 12, inner: 0.64, outer: -0.94 },
  { x: -388.5, z: 9.1,  y: 45.0, w: 12, inner: 0.62, outer: -0.93 },
  { x: -390, z: 26.8, y: 42.5, w: 12, inner: 0.58, outer: -0.91 },
  // the last corner, turning east onto the straight.
  // Rebuilt as a single circular arc of 102 m radius, tangent to the descent (x = -390) and to the
  // straight (heading east-north-east out of -276,128). The old three-point corner turned 136 degrees in
  // the same space and pinched to 26 m at 0.96 of the lap, which at 1.20 mu is a 62 km/h corner that the
  // autopilot, all five AI cars and any player would arrive at too fast and leave on the barrier. Moving
  // the points by hand only moved the pinch around (32 m at 0.935, 26 m at 0.97); the arc is the fix.
  { x: -389.1, z: 40.1, y: 40.3, w: 12.2, inner: 0.54, outer: -0.88 },
  { x: -386.5, z: 53.2, y: 39.0, w: 12.3, inner: 0.53, outer: -0.87 },
  { x: -382.2, z: 65.8, y: 36.9, w: 12.5, inner: 0.52, outer: -0.85 },
  { x: -376.3, z: 77.8, y: 35.2, w: 12.7, inner: 0.51, outer: -0.83 },
  { x: -368.9, z: 88.8, y: 33.5, w: 12.9, inner: 0.49, outer: -0.80 },
  { x: -360.2, z: 98.9, y: 31.8, w: 13.1, inner: 0.48, outer: -0.77 },
  { x: -350.1, z: 107.6, y: 30.1, w: 13.3, inner: 0.47, outer: -0.75 },
  { x: -339.1, z: 115.0, y: 28.4, w: 13.5, inner: 0.46, outer: -0.72 },
  { x: -327.0, z: 120.9, y: 26.7, w: 13.7, inner: 0.44, outer: -0.68 },
  { x: -314.5, z: 125.2, y: 25.0, w: 13.9, inner: 0.43, outer: -0.65 },
];
