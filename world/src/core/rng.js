export function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
export class RNG{
  constructor(seed=1){this.r=mulberry32(seed);}
  f(){return this.r();}
  range(a,b){return a+(b-a)*this.r();}
  int(a,b){return Math.floor(this.range(a,b+1));}
  pick(arr){return arr[Math.floor(this.r()*arr.length)];}
  chance(p){return this.r()<p;}
  sign(){return this.r()<0.5?-1:1;}
}
