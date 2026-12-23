export class HUD{
  constructor(root){
    this.root=root;
    root.innerHTML=`
      <div class="hud" id="hud">
        <div class="vignette"></div>
        <div class="topbar">
          <div class="clock" id="clock">--:--</div>
          <div class="money" id="money">$0</div>
        </div>
        <div class="stars" id="stars"><i></i><i></i><i></i><i></i><i></i></div>
        <div class="banner" id="banner"></div>
        <div class="minimap"><canvas id="mm" width="360" height="360"></canvas></div>
        <div class="speedo" id="speedo"><b id="spd">0</b><span id="unit">KM/H</span></div>
        <div class="hint" id="hint"></div>
        <div class="mission" id="mission">
          <div class="m-title" id="mtitle"></div>
          <div class="m-obj" id="mobj"></div>
          <div class="m-time" id="mtime"></div>
        </div>
        <div class="piece" id="piece">
          <div class="p-cat" id="pcat"></div>
          <div class="p-title" id="ptitle"></div>
          <div class="p-meta" id="pmeta"></div>
          <div class="p-blurb" id="pblurb"></div>
        </div>
        <a class="site" id="site" href="#" target="_blank" rel="noopener">PORTFOLIO ↗</a>
        <div class="next" id="next"></div>
        <div class="garage" id="garage">
          <div class="g-title">GARAGE · 1 2 3 TO BUY</div>
          <div class="g-rows" id="grows"></div>
        </div>
        <div class="menu" id="menu">
          <div class="menu-card">
            <div class="menu-title">PAUSED</div>
            <div class="menu-item" id="m-browse">Browse the work (I)</div>
            <a class="menu-item" id="m-site" href="#" target="_blank" rel="noopener">Back to the portfolio</a>
            <div class="menu-item" id="m-resume">Resume driving</div>
            <div class="menu-note">W A S D drive · mouse look · F get in or out · ESC pause</div>
          </div>
        </div>
      </div>`;
    this.el={
      hud:root.querySelector('#hud'), clock:root.querySelector('#clock'), money:root.querySelector('#money'),
      spd:root.querySelector('#spd'), unit:root.querySelector('#unit'), speedo:root.querySelector('#speedo'), hint:root.querySelector('#hint'),
      mm:root.querySelector('#mm').getContext('2d'),
      piece:root.querySelector('#piece'), pcat:root.querySelector('#pcat'), ptitle:root.querySelector('#ptitle'),
      pmeta:root.querySelector('#pmeta'), pblurb:root.querySelector('#pblurb'),
      menu:root.querySelector('#menu'), site:root.querySelector('#site'),
      stars:root.querySelector('#stars'), banner:root.querySelector('#banner'),
      next:root.querySelector('#next'), garage:root.querySelector('#garage'), grows:root.querySelector('#grows'),
      mission:root.querySelector('#mission'), mtitle:root.querySelector('#mtitle'),
      mobj:root.querySelector('#mobj'), mtime:root.querySelector('#mtime'),
    };
    this._pieceId=null;
    const open=(e)=>{ e.preventDefault(); window.open(this.siteHref||'#','_blank'); };
    root.querySelector('#site').addEventListener('click',open);
    root.querySelector('#m-site').addEventListener('click',open);
    root.querySelector('#m-resume').addEventListener('click',()=>{ this.menu(false); this.onResume&&this.onResume(); });
    root.querySelector('#m-browse').addEventListener('click',()=>{ this.menu(false); this.onBrowse&&this.onBrowse(); });
    root.querySelector('#site').style.pointerEvents='auto';
    root.querySelector('#menu').style.pointerEvents='auto';
  }
  setSite(url){ this.siteHref=url; this.el.site.href=url; const a=this.root.querySelector('#m-site'); if(a) a.href=url; }
  menu(on){ this.el.menu.classList.toggle('on',!!on); }
  setPiece(p){
    if(!p){ this.el.piece.classList.remove('on'); this._pieceId=null; return; }
    if(this._pieceId!==p.id){
      this._pieceId=p.id;
      this.el.pcat.textContent=(p.category||'').toUpperCase();
      this.el.ptitle.textContent=p.title||'';
      this.el.pmeta.textContent=p.meta||'';
      this.el.pblurb.textContent=p.blurb||'';
    }
    this.el.piece.classList.add('on');
  }
  show(){ this.el.hud.classList.add('on'); }
  setClock(h,m){ this.el.clock.textContent=String(Math.floor(h)).padStart(2,'0')+':'+String(Math.floor(m)).padStart(2,'0'); }
  setSpeed(v, unit='KM/H'){ this.el.spd.textContent=Math.round(v); this.el.unit.textContent=unit; }
  setMoney(v){ this.el.money.textContent='$'+v.toLocaleString(); }

  // One line, always on screen, saying what the money is for. The chip only motivates when the gap to
  // the next thing is visible next to it.
  setNext(text){ if(!this.el.next) return; this.el.next.textContent=text||''; this.el.next.classList.toggle('on', !!text); }

  // The garage panel. It sits over the street rather than covering it: no modal, no backdrop, and the
  // player can drive away at any time.
  garageShow(rows){
    if(!this.el.grows) return;
    const box=this.el.grows; box.innerHTML='';
    for(const r of rows){
      const d=document.createElement('div');
      d.className='g-row'+(r.owned?' owned':'')+(r.owned||r.afford?'':' poor');
      const price=r.owned? 'OWNED' : '$'+r.price.toLocaleString();
      d.innerHTML='<b>'+r.key+'</b><span class="g-name">'+r.name+'</span><span class="g-price">'+price+'</span>';
      if(!r.owned && r.afford && r.onBuy) d.addEventListener('click',()=>r.onBuy(r.id));
      box.appendChild(d);
    }
    this.el.garage.classList.add('on');
  }
  garageHide(){ if(this.el.garage) this.el.garage.classList.remove('on'); }
  setWanted(n, escaping){
    const el=this.el.stars;
    if(!n){ el.classList.remove('on','flash'); return; }
    el.classList.add('on');
    el.classList.toggle('flash', !!escaping);
    const kids=el.children;
    for(let i=0;i<kids.length;i++) kids[i].classList.toggle('on', i<n);
  }
  setMission(m){
    const el=this.el.mission;
    if(!m){ el.classList.remove('on'); return; }
    el.classList.add('on');
    this.el.mtitle.textContent=m.title;
    const d=Math.round(m.dist);
    this.el.mobj.textContent=m.objective.toUpperCase()+'  ·  '+d+' M  ·  '+m.step+'/'+m.steps;
    const t=Math.max(0,m.time);
    this.el.mtime.textContent=String(Math.floor(t/60)).padStart(1,'0')+':'+String(Math.floor(t%60)).padStart(2,'0');
    this.el.mtime.classList.toggle('low', t<15);
  }
  banner(text, color){
    const b=this.el.banner;
    b.textContent=text; b.style.color=color||'#ff4d4d';
    b.classList.add('on');
    clearTimeout(this._bt);
    this._bt=setTimeout(()=>b.classList.remove('on'), 2300);
  }
  hint(t){ if(!t){ this.el.hint.classList.remove('on'); return; } this.el.hint.textContent=t; this.el.hint.classList.add('on'); }
  // A radar that reads as a map: the streets are the thing drawn, not the blocks. The old
  // version filled the blocks a shade lighter than the streets, which at this scale looked like
  // an empty grid - the player could not tell a road from a building.
  drawMinimap(city, playerPos, yaw, screens, target, garage){
    const g=this.el.mm, W=360, H=360, SPAN=300;
    const s=W/SPAN;
    g.clearRect(0,0,W,H);
    g.fillStyle='#0a0d11'; g.fillRect(0,0,W,H);
    g.save();
    g.translate(W/2,H/2);
    g.rotate(-yaw);
    g.translate(-playerPos.x*s, -playerPos.z*s);
    const half=SPAN*0.78;
    const inView=b=>Math.abs(b.cx-playerPos.x)<half && Math.abs(b.cz-playerPos.z)<half;
    const bw=(city.PITCH-14)*s;
    // blocks: filled and edged, so the gaps between them read as streets
    for(const b of city.blocks){
      if(!inView(b)) continue;
      const x=b.cx*s-bw/2, z=b.cz*s-bw/2;
      g.fillStyle='#232c36'; g.fillRect(x,z,bw,bw);
      g.strokeStyle='#41505e'; g.lineWidth=1.4; g.strokeRect(x+0.7,z+0.7,bw-1.4,bw-1.4);
    }
    if(city.parkBlocks) for(const b of city.parkBlocks){
      if(!inView(b)) continue;
      const x=b.cx*s-bw/2, z=b.cz*s-bw/2;
      g.fillStyle='#1e3327'; g.fillRect(x,z,bw,bw);
      g.strokeStyle='#2f4a37'; g.lineWidth=1.2; g.strokeRect(x+0.7,z+0.7,bw-1.4,bw-1.4);
    }
    // the streets themselves: one line per road, kerb to kerb, down the centre of every gap
    g.strokeStyle='#4a5766'; g.lineWidth=Math.max(2, (city.PITCH-14-62)*s*0+2.4);
    g.globalAlpha=0.55;
    g.beginPath();
    for(const b of city.blocks){
      if(!inView(b)) continue;
      const x=b.cx*s-bw/2, z=b.cz*s-bw/2;
      g.moveTo(x-bw*0.14,z+bw/2); g.lineTo(x-bw*0.14,z+bw*1.5);
      g.moveTo(x+bw/2,z-bw*0.14); g.lineTo(x+bw*1.5,z-bw*0.14);
    }
    g.stroke();
    g.globalAlpha=1;
    if(target){
      const dx=(target.x-playerPos.x)*s, dz=(target.z-playerPos.z)*s;
      const r=Math.hypot(dx,dz);
      if(r>W*0.44){
        // off the map: an arrow on the rim, so a mission target is never lost
        const a=Math.atan2(dz,dx), rr=W*0.44;
        g.save(); g.translate(Math.cos(a)*rr, Math.sin(a)*rr); g.rotate(a);
        g.fillStyle='#3fe0ff'; g.beginPath(); g.moveTo(11,0); g.lineTo(-6,7); g.lineTo(-6,-7); g.closePath(); g.fill();
        g.restore();
      } else {
        g.strokeStyle='rgba(63,224,255,0.9)'; g.lineWidth=2;
        g.beginPath(); g.arc(target.x*s,target.z*s,9,0,7); g.stroke();
        g.beginPath(); g.arc(target.x*s,target.z*s,3.5,0,7); g.fillStyle='#3fe0ff'; g.fill();
      }
    }
    // the garage: a small diamond, always drawn, because the NEXT line names a thing and this is
    // where it is. Dim when you are standing in it.
    if(garage){
      const near=Math.hypot(garage.x-playerPos.x, garage.z-playerPos.z)<9;
      g.save(); g.translate(garage.x*s,garage.z*s); g.rotate(Math.PI/4);
      g.fillStyle= near? 'rgba(89,214,139,0.45)' : 'rgba(89,214,139,0.95)';
      g.fillRect(-6,-6,12,12);
      g.strokeStyle='rgba(10,13,17,0.85)'; g.lineWidth=1.6; g.strokeRect(-6,-6,12,12);
      g.restore();
    }
    if(screens){
      for(const it of screens){
        const dx=(it.pos.x-playerPos.x)*s, dz=(it.pos.z-playerPos.z)*s;
        if(Math.hypot(dx,dz)>W*0.44) continue;
        g.fillStyle= it.active? '#ffd24a' : '#c88a2a';
        g.beginPath(); g.arc(it.pos.x*s,it.pos.z*s, it.active?5:3.4, 0, 7); g.fill();
      }
    }
    g.restore();
    // player: a heading cone under the arrow, so the facing is readable at a glance
    g.save(); g.translate(W/2,H/2);
    const cone=g.createRadialGradient(0,0,2,0,0,34);
    cone.addColorStop(0,'rgba(255,176,58,0.42)'); cone.addColorStop(1,'rgba(255,176,58,0)');
    g.fillStyle=cone; g.beginPath(); g.moveTo(0,0); g.arc(0,0,34,-Math.PI/2-0.55,-Math.PI/2+0.55); g.closePath(); g.fill();
    g.fillStyle='#ffb03a'; g.beginPath(); g.moveTo(0,-9); g.lineTo(6.5,7.5); g.lineTo(0,4); g.lineTo(-6.5,7.5); g.closePath(); g.fill();
    g.restore();
    g.strokeStyle='rgba(255,255,255,0.14)'; g.lineWidth=1;
    g.beginPath(); g.arc(W/2,H/2,W*0.47,0,7); g.stroke();
    g.fillStyle='rgba(255,255,255,0.5)'; g.font='11px monospace'; g.textAlign='center';
    g.fillText('N', W/2, 18);
  }

}
