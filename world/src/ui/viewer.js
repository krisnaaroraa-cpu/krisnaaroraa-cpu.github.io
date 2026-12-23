// One full-screen viewer for everything the site publishes: a video, a still, or a demo
// site. Esc always puts the player back on the same pavement they left.
export class Viewer{
  constructor(root){
    this.el=document.createElement('div');
    this.el.id='viewer';
    this.el.innerHTML=`
      <div class="v-stage">
        <button class="v-close" id="v-close">ESC &nbsp;BACK TO THE STREET</button>
        <div class="v-media" id="v-media"></div>
        <div class="v-cap">
          <div class="v-kicker" id="v-kicker"></div>
          <div class="v-title" id="v-title"></div>
          <div class="v-meta" id="v-meta"></div>
        </div>
      </div>`;
    root.appendChild(this.el);
    this.media=this.el.querySelector('#v-media');
    this.open=false; this.entry=null;
    this.el.querySelector('#v-close').addEventListener('click',()=>this.close());
    addEventListener('keydown',(e)=>{
      if(!this.open) return;
      if(e.code==='Escape'){ e.preventDefault(); e.stopPropagation(); this.close(); }
    }, true);
  }
  show(entry){
    if(!entry) return;
    this.entry=entry; this.open=true;
    this.el.classList.add('on');
    this.media.innerHTML='';
    this.el.classList.toggle('is-site', entry.kind==='site');
    if(entry.kind==='video'){
      const v=document.createElement('video');
      v.src=entry.src; v.controls=true; v.autoplay=true; v.loop=true; v.playsInline=true;
      v.setAttribute('playsinline','');
      this.media.appendChild(v);
      const p=v.play(); if(p&&p.catch) p.catch(()=>{});
    } else if(entry.kind==='site'){
      const f=document.createElement('iframe');
      f.src=entry.src; f.title=entry.title; f.loading='eager';
      f.setAttribute('referrerpolicy','no-referrer');
      this.media.appendChild(f);
    } else {
      const i=document.createElement('img');
      i.src=entry.poster||entry.src; i.alt=entry.title;
      this.media.appendChild(i);
    }
    this.el.querySelector('#v-kicker').textContent=(entry.category||'work').toUpperCase()+
      (entry.kind==='site'?' · DEMO SITE':'');
    this.el.querySelector('#v-title').textContent=entry.title||'';
    this.el.querySelector('#v-meta').textContent=entry.meta||'';
    document.exitPointerLock?.();
    this.onOpen && this.onOpen(entry);
  }
  close(){
    if(!this.open) return;
    this.open=false;
    this.el.classList.remove('on');
    this.media.innerHTML='';
    this.entry=null;
    this.onClose && this.onClose();
  }
}
