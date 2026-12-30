/* ============================================================
   SIN SEÑALES — main.js
   Jugador en el MAPA HECHO A MANO (9 zonas de las fotos).
   - Manos en primera persona animadas al caminar
   - Pasos y respiración procedurales
   - LA ENTIDAD: figura alta y delgada, de pie, lejos, en línea de
     visión. Se queda quieta mirándote mientras las luces se mueren.
     Después se lanza a por ti y todo se apaga.
   ============================================================ */
(function(){
'use strict';

const EYE = 1.62;
const WALK_SPEED = 2.2;
const RUN_SPEED = 3.9;
const STEP_LEN = 0.76;

const app = document.getElementById('app');
const ui = {
  handL: document.getElementById('handL'),
  handR: document.getElementById('handR'),
  title: document.getElementById('titleScreen'),
  pause: document.getElementById('pauseScreen'),
  fade: document.getElementById('fade'),
  nudge: document.getElementById('nudge'),
  objective: document.getElementById('objective'),
  glitch: document.getElementById('glitch'),
  dread: document.getElementById('dread'),
  vignette: document.getElementById('vignette'),
};
const fine = matchMedia('(pointer:fine)').matches;

/* pantalla en negro del susto + despertar en otro sitio */
let blackEl = null;
function ensureBlack(){
  if(!blackEl){
    blackEl = document.createElement('div');
    blackEl.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:60;transition:opacity .12s linear';
    document.body.appendChild(blackEl);
  }
  return blackEl;
}
let S_teleportAfterBlackout = false;

window.__ui_hooks = {
  blackout(){
    const b = ensureBlack();
    b.style.transition = 'opacity .06s linear';
    b.style.opacity = '1';
  },
  wake(){
    const b = ensureBlack();
    b.style.transition = 'opacity 1.4s ease';
    b.style.opacity = '0';
  }
};

const S = {
  mode:'title',
  yaw:0, pitch:0,
  lookVX:0, lookVY:0,
  px:0, pz:-15,
  bobPhase:0, speedSm:0,
  moving:false, running:false, strafe:0,
  distance:0, time:0,
  scares:0,
  keys:Object.create(null),
  touchSticks:null,
  hintShown:false,
};

/* ---------------- three ---------------- */
let renderer, scene, camera, fog, world, ambient = null;
let texImages = {};
let composer = null, bloomPass = null, finalPass = null;
let envTex = null;

/* Textura de entorno procedural (para reflejos PBR de suelos y azulejos).
   Se construye con un canvas: cielo gradiente + tiras de luz. */
function buildEnvironment(){
  const W = 512, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  // interior oscuro: el entorno NO debe iluminar, solo reflejarse
  const sky = x.createLinearGradient(0, 0, 0, H * 0.55);
  sky.addColorStop(0, '#0c1211');
  sky.addColorStop(1, '#141a19');
  x.fillStyle = sky; x.fillRect(0, 0, W, H * 0.55);
  const gnd = x.createLinearGradient(0, H * 0.55, 0, H);
  gnd.addColorStop(0, '#080a09');
  gnd.addColorStop(1, '#020403');
  x.fillStyle = gnd; x.fillRect(0, H * 0.55, W, H * 0.45);
  // tiras fluorescentes (lo único que brilla)
  x.globalAlpha = 0.95;
  for(let i = 0; i < 4; i++){
    const yy = 18 + i * 16;
    x.fillStyle = i % 2 ? '#eafff8' : '#ffffff';
    x.fillRect(0, yy, W, 3);
  }
  x.globalAlpha = 0.22;
  for(let i = 0; i < 4; i++){
    const yy = 18 + i * 16;
    const grd = x.createLinearGradient(0, yy - 8, 0, yy + 11);
    grd.addColorStop(0, 'rgba(220,255,250,0)');
    grd.addColorStop(0.5, 'rgba(220,255,250,0.5)');
    grd.addColorStop(1, 'rgba(220,255,250,0)');
    x.fillStyle = grd; x.fillRect(0, yy - 8, W, 19);
  }
  x.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

function initThree(){
  const qp = new URLSearchParams(location.search);
  const SCALE = parseFloat(qp.get('scale') || '1');
  const CAP = parseFloat(qp.get('cap') || '1.75');
  renderer = new THREE.WebGLRenderer({ antialias:false, powerPreference:'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, CAP) * SCALE);
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.domElement.id = 'game';
  app.insertBefore(renderer.domElement, app.firstChild);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020302);
  fog = new THREE.FogExp2(0x0a100e, 0.0105);
  scene.fog = fog;

  camera = new THREE.PerspectiveCamera(70, innerWidth/innerHeight, 0.05, 320);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // entorno para reflejos
  envTex = buildEnvironment();
  scene.environment = envTex;

  world = new World(scene, renderer);

  // luz ambiental tenue para ver algo incluso en pasillos oscuros
  ambient = new THREE.AmbientLight(0xdfe8e4, 0.16);
  scene.add(ambient);
  // relleno direccional muy sutil
  const key = new THREE.DirectionalLight(0xfff4e2, 0.10);
  key.position.set(2, 6, 3);
  scene.add(key);

  /* ---- POSTPROCESADO: bloom + tone mapping + grano + viñeta ---- */
  const USE_POST = !/nopost/.test(location.search);
  if(!USE_POST){ composer = { render: ()=>renderer.render(scene, camera) }; return; }
  composer = new THREE.EffectComposer(renderer);
  composer.addPass(new THREE.RenderPass(scene, camera));
  bloomPass = new THREE.UnrealBloomPass(
    new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.68, 0.78);
  composer.addPass(bloomPass);
  finalPass = new THREE.ShaderPass(SinSenalesFinalShader);
  finalPass.uniforms.uFear.value = 0;
  composer.addPass(finalPass);

  addEventListener('resize', ()=>{
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    composer.setSize(innerWidth, innerHeight);
    finalPass.uniforms.uRes.value.set(innerWidth, innerHeight);
  });
  finalPass.uniforms.uRes.value.set(innerWidth, innerHeight);
}

/* Shader de acabado: viñeta, grano animado y leve aberración en los bordes */
const SinSenalesFinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime:    { value: 0 },
    uFear:    { value: 0 },
    uRes:     { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uFear;
    uniform vec2  uRes;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 d = uv - 0.5;
      float r2 = dot(d, d);
      // aberración cromática sutil en los bordes (más con el miedo)
      float ab = (0.0016 + uFear * 0.0035) * r2;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + d * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - d * ab).b;
      // viñeta
      float vig = smoothstep(0.62, 0.10, r2 * (1.0 + uFear * 0.55));
      col *= mix(1.0, vig, 0.55 + uFear * 0.3);
      // grano de película animado
      float g = hash(uv * uRes + fract(uTime) * 167.0) - 0.5;
      col += g * (0.030 + uFear * 0.075);
      // ligera compresión de contraste para que no lave
      col = pow(max(col, 0.0), vec3(1.02));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};
try{ initThree(); }
catch(e){
  document.querySelector('#titleScreen .sub').innerHTML =
    'Tu navegador no puede crear WebGL.<br>Prueba con Chrome, Edge o Firefox actualizados.';
  document.getElementById('btnEnter').style.display = 'none';
  return;
}

/* ---------------- precarga ---------------- */
function loadImage(src){
  return new Promise(res=>{
    const im = new Image();
    im.onload = ()=>res(im);
    im.onerror = ()=>res(null);
    im.src = src;
  });
}
const TEX = [
  'tile_cyan','wainscot','ribbed','win_white','facade_a','facade_b','shutter',
  'sign_0','sign_1','sign_2','hk_fence','shopglass','shopback','counter',
  'frogmural','vendroom','poster','vend','water','marble','grass','wood','asphalt',
  'P_ceil',
  'floor_00','floor_01','floor_02','floor_03','floor_04',
  'wall_03','wall_05',
];
async function preloadAll(){
  const EXACT = {
    'tile_cyan':'assets/levels/P_tile_cyan.jpg',
    'wainscot':'assets/levels/P_wainscot.jpg',
    'ribbed':'assets/levels/P_ribbed.jpg',
    'win_white':'assets/levels/P_win_white.jpg',
    'facade_a':'assets/levels/P_facade_a.jpg',
    'facade_b':'assets/levels/P_facade_b.jpg',
    'shutter':'assets/levels/P_shutter.jpg',
    'sign_0':'assets/levels/P_sign_0.jpg',
    'sign_1':'assets/levels/P_sign_1.jpg',
    'sign_2':'assets/levels/P_sign_2.jpg',
    'hk_fence':'assets/levels/P_hk_fence.jpg',
    'shopglass':'assets/levels/P_shopglass.jpg',
    'shopback':'assets/levels/P_shopback.jpg',
    'counter':'assets/levels/P_counter.jpg',
    'frogmural':'assets/levels/P_frogmural.jpg',
    'vendroom':'assets/levels/P_vendroom.jpg',
    'poster':'assets/levels/P_poster.jpg',
    'vend':'assets/levels/P_vend.jpg',
    'water':'assets/levels/P_water.jpg',
    'poolwater':'assets/levels/P_poolwater.jpg',
    'marble':'assets/levels/P_marble.jpg',
    'grass':'assets/levels/P_grass.jpg',
    'floor_04x':'assets/levels/P_floor_04x.jpg',
    'floor_05x':'assets/levels/P_floor_05x.jpg',
    'planter':'assets/levels/P_planter.jpg',
    'wood':'assets/levels/P_wood.jpg',
    'asphalt':'assets/levels/P_asphalt.jpg',
    'P_ceil':'assets/levels/P_ceil.jpg',
    'floor_00':'assets/levels/P_floor_00.jpg',
    'floor_01':'assets/levels/P_floor_01.jpg',
    'floor_02':'assets/levels/P_floor_02.jpg',
    'floor_03':'assets/levels/P_floor_03.jpg',
    'floor_04':'assets/levels/P_floor_04.jpg',
    'wall_03':'assets/levels/P_wall_03.jpg',
    'wall_05':'assets/levels/P_wall_05.jpg',
    'tile_cyan':'assets/surf/tile_cyan.jpg',
    'tile_cyan_n':'assets/surf/tile_cyan_n.jpg',
    'tile_cyan_r':'assets/surf/tile_cyan_r.jpg',    'tile_pool':'assets/surf/tile_pool.jpg',
    'tile_pool_n':'assets/surf/tile_pool_n.jpg',
    'tile_pool_r':'assets/surf/tile_pool_r.jpg',    'floor_pink':'assets/surf/floor_pink.jpg',
    'floor_pink_n':'assets/surf/floor_pink_n.jpg',
    'floor_pink_r':'assets/surf/floor_pink_r.jpg',    'floor_marble':'assets/surf/floor_marble.jpg',
    'floor_marble_n':'assets/surf/floor_marble_n.jpg',
    'floor_marble_r':'assets/surf/floor_marble_r.jpg',    'floor_conc':'assets/surf/floor_conc.jpg',
    'floor_conc_n':'assets/surf/floor_conc_n.jpg',
    'floor_conc_r':'assets/surf/floor_conc_r.jpg',    'floor_asphalt':'assets/surf/floor_asphalt.jpg',
    'floor_asphalt_n':'assets/surf/floor_asphalt_n.jpg',
    'floor_asphalt_r':'assets/surf/floor_asphalt_r.jpg',    'floor_rose':'assets/surf/floor_rose.jpg',
    'floor_rose_n':'assets/surf/floor_rose_n.jpg',
    'floor_rose_r':'assets/surf/floor_rose_r.jpg',    'floor_beige':'assets/surf/floor_beige.jpg',
    'floor_beige_n':'assets/surf/floor_beige_n.jpg',
    'floor_beige_r':'assets/surf/floor_beige_r.jpg',    'floor_pavers':'assets/surf/floor_pavers.jpg',
    'floor_pavers_n':'assets/surf/floor_pavers_n.jpg',
    'floor_pavers_r':'assets/surf/floor_pavers_r.jpg',    'wall_rest':'assets/surf/wall_rest.jpg',
    'wall_rest_n':'assets/surf/wall_rest_n.jpg',
    'wall_rest_r':'assets/surf/wall_rest_r.jpg',    'wall_mall':'assets/surf/wall_mall.jpg',
    'wall_mall_n':'assets/surf/wall_mall_n.jpg',
    'wall_mall_r':'assets/surf/wall_mall_r.jpg',    'wall_ribbed':'assets/surf/wall_ribbed.jpg',
    'wall_ribbed_n':'assets/surf/wall_ribbed_n.jpg',
    'wall_ribbed_r':'assets/surf/wall_ribbed_r.jpg',    'wall_beige':'assets/surf/wall_beige.jpg',
    'wall_beige_n':'assets/surf/wall_beige_n.jpg',
    'wall_beige_r':'assets/surf/wall_beige_r.jpg',    'wall_win':'assets/surf/wall_win.jpg',
    'wall_win_n':'assets/surf/wall_win_n.jpg',
    'wall_win_r':'assets/surf/wall_win_r.jpg',    'wall_conc':'assets/surf/wall_conc.jpg',
    'wall_conc_n':'assets/surf/wall_conc_n.jpg',
    'wall_conc_r':'assets/surf/wall_conc_r.jpg',    'wall_hk':'assets/surf/wall_hk.jpg',
    'wall_hk_n':'assets/surf/wall_hk_n.jpg',
    'wall_hk_r':'assets/surf/wall_hk_r.jpg',    'ceil_panel':'assets/surf/ceil_panel.jpg',
    'ceil_panel_n':'assets/surf/ceil_panel_n.jpg',
    'ceil_panel_r':'assets/surf/ceil_panel_r.jpg',    'ceil_fiber':'assets/surf/ceil_fiber.jpg',
    'ceil_fiber_n':'assets/surf/ceil_fiber_n.jpg',
    'ceil_fiber_r':'assets/surf/ceil_fiber_r.jpg',    'tex_water':'assets/surf/tex_water.jpg',
    'tex_water_n':'assets/surf/tex_water_n.jpg',
    'tex_water_r':'assets/surf/tex_water_r.jpg',    'tex_grass':'assets/surf/tex_grass.jpg',
    'tex_grass_n':'assets/surf/tex_grass_n.jpg',
    'tex_grass_r':'assets/surf/tex_grass_r.jpg',
    'entity':'assets/entity.png',
    'entity_stand':'assets/entity_stand.png',
  };
  const jobs = Object.entries(EXACT).map(([k,src])=>loadImage(src).then(im=>{ if(im) texImages[k]=im; }));
  for(const i of [0,4,6,7]){
    jobs.push(loadImage('assets/levels/full_0'+i+'.jpg').then(im=>{ if(im) texImages['full_0'+i]=im; }));
  }
  await Promise.all(jobs);
}

/* ---------------- input ---------------- */
const canvas = renderer.domElement;
addEventListener('keydown', e=>{
  S.keys[e.code] = true;
  if(e.code === 'Escape' && S.mode === 'playing') pauseGame();
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e=>{ S.keys[e.code] = false; });
addEventListener('blur', ()=>{ for(const k in S.keys) S.keys[k] = false; });

let pointerLocked = false;
function lockPointer(){
  if(document.pointerLockElement === canvas) return;
  if(canvas.requestPointerLock) canvas.requestPointerLock();
}
document.addEventListener('pointerlockchange', ()=>{
  pointerLocked = document.pointerLockElement === canvas;
  if(!pointerLocked && S.mode === 'playing' && !gestureSkipped) pauseGame();
});
document.addEventListener('pointerlockerror', ()=>{ gestureSkipped = true; });
document.addEventListener('mousemove', e=>{
  if(S.mode !== 'playing' || !pointerLocked || !fine) return;
  const mx = Math.max(-90, Math.min(90, e.movementX));
  const my = Math.max(-90, Math.min(90, e.movementY));
  S.yaw   -= mx*0.0021;
  S.pitch -= my*0.0019;
  S.pitch = Math.max(-1.35, Math.min(1.35, S.pitch));
  S.lookVX = THREE.MathUtils.lerp(S.lookVX, mx, 0.4);
  S.lookVY = THREE.MathUtils.lerp(S.lookVY, my, 0.4);
});
canvas.addEventListener('click', ()=>{
  if(S.mode === 'playing' && !pointerLocked) lockPointer();
});

/* --- táctil --- */
(function setupTouch(){
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints>0;
  if(!isTouch) return;
  document.body.classList.add('touch');
  const stickL = document.getElementById('stickL'), knobL = document.getElementById('knobL');
  const stickR = document.getElementById('stickR'), knobR = document.getElementById('knobR');
  const st = { L:null, R:null };
  function bind(el, knob, key){
    el.addEventListener('touchstart', e=>{
      const t = e.changedTouches[0], r = el.getBoundingClientRect();
      st[key] = { id:t.identifier, x0:r.left+r.width/2, y0:r.top+r.height/2, dx:0, dy:0 };
      e.preventDefault(); e.stopPropagation();
    }, {passive:false});
    el.addEventListener('touchmove', e=>{
      const s = st[key]; if(!s) return;
      for(const t of e.changedTouches){
        if(t.identifier !== s.id) continue;
        let dx = t.clientX-s.x0, dy = t.clientY-s.y0;
        const max = el.offsetWidth/2-18, len = Math.hypot(dx,dy);
        if(len > max){ dx = dx/len*max; dy = dy/len*max; }
        s.dx = dx/max; s.dy = dy/max;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      }
      e.preventDefault(); e.stopPropagation();
    }, {passive:false});
    const end = e=>{
      for(const t of e.changedTouches){
        if(st[key] && t.identifier === st[key].id){
          st[key] = null;
          knob.style.transform = 'translate(-50%,-50%)';
        }
      }
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }
  bind(stickL, knobL, 'L');
  bind(stickR, knobR, 'R');
  S.touchSticks = st;

  let look = null;
  app.addEventListener('touchstart', e=>{
    if(S.mode !== 'playing') return;
    const t = e.changedTouches[0];
    if(t.clientX > innerWidth*0.42 && !look) look = { id:t.identifier, x:t.clientX, y:t.clientY };
  }, {passive:true});
  app.addEventListener('touchmove', e=>{
    if(!look) return;
    for(const t of e.changedTouches){
      if(t.identifier !== look.id) continue;
      S.yaw   -= (t.clientX-look.x)*0.0042;
      S.pitch -= (t.clientY-look.y)*0.0038;
      S.pitch = Math.max(-1.35, Math.min(1.35, S.pitch));
      look.x = t.clientX; look.y = t.clientY;
    }
  }, {passive:true});
  const endLook = e=>{
    if(!look) return;
    for(const t of e.changedTouches) if(t.identifier === look.id) look = null;
  };
  app.addEventListener('touchend', endLook);
  app.addEventListener('touchcancel', endLook);
})();

/* ---------------- audio ---------------- */
let audio = null;
function initAudio(){
  if(audio) return;
  try{
    audio = new AudioEngine();
    audio.init();
    audio.startBreathing();
  }catch(e){ audio = null; }
}

/* ---------------- grano ---------------- */
(function makeGrain(){
  const c = document.createElement('canvas'); c.width = c.height = 180;
  const x = c.getContext('2d');
  const img = x.createImageData(180,180);
  for(let i=0;i<img.data.length;i+=4){
    const v = Math.random()*255|0;
    img.data[i]=v; img.data[i+1]=v; img.data[i+2]=v;
    img.data[i+3] = Math.random()<0.5 ? 20 : 7;
  }
  x.putImageData(img,0,0);
  document.documentElement.style.setProperty('--grain-img', `url(${c.toDataURL()})`);
})();

/* ---------------- pasos ---------------- */
let lastStepCount = 0;
function updateSteps(dt, speed){
  if(speed < 0.15) return;
  S.bobPhase += dt*speed/STEP_LEN*Math.PI;
  const count = Math.floor(S.bobPhase/Math.PI);
  if(count !== lastStepCount){
    lastStepCount = count;
    if(audio) audio.step(world.ambience(S.px, S.pz).amb);
  }
}

/* ---------------- manos ---------------- */
function animateHands(t){
  const run = (S.running && S.moving) ? 1 : 0;
  const moving = S.speedSm > 0.15;
  const amp = (2.2 + run*4.4)*(moving?1:0.18);
  const phase = S.bobPhase;
  const breathe = Math.sin(t*1.35)*0.6 + Math.sin(t*0.43)*0.35;
  const lookX = Math.max(-1, Math.min(1, S.lookVX/26));
  const lookY = Math.max(-1, Math.min(1, S.lookVY/26));
  const bobL = Math.sin(phase)*amp;
  const bobR = Math.sin(phase+Math.PI*0.06)*-amp*0.92;
  const sway = Math.sin(phase*0.5)*(0.5+run*1.6) + S.strafe*1.6;
  const rotL = Math.sin(phase)*(1.1+run*1.7) + S.strafe*-1.5;
  const rotR = Math.sin(phase+Math.PI*0.06)*-(1.1+run*1.7) + S.strafe*-1.5;
  const fear = S.fear || 0;
  const tremble = fear*1.7;
  const tx = (Math.random()-0.5)*tremble, ty = (Math.random()-0.5)*tremble;
  ui.handL.style.transform =
    `translate(${(sway-lookX*13+tx).toFixed(2)}px, ${((bobL+breathe)*1.5-lookY*9+ty).toFixed(2)}%) rotate(${(rotL + (Math.random()-0.5)*fear*1.2).toFixed(2)}deg)`;
  ui.handR.style.transform =
    `translate(${(-sway-lookX*13-tx).toFixed(2)}px, ${((bobR+breathe)*1.5-lookY*9+ty).toFixed(2)}%) rotate(${(rotR + (Math.random()-0.5)*fear*1.2).toFixed(2)}deg)`;
  app.style.setProperty('--hand-bright', (0.92 + Math.sin(t*0.7)*0.03).toFixed(3));
}

/* ---------------- LA CRIATURA ---------------- */
let entEvt = { phase:'idle', said:{} };
let fear = 0;
let fearTargetGlobal = 0;

function maybeEntity(dt){
  world.entityCool(dt, S.px, S.pz);
  const st = world.entityState;

  // cambios de fase → sonido
  if(st.busy && st.phase !== entEvt.phase){
    if(st.phase === 'stare' && !entEvt.said.stare){
      entEvt.said.stare = true;
      const info = world.entityInfo(S.px, S.pz, S.yaw);
      if(audio) audio.entityStare(info.pan, info.dist);
      setObjective('¡CORRE! Rompe su línea de visión', true);
    }
    if(st.phase === 'lunge' && !entEvt.said.lunge){
      entEvt.said.lunge = true;
      if(audio) audio.entityLunge();
    }
    if(st.phase === 'blackout'){
      if(!entEvt.said.blackout){
        entEvt.said.blackout = true;
        if(audio) audio.entityBlackout();
        window.__ui_hooks.blackout();
      }
    }
    if(st.phase === 'wake'){
      if(!entEvt.said.wake){
        entEvt.said.wake = true;
        window.__ui_hooks.wake();
        // reapareces en otro sitio
        let dest = null;
        if(Math.random() < 0.6 && world.sectorPoint){
          dest = world.sectorPoint(Math.random() < 0.5 ? 'N1' : 'N2');
        }
        if(!dest){
          const rooms = Object.keys(window.WORLD_ROOMS || {});
          const pick = rooms[Math.floor(Math.random()*rooms.length)];
          const r = (window.WORLD_ROOMS||{})[pick];
          if(r) dest = { x: r.x + r.w*0.5, z: r.z - r.d*0.5, yaw: Math.random()*Math.PI*2 };
        }
        if(dest){
          S.px = dest.x; S.pz = dest.z;
          S.yaw = dest.yaw || 0;
          S.pitch = 0;
          if(audio) audio.distantThud();
        }
        setObjective('Te despertaste en otro lugar. Busca la salida verde.', false);
      }
    }
    if(st.phase === 'vanish' && !entEvt.said.vanish){
      entEvt.said.vanish = true;
      if(audio) audio.distantThud();
      setObjective('La perdiste… busca la salida verde', false);
    }
    entEvt.phase = st.phase;
  }

  if(!st.busy){
    if(entEvt.phase !== 'idle'){ entEvt.phase = 'idle'; entEvt.said = {}; }
    // disparo automático (nunca en los primeros segundos)
    if(world.entityCd <= 0 && S.time > 14){
      if(Math.random() < dt*0.5){
        world.entityTry(S.px, S.pz, S.yaw);
      }
    }
    return;
  }
}

// miedo en pantalla según la fase
function updateFear(dt){
  const st = world.entityState;
  const d = world.entityDist(S.px, S.pz);
  const ang = world.entityAngle(S.px, S.pz, S.yaw);
  let fearTarget = 0;
  if(st.busy && st.phase === 'stare'){
    const prox = Math.max(0, 1 - d/18);
    const seen = Math.max(0, 1 - ang/1.6);
    fearTarget = Math.min(0.9, 0.28 + prox*0.9*(0.4+seen*0.6));
  } else if(st.busy && st.phase === 'lunge'){
    fearTarget = Math.min(1, 0.45 + Math.max(0, 1 - d/16)*0.65);
  } else if(st.busy && st.phase === 'blackout'){
    fearTarget = 1;
  }
  fearTargetGlobal = fearTarget;

  // la luz ambiental muere con la criatura: acecho la va apagando, salto = casi negro
  if(ambient){
    const AMB0 = 0.16;
    let ambT = AMB0;
    if(st.busy){
      if(st.phase === 'stare')   ambT = AMB0 * Math.max(0.10, (world.entityDim != null ? world.entityDim : 1));
      if(st.phase === 'lunge')   ambT = 0.16 * Math.max(0.30, (world.entityDim != null ? world.entityDim : 0.6));
      if(st.phase === 'blackout')ambT = 0.0;
    }
    ambient.intensity += (ambT - ambient.intensity)*Math.min(1, dt*6);
  }

  fear += (fearTarget - fear)*dt*(fearTarget > fear ? 3.2 : 1.6);
  if(ui.dread){
    ui.dread.style.opacity = (fear*1).toFixed(3);
    ui.dread.style.transform = `scale(${(1 + fear*0.05).toFixed(3)})`;
  }
  document.documentElement.style.setProperty('--grain-op', (0.075 + fear*0.18).toFixed(3));
  if(ui.vignette) ui.vignette.style.opacity = (0.85 + fear*0.12).toFixed(3);
  S.fear = fear;
  if(ambient && (!st.busy || st.phase === 'wake') && ambient.intensity < 0.145){
    ambient.intensity += (0.16 - ambient.intensity)*Math.min(1, dt*1.4);
  }

  /* bloom: sube con el miedo (las luces hierven) */
  if(bloomPass){
    const bt = 0.52 + fear * 0.55;
    bloomPass.strength += (bt - bloomPass.strength) * Math.min(1, dt * 2.0);
    bloomPass.threshold = 0.88 - fear * 0.16;
  }
}

/* ---------------- noclip silencioso + salida verde ---------------- */
let shiftCd = 0;
function dipScreen(peak){
  const b = ensureBlack();
  b.style.transition = 'opacity .05s linear';
  b.style.opacity = String(peak == null ? 0.5 : peak);
  setTimeout(()=>{ b.style.transition = 'opacity .6s ease'; b.style.opacity = '0'; }, 110);
}
function setObjective(txt, hot){
  const el = ui.objective; if(!el) return;
  el.textContent = txt || '';
  el.classList.toggle('hot', !!hot);
  el.classList.toggle('show', !!txt);
}
function silentShift(dx, dz, msg){
  dipScreen(0.55);
  S.px += dx; S.pz += dz;
  shiftCd = 6;
  if(audio){ audio.creak(); audio.setDread(Math.min(1, (audio.dread||0.3)+0.15)); }
  if(msg) setObjective(msg, false);
}
function checkNoclips(){
  if(shiftCd > 0) return;
  const gates = world.shiftGates || [];
  for(const gt of gates){
    const dx = S.px-gt.x, dz = S.pz-gt.z;
    if(dx*dx + dz*dz < 1.1){ silentShift(gt.dx, gt.dz, 'El pasillo ya no es el mismo…'); return; }
  }
  const ez = world.exitZone;
  if(ez){
    const dx = S.px-ez.x, dz = S.pz-ez.z;
    if(dx*dx + dz*dz < ez.r*ez.r){
      S.level = (S.level||1) + 1;
      const dest = world.sectorPoint ? world.sectorPoint('N1') : null;
      dipScreen(0.85);
      if(dest){ S.px = dest.x; S.pz = dest.z; S.yaw = dest.yaw || 0; }
      S.pitch = 0;
      if(world.entityState && world.entityState.busy) world.entityDone();
      world.entityCd = 24 + Math.random()*10;
      entEvt.phase = 'idle'; entEvt.said = {};
      shiftCd = 7;
      if(audio){ audio.distantThud(); audio.setDread(0.45); }
      setObjective('Nivel ' + S.level + ' · La salida solo baja más. Busca la siguiente puerta verde.', false);
    }
  }
}

/* ---------------- loop ---------------- */
let last = performance.now();
let gestureSkipped = false;

function frame(now){
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.0001, (now-last)/1000));
  last = now;

  if(finalPass){
    finalPass.uniforms.uTime.value = now / 1000;
    finalPass.uniforms.uFear.value = fear;
  }

  if(S.mode === 'title' || S.mode === 'paused'){
    idleCamera(dt);
    composer.render();
    return;
  }
  updatePlaying(dt);
  composer.render();
}

function idleCamera(dt){
  S.time += dt;
  camera.position.set(S.px, EYE + Math.sin(S.time*1.1)*0.004, S.pz);
  camera.rotation.set(
    S.pitch + Math.sin(S.time*0.4)*0.005,
    S.yaw + Math.sin(S.time*0.26)*0.008,
    Math.sin(S.time*0.5)*0.003
  );
}

function updatePlaying(dt){
  S.time += dt;

  let fwd = 0, str = 0;
  if(S.keys['KeyW'] || S.keys['ArrowUp']) fwd += 1;
  if(S.keys['KeyS'] || S.keys['ArrowDown']) fwd -= 1;
  if(S.keys['KeyD'] || S.keys['ArrowRight']) str += 1;
  if(S.keys['KeyA'] || S.keys['ArrowLeft']) str -= 1;
  if(S.touchSticks && S.touchSticks.L){ fwd += -S.touchSticks.L.dy; str += S.touchSticks.L.dx; }

  S.running = !!(S.keys['ShiftLeft'] || S.keys['ShiftRight'] ||
    (S.touchSticks && S.touchSticks.R && Math.hypot(S.touchSticks.R.dx, S.touchSticks.R.dy) > 0.55));
  const mag = Math.min(1, Math.hypot(fwd,str));
  S.moving = mag > 0.12;
  S.strafe = THREE.MathUtils.lerp(S.strafe, str, dt*4);

  if(S.moving){
    const inv = 1/(Math.hypot(fwd,str)||1);
    fwd *= inv; str *= inv;
    const target = (S.running?RUN_SPEED:WALK_SPEED)*mag;
    S.speedSm = THREE.MathUtils.lerp(S.speedSm, target, dt*8);
    const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw);
    const rx = Math.cos(S.yaw),  rz = -Math.sin(S.yaw);
    const nx = S.px + (fx*fwd + rx*str)*S.speedSm*dt;
    const nz = S.pz + (fz*fwd + rz*str)*S.speedSm*dt;
    // colisión por ejes (permite deslizar pegado a la pared)
    if(world.canStand(nx, S.pz)) S.px = nx;
    if(world.canStand(S.px, nz)) S.pz = nz;
    S.distance += S.speedSm*dt;
    updateSteps(dt, S.speedSm);
  } else {
    S.speedSm = THREE.MathUtils.lerp(S.speedSm, 0, dt*8);
  }

  /* angustia según profundidad del mapa */
  if(audio && S.time > 2){
    const depth = Math.min(1, Math.abs(S.pz)/540);
    audio.setDread(THREE.MathUtils.lerp(audio.dread, 0.12 + depth*0.55, dt*0.3));
  }

  /* LA ENTIDAD */
  maybeEntity(dt);
  if(shiftCd > 0) shiftCd -= dt;
  checkNoclips();

  /* sonidos de ambiente esporádicos */
  if(audio && Math.random() < dt*0.07*(0.4+(audio.dread||0))){
    const r = Math.random();
    if(r < 0.42) audio.creak();
    else if(r < 0.78) audio.distantThud();
    else audio.whisper();
  }

  S.lookVX = THREE.MathUtils.lerp(S.lookVX, 0, dt*5);
  S.lookVY = THREE.MathUtils.lerp(S.lookVY, 0, dt*5);

  world.flicker(S.time);
  updateFear(dt);
  applyCamera(dt);
  animateHands(S.time);

  if(!S.hintShown && S.time > 3.5){
    S.hintShown = true;
    ui.nudge.classList.remove('show');
  }
}

function applyCamera(dt){
  const run = (S.running && S.moving) ? 1 : 0;
  const moving = S.speedSm > 0.15;
  const bobY = Math.sin(S.bobPhase*2)*(0.012+run*0.02)*(moving?1:0);
  const roll = Math.sin(S.bobPhase)*(0.0016+run*0.002)*(moving?1:0);
  const breatheY = Math.sin(S.time*1.35)*0.0035;
  const fear = S.fear || 0;
  const shakeX = (Math.random()-0.5)*fear*0.006;
  const shakeY = (Math.random()-0.5)*fear*0.006;
  camera.position.set(S.px + shakeX, EYE+bobY+breatheY*(1+fear*3), S.pz);
  camera.rotation.set(
    S.pitch + Math.sin(S.time*0.4)*0.0022 + shakeY,
    S.yaw + Math.sin(S.time*0.27)*0.003 + shakeX,
    roll + Math.sin(S.time*0.5)*0.0012 + Math.sin(S.time*1.7)*fear*0.012
  );
}

/* ---------------- ciclo ---------------- */
function startGame(){
  initAudio();
  if(audio){ audio.resume(); audio.uiEnter(); }

  const sp = window.WORLD_SPAWN;
  S.px = sp.x; S.pz = sp.z; S.yaw = sp.yaw; S.pitch = 0;
  S.bobPhase = 0; S.speedSm = 0; S.distance = 0; S.strafe = 0; S.time = 0;
  lastStepCount = 0; S.hintShown = false;
  world.entityCd = 7;
  S.level = 1; shiftCd = 0; entEvt.phase = 'idle'; entEvt.said = {};
  setObjective('Busca la puerta verde. Si ves a la criatura, corre y rompe su vista.', false);

  S.mode = 'playing';
  app.classList.add('playing');
  ui.title.classList.add('hidden');
  ui.pause.classList.add('hidden');
  ui.fade.style.opacity = '0';
  last = performance.now();
  ui.nudge.classList.add('show');
  clearTimeout(S.nudgeTO);
  S.nudgeTO = setTimeout(()=>ui.nudge.classList.remove('show'), 9000);

  try{ lockPointer(); }catch(e){}
  gestureSkipped = true;
  if(fine && document.pointerLockElement !== canvas){
    const relock = ()=>{ try{ lockPointer(); }catch(e){} };
    const once = ()=>{ document.removeEventListener('mousedown', once); relock(); };
    document.addEventListener('mousedown', once);
  }
  if(audio) audio.setDread(0.12);
}

function pauseGame(){
  if(S.mode !== 'playing') return;
  S.mode = 'paused';
  app.classList.remove('playing');
  ui.pause.classList.remove('hidden');
  if(audio) audio.setPaused(true);
  if(document.pointerLockElement) document.exitPointerLock();
}
function resumeGame(){
  if(S.mode !== 'paused') return;
  S.mode = 'playing';
  gestureSkipped = true;
  app.classList.add('playing');
  ui.pause.classList.add('hidden');
  if(audio){ audio.setPaused(false); audio.resume(); }
  last = performance.now();
  try{ lockPointer(); }catch(e){}
}

document.getElementById('btnEnter').addEventListener('click', startGame);
document.getElementById('btnResume').addEventListener('click', resumeGame);
document.addEventListener('visibilitychange', ()=>{
  if(document.hidden && S.mode === 'playing') pauseGame();
});

/* ---------------- arranque ---------------- */
const bEnter = document.getElementById('btnEnter');
bEnter.style.opacity = '0.25';
bEnter.style.pointerEvents = 'none';
preloadAll().then(()=>{
  world.setImages(texImages);
  const qp0 = new URLSearchParams(location.search);
  if(qp0.get('nobuild') !== '1') world.build();
  S.px = window.WORLD_SPAWN.x;
  S.pz = window.WORLD_SPAWN.z + 6;
  S.yaw = window.WORLD_SPAWN.yaw;
  const gotoRoom = qp0.get('goto');
  if(gotoRoom && window.WORLD_ROOMS && window.WORLD_ROOMS[gotoRoom]){
    const gp = world.sectorPoint ? world.sectorPoint(gotoRoom) : null;
    if(gp){ S.px = gp.x; S.pz = gp.z; S.yaw = gp.yaw || 0; }
  }
  ui.fade.style.opacity = '0';
  bEnter.style.opacity = ''; bEnter.style.pointerEvents = '';
  requestAnimationFrame(frame);
});

/* API de pruebas */
window.SIN_SENALES = {
  entity: ()=>world.entityTry(S.px, S.pz, S.yaw),
  audio: ()=>audio,
  state: S,
  world: ()=>world,
  start: startGame,
  teleport: (room, ox, oz)=>{ const p = world.teleportRoom(room, ox, oz); S.px=p.x; S.pz=p.z; return p; },
  gates: ()=>world.shiftGates,
  exit: ()=>world.exitZone,
  level: ()=>S.level||1,
  objective: (t)=>setObjective(t||''),
};
})();
