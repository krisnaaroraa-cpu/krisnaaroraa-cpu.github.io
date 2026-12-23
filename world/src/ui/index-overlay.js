// The fast path: everything the site publishes, reachable from one key. A visitor who
// cannot drive should still see the work in ten seconds; the city is for the ones who
// want to. Cards open in the shared Viewer.
export class IndexOverlay{
  constructor(root,{onPick}={}){
    this.el=document.createElement('div');
    this.el.id='index';
    this.el.innerHTML=`
      <div class="ix-head">
        <div class="ix-title">EVERYTHING ON THE SITE</div>
        <div class="ix-hint">CLICK OR ARROW KEYS TO PICK &nbsp;·&nbsp; ENTER OPENS &nbsp;·&nbsp; ESC CLOSES</div>
      </div>
      <div class="ix-grid" id="ix-grid"></div>`;
    root.appendChild(this.el);
    this.grid=this.el.querySelector('#ix-grid');
    this.onPick=onPick||(()=>{});
    this.open=false; this.cards=[];
    addEventListener('keydown',(e)=>{
      if(!this.open) return;
      if(e.code==='Escape'){ e.preventDefault(); e.stopPropagation(); this.toggle(false); return; }
      if(e.code==='ArrowRight'||e.code==='ArrowLeft'||e.code==='ArrowUp'||e.code==='ArrowDown'){
        e.preventDefault(); e.stopPropagation();
        const i=this.cards.indexOf(document.activeElement);
        const d=(e.code==='ArrowRight'||e.code==='ArrowDown')?1:-1;
        const n=(i+d+this.cards.length)%this.cards.length;
        this.cards[n] && this.cards[n].focus();
      }
      if(e.code==='Enter'||e.code==='NumpadEnter'){
        const i=this.cards.indexOf(document.activeElement);
        if(i>=0){ e.preventDefault(); e.stopPropagation(); this.onPick(this.entries[i]); }
      }
    }, true);
  }
  setEntries(list){
    this.entries=list||[];
    this.grid.innerHTML='';
    this.cards=[];
    for(const e of this.entries){
      const card=document.createElement('button');
      card.className='ix-card';
      const img=document.createElement('img');
      img.src=e.poster||(e.kind==='image'?e.src:'');
      img.alt='';
      img.loading='lazy';
      img.onerror=()=>{ img.style.visibility='hidden'; };
      const tag=document.createElement('span'); tag.className='ix-tag';
      tag.textContent=(e.kind==='site'?'SITE':(e.kind==='video'?'VIDEO':'STILL'));
      const t=document.createElement('span'); t.className='ix-name'; t.textContent=e.title||'';
      card.appendChild(img); card.appendChild(tag); card.appendChild(t);
      card.addEventListener('click',()=>this.onPick(e));
      this.grid.appendChild(card);
      this.cards.push(card);
    }
    if(this.cards[0]) this.cards[0].setAttribute('data-first','1');
  }
  toggle(on){
    this.open=(on===undefined)?!this.open:!!on;
    this.el.classList.toggle('on',this.open);
    if(this.open){
      document.exitPointerLock?.();
      const c=this.cards[0]; if(c) setTimeout(()=>c.focus(),30);
    }
    this.onToggle && this.onToggle(this.open);
  }
}
