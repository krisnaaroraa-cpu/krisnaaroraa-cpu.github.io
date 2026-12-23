// Everything you hear is synthesised at runtime: no audio files.
export class Audio{
  constructor(){
    this.ready=false; this.ctx=null; this.unlocked=false; this.duck=1;
  }
  init(){
    if(this.ctx) return;
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC) return;
    const ctx=new AC(); this.ctx=ctx;
    const master=ctx.createGain(); master.gain.value=0.9;
    const comp=ctx.createDynamicsCompressor();
    comp.threshold.value=-18; comp.knee.value=22; comp.ratio.value=4; comp.attack.value=0.004; comp.release.value=0.25;
    master.connect(comp); comp.connect(ctx.destination);
    this.master=master;
    this.ambBus=ctx.createGain(); this.ambBus.gain.value=0.0; this.ambBus.connect(master);
    this.sfxBus=ctx.createGain(); this.sfxBus.gain.value=0.9; this.sfxBus.connect(master);
    this.engBus=ctx.createGain(); this.engBus.gain.value=0.0; this.engBus.connect(master);

    const len=ctx.sampleRate*2;
    const buf=ctx.createBuffer(1,len,ctx.sampleRate);
    const d=buf.getChannelData(0);
    let last=0;
    for(let i=0;i<len;i++){ const w=Math.random()*2-1; last=(last+0.02*w)/1.02; d[i]=last*3.2; }
    this.noiseBuf=buf;

    const amb=ctx.createBufferSource(); amb.buffer=buf; amb.loop=true;
    const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=520; lp.Q.value=0.6;
    const ambG=ctx.createGain(); ambG.gain.value=0.16;
    amb.connect(lp); lp.connect(ambG); ambG.connect(this.ambBus); amb.start();
    const hum=ctx.createOscillator(); hum.type='sine'; hum.frequency.value=54;
    const humG=ctx.createGain(); humG.gain.value=0.05;
    hum.connect(humG); humG.connect(this.ambBus); hum.start();

    const o1=ctx.createOscillator(); o1.type='sawtooth';
    const o2=ctx.createOscillator(); o2.type='square';
    const ef=ctx.createBiquadFilter(); ef.type='lowpass'; ef.frequency.value=600; ef.Q.value=3.5;
    const eg=ctx.createGain(); eg.gain.value=0.0;
    o1.connect(ef); o2.connect(ef); ef.connect(eg); eg.connect(this.engBus);
    o1.start(); o2.start();
    this.eng={o1,o2,ef,eg};

    const tyre=ctx.createBufferSource(); tyre.buffer=buf; tyre.loop=true;
    const bp=ctx.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=1600; bp.Q.value=0.8;
    const tg=ctx.createGain(); tg.gain.value=0;
    tyre.connect(bp); bp.connect(tg); tg.connect(this.sfxBus); tyre.start();
    this.tyre={bp,g:tg};

    const wind=ctx.createBufferSource(); wind.buffer=buf; wind.loop=true;
    const wf=ctx.createBiquadFilter(); wf.type='highpass'; wf.frequency.value=900;
    const wg=ctx.createGain(); wg.gain.value=0;
    wind.connect(wf); wf.connect(wg); wg.connect(this.sfxBus); wind.start();
    this.wind={wf,g:wg};
    this.ready=true;
  }
  unlock(){
    this.init();
    if(!this.ctx) return;
    if(this.ctx.state!=='running') this.ctx.resume();
    this.unlocked=true;
    this.ambBus.gain.setTargetAtTime(0.55*this.duck, this.ctx.currentTime, 1.2);
  }
  setDuck(v){
    this.duck=v;
    if(!this.ready) return;
    this.ambBus.gain.setTargetAtTime(0.55*v, this.ctx.currentTime, 0.4);
  }
  engine(rpm, load, speed, active){
    if(!this.ready) return;
    const t=this.ctx.currentTime;
    const f=38+rpm*118;
    this.eng.o1.frequency.setTargetAtTime(f, t, 0.06);
    this.eng.o2.frequency.setTargetAtTime(f*1.51, t, 0.06);
    this.eng.ef.frequency.setTargetAtTime(320+rpm*2200+load*700, t, 0.08);
    const g=active? (0.05+load*0.11+Math.min(0.06,speed*0.0022)) : 0;
    this.eng.eg.gain.setTargetAtTime(g, t, 0.12);
    this.engBus.gain.setTargetAtTime(active?1:0, t, 0.15);
  }
  motion(speed, slip){
    if(!this.ready) return;
    const t=this.ctx.currentTime;
    this.tyre.g.gain.setTargetAtTime(Math.min(0.16, slip*0.09), t, 0.1);
    this.wind.g.gain.setTargetAtTime(Math.min(0.12, Math.max(0,speed-6)*0.004), t, 0.2);
  }
  footstep(strength=1){
    if(!this.ready||!this.unlocked) return;
    const ctx=this.ctx, t=ctx.currentTime;
    const s=ctx.createBufferSource(); s.buffer=this.noiseBuf;
    s.playbackRate.value=1.6+Math.random()*0.3;
    const bp=ctx.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=900+Math.random()*400; bp.Q.value=1.2;
    const g=ctx.createGain(); g.gain.value=0;
    g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.09*strength,t+0.008);
    g.gain.exponentialRampToValueAtTime(0.0001,t+0.11);
    s.connect(bp); bp.connect(g); g.connect(this.sfxBus);
    s.start(t); s.stop(t+0.14);
  }
  impact(force=1){
    if(!this.ready||!this.unlocked) return;
    const ctx=this.ctx, t=ctx.currentTime;
    const s=ctx.createBufferSource(); s.buffer=this.noiseBuf;
    s.playbackRate.value=0.7;
    const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=900;
    const g=ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.5,0.12*force),t); g.gain.exponentialRampToValueAtTime(0.0001,t+0.4);
    s.connect(lp); lp.connect(g); g.connect(this.sfxBus); s.start(t); s.stop(t+0.45);
  }
  blip(freq=880, dur=0.08, type='square', vol=0.05){
    if(!this.ready||!this.unlocked) return;
    const ctx=this.ctx, t=ctx.currentTime;
    const o=ctx.createOscillator(); o.type=type; o.frequency.value=freq;
    const g=ctx.createGain(); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t+dur+0.02);
  }
  horn(){
    if(!this.ready||!this.unlocked) return;
    const ctx=this.ctx, t=ctx.currentTime;
    for(const f of [392,494]){
      const o=ctx.createOscillator(); o.type='sawtooth'; o.frequency.value=f;
      const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=1400;
      const g=ctx.createGain();
      g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(0.035,t+0.03);
      g.gain.linearRampToValueAtTime(0,t+0.55);
      o.connect(lp); lp.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t+0.6);
    }
  }
  siren(level){
    if(!this.ready||!this.unlocked) return;
    const ctx=this.ctx;
    if(!this._sir){
      const o=ctx.createOscillator(); o.type='square'; o.frequency.value=700;
      const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=1700;
      const g=ctx.createGain(); g.gain.value=0;
      o.connect(lp); lp.connect(g); g.connect(this.sfxBus); o.start();
      this._sir={o,g,next:0};
    }
    const s=this._sir, t=ctx.currentTime;
    s.g.gain.setTargetAtTime(Math.min(0.055, 0.06*level), t, 0.08);
    if(t>s.next){ s.o.frequency.setValueAtTime(s.o.frequency.value>760?655:885, t); s.next=t+0.34; }
  }
  ambientTick(){
    if(!this.ready||!this.unlocked) return;
    if(Math.random()<0.006) this.horn();
  }
}
