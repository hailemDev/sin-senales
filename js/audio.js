/* ============================================================
   SIN SEÑALES — audio.js
   Motor de audio 100% procedural (WebAudio). Sin archivos.
   Pasos, respiración, drone de angustia, corazón, sustos.
   ============================================================ */
(function(){
'use strict';

class AudioEngine {
  constructor(){
    this.ctx = null;
    this.ready = false;
    this.master = null;
    this.stepIndex = 0;
    this.breathTimer = null;
    this.heartTimer = null;
    this.dread = 0;          // 0..1  (angustia ambiental)
    this.nextBreath = 0;
    this.nextHeart = 0;
    this.breathVol = 0.5;
    this.enabled = true;
  }

  init(){
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;

    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 22; comp.ratio.value = 5;
    comp.attack.value = 0.004; comp.release.value = 0.22;
    this.compressor = comp;

    this.master = c.createGain();
    this.master.gain.value = 0.9;
    comp.connect(this.master); this.master.connect(c.destination);

    // reverb send (impulse procedural)
    this.verb = c.createConvolver();
    this.verb.buffer = this.makeImpulse(2.6, 2.2);
    this.verbGain = c.createGain(); this.verbGain.gain.value = 0.5;
    this.verb.connect(this.verbGain); this.verbGain.connect(comp);

    this.noiseBuf = this.makeNoise(2.0);
    this.brownBuf = this.makeBrownNoise(2.0);

    this.startAmbience(c);
    this.ready = true;
  }

  resume(){ if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  get now(){ return this.ctx ? this.ctx.currentTime : 0; }

  makeNoise(sec){
    const c=this.ctx, n=Math.floor(c.sampleRate*sec), b=c.createBuffer(1,n,c.sampleRate), d=b.getChannelData(0);
    for(let i=0;i<n;i++) d[i]=Math.random()*2-1;
    return b;
  }
  makeBrownNoise(sec){
    const c=this.ctx, n=Math.floor(c.sampleRate*sec), b=c.createBuffer(1,n,c.sampleRate), d=b.getChannelData(0);
    let last=0;
    for(let i=0;i<n;i++){ const w=Math.random()*2-1; last=(last+0.02*w)/1.02; d[i]=last*3.5; }
    return b;
  }
  makeImpulse(sec, decay){
    const c=this.ctx, n=Math.floor(c.sampleRate*sec), b=c.createBuffer(2,n,c.sampleRate);
    for(let ch=0;ch<2;ch++){ const d=b.getChannelData(ch);
      for(let i=0;i<n;i++){ d[i]=(Math.random()*2-1)*Math.pow(1-i/n,decay); } }
    return b;
  }

  /* ---------- capas ambientales persistentes ---------- */
  startAmbience(c){
    // drone grave desafinado
    this.droneGain = c.createGain(); this.droneGain.gain.value = 0.0;
    const lp = c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=180;
    for (const f of [48, 49.3, 74.5]){
      const o = c.createOscillator(); o.type='sine'; o.frequency.value=f;
      const g = c.createGain(); g.gain.value = f<60?0.5:0.18;
      o.connect(g); g.connect(lp); o.start();
    }
    lp.connect(this.droneGain); this.droneGain.connect(this.compressor);
    this.droneGain.connect(this.verb);

    // aire / sala (ruido muy filtrado)
    const air = c.createBufferSource(); air.buffer=this.brownBuf; air.loop=true;
    const bp = c.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=420; bp.Q.value=0.5;
    this.airGain = c.createGain(); this.airGain.gain.value=0.03;
    air.connect(bp); bp.connect(this.airGain); this.airGain.connect(this.compressor);
    air.start();
  }

  setDread(v){ // 0..1
    this.dread = v;
    if(!this.ready) return;
    const t = this.now;
    this.droneGain.gain.setTargetAtTime(0.03 + v*0.10, t, 1.5);
    this.airGain.gain.setTargetAtTime(0.020 + v*0.035, t, 1.5);
    if (!this.heartTimer && v > 0.55) this.startHeart();
  }

  /* ---------- pasos ---------- */
  step(material){
    if(!this.ready || !this.enabled) return;
    const c=this.ctx, t=this.now+0.005;
    this.stepIndex++;
    const alt = this.stepIndex%2===0;
    const p = alt?1.06:0.97;                 // ligera alternancia de pies
    const out = c.createGain(); out.gain.value = 0.9;

    // impacto grave
    const thump = c.createOscillator(); thump.type='sine';
    const tf = material==='wet'? 95 : (material==='carpet'? 68 : 82);
    thump.frequency.setValueAtTime(tf*p, t);
    thump.frequency.exponentialRampToValueAtTime(tf*0.45, t+0.09);
    const tg = c.createGain();
    tg.gain.setValueAtTime(0.001,t);
    tg.gain.exponentialRampToValueAtTime(material==='carpet'?0.25:0.5, t+0.008);
    tg.gain.exponentialRampToValueAtTime(0.001, t+0.16);
    thump.connect(tg); tg.connect(out); thump.start(t); thump.stop(t+0.2);

    // roce / suela
    const nSrc = c.createBufferSource(); nSrc.buffer=this.noiseBuf; nSrc.playbackRate.value=1;
    const nF = c.createBiquadFilter();
    if(material==='wet'){ nF.type='bandpass'; nF.frequency.value=1400; nF.Q.value=0.6; }
    else if(material==='carpet'){ nF.type='lowpass'; nF.frequency.value=750; nF.Q.value=0.3; }
    else { nF.type='bandpass'; nF.frequency.value=2100; nF.Q.value=0.7; }
    const nG = c.createGain();
    const dur = material==='wet'?0.22:(material==='carpet'?0.11:0.14);
    const amp = material==='wet'?0.34:(material==='carpet'?0.10:0.22);
    nG.gain.setValueAtTime(0.001,t);
    nG.gain.exponentialRampToValueAtTime(amp*(alt?1:0.85), t+0.012);
    nG.gain.exponentialRampToValueAtTime(0.001, t+dur);
    nSrc.connect(nF); nF.connect(nG); nG.connect(out);
    nSrc.start(t); nSrc.stop(t+dur+0.05);

    // gotas / eco cerámico en mosaico
    if(material==='tile'){
      const ping = c.createOscillator(); ping.type='triangle';
      ping.frequency.value = (alt? 2450: 2180)*(0.94+Math.random()*0.12);
      const pg = c.createGain();
      pg.gain.setValueAtTime(0.001,t);
      pg.gain.exponentialRampToValueAtTime(0.028, t+0.004);
      pg.gain.exponentialRampToValueAtTime(0.001, t+0.18);
      ping.connect(pg); pg.connect(out); ping.start(t); ping.stop(t+0.22);
    }
    if(material==='wet'){
      // salpicadura
      const s2=c.createBufferSource(); s2.buffer=this.noiseBuf;
      const hp=c.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=2600;
      const g2=c.createGain(); g2.gain.setValueAtTime(0.001,t);
      g2.gain.exponentialRampToValueAtTime(0.16,t+0.02);
      g2.gain.exponentialRampToValueAtTime(0.001,t+0.3);
      s2.connect(hp); hp.connect(g2); g2.connect(out); s2.start(t); s2.stop(t+0.35);
    }

    out.connect(this.compressor);
    const send = c.createGain(); send.gain.value = 0.22;
    out.connect(send); send.connect(this.verb);
  }

  /* ---------- respiración ---------- */
  startBreathing(){
    if(!this.ready || this.breathTimer) return;
    this.nextBreath = this.now + 0.4;
    const tick = ()=>{
      if(!this.ctx) return;
      const t = this.nextBreath;
      const anx = this.dread;                       // 0..1
      const period = 4.6 - anx*2.1;                 // más rápida si hay angustia
      const inhale = 1.15 + Math.random()*0.25, exhale = 1.55 + Math.random()*0.3;
      this.breath(t, inhale, 0.035 + anx*0.05, true, anx);
      this.breath(t+inhale+0.12, exhale, 0.030 + anx*0.045, false, anx);
      this.nextBreath = t + period;
      this.breathTimer = setTimeout(tick, Math.max(0,(this.nextBreath - this.now - 0.35))*1000);
    };
    tick();
  }

  breath(t, dur, vol, inhale, anx){
    const c=this.ctx;
    const src=c.createBufferSource(); src.buffer=this.noiseBuf; src.loop=true;
    const bp=c.createBiquadFilter(); bp.type='bandpass';
    const f0 = inhale? 620: 420;
    bp.frequency.setValueAtTime(f0 + Math.random()*180, t);
    bp.frequency.linearRampToValueAtTime(inhale? 1400: 800, t+dur*0.7);
    bp.Q.value = inhale? 0.9: 1.4;
    const g=c.createGain();
    g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(vol, t+dur*(inhale?0.45:0.18));
    g.gain.linearRampToValueAtTime(vol*0.35, t+dur*0.75);
    g.gain.linearRampToValueAtTime(0.0001, t+dur);
    // temblor cuando hay angustia
    if(anx>0.3){
      const lfo=c.createOscillator(); lfo.frequency.value=6+anx*4;
      const lg=c.createGain(); lg.gain.value=vol*0.35*anx;
      lfo.connect(lg); lg.connect(g.gain); lfo.start(t); lfo.stop(t+dur);
    }
    src.connect(bp); bp.connect(g); g.connect(this.compressor);
    const send=c.createGain(); send.gain.value=0.12; g.connect(send); send.connect(this.verb);
    src.start(t); src.stop(t+dur+0.1);
  }

  /* ---------- corazón ---------- */
  startHeart(){
    if(!this.ready) return;
    this.nextHeart = this.now + 0.2;
    const tick = ()=>{
      if(!this.ctx || this.dread < 0.5) { this.heartTimer=null; return; }
      const t=this.nextHeart;
      this.heartBeat(t, 0.16+this.dread*0.12);
      this.heartBeat(t+0.16, 0.10+this.dread*0.08);
      this.nextHeart = t + (1.05 - this.dread*0.45);
      this.heartTimer = setTimeout(tick, Math.max(0,(this.nextHeart-this.now-0.2))*1000);
    };
    this.heartTimer = setTimeout(tick, 10);
  }
  heartBeat(t, vol){
    const c=this.ctx, o=c.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(62,t); o.frequency.exponentialRampToValueAtTime(38,t+0.11);
    const g=c.createGain(); g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(vol,t+0.012);
    g.gain.exponentialRampToValueAtTime(0.0001,t+0.13);
    o.connect(g); g.connect(this.compressor); o.start(t); o.stop(t+0.15);
  }

  /* ---------- sustos ---------- */
  jumpscare(){
    if(!this.ready) return;
    const c=this.ctx, t=this.now+0.01;
    // stinger de ruido brutal
    const n=c.createBufferSource(); n.buffer=this.noiseBuf; n.loop=true;
    const bp=c.createBiquadFilter(); bp.type='bandpass'; bp.Q.value=0.8;
    bp.frequency.setValueAtTime(3000,t); bp.frequency.exponentialRampToValueAtTime(240,t+0.75);
    const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,t);
    ng.gain.exponentialRampToValueAtTime(0.9,t+0.015);
    ng.gain.exponentialRampToValueAtTime(0.0001,t+1.15);
    n.connect(bp); bp.connect(ng); ng.connect(this.compressor); n.start(t); n.stop(t+1.2);
    // chillido descendente
    const s=c.createOscillator(); s.type='sawtooth';
    s.frequency.setValueAtTime(1720,t); s.frequency.exponentialRampToValueAtTime(96,t+0.9);
    const sg=c.createGain(); sg.gain.setValueAtTime(0.0001,t);
    sg.gain.exponentialRampToValueAtTime(0.28,t+0.02);
    sg.gain.exponentialRampToValueAtTime(0.0001,t+0.95);
    const d=c.createWaveShaper(); d.curve=this.distCurve(28);
    s.connect(d); d.connect(sg); sg.connect(this.compressor); s.start(t); s.stop(t+1.0);
    // golpe sub
    const b=c.createOscillator(); b.type='sine';
    b.frequency.setValueAtTime(90,t); b.frequency.exponentialRampToValueAtTime(26,t+0.9);
    const bg=c.createGain(); bg.gain.setValueAtTime(0.0001,t);
    bg.gain.exponentialRampToValueAtTime(0.85,t+0.03);
    bg.gain.exponentialRampToValueAtTime(0.0001,t+1.1);
    b.connect(bg); bg.connect(this.compressor); b.start(t); b.stop(t+1.15);
    const send=c.createGain(); send.gain.value=0.6; ng.connect(send); send.connect(this.verb);
  }

  distCurve(amount){
    const k=amount, n=256, curve=new Float32Array(n);
    for(let i=0;i<n;i++){ const x=i*2/n-1; curve[i]=(1+k)*x/(1+k*Math.abs(x)); }
    return curve;
  }

  whisper(){
    if(!this.ready) return;
    const c=this.ctx, t=this.now+0.03, dur=1.9;
    const n=c.createBufferSource(); n.buffer=this.noiseBuf; n.loop=true;
    const f1=c.createBiquadFilter(); f1.type='bandpass'; f1.Q.value=7;
    const f2=c.createBiquadFilter(); f2.type='bandpass'; f2.Q.value=9;
    f1.frequency.setValueAtTime(640,t);
    f2.frequency.setValueAtTime(1180,t);
    // modulación pseudo-formante tipo susurro
    const lfo=c.createOscillator(); lfo.frequency.value=3.1;
    const lg=c.createGain(); lg.gain.value=260;
    lfo.connect(lg); lg.connect(f1.frequency); lg.connect(f2.frequency);
    const g=c.createGain(); g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(0.14,t+0.5);
    g.gain.linearRampToValueAtTime(0.0001,t+dur);
    n.connect(f1); n.connect(f2); f1.connect(g); f2.connect(g);
    g.connect(this.compressor);
    const send=c.createGain(); send.gain.value=0.5; g.connect(send); send.connect(this.verb);
    n.start(t); n.stop(t+dur+0.05); lfo.start(t); lfo.stop(t+dur);
  }

  distantThud(){
    if(!this.ready) return;
    const c=this.ctx, t=this.now+0.02;
    const o=c.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(54,t); o.frequency.exponentialRampToValueAtTime(30,t+0.5);
    const g=c.createGain(); g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(0.16,t+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001,t+0.7);
    o.connect(g); g.connect(this.compressor);
    const send=c.createGain(); send.gain.value=0.9; g.connect(send); send.connect(this.verb);
    o.start(t); o.stop(t+0.75);
  }

  creak(){
    if(!this.ready) return;
    const c=this.ctx, t=this.now+0.02, dur=1.4;
    const o=c.createOscillator(); o.type='sawtooth';
    o.frequency.setValueAtTime(120+Math.random()*60,t);
    o.frequency.linearRampToValueAtTime(90+Math.random()*40,t+dur);
    const wob=c.createOscillator(); wob.frequency.value=7+Math.random()*5;
    const wg=c.createGain(); wg.gain.value=9;
    wob.connect(wg); wg.connect(o.frequency);
    const f=c.createBiquadFilter(); f.type='bandpass'; f.frequency.value=520; f.Q.value=4;
    const g=c.createGain(); g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(0.05,t+0.2);
    g.gain.linearRampToValueAtTime(0.0001,t+dur);
    o.connect(f); f.connect(g); g.connect(this.compressor);
    const send=c.createGain(); send.gain.value=0.7; g.connect(send); send.connect(this.verb);
    o.start(t); wob.start(t); o.stop(t+dur); wob.stop(t+dur);
  }

  /* ===== la criatura de cuerpo entero ===== */
  _pan2(pan){
    const c = this.ctx;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    if(p) p.pan.value = Math.max(-1, Math.min(1, pan));
    return p;
  }

  /* 1) aparece de pie, lejos → drone frío + latido que empieza */
  entityStare(pan, dist){
    if(!this.ready) return;
    const c = this.ctx, t = this.now + 0.01;
    const vol = Math.max(0.2, Math.min(0.85, 4.0/(dist||8)));
    const panner = this._pan2(pan||0);

    // drone grave disonante (dos notas que rozan)
    for(const [freq, amp] of [[58, 0.05], [61.5, 0.045], [116, 0.02]]){
      const o = c.createOscillator(); o.type='sine'; o.frequency.value = freq;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp*vol, t+1.0);
      g.gain.linearRampToValueAtTime(amp*vol*0.8, t+2.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t+3.0);
      o.connect(g);
      if(panner){ g.connect(panner); panner.connect(this.compressor); } else g.connect(this.compressor);
      o.start(t); o.stop(t+3.1);
    }
    // respiración lejana, casi jadeo
    for(let i=0;i<3;i++){
      const tt = t + 0.3 + i*0.75;
      const n = c.createBufferSource(); n.buffer = this.noiseBuf;
      const f = c.createBiquadFilter(); f.type='bandpass'; f.Q.value = 3.4;
      f.frequency.setValueAtTime(420, tt);
      f.frequency.linearRampToValueAtTime(1100, tt+0.2);
      f.frequency.linearRampToValueAtTime(380, tt+0.45);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(0.05*vol, tt+0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, tt+0.45);
      n.connect(f); f.connect(g);
      const send = c.createGain(); send.gain.value = 0.6;
      g.connect(send); send.connect(this.verb);
      if(panner) g.connect(panner); else g.connect(this.compressor);
      n.start(tt); n.stop(tt+0.5);
    }
    // latido del jugador acelerándose
    const beats = [0.0,0.19, 0.45,0.62, 0.86,1.01, 1.23,1.36];
    for(let i=0;i<beats.length;i++) this.heartBeat(t+beats[i], 0.12 + i*0.012);
  }

  /* 2) se lanza hacia ti */
  entityLunge(){
    if(!this.ready) return;
    const c = this.ctx, t = this.now + 0.01;

    // stinger agudo: violín chirriante
    const o = c.createOscillator(); o.type='sawtooth';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(2400, t+0.34);
    const shaper = c.createWaveShaper(); shaper.curve = this.distCurve(22);
    const f = c.createBiquadFilter(); f.type='highpass'; f.frequency.value = 500;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.38, t+0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t+0.6);
    o.connect(shaper); shaper.connect(f); f.connect(g); g.connect(this.compressor);
    const send = c.createGain(); send.gain.value = 0.4; g.connect(send); send.connect(this.verb);
    o.start(t); o.stop(t+0.65);

    // zapatazo grave
    const b = c.createOscillator(); b.type='sine';
    b.frequency.setValueAtTime(110, t); b.frequency.exponentialRampToValueAtTime(24, t+0.55);
    const bg = c.createGain(); bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(0.95, t+0.02);
    bg.gain.exponentialRampToValueAtTime(0.0001, t+0.7);
    b.connect(bg); bg.connect(this.compressor); b.start(t); b.stop(t+0.75);

    // ruido de ataque (ráfaga)
    const n = c.createBufferSource(); n.buffer = this.noiseBuf;
    const nf = c.createBiquadFilter(); nf.type='bandpass'; nf.Q.value = 0.7;
    nf.frequency.setValueAtTime(3200, t); nf.frequency.exponentialRampToValueAtTime(180, t+0.5);
    const ng = c.createGain(); ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.5, t+0.02);
    ng.gain.exponentialRampToValueAtTime(0.0001, t+0.55);
    n.connect(nf); nf.connect(ng); ng.connect(this.compressor);
    n.start(t); n.stop(t+0.6);

    this.setDread(1);
  }

  /* 3) se apaga todo */
  entityBlackout(){
    if(!this.ready) return;
    const c = this.ctx, t = this.now;
    // 1) click seco (corte de corriente)
    const n = c.createBufferSource(); n.buffer = this.noiseBuf;
    const g = c.createGain(); g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t+0.05);
    n.connect(g); g.connect(this.compressor);
    n.start(t); n.stop(t+0.07);
    // 2) "womp" descendente que se lleva todo el audio
    const o = c.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(18, t+1.2);
    const og = c.createGain(); og.gain.setValueAtTime(0.6, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t+1.3);
    o.connect(og); og.connect(this.compressor); o.start(t); o.stop(t+1.35);
    // 3) silencio durante el apagón... y el sonido vuelve al despertar
    if(this.master){
      this.master.gain.setValueAtTime(0.09, t+0.15);
      this.master.gain.setTargetAtTime(0.9, t+1.55, 0.5);
    }
  }

  entityAppear(){
    if(!this.ready) return;
    const c = this.ctx, t = this.now + 0.01;
    // golpe sordo grave
    const o = c.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(74,t); o.frequency.exponentialRampToValueAtTime(30,t+0.7);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(0.5,t+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001,t+0.85);
    o.connect(g); g.connect(this.compressor);
    const send = c.createGain(); send.gain.value=0.7; g.connect(send); send.connect(this.verb);
    o.start(t); o.stop(t+0.9);
    // roce húmedo contra la pared
    const n = c.createBufferSource(); n.buffer=this.noiseBuf;
    const f = c.createBiquadFilter(); f.type='bandpass'; f.frequency.value=900; f.Q.value=1.4;
    f.frequency.setValueAtTime(1200,t); f.frequency.exponentialRampToValueAtTime(300,t+0.5);
    const ng = c.createGain(); ng.gain.setValueAtTime(0.0001,t);
    ng.gain.exponentialRampToValueAtTime(0.12,t+0.03);
    ng.gain.exponentialRampToValueAtTime(0.0001,t+0.55);
    n.connect(f); f.connect(ng); ng.connect(this.compressor);
    const s2 = c.createGain(); s2.gain.value=0.5; ng.connect(s2); s2.connect(this.verb);
    n.start(t); n.stop(t+0.6);
    // susurro lejano
    this.whisper();
  }

  uiEnter(){
    if(!this.ready) return;
    const c=this.ctx, t=this.now;
    const o=c.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(220,t); o.frequency.exponentialRampToValueAtTime(110,t+0.6);
    const g=c.createGain(); g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(0.22,t+0.05);
    g.gain.exponentialRampToValueAtTime(0.0001,t+0.9);
    o.connect(g); g.connect(this.compressor); g.connect(this.verb);
    o.start(t); o.stop(t+1);
    this.distantThud();
  }

  setPaused(p){
    if(!this.ctx) return;
    if(p) this.master.gain.setTargetAtTime(0.12, this.now, 0.2);
    else this.master.gain.setTargetAtTime(0.9, this.now, 0.2);
  }
}

window.AudioEngine = AudioEngine;
})();
