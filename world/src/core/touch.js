// Touch controls.
//
// The game was keyboard-only, which on a phone means a stranger can look at the street and cannot
// move a metre. This writes into the same Input object the keyboard writes into - the same key
// codes the actors already read - so no gameplay code has to know that touch exists.
//
// Left thumb: a stick that steers and drives. Right thumb: drag anywhere on the open right side to
// look around. Buttons for the three things a keyboard did with one key: get in/out, handbrake, horn.
//
// Everything here uses pointer events with capture, and touch-action none, so a drag never turns
// into the browser's own scroll or zoom.

const KEYS = { up:'KeyW', down:'KeyS', left:'KeyA', right:'KeyD' };

export class Touch{
  constructor(input, opts={}){
    this.input=input;
    this.enabled=false;
    this.force=opts.force!==undefined ? opts.force
      : (navigator.maxTouchPoints>0 || 'ontouchstart' in window);
    if(!this.force) return;
    this.stick=null; this.look=null; this.padRadius=0;
    this._build();
    this.enabled=true;
  }

  _build(){
    const css=(el,s)=>{ Object.assign(el.style,s); return el; };
    const wrap=css(document.createElement('div'),{
      position:'fixed',inset:'0',zIndex:'40',pointerEvents:'none',
      touchAction:'none',WebkitUserSelect:'none',userSelect:'none',
    });
    // the look zone sits under the controls and covers the right two thirds of the screen
    this.lookZone=css(document.createElement('div'),{
      position:'absolute',right:'0',top:'0',width:'68%',height:'100%',
      pointerEvents:'auto',touchAction:'none',
    });
    wrap.appendChild(this.lookZone);

    // stick
    this.pad=css(document.createElement('div'),{
      position:'absolute',left:'18px',bottom:'22px',width:'128px',height:'128px',borderRadius:'50%',
      background:'rgba(12,14,18,0.34)',border:'1px solid rgba(255,255,255,0.22)',
      pointerEvents:'auto',touchAction:'none',backdropFilter:'blur(2px)',
    });
    this.knob=css(document.createElement('div'),{
      position:'absolute',left:'50%',top:'50%',width:'54px',height:'54px',marginLeft:'-27px',
      marginTop:'-27px',borderRadius:'50%',background:'rgba(232,232,228,0.30)',
      border:'1px solid rgba(255,255,255,0.42)',pointerEvents:'none',
    });
    this.pad.appendChild(this.knob);
    wrap.appendChild(this.pad);

    // pedals: gas above brake, right thumb, out of the way of the stick
    const pedal=(label,bottom,h)=>{
      const el=css(document.createElement('div'),{
        position:'absolute',right:'18px',bottom:bottom+'px',width:'82px',height:h+'px',
        borderRadius:'16px',background:'rgba(12,14,18,0.34)',
        border:'1px solid rgba(255,255,255,0.22)',color:'rgba(255,255,255,0.72)',
        font:'600 11px/1 ui-monospace,monospace',letterSpacing:'0.16em',
        display:'flex',alignItems:'center',justifyContent:'center',
        pointerEvents:'auto',touchAction:'none',userSelect:'none',
      });
      el.textContent=label; wrap.appendChild(el); return el;
    };
    this.gas=pedal('GAS',118,96);
    this.brake=pedal('BRAKE',18,88);

    // action buttons, left of the pedals
    const act=(label,bottom,key)=>{
      const el=css(document.createElement('div'),{
        position:'absolute',right:'112px',bottom:bottom+'px',width:'58px',height:'58px',
        borderRadius:'50%',background:'rgba(12,14,18,0.34)',
        border:'1px solid rgba(255,255,255,0.22)',color:'rgba(255,255,255,0.80)',
        font:'600 10px/1 ui-monospace,monospace',letterSpacing:'0.10em',
        display:'flex',alignItems:'center',justifyContent:'center',
        pointerEvents:'auto',touchAction:'none',userSelect:'none',
      });
      el.textContent=label; wrap.appendChild(el);
      this._tap(el,key); return el;
    };
    act('CAR',196,'KeyF');
    act('HAND',128,'Space');
    act('HORN',60,'KeyH');

    document.body.classList.add('touch');
    document.body.appendChild(wrap);
    this.wrap=wrap;

    // ---- stick ----
    const move=(e)=>{
      const r=this.pad.getBoundingClientRect();
      const cx=r.left+r.width/2, cy=r.top+r.height/2;
      let dx=e.clientX-cx, dy=e.clientY-cy;
      const max=r.width*0.5-8, len=Math.hypot(dx,dy);
      if(len>max){ dx=dx/len*max; dy=dy/len*max; }
      this.knob.style.transform=`translate(${dx}px,${dy}px)`;
      const nx=dx/max, ny=dy/max, dead=0.28;
      // Steering is analog: a thumb a third of the way over should steer a third as hard, which is
      // the difference between a car that feels driven and one that feels switched.
      this.input.steer = Math.abs(nx)>0.16 ? Math.max(-1,Math.min(1,nx*1.35)) : 0;
      this.input.keys.set(KEYS.left, nx<-dead);
      this.input.keys.set(KEYS.right, nx>dead);
      this.input.keys.set(KEYS.up, ny<-dead);
      this.input.keys.set(KEYS.down, ny>dead);
    };
    const release=()=>{
      this.knob.style.transform='translate(0,0)';
      for(const k of Object.values(KEYS)) this.input.keys.set(k,false);
      this.input.steer=0;
      this.stick=null;
    };
    this.pad.addEventListener('pointerdown',e=>{
      e.preventDefault(); this.stick=e.pointerId; try{ this.pad.setPointerCapture(e.pointerId); }catch(_){} move(e);
    });
    this.pad.addEventListener('pointermove',e=>{ if(this.stick===e.pointerId){ e.preventDefault(); move(e); } });
    for(const ev of ['pointerup','pointercancel']) this.pad.addEventListener(ev,e=>{ if(this.stick===e.pointerId) release(); });

    // ---- look ----
    this.lookZone.addEventListener('pointerdown',e=>{
      e.preventDefault(); this.look={id:e.pointerId,x:e.clientX,y:e.clientY};
      try{ this.lookZone.setPointerCapture(e.pointerId); }catch(_){}
    });
    this.lookZone.addEventListener('pointermove',e=>{
      if(!this.look||this.look.id!==e.pointerId) return;
      e.preventDefault();
      this.input.mouse.dx += (e.clientX-this.look.x)*1.6;
      this.input.mouse.dy += (e.clientY-this.look.y)*1.6;
      this.look.x=e.clientX; this.look.y=e.clientY;
    });
    for(const ev of ['pointerup','pointercancel']) this.lookZone.addEventListener(ev,e=>{
      if(this.look&&this.look.id===e.pointerId) this.look=null;
    });

  }

  // Hold-style keys, one per button, so a press lasts as long as the thumb is down. Setting the key
  // in the same Input the keyboard writes into is what keeps the actors ignorant of touch.
  _tap(el,key){
    el.addEventListener('pointerdown',e=>{
      e.preventDefault(); try{ el.setPointerCapture(e.pointerId); }catch(_){}
      this.input.keys.set(key,true); this.input.pressed.add(key);
      el.style.background='rgba(232,232,228,0.26)';
    });
    const up=()=>{ this.input.keys.set(key,false); el.style.background='rgba(12,14,18,0.34)'; };
    for(const ev of ['pointerup','pointercancel']) el.addEventListener(ev,up);
  }

  setVisible(v){ if(this.wrap) this.wrap.style.display = v?'block':'none'; }
  destroy(){ if(this.wrap&&this.wrap.parentNode) this.wrap.parentNode.removeChild(this.wrap); this.enabled=false; }
}
