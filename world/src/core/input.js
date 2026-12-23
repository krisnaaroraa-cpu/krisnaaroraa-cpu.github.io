export class Input{
  constructor(dom){
    this.keys=new Map(); this.pressed=new Set(); this.mouse={dx:0,dy:0,left:false,right:false,wheel:0};
    this.locked=false; this.dom=dom; this._lock=false;
    // Analog steer, written by the touch stick. Zero means "no analog input", so a keyboard player
    // is unaffected and the car falls back to the A/D axis exactly as before.
    this.steer=0;
    addEventListener('keydown',e=>{
      if(e.repeat) return;
      this.keys.set(e.code,true); this.pressed.add(e.code);
      if(['Space','Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup',e=>this.keys.set(e.code,false));
    addEventListener('blur',()=>this.keys.clear());
    dom.addEventListener('mousedown',e=>{
      if(e.button===0) this.mouse.left=true;
      if(e.button===2) this.mouse.right=true;
      if(this._lock && !this.locked) dom.requestPointerLock?.();
    });
    addEventListener('mouseup',e=>{ if(e.button===0) this.mouse.left=false; if(e.button===2) this.mouse.right=false; });
    addEventListener('contextmenu',e=>e.preventDefault());
    addEventListener('mousemove',e=>{
      if(this.locked){ this.mouse.dx+=e.movementX; this.mouse.dy+=e.movementY; }
    });
    addEventListener('wheel',e=>{ this.mouse.wheel+=Math.sign(e.deltaY); },{passive:true});
    document.addEventListener('pointerlockchange',()=>{ this.locked = document.pointerLockElement===dom; });
  }
  requestLock(){ this._lock=true; this.dom.requestPointerLock?.(); }
  down(c){ return !!this.keys.get(c); }
  hit(c){ return this.pressed.has(c); }
  axis(neg,pos){ return (this.down(pos)?1:0)-(this.down(neg)?1:0); }
  endFrame(){ this.pressed.clear(); this.mouse.dx=0; this.mouse.dy=0; this.mouse.wheel=0; }
}
