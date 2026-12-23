// The garage. Three things you can buy, each of which changes how the next five minutes play rather
// than only how they look: the hatch is nimble in traffic, the van is heavy and slow, the coupe is
// fast everywhere. Pay is base times the multiplier of the car you are in, so a purchase is felt in
// the wallet as well as the handling.
//
// Prices and multipliers are set by one rule: every vehicle pays for itself within five to eight
// deliveries at the rate you hold when you buy it, measured on the marginal gain, not on total pay.
//   hatch  1200, +240/job over the sedan  -> 5.0 deliveries
//   van    2600, +340/job over the hatch  -> 7.6
//   coupe  4400, +579/job over the van    -> 7.6
// The whole garage is eleven deliveries from a 500 start.

export const VEHICLES=[
  {id:'hatch', type:'hatch', name:'COURIER HATCH', price:1200, mul:1.6,
   line:'quick in traffic, slower on the straight'},
  {id:'van',   type:'van',   name:'DELIVERY VAN',  price:2600, mul:2.45,
   line:'heavy and slow, pays the most per load'},
  {id:'coupe', type:'sports',name:'THE COUPE',     price:4400, mul:3.9,
   line:'fast everywhere'},
];

export const MUL_BY_TYPE={sedan:1, taxi:1, hatch:1.6, van:2.45, sports:3.9};

export function nextUpgrade(owned){
  return VEHICLES.find(v=>!owned.includes(v.id))||null;
}
export function mulFor(type){ return MUL_BY_TYPE[type]||1; }
